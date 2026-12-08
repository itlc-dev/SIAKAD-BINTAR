import { Injectable, NotFoundException, UnprocessableEntityException } from '@nestjs/common';
import {
  ENTITAS_IMPORT_TA_LIST, namaSemester,
  type EntitasImportTa, type HasilImportTahunAjaran, type Jenjang, type RingkasanEntitasImportTa,
} from '@siakad/shared-types';
import { ok } from '../../common/api-result';
import { pastikanSemesterBelumLampau } from '../../common/semester-lampau';
import type { Prisma } from '../../generated/jenjang';
import { type Aktor, TenantPrisma } from '../../prisma/tenant-prisma.service';
import type { ImportTahunAjaranDto } from './kelas.dto';

type Tx = Prisma.TransactionClient;

const LABEL_ENTITAS: Record<EntitasImportTa, string> = {
  semester: 'Semester (Ganjil & Genap)',
  kurikulum_berlaku: 'Kurikulum Berlaku',
  interval_predikat: 'Interval Predikat',
  bobot_nilai: 'Konfigurasi Bobot Nilai & KKM',
  slot_jam: 'Slot Jam Pelajaran',
  rombel: 'Rombel',
  pengampu: 'Pengampu Mapel',
  jadwal: 'Jadwal Pelajaran',
};

function geserTanggalDalamRentang(
  asal: Date,
  taAsalMulai: Date,
  taAsalSelesai: Date,
  taTujuanMulai: Date,
  taTujuanSelesai: Date,
): Date {
  const durasiAsal = Math.max(1, taAsalSelesai.getTime() - taAsalMulai.getTime());
  const durasiTujuan = Math.max(1, taTujuanSelesai.getTime() - taTujuanMulai.getTime());
  const rasio = Math.min(1, Math.max(0, (asal.getTime() - taAsalMulai.getTime()) / durasiAsal));
  const hasil = new Date(taTujuanMulai.getTime() + Math.round(rasio * durasiTujuan));
  const y = hasil.getUTCFullYear();
  const m = hasil.getUTCMonth();
  const d = hasil.getUTCDate();
  return new Date(Date.UTC(y, m, d));
}

function tambahHariUtc(tgl: Date, hari: number): Date {
  return new Date(Date.UTC(tgl.getUTCFullYear(), tgl.getUTCMonth(), tgl.getUTCDate() + hari));
}

function kunciScopeInterval(tingkat: string | null, idMapel: string | null): string {
  return `${tingkat ?? '*'}|${idMapel ?? '*'}`;
}

function kunciBobot(row: {
  id_mata_pelajaran: string | null;
  tingkat: string | null;
  fase: string | null;
  program_keahlian: string | null;
}): string {
  return `${row.id_mata_pelajaran ?? ''}|${row.tingkat ?? ''}|${row.fase ?? ''}|${row.program_keahlian ?? ''}`;
}

/**
 * Import data struktur & konfigurasi akademik dari Tahun Ajaran sebelumnya (FITUR-01 + AUD-06).
 * Seluruh langkah berjalan dalam 1 transaksi tunggal dengan `pg_advisory_xact_lock`,
 * wajib `await` berurutan (tanpa `Promise.all` di dalam `tx`, CLAUDE.md §2.4), dan idempoten.
 */
@Injectable()
export class ImportTahunAjaranService {
  constructor(private readonly tenant: TenantPrisma) {}

