import { BadRequestException, ForbiddenException, Injectable } from '@nestjs/common';
import type {
  DashboardGuru, DashboardGuruPengampu, DashboardGuruRombelWali, DashboardJadwalItem, DashboardJenjang, DashboardRingkas, DashboardSiswa,
} from '@siakad/shared-types';
import { ok } from '../../common/api-result';
import { MemoryCache } from '../../common/cache';
import { type AuthUser, hasRole } from '../../common/guards/access';
import { hitungSisaSppSemester } from '../../common/spp-gate';
import type { Prisma } from '../../generated/jenjang';
import { type Aktor, TenantPrisma } from '../../prisma/tenant-prisma.service';
import { keTanggal } from './tanggal';

/** Bentuk hasil `fn_dashboard_jenjang`: sama dengan `DashboardJenjang` kecuali `jenjang`, yang ditambahkan di sini. */
type HasilSql = Omit<DashboardJenjang, 'jenjang'>;
type Tx = Prisma.TransactionClient;

const keJam = (d: Date): string => d.toISOString().slice(11, 16);

/** Informasi tanggal WIB (UTC+7): tanggal YYYY-MM-DD, hari ISO 1=Senin..7=Minggu, dan awal/akhir bulan kalender. */
function infoWaktuWib(sekarang: number = Date.now()) {
  const wib = new Date(sekarang + 7 * 3_600_000);
  const tanggal = wib.toISOString().slice(0, 10);
  const tahun = Number(tanggal.slice(0, 4));
  const bulan = Number(tanggal.slice(5, 7));
  const hari = ((wib.getUTCDay() + 6) % 7) + 1;
  return {
    tanggal,
    tahun,
    bulan,
    hari,
    tglDate: new Date(`${tanggal}T00:00:00.000Z`),
    awalBulan: new Date(Date.UTC(tahun, bulan - 1, 1)),
    akhirBulan: new Date(Date.UTC(tahun, bulan, 0)),
  };
}

/** Konversi Decimal/string/number ke string nominal rupiah tanpa pembulatan float. */
function jumlahRupiahString(daftar: { toString(): string }[]): string {
  let sen = 0n;
  for (const val of daftar) {
    const s = val.toString().trim();
    if (!s) continue;
    const [bil = '0', pec = ''] = s.split('.');
    const desimal = `${pec}00`.slice(0, 2);
    sen += BigInt(bil) * 100n + (bil.startsWith('-') ? -BigInt(desimal) : BigInt(desimal));
  }
  const negatif = sen < 0n;
  const abs = negatif ? -sen : sen;
  const bulat = abs / 100n;
  const sisa = abs % 100n;
  const hasil = sisa === 0n ? bulat.toString() : `${bulat}.${sisa.toString().padStart(2, '0').replace(/0$/, '')}`;
  return negatif ? `-${hasil}` : hasil;
}

@Injectable()
export class DashboardService {
  private readonly cacheJenjang = new MemoryCache<DashboardJenjang>({ ttlMs: 15_000, maxEntries: 64 });

  constructor(private readonly tenant: TenantPrisma) {}

  /** Dispatcher sesuai role utama: SISWA/ORANG_TUA -> siswa, AJ/KS/SA -> jenjang, lainnya (GM/WLK/WK/BK) -> guru. */
  async ringkas(user: AuthUser, aktor: Aktor, idSiswa?: string) {
    const jenjang = this.tenant.jenjang;
    if (hasRole(user, ['SISWA', 'ORANG_TUA'], jenjang) && !hasRole(user, ['ADMIN_JENJANG', 'KEPALA_SEKOLAH', 'GURU', 'WALI_KELAS'], jenjang)) {
      const data = await this.bangunSiswa(user, aktor, idSiswa);
      return ok<DashboardRingkas>({ tipe: 'SISWA', data });
    }
    if (user.roles.some((r) => (r.role === 'SUPER_ADMIN' && r.jenjang === null) || ((r.role === 'ADMIN_JENJANG' || r.role === 'KEPALA_SEKOLAH') && (r.jenjang === null || r.jenjang === jenjang)))) {
      const data = await this.bangunJenjang(user, aktor);
      return ok<DashboardRingkas>({ tipe: 'JENJANG', data });
    }
    const data = await this.bangunGuru(user, aktor);
    return ok<DashboardRingkas>({ tipe: 'GURU', data });
  }

  /**
   * ADM-01. Admin Jenjang melihat ringkasan data master dan kehadiran; Kepala Sekolah (dan Super Admin) juga angka eksekutif
   * (rata-rata nilai, tunggakan, tren, rapor menunggu). Pembedaan itu diputuskan di sini dari role token, bukan dari parameter klien.
   */
  async jenjang(user: AuthUser, aktor: Aktor) {
    return ok(await this.bangunJenjang(user, aktor));
  }

