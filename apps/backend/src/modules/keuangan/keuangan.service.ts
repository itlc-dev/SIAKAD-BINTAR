import { Injectable, NotFoundException } from '@nestjs/common';
import type { SiswaKasir, StatusTagihan, TagihanBaris, TagihanSaya } from '@siakad/shared-types';
import { ok, paged } from '../../common/api-result';
import type { AuthUser } from '../../common/guards/access';
import { siswaMilikUser } from '../../common/siswa-milik';
import type { Prisma } from '../../generated/jenjang';
import { TenantPrisma } from '../../prisma/tenant-prisma.service';
import type { CariSiswaKasirQueryDto, DaftarTagihanQueryDto, TagihanSayaQueryDto } from './keuangan.dto';

const num = (v: unknown): number => Number(v ?? 0);
const tanggal = (d: Date): string => d.toISOString().slice(0, 10);
const ZONA_WIB_MS = 7 * 60 * 60 * 1000;

const PILIH_TAGIHAN = {
  id: true, id_siswa: true, id_semester: true, bulan: true, nominal_tagihan: true, nominal_diskon: true, total_tagihan: true,
  total_dibayar: true, sisa_tagihan: true, tgl_jatuh_tempo: true, status_tagihan: true,
  siswa: { select: { nama_lengkap: true, nis: true, nisn: true } },
  jenis_tagihan: { select: { nama: true } },
} satisfies Prisma.TagihanSppSelect;
type BarisTagihanDb = Prisma.TagihanSppGetPayload<{ select: typeof PILIH_TAGIHAN }>;

/** Tagihan dengan jatuh tempo lewat dan belum lunas dihitung "terlambat" terhadap hari ini (zona Asia/Jakarta di sisi klien tidak berpengaruh). */
export function keBarisTagihan(t: BarisTagihanDb, hariIni = new Date()): TagihanBaris {
  const status = t.status_tagihan as StatusTagihan;
  // "Hari ini" dihitung di WIB, bukan UTC: sebelum 07.00 WIB tanggal UTC masih hari sebelumnya (BUG-031).
  const hariIniWib = tanggal(new Date(hariIni.getTime() + ZONA_WIB_MS));
  return {
    id: t.id,
    id_siswa: t.id_siswa,
    nama_siswa: t.siswa.nama_lengkap,
    nis: t.siswa.nis,
    nisn: t.siswa.nisn,
    id_semester: t.id_semester,
    jenis_tagihan: t.jenis_tagihan.nama,
    bulan: t.bulan,
    nominal_tagihan: num(t.nominal_tagihan),
    nominal_diskon: num(t.nominal_diskon),
    total_tagihan: num(t.total_tagihan),
    total_dibayar: num(t.total_dibayar),
    sisa_tagihan: num(t.sisa_tagihan),
    tgl_jatuh_tempo: tanggal(t.tgl_jatuh_tempo),
    status_tagihan: status,
    terlambat: (status === 'BELUM_BAYAR' || status === 'SEBAGIAN') && tanggal(t.tgl_jatuh_tempo) < hariIniWib,
  };
}

/**
 * Modul `keuangan` bagian baca (F4-05 MVP, sprint Putaran 5): daftar tagihan untuk kasir/bendahara, tagihan milik siswa/orang tua,
 * dan pencarian siswa di layar pembayaran (GAP-04). Semua tulisan uang ada di `KasirService` lewat fungsi SQL definer.
 */
@Injectable()
export class KeuanganService {
  constructor(private readonly tenant: TenantPrisma) {}

  async daftarTagihan(q: DaftarTagihanQueryDto) {
    const page = q.page ?? 1;
    const limit = q.limit ?? 20;
    const kata = q.q?.trim();
    const where: Prisma.TagihanSppWhereInput = {
      ...(q.id_siswa && { id_siswa: q.id_siswa }),
      ...(q.id_semester && { id_semester: q.id_semester }),
      ...(q.status && { status_tagihan: q.status }),
      ...(kata && {
        OR: [
          { siswa: { nama_lengkap: { contains: kata, mode: 'insensitive' } } },
          { siswa: { nis: { startsWith: kata } } },
          { siswa: { nisn: { startsWith: kata } } },
          { jenis_tagihan: { nama: { contains: kata, mode: 'insensitive' } } },
        ],
      }),
    };
    const db = this.tenant.db;
    const [rows, total] = await Promise.all([
      db.tagihanSpp.findMany({
        where, select: PILIH_TAGIHAN, skip: (page - 1) * limit, take: limit,
        orderBy: [{ tgl_jatuh_tempo: 'asc' }, { id: 'asc' }],
      }),
      db.tagihanSpp.count({ where }),
    ]);
    return paged(rows.map((r) => keBarisTagihan(r)), page, limit, total);
  }