  async importDariTahunAjaran(idTaTujuan: string, dto: ImportTahunAjaranDto, aktor: Aktor) {
    if (dto.id_tahun_ajaran_asal === idTaTujuan) {
      throw new UnprocessableEntityException('Tahun ajaran asal dan tujuan tidak boleh sama');
    }
    const dryRun = Boolean(dto.dry_run);
    const dipilih = new Set<EntitasImportTa>(dto.entitas);
    const jenjang = this.tenant.jenjang;

    const hasil = await this.tenant.transaksi(aktor, async (tx): Promise<HasilImportTahunAjaran> => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended('import-ta:' || current_schema() || ':' || ${idTaTujuan}, 0))`;

      const taAsal = await tx.tahunAjaran.findUnique({ where: { id: dto.id_tahun_ajaran_asal } });
      if (!taAsal) throw new NotFoundException('Tahun ajaran asal tidak ditemukan');
      const taTujuan = await tx.tahunAjaran.findUnique({ where: { id: idTaTujuan } });
      if (!taTujuan) throw new NotFoundException('Tahun ajaran tujuan tidak ditemukan');

      // Pastikan tahun ajaran tujuan bukan TA lampau (bila ada semester yang lampau, tolak edit).
      const semTujuanAwal = await tx.semester.findMany({
        where: { id_tahun_ajaran: idTaTujuan },
        orderBy: { semester_ke: 'asc' },
      });
      if (dto.id_semester_tujuan) {
        const cekSem = semTujuanAwal.find((s) => s.id === dto.id_semester_tujuan);
        if (!cekSem) throw new NotFoundException('Semester tujuan tidak ditemukan pada tahun ajaran tujuan');
        await pastikanSemesterBelumLampau(tx, cekSem.id);
      } else if (semTujuanAwal.length > 0) {
        await pastikanSemesterBelumLampau(tx, semTujuanAwal[0]!.id);
      }

      const semAsalList = await tx.semester.findMany({
        where: { id_tahun_ajaran: dto.id_tahun_ajaran_asal },
        orderBy: { semester_ke: 'asc' },
      });

      const ringkasan: RingkasanEntitasImportTa[] = [];
      const semTujuanList = [...semTujuanAwal];

      // 1. Semester
      if (dipilih.has('semester')) {
        let tersalin = 0;
        let dilewati = 0;
        const sudahAdaKe = new Set(semTujuanList.map((s) => s.semester_ke));
        let batasAkhirGanjil: Date | null = semTujuanList.find((s) => s.semester_ke === 1)?.tgl_selesai ?? null;

        for (const sAsal of semAsalList) {
          if (sudahAdaKe.has(sAsal.semester_ke)) {
            dilewati++;
            continue;
          }
          let tglMulai = geserTanggalDalamRentang(sAsal.tgl_mulai, taAsal.tgl_mulai, taAsal.tgl_selesai, taTujuan.tgl_mulai, taTujuan.tgl_selesai);
          let tglSelesai = geserTanggalDalamRentang(sAsal.tgl_selesai, taAsal.tgl_mulai, taAsal.tgl_selesai, taTujuan.tgl_mulai, taTujuan.tgl_selesai);
          if (sAsal.semester_ke === 2 && batasAkhirGanjil && tglMulai <= batasAkhirGanjil) {
            tglMulai = tambahHariUtc(batasAkhirGanjil, 1);
          }
          if (tglSelesai < tglMulai) tglSelesai = taTujuan.tgl_selesai;
          if (tglSelesai > taTujuan.tgl_selesai) tglSelesai = taTujuan.tgl_selesai;
          if (tglMulai > tglSelesai) {
            dilewati++;
            continue;
          }
          if (sAsal.semester_ke === 1) batasAkhirGanjil = tglSelesai;

          if (!dryRun) {
            const baru = await tx.semester.create({
              data: {
                id_tahun_ajaran: idTaTujuan,
                semester_ke: sAsal.semester_ke,
                nama: namaSemester(sAsal.semester_ke),
                tgl_mulai: tglMulai,
                tgl_selesai: tglSelesai,
              },
            });
            semTujuanList.push(baru);
          }
          tersalin++;
        }
        ringkasan.push({
          entitas: 'semester',
          label: LABEL_ENTITAS.semester,
          tersalin,
          dilewati,
          catatan: semAsalList.length === 0 ? 'Tahun ajaran asal belum memiliki semester' : undefined,
        });
      }

      // Resolve pasangan semester asal & tujuan untuk entitas berbasis semester.
      const semAsalTerpilih = dto.id_semester_asal
        ? semAsalList.find((s) => s.id === dto.id_semester_asal) ?? null
        : (semAsalList.find((s) => s.semester_ke === 1) ?? semAsalList[0] ?? null);
      if (dto.id_semester_asal && !semAsalTerpilih) {
        throw new NotFoundException('Semester asal tidak ditemukan pada tahun ajaran asal');
      }

      const semTujuanTerpilih = dto.id_semester_tujuan
        ? semTujuanList.find((s) => s.id === dto.id_semester_tujuan) ?? null
        : (semTujuanList.find((s) => s.semester_ke === (semAsalTerpilih?.semester_ke ?? 1))
          ?? semTujuanList.find((s) => s.semester_ke === 1)
          ?? semTujuanList[0]
          ?? null);

      const idSemAsal = semAsalTerpilih?.id ?? null;
      const idSemTujuan = semTujuanTerpilih?.id ?? null;
      if (idSemTujuan) {
        await pastikanSemesterBelumLampau(tx, idSemTujuan);
      }

      // 2. Kurikulum Berlaku (tingkat tahun ajaran)
      const kurikulumTujuanAda = await tx.kurikulumBerlaku.findMany({
        where: { id_tahun_ajaran: idTaTujuan },
        select: { tingkat: true, program_keahlian: true, id_kurikulum: true },
      });
      const setKurikulumTujuan = new Set(
        kurikulumTujuanAda.map((k) => `${k.tingkat}|${k.program_keahlian ?? ''}`),
      );

      if (dipilih.has('kurikulum_berlaku')) {
        const kurAsal = await tx.kurikulumBerlaku.findMany({
          where: { id_tahun_ajaran: dto.id_tahun_ajaran_asal },
          orderBy: [{ tingkat: 'asc' }, { program_keahlian: 'asc' }],
        });
        let tersalin = 0;
        let dilewati = 0;
        for (const k of kurAsal) {
          const kunci = `${k.tingkat}|${k.program_keahlian ?? ''}`;
          if (setKurikulumTujuan.has(kunci)) {
            dilewati++;
            continue;
          }
          if (!dryRun) {
            await tx.kurikulumBerlaku.create({
              data: {
                id_tahun_ajaran: idTaTujuan,
                tingkat: k.tingkat,
                program_keahlian: k.program_keahlian,
                id_kurikulum: k.id_kurikulum,
              },
            });
          }
          setKurikulumTujuan.add(kunci);
          tersalin++;
        }
        ringkasan.push({
          entitas: 'kurikulum_berlaku',
          label: LABEL_ENTITAS.kurikulum_berlaku,
          tersalin,
          dilewati,
          catatan: kurAsal.length === 0 ? 'Tidak ada data di tahun ajaran asal' : undefined,
        });
      }

      const punyaKurikulumUntuk = (tingkat: string, program: string | null) =>
        setKurikulumTujuan.has(`${tingkat}|${program ?? ''}`) || setKurikulumTujuan.has(`${tingkat}|`);

      // 3. Interval Predikat (AUD-06: skip per scope (tingkat, id_mata_pelajaran) agar tidak kena 23P01)
      if (dipilih.has('interval_predikat')) {
        if (!idSemAsal || (!idSemTujuan && !(dryRun && dipilih.has('semester')))) {
          ringkasan.push({
            entitas: 'interval_predikat',
            label: LABEL_ENTITAS.interval_predikat,
            tersalin: 0,
            dilewati: 0,
            catatan: 'Pilih atau salin semester terlebih dahulu',
          });
        } else {
          const asalRows = await tx.intervalPredikat.findMany({
            where: { id_semester: idSemAsal },
            orderBy: [{ tingkat: 'asc' }, { id_mata_pelajaran: 'asc' }, { nilai_min: 'asc' }],
          });
          const tujuanRows = idSemTujuan
            ? await tx.intervalPredikat.findMany({
                where: { id_semester: idSemTujuan },
                select: { tingkat: true, id_mata_pelajaran: true },
              })
            : [];
          const scopeTerisi = new Set(tujuanRows.map((r) => kunciScopeInterval(r.tingkat, r.id_mata_pelajaran)));

          // Kelompokkan per scope agar skip atomik per scope.
          const perScope = new Map<string, typeof asalRows>();
          for (const r of asalRows) {
            const k = kunciScopeInterval(r.tingkat, r.id_mata_pelajaran);
            const arr = perScope.get(k) ?? [];
            arr.push(r);
            perScope.set(k, arr);
          }

          let tersalin = 0;
          let dilewati = 0;
          for (const [scope, daftar] of perScope.entries()) {
            if (scopeTerisi.has(scope)) {
              dilewati += daftar.length;
              continue;
            }
            for (const r of daftar) {
              if (!dryRun && idSemTujuan) {
                await tx.intervalPredikat.create({
                  data: {
                    id_semester: idSemTujuan,
                    tingkat: r.tingkat,
                    id_mata_pelajaran: r.id_mata_pelajaran,
                    predikat: r.predikat,
                    nilai_min: r.nilai_min,
                    nilai_maks: r.nilai_maks,
                    keterangan: r.keterangan,
                  },
                });
              }
              tersalin++;
            }
            scopeTerisi.add(scope);
          }
          ringkasan.push({
            entitas: 'interval_predikat',
            label: LABEL_ENTITAS.interval_predikat,
            tersalin,
            dilewati,
            catatan: dilewati > 0 ? 'Scope yang sudah terisi dilewati agar rentang tidak bertumpuk' : undefined,
          });
        }
      }

      // 4. Konfigurasi Bobot Nilai & KKM (hanya baris bertautan semester asal)
      if (dipilih.has('bobot_nilai')) {
        if (!idSemAsal || (!idSemTujuan && !(dryRun && dipilih.has('semester')))) {
          ringkasan.push({
            entitas: 'bobot_nilai',
            label: LABEL_ENTITAS.bobot_nilai,
            tersalin: 0,
            dilewati: 0,
            catatan: 'Pilih atau salin semester terlebih dahulu',
          });
        } else {
          const asalRows = await tx.konfigurasiBobotNilai.findMany({ where: { id_semester: idSemAsal } });
          const tujuanRows = idSemTujuan
            ? await tx.konfigurasiBobotNilai.findMany({
                where: { id_semester: idSemTujuan },
                select: { id_mata_pelajaran: true, tingkat: true, fase: true, program_keahlian: true },
              })
            : [];
          const kunciAda = new Set(tujuanRows.map(kunciBobot));
          let tersalin = 0;
          let dilewati = 0;
          for (const b of asalRows) {
            const k = kunciBobot(b);
            if (kunciAda.has(k)) {
              dilewati++;
              continue;
            }
            if (!dryRun && idSemTujuan) {
              await tx.konfigurasiBobotNilai.create({
                data: {
                  id_mata_pelajaran: b.id_mata_pelajaran,
                  id_semester: idSemTujuan,
                  tingkat: b.tingkat,
                  fase: b.fase,
                  program_keahlian: b.program_keahlian,
                  bobot_sumatif_lm: b.bobot_sumatif_lm,
                  bobot_sumatif_akhir: b.bobot_sumatif_akhir,
                  kkm: b.kkm,
                  bobot_tambahan: b.bobot_tambahan ?? {},
                  metode_nilai_akhir: b.metode_nilai_akhir,
                  sumber_deskripsi: b.sumber_deskripsi,
                  pembulatan: b.pembulatan,
                },
              });
            }
            kunciAda.add(k);
            tersalin++;
          }
          ringkasan.push({
            entitas: 'bobot_nilai',
            label: LABEL_ENTITAS.bobot_nilai,
            tersalin,
            dilewati,
            catatan: asalRows.length === 0 ? 'Bobot default lintas semester otomatis berlaku; tidak ada aturan khusus semester asal' : undefined,
          });
        }
      }

      // 5. Slot Jam Pelajaran (`sp_salin_slot_semester`)
      if (dipilih.has('slot_jam')) {
        if (!idSemAsal || (!idSemTujuan && !(dryRun && dipilih.has('semester')))) {
          ringkasan.push({
            entitas: 'slot_jam',
            label: LABEL_ENTITAS.slot_jam,
            tersalin: 0,
            dilewati: 0,
            catatan: 'Pilih atau salin semester terlebih dahulu',
          });
        } else {
          const slotAsal = await tx.slotJam.findMany({ where: { id_semester: idSemAsal } });
          if (dryRun) {
            const slotTujuan = idSemTujuan
              ? await tx.slotJam.findMany({ where: { id_semester: idSemTujuan } })
              : [];
            let tersalin = 0;
            let dilewati = 0;
            for (const a of slotAsal) {
              const bentrok = slotTujuan.some(
                (t) => t.hari === a.hari && (t.jam_ke === a.jam_ke || (t.jam_mulai < a.jam_selesai && t.jam_selesai > a.jam_mulai)),
              );
              if (bentrok) dilewati++;
              else tersalin++;
            }
            ringkasan.push({ entitas: 'slot_jam', label: LABEL_ENTITAS.slot_jam, tersalin, dilewati });
          } else if (idSemTujuan) {
            const [res] = await tx.$queryRaw<{ n: number }[]>`
              SELECT sp_salin_slot_semester(${idSemAsal}::uuid, ${idSemTujuan}::uuid) AS n`;
            const tersalin = Number(res?.n ?? 0);
            ringkasan.push({
              entitas: 'slot_jam',
              label: LABEL_ENTITAS.slot_jam,
              tersalin,
              dilewati: Math.max(0, slotAsal.length - tersalin),
            });
          }
        }
      }

      // 6. Rombel (AUD-06: filter kelas.is_active, paksa id_user_sekretaris = null, cek guru aktif & kurikulum)
      // Peta rombel asal -> rombel tujuan (dipakai juga di dry_run untuk estimasi pengampu/jadwal).
      const petaRombel = new Map<string, string>();
      if (idSemAsal) {
        const rombelAsalSemua = await tx.rombel.findMany({
          where: { id_semester: idSemAsal, is_active: true, kelas: { is_active: true } },
          include: {
            kelas: { select: { tingkat: true, program_keahlian: true, is_active: true } },
            wali_kelas: { select: { id: true, id_user: true, is_active: true, deleted_at: true } },
          },
          orderBy: { nama_rombel: 'asc' },
        });
        const rombelTujuanAda = idSemTujuan
          ? await tx.rombel.findMany({
              where: { id_semester: idSemTujuan },
              select: { id: true, id_kelas: true, nama_rombel: true },
            })
          : [];
        const kunciTujuan = new Map(rombelTujuanAda.map((r) => [`${r.id_kelas}|${r.nama_rombel}`, r.id]));

        for (const rAsal of rombelAsalSemua) {
          const existingId = kunciTujuan.get(`${rAsal.id_kelas}|${rAsal.nama_rombel}`);
          if (existingId) petaRombel.set(rAsal.id, existingId);
        }

        if (dipilih.has('rombel')) {
          if (!idSemTujuan && !(dryRun && dipilih.has('semester'))) {
            ringkasan.push({
              entitas: 'rombel',
              label: LABEL_ENTITAS.rombel,
              tersalin: 0,
              dilewati: 0,
              catatan: 'Pilih atau salin semester terlebih dahulu',
            });
          } else {
            let tersalin = 0;
            let dilewati = 0;
            let tanpaKurikulum = 0;
            let waliKosong = 0;

            for (const rAsal of rombelAsalSemua) {
              const k = `${rAsal.id_kelas}|${rAsal.nama_rombel}`;
              if (kunciTujuan.has(k)) {
                dilewati++;
                continue;
              }
              if (!punyaKurikulumUntuk(rAsal.kelas.tingkat, rAsal.kelas.program_keahlian)) {
                dilewati++;
                tanpaKurikulum++;
                continue;
              }
              const waliAktif = rAsal.wali_kelas && rAsal.wali_kelas.is_active && !rAsal.wali_kelas.deleted_at
                ? rAsal.wali_kelas
                : null;
              if (rAsal.id_wali_kelas && !waliAktif) waliKosong++;

              if (!dryRun && idSemTujuan) {
                const baru = await tx.rombel.create({
                  data: {
                    id_kelas: rAsal.id_kelas,
                    id_semester: idSemTujuan,
                    id_wali_kelas: waliAktif?.id ?? null,
                    id_user_sekretaris: null, // AUD-06: akun sekretaris tidak disalin lintas TA
                    id_ruangan: rAsal.id_ruangan,
                    nama_rombel: rAsal.nama_rombel,
                    is_active: true,
                  },
                });
                kunciTujuan.set(k, baru.id);
                petaRombel.set(rAsal.id, baru.id);
                if (waliAktif) {
                  await this.beriRoleWali(tx, waliAktif.id_user, jenjang);
                }
              } else {
                petaRombel.set(rAsal.id, `sim-${rAsal.id}`);
              }
              tersalin++;
            }

            const catatanBagian: string[] = ['Sekretaris kelas dikosongkan otomatis'];
            if (tanpaKurikulum > 0) catatanBagian.push(`${tanpaKurikulum} rombel dilewati (kurikulum berlaku belum diatur)`);
            if (waliKosong > 0) catatanBagian.push(`${waliKosong} wali nonaktif dikosongkan`);
            ringkasan.push({
              entitas: 'rombel',
              label: LABEL_ENTITAS.rombel,
              tersalin,
              dilewati,
              catatan: catatanBagian.join('; '),
            });
          }
        }
      } else if (dipilih.has('rombel')) {
        ringkasan.push({
          entitas: 'rombel',
          label: LABEL_ENTITAS.rombel,
          tersalin: 0,
          dilewati: 0,
          catatan: 'Tahun ajaran asal belum memiliki semester',
        });
      }

      // 7. Pengampu Mapel
      if (dipilih.has('pengampu')) {
        if (!idSemAsal || (!idSemTujuan && !(dryRun && dipilih.has('semester')))) {
          ringkasan.push({
            entitas: 'pengampu',
            label: LABEL_ENTITAS.pengampu,
            tersalin: 0,
            dilewati: 0,
            catatan: 'Pilih atau salin semester terlebih dahulu',
          });
        } else {
          const pengampuAsal = await tx.pengampuMapel.findMany({
            where: {
              id_semester: idSemAsal,
              is_active: true,
              guru: { is_active: true, deleted_at: null },
              mata_pelajaran: { is_active: true },
            },
          });
          const pengampuTujuanAda = idSemTujuan
            ? await tx.pengampuMapel.findMany({
                where: { id_semester: idSemTujuan },
                select: { id_guru: true, id_mata_pelajaran: true, id_rombel: true },
              })
            : [];
          const kunciPengampu = new Set(
            pengampuTujuanAda.map((p) => `${p.id_guru}|${p.id_mata_pelajaran}|${p.id_rombel}`),
          );

          let tersalin = 0;
          let dilewati = 0;
          let tanpaRombel = 0;

          for (const p of pengampuAsal) {
            const idRombelTujuan = petaRombel.get(p.id_rombel);
            if (!idRombelTujuan) {
              dilewati++;
              tanpaRombel++;
              continue;
            }
            const k = `${p.id_guru}|${p.id_mata_pelajaran}|${idRombelTujuan}`;
            if (kunciPengampu.has(k)) {
              dilewati++;
              continue;
            }
            if (!dryRun && idSemTujuan) {
              await tx.pengampuMapel.create({
                data: {
                  id_guru: p.id_guru,
                  id_mata_pelajaran: p.id_mata_pelajaran,
                  id_rombel: idRombelTujuan,
                  id_semester: idSemTujuan,
                  is_active: true,
                },
              });
            }
            kunciPengampu.add(k);
            tersalin++;
          }
          ringkasan.push({
            entitas: 'pengampu',
            label: LABEL_ENTITAS.pengampu,
            tersalin,
            dilewati,
            catatan: tanpaRombel > 0 ? `${tanpaRombel} dilewati karena rombel tujuan belum ada` : undefined,
          });
        }
      }

      // 8. Jadwal Pelajaran (`sp_salin_jadwal_semester`)
      if (dipilih.has('jadwal')) {
        if (!idSemAsal || (!idSemTujuan && !(dryRun && dipilih.has('semester')))) {
          ringkasan.push({
            entitas: 'jadwal',
            label: LABEL_ENTITAS.jadwal,
            tersalin: 0,
            dilewati: 0,
            catatan: 'Pilih atau salin semester terlebih dahulu',
          });
        } else {
          const totalJadwalAsal = await tx.jadwalPelajaran.count({ where: { id_semester: idSemAsal } });
          if (dryRun) {
            const jadwalTujuanAda = idSemTujuan
              ? await tx.jadwalPelajaran.count({ where: { id_semester: idSemTujuan } })
              : 0;
            const estimasi = petaRombel.size === 0 ? 0 : Math.max(0, totalJadwalAsal - jadwalTujuanAda);
            ringkasan.push({
              entitas: 'jadwal',
              label: LABEL_ENTITAS.jadwal,
              tersalin: estimasi,
              dilewati: Math.max(0, totalJadwalAsal - estimasi),
              catatan: petaRombel.size === 0
                ? 'Membutuhkan rombel & pengampu di semester tujuan'
                : 'Estimasi berdasarkan slot & pengampu yang cocok',
            });
          } else if (idSemTujuan) {
            const [res] = await tx.$queryRaw<{ hasil: { rombel: number; jadwal: number } }[]>`
              SELECT sp_salin_jadwal_semester(${idSemAsal}::uuid, ${idSemTujuan}::uuid) AS hasil`;
            const tersalin = Number(res?.hasil?.jadwal ?? 0);
            ringkasan.push({
              entitas: 'jadwal',
              label: LABEL_ENTITAS.jadwal,
              tersalin,
              dilewati: Math.max(0, totalJadwalAsal - tersalin),
              catatan: res?.hasil ? `${res.hasil.rombel} rombel diproses` : undefined,
            });
          }
        }
      }

      // Urutkan ringkasan sesuai urutan kanonik.
      ringkasan.sort((a, b) => ENTITAS_IMPORT_TA_LIST.indexOf(a.entitas) - ENTITAS_IMPORT_TA_LIST.indexOf(b.entitas));
      const total_tersalin = ringkasan.reduce((s, r) => s + r.tersalin, 0);
      const total_dilewati = ringkasan.reduce((s, r) => s + r.dilewati, 0);

      return {
        dry_run: dryRun,
        id_tahun_ajaran_asal: dto.id_tahun_ajaran_asal,
        id_tahun_ajaran_tujuan: idTaTujuan,
        id_semester_asal: idSemAsal,
        id_semester_tujuan: idSemTujuan,
        ringkasan,
        total_tersalin,
        total_dilewati,
      };
    }, { timeout: 30_000 });

    return ok(hasil, dryRun ? 'Pratinjau import tahun ajaran siap' : 'Import tahun ajaran selesai');
  }

  /** Beri role `WALI_KELAS` di `schema_yayasan.user_roles` dalam transaksi jenjang yang sama (pola RombelService, CLAUDE.md §2.4). */
  private async beriRoleWali(tx: Tx, idUser: string, jenjang: Jenjang): Promise<void> {
    await tx.$executeRaw`
      INSERT INTO schema_yayasan.user_roles (id_user, id_role, id_unit_jenjang)
      SELECT ${idUser}::uuid, r.id, un.id
      FROM schema_yayasan.roles r JOIN schema_yayasan.unit_jenjang un ON un.kode_jenjang = ${jenjang}
      WHERE r.nama_role = 'WALI_KELAS'
      ON CONFLICT DO NOTHING`;
  }
}