  /** F5-20: Dasbor guru (jadwal mengajar hari ini, daftar pengampu + progres nilai, dan rombel perwalian). */
  async guru(user: AuthUser, aktor: Aktor) {
    return ok(await this.bangunGuru(user, aktor));
  }

  /** F5-20: Dasbor siswa/ortu (jadwal hari ini, presensi bulan ini, status rapor, tagihan, dan kartu ujian). */
  async siswa(user: AuthUser, aktor: Aktor, idSiswa?: string) {
    return ok(await this.bangunSiswa(user, aktor, idSiswa));
  }

  private async bangunJenjang(user: AuthUser, aktor: Aktor): Promise<DashboardJenjang> {
    const jenjang = this.tenant.jenjang;
    const eksekutif = hasRole(user, ['SUPER_ADMIN', 'KEPALA_SEKOLAH'], jenjang);
    const tglWib = new Date(Date.now() + 7 * 3_600_000).toISOString().slice(0, 10);
    const kunci = `${jenjang}|${tglWib}|${eksekutif ? '1' : '0'}`;
    return this.cacheJenjang.getOrLoad(kunci, async () => {
      const [baris] = await this.tenant.transaksi(aktor, (tx) =>
        tx.$queryRaw<{ hasil: HasilSql }[]>`SELECT fn_dashboard_jenjang(NULL::date, ${eksekutif}::boolean) AS hasil`);
      return { jenjang, ...baris!.hasil };
    });
  }

