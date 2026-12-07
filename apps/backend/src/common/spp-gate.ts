import type { Prisma } from '../generated/jenjang';

/**
 * Menghitung total sisa tagihan kategori SPP yang belum lunas pada satu semester untuk seorang siswa.
 * Dipakai oleh RaporPdfService, DashboardService, dsb. agar gerbang pelunasan SPP seragam.
 */
export async function hitungSisaSppSemester(
  db: Pick<Prisma.TransactionClient, '$queryRaw'>,
  idSiswa: string,
  idSemester: string,
): Promise<number> {
  const [row] = await db.$queryRaw<{ sisa: unknown }[]>`
    SELECT COALESCE(sum(t.sisa_tagihan), 0) AS sisa
    FROM tagihan_spp t
    JOIN jenis_tagihan j ON j.id = t.id_jenis_tagihan AND j.kategori = 'SPP'
    WHERE t.id_siswa = ${idSiswa}::uuid
      AND t.id_semester = ${idSemester}::uuid
      AND t.status_tagihan IN ('BELUM_BAYAR', 'SEBAGIAN')`;
  return Number(row?.sisa ?? 0);
}