  async tagihanSaya(q: TagihanSayaQueryDto, user: AuthUser) {
    const db = this.tenant.db;
    const idSiswa = await siswaMilikUser(db, q.id_siswa, user, this.tenant.jenjang);
    const idSemester = q.id_semester ?? (await db.semester.findFirst({ where: { is_active: true }, select: { id: true } }))?.id;
    if (!idSemester) throw new NotFoundException('Belum ada semester aktif');
    const [siswa, rows, [tunggakan]] = await Promise.all([
      db.siswa.findUnique({ where: { id: idSiswa }, select: { nama_lengkap: true } }),
      db.tagihanSpp.findMany({
        where: { id_siswa: idSiswa, id_semester: idSemester, status_tagihan: { not: 'BATAL' } },
        select: PILIH_TAGIHAN, orderBy: [{ tgl_jatuh_tempo: 'asc' }, { id: 'asc' }],
      }),
      // Tunggakan lintas semester: SPP jatuh tempo sampai hari ini dan belum lunas (definisi §3.1 tanpa periode ujian).
      db.$queryRaw<{ total: unknown }[]>`
        SELECT COALESCE(SUM(t.sisa_tagihan), 0) AS total FROM tagihan_spp t
        JOIN jenis_tagihan j ON j.id = t.id_jenis_tagihan AND j.kategori = 'SPP'
        WHERE t.id_siswa = ${idSiswa}::uuid AND t.status_tagihan IN ('BELUM_BAYAR', 'SEBAGIAN') AND t.tgl_jatuh_tempo <= current_date`,
    ]);
    if (!siswa) throw new NotFoundException('Siswa tidak ditemukan');
    const data: TagihanSaya = {
      id_siswa: idSiswa,
      nama_siswa: siswa.nama_lengkap,
      total_tunggakan: num(tunggakan?.total),
      tagihan: rows.map((r) => keBarisTagihan(r)),
    };
    return ok(data);
  }

  /** GAP-04: kasir mencari siswa aktif (nama mengandung q, atau NIS/NISN berawalan q), maksimal 20, beserta tunggakannya. */
  async cariSiswa(q: CariSiswaKasirQueryDto) {
    const kata = q.q.trim();
    const rows = await this.tenant.db.$queryRaw<(Omit<SiswaKasir, 'total_tunggakan'> & { total_tunggakan: unknown })[]>`
      SELECT s.id, s.nama_lengkap, s.nis, s.nisn,
             (SELECT r.nama_rombel FROM penempatan_siswa ps JOIN rombel r ON r.id = ps.id_rombel
              JOIN semester sm ON sm.id = r.id_semester AND sm.is_active
              WHERE ps.id_siswa = s.id AND ps.status = 'AKTIF' LIMIT 1) AS nama_rombel,
             (SELECT COALESCE(SUM(t.sisa_tagihan), 0) FROM tagihan_spp t
              JOIN jenis_tagihan j ON j.id = t.id_jenis_tagihan AND j.kategori = 'SPP'
              WHERE t.id_siswa = s.id AND t.status_tagihan IN ('BELUM_BAYAR', 'SEBAGIAN') AND t.tgl_jatuh_tempo <= current_date)
               AS total_tunggakan
      FROM siswa s
      WHERE s.deleted_at IS NULL AND s.status_siswa = 'AKTIF'
        AND (s.nama_lengkap ILIKE ${`%${kata}%`} OR s.nis LIKE ${`${kata}%`} OR s.nisn LIKE ${`${kata}%`})
      ORDER BY s.nama_lengkap
      LIMIT 20`;
    return ok(rows.map((r): SiswaKasir => ({ ...r, total_tunggakan: num(r.total_tunggakan) })));
  }
}