  private async bangunGuru(user: AuthUser, aktor: Aktor, sekarang: number = Date.now()): Promise<DashboardGuru> {
    const jenjang = this.tenant.jenjang;
    const waktu = infoWaktuWib(sekarang);

    return this.tenant.transaksi(aktor, async (tx) => {
      const [guru, semester] = await Promise.all([
        tx.guru.findFirst({ where: { id_user: user.sub, deleted_at: null }, select: { id: true, nama_lengkap: true } }),
        tx.semester.findFirst({
          where: { is_active: true },
          include: { tahun_ajaran: { select: { nama: true } } },
          orderBy: { tgl_mulai: 'desc' },
        }),
      ]);
      if (!guru) throw new ForbiddenException('Akun ini belum terhubung ke data guru di jenjang ini');

      if (!semester) {
        return {
          jenjang,
          tanggal: waktu.tanggal,
          hari: waktu.hari,
          tahun_ajaran: null,
          semester: null,
          id_guru: guru.id,
          nama_guru: guru.nama_lengkap,
          ringkasan: { total_pengampu: 0, total_rombel_diampu: 0, total_siswa_diampu: 0, jadwal_hari_ini: 0, total_rombel_wali: 0 },
          jadwal_hari_ini: [],
          pengampu: [],
          rombel_wali: [],
        };
      }

      const [pengampuRows, waliRows, jadwalRows] = await Promise.all([
        tx.pengampuMapel.findMany({
          where: { id_guru: guru.id, id_semester: semester.id, is_active: true },
          include: {
            rombel: { select: { id: true, nama_rombel: true, jumlah_siswa: true } },
            mata_pelajaran: { select: { kode_mapel: true, nama_mapel: true } },
          },
          orderBy: [{ rombel: { nama_rombel: 'asc' } }, { mata_pelajaran: { nama_mapel: 'asc' } }],
        }),
        tx.rombel.findMany({
          where: { id_wali_kelas: guru.id, id_semester: semester.id, is_active: true },
          select: { id: true, nama_rombel: true, jumlah_siswa: true },
          orderBy: { nama_rombel: 'asc' },
        }),
        waktu.hari <= 6
          ? tx.jadwalPelajaran.findMany({
              where: { id_guru: guru.id, id_semester: semester.id, slot_jam: { hari: waktu.hari } },
              include: {
                slot_jam: true,
                pengampu: { select: { mata_pelajaran: { select: { kode_mapel: true, nama_mapel: true } } } },
                guru: { select: { nama_lengkap: true } },
                rombel: { select: { nama_rombel: true } },
                ruangan: { select: { nama_ruangan: true } },
              },
              orderBy: { slot_jam: { jam_ke: 'asc' } },
            })
          : Promise.resolve([]),
      ]);

      const pengampuIds = pengampuRows.map((p) => p.id);
      const waliIds = waliRows.map((r) => r.id);

      const [sumatifRows, raporPengampuRows, absensiWaliRows, konflikRows, raporWaliRows] = await Promise.all([
        pengampuIds.length
          ? tx.penilaianSumatif.groupBy({
              by: ['id_pengampu'],
              where: { id_pengampu: { in: pengampuIds }, id_semester: semester.id },
              _count: { _all: true },
            })
          : Promise.resolve([]),
        pengampuIds.length
          ? tx.raporIntrakurikuler.groupBy({
              by: ['id_pengampu'],
              where: { id_pengampu: { in: pengampuIds }, id_semester: semester.id, nilai_akhir_angka: { not: null } },
              _count: { _all: true },
            })
          : Promise.resolve([]),
        waliIds.length
          ? tx.absensiHarian.groupBy({
              by: ['id_rombel'],
              where: { id_rombel: { in: waliIds }, tanggal: waktu.tglDate },
              _count: { _all: true },
            })
          : Promise.resolve([]),
        waliIds.length ? this.hitungKonflikRombel(tx, waliIds, waktu.tanggal) : Promise.resolve(new Map<string, number>()),
        waliIds.length
          ? tx.raporCatatan.groupBy({
              by: ['id_rombel', 'status_rapor'],
              where: { id_rombel: { in: waliIds }, id_semester: semester.id },
              _count: { _all: true },
            })
          : Promise.resolve([]),
      ]);

      const mapSumatif = new Map(sumatifRows.map((x) => [x.id_pengampu, x._count._all]));
      const mapRaporPm = new Map(raporPengampuRows.filter((x) => x.id_pengampu !== null).map((x) => [x.id_pengampu!, x._count._all]));
      const mapAbsensi = new Map(absensiWaliRows.map((x) => [x.id_rombel, x._count._all]));

      const pengampu: DashboardGuruPengampu[] = pengampuRows.map((p) => ({
        id_pengampu: p.id,
        id_rombel: p.rombel.id,
        nama_rombel: p.rombel.nama_rombel,
        nama_mapel: p.mata_pelajaran.nama_mapel,
        kode_mapel: p.mata_pelajaran.kode_mapel,
        jumlah_siswa: p.rombel.jumlah_siswa,
        nilai_sumatif_terisi: mapSumatif.get(p.id) ?? 0,
        rapor_selesai: mapRaporPm.get(p.id) ?? 0,
      }));

      const rombelWali: DashboardGuruRombelWali[] = waliRows.map((r) => {
        const statusCount = (s: string) =>
          raporWaliRows.find((row) => row.id_rombel === r.id && row.status_rapor === s)?._count._all ?? 0;
        return {
          id_rombel: r.id,
          nama_rombel: r.nama_rombel,
          jumlah_siswa: r.jumlah_siswa,
          absensi_hari_ini_tercatat: mapAbsensi.get(r.id) ?? 0,
          konflik_absensi_hari_ini: konflikRows.get(r.id) ?? 0,
          rapor_draft: statusCount('DRAFT'),
          rapor_diajukan: statusCount('DIAJUKAN'),
          rapor_disetujui: statusCount('DISETUJUI'),
        };
      });

      const jadwalHariIni: DashboardJadwalItem[] = jadwalRows.map((j) => ({
        id_jadwal: j.id,
        jam_ke: j.slot_jam.jam_ke,
        jam_mulai: keJam(j.slot_jam.jam_mulai),
        jam_selesai: keJam(j.slot_jam.jam_selesai),
        nama_mapel: j.pengampu.mata_pelajaran.nama_mapel,
        kode_mapel: j.pengampu.mata_pelajaran.kode_mapel,
        nama_rombel: j.rombel.nama_rombel,
        nama_guru: j.guru.nama_lengkap,
        nama_ruangan: j.ruangan?.nama_ruangan ?? null,
      }));

      const rombelUnik = new Map<string, number>();
      for (const p of pengampuRows) rombelUnik.set(p.rombel.id, p.rombel.jumlah_siswa);
      const totalSiswaDiampu = [...rombelUnik.values()].reduce((acc, n) => acc + n, 0);

      return {
        jenjang,
        tanggal: waktu.tanggal,
        hari: waktu.hari,
        tahun_ajaran: semester.tahun_ajaran.nama,
        semester: semester.nama,
        id_guru: guru.id,
        nama_guru: guru.nama_lengkap,
        ringkasan: {
          total_pengampu: pengampu.length,
          total_rombel_diampu: rombelUnik.size,
          total_siswa_diampu: totalSiswaDiampu,
          jadwal_hari_ini: jadwalHariIni.length,
          total_rombel_wali: rombelWali.length,
        },
        jadwal_hari_ini: jadwalHariIni,
        pengampu,
        rombel_wali: rombelWali,
      };
    });
  }

