import { ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import type {
  CetakKartuMassalGagal, CetakKartuMassalHasil, DesainKartu, JadwalUjianKartu, KartuUjian, PeriodeUjianRingkas, StatusAksesKartu, StatusKartu,
} from '@siakad/shared-types';
import { ok } from '../../common/api-result';
import { MemoryCache } from '../../common/cache';
import type { AuthUser } from '../../common/guards/access';
import { siswaMilikUser } from '../../common/siswa-milik';
import type { Prisma } from '../../generated/jenjang';
import { type Aktor, TenantPrisma } from '../../prisma/tenant-prisma.service';
import type { CetakKartuMassalDto, KartuQueryDto } from './ujian.dto';

type Db = Prisma.TransactionClient;
const tanggal = (d: Date): string => d.toISOString().slice(0, 10);
const jam = (d: Date): string => d.toISOString().slice(11, 16);
export const rupiah = (n: number): string => `Rp ${n.toLocaleString('id-ID')}`;

/** Peran staf yang boleh melihat status kartu siswa mana pun di jenjangnya (kontrak §1.2). */
const STAF_STATUS = ['KASIR', 'BENDAHARA', 'ADMIN_JENJANG'] as const;
/** Peran staf yang boleh mencetak kartu (ADM-38: TU; admin jenjang ikut untuk layar admin). */
const STAF_CETAK = ['STAF_TU', 'ADMIN_JENJANG'] as const;

interface HakAksesDb {
  kali_pengajuan_override: number;
  status_akses: string;
  jenis_desain_kartu: string;
  batas_waktu_sementara: Date | null;
}

/**
 * Modul `ujian` bagian kartu (F4-07 MVP, sprint Putaran 5). Status kartu tidak pernah dibaca dari baris tersimpan: selalu dievaluasi
 * ulang lewat `fn_evaluasi_kartu` (SECURITY DEFINER, 10_kasir_kartu.sql), karena tunggakan dan batas dispensasi bisa berubah tanpa
 * ada yang menulis ulang barisnya (API_AND_DB_LOGIC.md §3.1).
 */
@Injectable()
export class UjianService {
  private readonly cacheMaksHari = new MemoryCache<number | null>({ ttlMs: 60_000, maxEntries: 16 });

  constructor(private readonly tenant: TenantPrisma) {}

  async status(q: KartuQueryDto, user: AuthUser, aktor: Aktor) {
    const idSiswa = await siswaMilikUser(this.tenant.db, q.id_siswa, user, this.tenant.jenjang, STAF_STATUS);
    const [maksHari, data] = await Promise.all([
      this.maksHariDispensasi(),
      this.tenant.transaksi(aktor, async (tx) => {
        const periode = await this.periode(tx, q.id_periode_ujian);
        const kartu = await this.evaluasi(tx, idSiswa, periode.id);
        const tunggakan = await this.tunggakan(tx, idSiswa, periode.id);
        return { periode, kartu, tunggakan };
      }),
    ]);
    const hasil: StatusKartu = {
      id_siswa: idSiswa,
      periode: data.periode,
      status_akses: data.kartu.status_akses as StatusAksesKartu,
      jenis_desain_kartu: data.kartu.jenis_desain_kartu as DesainKartu,
      batas_waktu_sementara: data.kartu.batas_waktu_sementara?.toISOString() ?? null,
      tunggakan: data.tunggakan,
      kali_pengajuan_override: data.kartu.kali_pengajuan_override,
      maks_hari_dispensasi: maksHari,
    };
    return ok(hasil);
  }

  /** Urutan kontrak: desain NONE = 403 lebih dulu (tunggakan), lalu penempatan belum DIUMUMKAN = 409. */
  async cetak(q: KartuQueryDto, user: AuthUser, aktor: Aktor) {
    const idSiswa = await siswaMilikUser(this.tenant.db, q.id_siswa, user, this.tenant.jenjang, STAF_CETAK);
    const data = await this.tenant.transaksi(aktor, async (tx) => {
      const periode = await this.periode(tx, q.id_periode_ujian);
      const kartu = await this.evaluasi(tx, idSiswa, periode.id);
      if (kartu.jenis_desain_kartu === 'NONE') {
        throw new ForbiddenException(await this.alasanBlokir(tx, idSiswa, periode.id));
      }
      if (periode.status_penempatan !== 'DIUMUMKAN') {
        throw new ConflictException('Nomor peserta dan ruang ujian belum diumumkan');
      }
      return this.rakitKartuSiswa(tx, periode, idSiswa, kartu, new Map());
    });
    return ok(data);
  }

  /**
   * `POST /ujian/kartu/cetak-massal` (TU, AJ; PRM-05): evaluasi kartu tiap siswa di keranjang dalam satu permintaan.
   * Penempatan periode yang belum DIUMUMKAN tetap ditolak 409; siswa yang terblokir tunggakan, dispensasi habis, atau belum
   * punya nomor peserta dilaporkan per siswa di `gagal[]` tanpa menggagalkan siswa lain.
   */
  async cetakMassal(dto: CetakKartuMassalDto, aktor: Aktor) {
    const unik = [...new Set(dto.id_siswa)];
    const data = await this.tenant.transaksi(aktor, async (tx) => {
      const periode = await this.periode(tx, dto.id_periode_ujian);
      if (periode.status_penempatan !== 'DIUMUMKAN') {
        throw new ConflictException('Nomor peserta dan ruang ujian belum diumumkan');
      }
      const berhasil: KartuUjian[] = [];
      const gagal: CetakKartuMassalGagal[] = [];
      if (!unik.length) return { periode, berhasil, gagal } satisfies CetakKartuMassalHasil;

      const siswaRows = await tx.siswa.findMany({ where: { id: { in: unik } }, select: { id: true, nama_lengkap: true, nis: true, nisn: true } });
      const siswaMap = new Map(siswaRows.map((s) => [s.id, s]));
      const urutIds = unik.filter((id) => siswaMap.has(id)).sort();

      type KartuBatch = HakAksesDb & { id_siswa: string };
      type PesertaBatch = { id_siswa: string; no_peserta: string; no_kursi: number | null; kode_ruangan: string | null; nama_ruangan: string | null; lantai: string | null };
      type KelompokBatch = { id_siswa: string; nama_rombel: string; tingkat: string; program_keahlian: string | null };
      const kartuRows = urutIds.length
        ? await tx.$queryRaw<KartuBatch[]>`
            SELECT u.id_siswa, k.status_akses, k.jenis_desain_kartu, k.batas_waktu_sementara, k.kali_pengajuan_override
            FROM unnest(${urutIds}::uuid[]) AS u(id_siswa)
            CROSS JOIN LATERAL fn_evaluasi_kartu(u.id_siswa, ${periode.id}::uuid) k`
        : [];
      const kartuMap = new Map(kartuRows.map((k) => [k.id_siswa, k]));

      const blokirIds = urutIds.filter((id) => kartuMap.get(id)?.jenis_desain_kartu === 'NONE');
      const lolosIds = urutIds.filter((id) => {
        const k = kartuMap.get(id);
        return k && k.jenis_desain_kartu !== 'NONE';
      });

      const tunggakanRows = blokirIds.length
        ? await tx.$queryRaw<{ id_siswa: string; tunggakan: unknown }[]>`
            SELECT u.id_siswa, fn_tunggakan_spp(u.id_siswa, ${periode.id}::uuid) AS tunggakan
            FROM unnest(${blokirIds}::uuid[]) AS u(id_siswa)`
        : [];
      const tunggakanMap = new Map(tunggakanRows.map((t) => [t.id_siswa, Number(t.tunggakan ?? 0)]));

      const pesertaRows = lolosIds.length
        ? await tx.$queryRaw<PesertaBatch[]>`
            SELECT pu.id_siswa, pu.no_peserta, pu.no_kursi, r.kode_ruangan, r.nama_ruangan, r.lantai
            FROM peserta_ujian pu
            LEFT JOIN ruang_ujian ru ON ru.id = pu.id_ruang_ujian
            LEFT JOIN ruangan r ON r.id = ru.id_ruangan
            WHERE pu.id_periode_ujian = ${periode.id}::uuid AND pu.id_siswa = ANY(${lolosIds}::uuid[])`
        : [];
      const pesertaMap = new Map(pesertaRows.map((p) => [p.id_siswa, p]));

      const siapIds = lolosIds.filter((id) => pesertaMap.has(id));
      const kelompokRows = siapIds.length
        ? await tx.$queryRaw<KelompokBatch[]>`
            SELECT DISTINCT ON (ps.id_siswa) ps.id_siswa, r.nama_rombel, k.tingkat, k.program_keahlian
            FROM penempatan_siswa ps
            JOIN rombel r ON r.id = ps.id_rombel
            JOIN kelas k ON k.id = r.id_kelas
            JOIN periode_ujian p ON p.id = ${periode.id}::uuid AND p.id_semester = r.id_semester
            WHERE ps.id_siswa = ANY(${siapIds}::uuid[])
            ORDER BY ps.id_siswa, (ps.status = 'AKTIF') DESC, ps.created_at DESC`
        : [];
      const kelompokMap = new Map(kelompokRows.map((k) => [k.id_siswa, k]));

      const cacheJadwal = new Map<string, JadwalUjianKartu[]>();
      if (kelompokRows.length) {
        const semuaJadwal = await tx.$queryRaw<{
          tingkat: string; program_keahlian: string | null; tanggal: Date; no_sesi: number; jam_mulai: Date; jam_selesai: Date; mata_pelajaran: string;
        }[]>`
          SELECT j.tingkat, j.program_keahlian, j.tanggal, su.no_sesi, su.jam_mulai, su.jam_selesai, mp.nama_mapel AS mata_pelajaran
          FROM jadwal_ujian j
          JOIN sesi_ujian su ON su.id = j.id_sesi_ujian
          JOIN mata_pelajaran mp ON mp.id = j.id_mata_pelajaran
          WHERE j.id_periode_ujian = ${periode.id}::uuid
          ORDER BY j.tanggal, su.no_sesi`;
        for (const j of semuaJadwal) {
          const k = `${j.tingkat}|${j.program_keahlian ?? ''}`;
          const arr = cacheJadwal.get(k) ?? [];
          arr.push({
            tanggal: tanggal(j.tanggal), no_sesi: j.no_sesi, jam_mulai: jam(j.jam_mulai), jam_selesai: jam(j.jam_selesai),
            mata_pelajaran: j.mata_pelajaran,
          });
          cacheJadwal.set(k, arr);
        }
      }

      for (const idSiswa of unik) {
        const siswa = siswaMap.get(idSiswa);
        if (!siswa) {
          gagal.push({ id_siswa: idSiswa, nama_lengkap: idSiswa, nis: null, alasan: 'Siswa tidak ditemukan', status: 404 });
          continue;
        }
        const kartu = kartuMap.get(idSiswa)!;
        if (kartu.jenis_desain_kartu === 'NONE') {
          const tunggak = tunggakanMap.get(idSiswa) ?? 0;
          const alasan = tunggak > 0
            ? `Kartu ujian belum bisa dicetak: masih ada tunggakan SPP ${rupiah(tunggak)}. Selesaikan di kasir`
            : 'Kartu ujian belum bisa dicetak: dispensasi sudah berakhir';
          gagal.push({ id_siswa: siswa.id, nama_lengkap: siswa.nama_lengkap, nis: siswa.nis, alasan, status: 403 });
          continue;
        }
        const peserta = pesertaMap.get(idSiswa);
        if (!peserta) {
          gagal.push({ id_siswa: siswa.id, nama_lengkap: siswa.nama_lengkap, nis: siswa.nis, alasan: 'Siswa belum punya nomor peserta pada periode ini', status: 409 });
          continue;
        }
        const kelompok = kelompokMap.get(idSiswa);
        const jadwal = kelompok ? (cacheJadwal.get(`${kelompok.tingkat}|${kelompok.program_keahlian ?? ''}`) ?? []) : [];
        berhasil.push({
          kartu: {
            status_akses: kartu.status_akses as StatusAksesKartu,
            jenis_desain_kartu: kartu.jenis_desain_kartu as Exclude<DesainKartu, 'NONE'>,
            batas_waktu_sementara: kartu.batas_waktu_sementara?.toISOString() ?? null,
          },
          periode,
          siswa: { ...siswa, nama_rombel: kelompok?.nama_rombel ?? null },
          peserta: {
            no_peserta: peserta.no_peserta,
            ruang: peserta.kode_ruangan
              ? { kode_ruangan: peserta.kode_ruangan, nama_ruangan: peserta.nama_ruangan ?? peserta.kode_ruangan, lantai: peserta.lantai }
              : null,
            no_kursi: peserta.no_kursi,
          },
          jadwal,
        });
      }
      const hasil: CetakKartuMassalHasil = { periode, berhasil, gagal };
      return hasil;
    });
    return ok(data, `${data.berhasil.length} kartu siap dicetak${data.gagal.length > 0 ? `, ${data.gagal.length} terblokir/dilewati` : ''}`);
  }

  private async alasanBlokir(tx: Db, idSiswa: string, idPeriode: string): Promise<string> {
    const tunggakan = await this.tunggakan(tx, idSiswa, idPeriode);
    return tunggakan > 0
      ? `Kartu ujian belum bisa dicetak: masih ada tunggakan SPP ${rupiah(tunggakan)}. Selesaikan di kasir`
      : 'Kartu ujian belum bisa dicetak: dispensasi sudah berakhir';
  }

  private async rakitKartuSiswa(
    tx: Db,
    periode: PeriodeUjianRingkas,
    idSiswa: string,
    kartu: HakAksesDb,
    cacheJadwal: Map<string, JadwalUjianKartu[]>,
    siswaPrefetch?: { id: string; nama_lengkap: string; nis: string | null; nisn: string | null },
  ): Promise<KartuUjian> {
    const siswa = siswaPrefetch ?? await tx.siswa.findUnique({ where: { id: idSiswa }, select: { id: true, nama_lengkap: true, nis: true, nisn: true } });
    if (!siswa) throw new NotFoundException('Siswa tidak ditemukan');
    const [peserta] = await tx.$queryRaw<{
      no_peserta: string; no_kursi: number | null; kode_ruangan: string | null; nama_ruangan: string | null; lantai: string | null;
    }[]>`
      SELECT pu.no_peserta, pu.no_kursi, r.kode_ruangan, r.nama_ruangan, r.lantai
      FROM peserta_ujian pu
      LEFT JOIN ruang_ujian ru ON ru.id = pu.id_ruang_ujian
      LEFT JOIN ruangan r ON r.id = ru.id_ruangan
      WHERE pu.id_periode_ujian = ${periode.id}::uuid AND pu.id_siswa = ${idSiswa}::uuid`;
    if (!peserta) throw new ConflictException('Siswa belum punya nomor peserta pada periode ini');
    // Kelompok ujian = tingkat (dan peminatan di unit SMK) kelas rombel siswa di semester periode itu.
    const [kelompok] = await tx.$queryRaw<{ nama_rombel: string; tingkat: string; program_keahlian: string | null }[]>`
      SELECT r.nama_rombel, k.tingkat, k.program_keahlian
      FROM penempatan_siswa ps JOIN rombel r ON r.id = ps.id_rombel JOIN kelas k ON k.id = r.id_kelas
      JOIN periode_ujian p ON p.id = ${periode.id}::uuid AND p.id_semester = r.id_semester
      WHERE ps.id_siswa = ${idSiswa}::uuid
      ORDER BY (ps.status = 'AKTIF') DESC, ps.created_at DESC LIMIT 1`;
    let jadwal: JadwalUjianKartu[] = [];
    if (kelompok) {
      const kunci = `${kelompok.tingkat}|${kelompok.program_keahlian ?? ''}`;
      const dariCache = cacheJadwal.get(kunci);
      if (dariCache) {
        jadwal = dariCache;
      } else {
        const rows = await tx.$queryRaw<{ tanggal: Date; no_sesi: number; jam_mulai: Date; jam_selesai: Date; mata_pelajaran: string }[]>`
          SELECT j.tanggal, su.no_sesi, su.jam_mulai, su.jam_selesai, mp.nama_mapel AS mata_pelajaran
          FROM jadwal_ujian j JOIN sesi_ujian su ON su.id = j.id_sesi_ujian JOIN mata_pelajaran mp ON mp.id = j.id_mata_pelajaran
          WHERE j.id_periode_ujian = ${periode.id}::uuid AND j.tingkat = ${kelompok.tingkat}
            AND COALESCE(j.program_keahlian, '') = COALESCE(${kelompok.program_keahlian}::varchar, '')
          ORDER BY j.tanggal, su.no_sesi`;
        jadwal = rows.map((j): JadwalUjianKartu => ({
          tanggal: tanggal(j.tanggal), no_sesi: j.no_sesi, jam_mulai: jam(j.jam_mulai), jam_selesai: jam(j.jam_selesai),
          mata_pelajaran: j.mata_pelajaran,
        }));
        cacheJadwal.set(kunci, jadwal);
      }
    }
    return {
      kartu: {
        status_akses: kartu.status_akses as StatusAksesKartu,
        jenis_desain_kartu: kartu.jenis_desain_kartu as Exclude<DesainKartu, 'NONE'>,
        batas_waktu_sementara: kartu.batas_waktu_sementara?.toISOString() ?? null,
      },
      periode,
      siswa: { ...siswa, nama_rombel: kelompok?.nama_rombel ?? null },
      peserta: {
        no_peserta: peserta.no_peserta,
        ruang: peserta.kode_ruangan
          ? { kode_ruangan: peserta.kode_ruangan, nama_ruangan: peserta.nama_ruangan ?? peserta.kode_ruangan, lantai: peserta.lantai }
          : null,
        no_kursi: peserta.no_kursi,
      },
      jadwal,
    };
  }

  private async periode(db: Db, id: string | undefined): Promise<PeriodeUjianRingkas> {
    const p = await db.periodeUjian.findFirst({
      where: id ? { id } : { is_active: true },
      orderBy: { tgl_mulai: 'desc' },
      select: { id: true, jenis_ujian: true, tgl_mulai: true, tgl_selesai: true, status_penempatan: true, semester: { select: { tahun_ajaran: { select: { kode: true } } } } },
    });
    if (!p) throw new NotFoundException(id ? 'Periode ujian tidak ditemukan' : 'Belum ada periode ujian aktif');
    const { semester, ...sisa } = p;
    return { ...sisa, tahun_ajaran: semester.tahun_ajaran.kode, tgl_mulai: tanggal(p.tgl_mulai), tgl_selesai: tanggal(p.tgl_selesai) };
  }

  private async evaluasi(db: Db, idSiswa: string, idPeriode: string): Promise<HakAksesDb> {
    const [k] = await db.$queryRaw<HakAksesDb[]>`
      SELECT status_akses, jenis_desain_kartu, batas_waktu_sementara, kali_pengajuan_override FROM fn_evaluasi_kartu(${idSiswa}::uuid, ${idPeriode}::uuid)`;
    return k!;
  }

  /** `unit_jenjang.atribut_spesifik.maks_hari_dispensasi` jenjang aktif (GAP-04: kasir perlu tahu batasnya); null bila belum dikonfigurasi. */
  private maksHariDispensasi(): Promise<number | null> {
    return this.cacheMaksHari.getOrLoad(this.tenant.jenjang, async () => {
      const u = await this.tenant.yayasan.unitJenjang.findUnique({ where: { kode_jenjang: this.tenant.jenjang }, select: { atribut_spesifik: true } });
      const n = Number((u?.atribut_spesifik as { maks_hari_dispensasi?: unknown } | null)?.maks_hari_dispensasi);
      return Number.isInteger(n) && n > 0 ? n : null;
    });
  }

  private async tunggakan(db: Db, idSiswa: string, idPeriode: string): Promise<number> {
    const [t] = await db.$queryRaw<{ tunggakan: unknown }[]>`SELECT fn_tunggakan_spp(${idSiswa}::uuid, ${idPeriode}::uuid) AS tunggakan`;
    return Number(t?.tunggakan ?? 0);
  }
}