  private async hitungKonflikRombel(tx: Tx, rombelIds: string[], tanggal: string): Promise<Map<string, number>> {
    const rows = await tx.$queryRaw<{ id_rombel: string; jumlah: number }[]>`
      SELECT id_rombel, count(DISTINCT id_siswa)::int AS jumlah
      FROM v_konflik_absensi
      WHERE id_rombel = ANY(${rombelIds}::uuid[]) AND tanggal = ${tanggal}::date
      GROUP BY id_rombel`;
    return new Map(rows.map((r) => [r.id_rombel, Number(r.jumlah)]));
  }

  private async bangunSiswa(user: AuthUser, aktor: Aktor, idSiswa?: string, sekarang: number = Date.now()): Promise<DashboardSiswa> {
    const jenjang = this.tenant.jenjang;
    const waktu = infoWaktuWib(sekarang);

    return this.tenant.transaksi(aktor, async (tx) => {
      const targetId = await this.tentukanSiswaTarget(tx, user, jenjang, idSiswa);
      const [siswaRow, semester] = await Promise.all([
        tx.siswa.findFirst({
          where: { id: targetId, deleted_at: null },
          select: { id: true, nis: true, nisn: true, nama_lengkap: true },
        }),
        tx.semester.findFirst({
          where: { is_active: true },
          include: { tahun_ajaran: { select: { kode: true, nama: true } } },
          orderBy: { tgl_mulai: 'desc' },
        }),
      ]);
      if (!siswaRow) throw new ForbiddenException('Data siswa tidak ditemukan');

      const [penempatan, absensiRows, tagihanRows, periodeAktif] = await Promise.all([
        semester
          ? tx.penempatanSiswa.findFirst({
              where: { id_siswa: siswaRow.id, status: 'AKTIF', rombel: { id_semester: semester.id } },
              include: {
                rombel: {
                  select: {
                    id: true,
                    nama_rombel: true,
                    kelas: { select: { nama_kelas: true } },
                    wali_kelas: { select: { nama_lengkap: true } },
                  },
                },
              },
            })
          : Promise.resolve(null),
        tx.absensiHarian.groupBy({
          by: ['status_kehadiran'],
          where: { id_siswa: siswaRow.id, tanggal: { gte: waktu.awalBulan, lte: waktu.akhirBulan } },
          _count: { _all: true },
        }),
        tx.tagihanSpp.findMany({
          where: { id_siswa: siswaRow.id, status_tagihan: { in: ['BELUM_BAYAR', 'SEBAGIAN'] } },
          select: { sisa_tagihan: true, tgl_jatuh_tempo: true },
          orderBy: { tgl_jatuh_tempo: 'asc' },
        }),
        tx.periodeUjian.findFirst({
          where: { is_active: true },
          select: { id: true, jenis_ujian: true },
          orderBy: { tgl_mulai: 'desc' },
        }),
      ]);

      const [jadwalRows, catatanRapor, raporIntraRows, kartuRow] = await Promise.all([
        semester && penempatan && waktu.hari <= 6
          ? tx.jadwalPelajaran.findMany({
              where: { id_semester: semester.id, id_rombel: penempatan.rombel.id, slot_jam: { hari: waktu.hari } },
              include: {
                slot_jam: true,
                pengampu: { select: { mata_pelajaran: { select: { kode_mapel: true, nama_mapel: true } } } },
                guru: { select: { nama_lengkap: true } },
                rombel: { select: { nama_rombel: true } },
                ruangan: { select: { nama_ruangan: true } },
              },
              orderBy: { slot_jam: { jam_ke: 'asc' } },
            })
          : Promise.resolve([]),
        semester
          ? tx.raporCatatan.findFirst({
              where: { id_siswa: siswaRow.id, id_semester: semester.id },
              select: { status_rapor: true },
            })
          : Promise.resolve(null),
        semester
          ? tx.raporIntrakurikuler.findMany({
              where: { id_siswa: siswaRow.id, id_semester: semester.id, jenis_rapor: 'SAS' },
              select: { nilai_akhir_angka: true },
            })
          : Promise.resolve([]),
        periodeAktif
          ? tx.hakAksesKartuUjian.findFirst({
              where: { id_siswa: siswaRow.id, id_periode_ujian: periodeAktif.id },
              select: { status_akses: true, batas_waktu_sementara: true },
            })
          : Promise.resolve(null),
      ]);

      const countAbs = (st: string) => absensiRows.find((r) => r.status_kehadiran === st)?._count._all ?? 0;
      const hadir = countAbs('HADIR');
      const sakit = countAbs('SAKIT');
      const izin = countAbs('IZIN');
      const alpha = countAbs('ALPHA');
      const totalTercatat = hadir + sakit + izin + alpha;

      const sisaSpp = semester ? await hitungSisaSppSemester(tx, siswaRow.id, semester.id) : 0;
      const sppLunas = sisaSpp <= 0;

      const terisi = raporIntraRows.filter((r) => r.nilai_akhir_angka !== null).map((r) => Number(r.nilai_akhir_angka));
      const raporDisetujui = catatanRapor?.status_rapor === 'DISETUJUI';
      const rataNilai =
        raporDisetujui && sppLunas && terisi.length ? Math.round((terisi.reduce((a, b) => a + b, 0) / terisi.length) * 100) / 100 : null;

      return {
        jenjang,
        tanggal: waktu.tanggal,
        hari: waktu.hari,
        tahun_ajaran: semester?.tahun_ajaran.nama ?? null,
        semester: semester?.nama ?? null,
        siswa: {
          id: siswaRow.id,
          nis: siswaRow.nis,
          nisn: siswaRow.nisn,
          nama_lengkap: siswaRow.nama_lengkap,
          nama_rombel: penempatan?.rombel.nama_rombel ?? null,
          nama_kelas: penempatan?.rombel.kelas.nama_kelas ?? null,
          nama_wali_kelas: penempatan?.rombel.wali_kelas?.nama_lengkap ?? null,
        },
        jadwal_hari_ini: jadwalRows.map((j) => ({
          id_jadwal: j.id,
          jam_ke: j.slot_jam.jam_ke,
          jam_mulai: keJam(j.slot_jam.jam_mulai),
          jam_selesai: keJam(j.slot_jam.jam_selesai),
          nama_mapel: j.pengampu.mata_pelajaran.nama_mapel,
          kode_mapel: j.pengampu.mata_pelajaran.kode_mapel,
          nama_rombel: j.rombel.nama_rombel,
          nama_guru: j.guru.nama_lengkap,
          nama_ruangan: j.ruangan?.nama_ruangan ?? null,
        })),
        presensi_bulan_ini: {
          bulan: waktu.bulan,
          tahun: waktu.tahun,
          hadir,
          sakit,
          izin,
          alpha,
          total_tercatat: totalTercatat,
          persen_hadir: totalTercatat === 0 ? null : Math.round((1000 * hadir) / totalTercatat) / 10,
        },
        rapor_semester_ini: semester
          ? {
              id_semester: semester.id,
              nama_semester: semester.nama,
              kode_tahun_ajaran: semester.tahun_ajaran.kode,
              status_rapor: catatanRapor?.status_rapor ?? null,
              spp_lunas: sppLunas,
              total_mapel: raporIntraRows.length,
              mapel_ternilai: terisi.length,
              rata_rata_nilai: rataNilai,
            }
          : null,
        tagihan: {
          jumlah_belum_lunas: tagihanRows.length,
          total_tunggakan: jumlahRupiahString(tagihanRows.map((t) => t.sisa_tagihan)),
          jatuh_tempo_terdekat: tagihanRows[0] ? keTanggal(tagihanRows[0].tgl_jatuh_tempo) : null,
        },
        kartu_ujian: {
          ada_periode_aktif: Boolean(periodeAktif),
          jenis_ujian: periodeAktif?.jenis_ujian ?? null,
          status_akses: kartuRow?.status_akses ?? null,
          batas_waktu_sementara: kartuRow?.batas_waktu_sementara?.toISOString() ?? null,
        },
      };
    });
  }

  private async tentukanSiswaTarget(tx: Tx, user: AuthUser, jenjang: AuthUser['jenjang'][number], idSiswa?: string): Promise<string> {
    if (hasRole(user, ['SISWA'], jenjang)) {
      const s = await tx.siswa.findFirst({ where: { id_user: user.sub, deleted_at: null }, select: { id: true } });
      if (!s) throw new ForbiddenException('Akun ini belum terhubung ke data siswa di jenjang ini');
      return s.id;
    }
    if (hasRole(user, ['ORANG_TUA'], jenjang)) {
      if (!idSiswa) throw new BadRequestException('id_siswa wajib untuk orang tua');
      const anak = await tx.siswaOrtu.findFirst({
        where: { id_siswa: idSiswa, orang_tua: { id_user: user.sub }, siswa: { deleted_at: null } },
        select: { id: true },
      });
      if (!anak) throw new ForbiddenException('Siswa ini bukan anak Anda');
      return idSiswa;
    }
    throw new ForbiddenException('Role Anda tidak memiliki akses dasbor siswa');
  }
}
