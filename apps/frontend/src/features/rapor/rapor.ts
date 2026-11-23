import type { HasilAksiRapor, HitungRaporRombelHasil, RaporCatatanSiswa, StatusRapor } from '@siakad/shared-types';

/**
 * Logika murni layar rapor (ADM-20, ADM-22, SO-02; F5-05, F5-06). Dipisah dari komponen supaya bisa diuji Vitest tanpa DOM
 * (pelajaran Putaran 1: modul yang membaca `location` membuat Vitest crash).
 */
export const LABEL_STATUS: Record<StatusRapor, string> = { DRAFT: 'Draft', DIAJUKAN: 'Diajukan', DISETUJUI: 'Disetujui' };
export const WARNA_STATUS: Record<StatusRapor, string> = { DRAFT: 'secondary', DIAJUKAN: 'warning', DISETUJUI: 'success' };

/** Batas muat ulang otomatis status PDF setelah persetujuan (ADM-22): 5 menit, lalu pesan "cek kembali nanti". */
export const BATAS_POLLING_MS = 5 * 60 * 1000;
export const INTERVAL_POLLING_MS = 10_000;

export interface RingkasanStatus {
  DRAFT: number;
  DIAJUKAN: number;
  DISETUJUI: number;
}

export function ringkasStatus(baris: readonly Pick<RaporCatatanSiswa, 'status_rapor'>[]): RingkasanStatus {
  const r: RingkasanStatus = { DRAFT: 0, DIAJUKAN: 0, DISETUJUI: 0 };
  for (const b of baris) r[b.status_rapor] += 1;
  return r;
}

/** Semua mapel wajib punya nilai akhir. Tanpa mapel wajib sama sekali dianggap belum lengkap. */
export const nilaiLengkap = (b: Pick<RaporCatatanSiswa, 'mapel_total' | 'mapel_lengkap'>): boolean => b.mapel_total > 0 && b.mapel_lengkap >= b.mapel_total;
export const teksKelengkapan = (b: Pick<RaporCatatanSiswa, 'mapel_total' | 'mapel_lengkap'>): string => `${b.mapel_lengkap}/${b.mapel_total}`;

export const bisaDiajukan = (b: Pick<RaporCatatanSiswa, 'status_rapor' | 'is_locked'>): boolean => b.status_rapor === 'DRAFT' && !b.is_locked;
export const bisaDisetujui = (b: Pick<RaporCatatanSiswa, 'status_rapor'>): boolean => b.status_rapor === 'DIAJUKAN';
/** Catatan dan keputusan hanya bisa diubah saat DRAFT (diajukan: kembalikan dulu; disetujui: terkunci). */
export const bisaDiubah = bisaDiajukan;

/** Semester genap: keputusan NAIK/TINGGAL/LULUS wajib sebelum diajukan (sp_ajukan_rapor, KEP-21). */
export const kurangKeputusan = (b: Pick<RaporCatatanSiswa, 'status_rapor' | 'is_locked' | 'keputusan'>, semesterGenap: boolean): boolean =>
  semesterGenap && bisaDiajukan(b) && b.keputusan === null;

/**
 * Peringatan sebelum mengajukan (ADM-20): siswa yang nilainya belum lengkap atau keputusannya kosong akan ditolak database.
 * Pengguna tetap boleh melanjutkan; penolakan dilaporkan per siswa.
 */
export function peringatanAjukan(terpilih: readonly RaporCatatanSiswa[], semesterGenap: boolean): string | null {
  const belumLengkap = terpilih.filter((b) => !nilaiLengkap(b)).length;
  const tanpaKeputusan = terpilih.filter((b) => kurangKeputusan(b, semesterGenap)).length;
  const bagian: string[] = [];
  if (belumLengkap > 0) bagian.push(`${belumLengkap} siswa punya nilai akhir kosong`);
  if (tanpaKeputusan > 0) bagian.push(`${tanpaKeputusan} siswa belum punya keputusan (NAIK/TINGGAL/LULUS)`);
  return bagian.length > 0 ? `${bagian.join(' dan ')}; keduanya akan ditolak saat diajukan.` : null;
}

/** Hanya admin jenjang (dicek di halaman) yang bisa membuka rapor DISETUJUI untuk koreksi keputusan; database menolak bila data tujuan sudah ada. */
export const bisaDibukaPersetujuan = (b: Pick<RaporCatatanSiswa, 'status_rapor'>): boolean => b.status_rapor === 'DISETUJUI';

/**
 * Peringatan keputusan (tidak memblokir): NAIK atau LULUS dengan nilai SAS belum lengkap atau di bawah KKM. KKM hanya ada pada rapor K13,
 * jadi untuk Kurikulum Merdeka hanya kelengkapan nilai yang diperiksa. TINGGAL tidak diperingatkan.
 */
export function peringatanKeputusan(
  b: Pick<RaporCatatanSiswa, 'mapel_total' | 'mapel_lengkap' | 'mapel_di_bawah_kkm'>,
  keputusan: RaporCatatanSiswa['keputusan'] | '',
): string | null {
  if (keputusan !== 'NAIK' && keputusan !== 'LULUS') return null;
  const bagian: string[] = [];
  if (!nilaiLengkap(b)) bagian.push(`${b.mapel_total - b.mapel_lengkap} mapel belum punya nilai akhir`);
  if (b.mapel_di_bawah_kkm > 0) bagian.push(`${b.mapel_di_bawah_kkm} mapel di bawah KKM`);
  return bagian.length > 0 ? `Perhatian: ${bagian.join(' dan ')}.` : null;
}

/** Peringatan sebelum mengajukan massal: siswa NAIK/LULUS yang punya nilai di bawah KKM. Tidak memblokir. */
export function peringatanKkmAjukan(terpilih: readonly RaporCatatanSiswa[]): string | null {
  const n = terpilih.filter((b) => b.mapel_di_bawah_kkm > 0 && (b.keputusan === 'NAIK' || b.keputusan === 'LULUS')).length;
  return n > 0 ? `${n} siswa berkeputusan NAIK/LULUS punya nilai di bawah KKM.` : null;
}

export interface TampilanPdf {
  teks: string;
  warna: string;
  bisaUnduh: boolean;
}

/** BELUM = kosong; DIPROSES = "Sedang diproses" (GAP-19); SIAP = tombol Unduh. */
export function tampilanPdf(b: Pick<RaporCatatanSiswa, 'pdf'>): TampilanPdf {
  if (b.pdf === 'SIAP') return { teks: 'Unduh', warna: 'success', bisaUnduh: true };
  if (b.pdf === 'DIPROSES') return { teks: 'Sedang diproses', warna: 'info', bisaUnduh: false };
  return { teks: '', warna: 'secondary', bisaUnduh: false };
}

/** Muat ulang otomatis selama masih ada rapor disetujui yang PDF-nya belum siap, paling lama `BATAS_POLLING_MS` sejak `mulai`. */
export function perluMemuatUlang(baris: readonly Pick<RaporCatatanSiswa, 'pdf'>[], mulai: number | null, sekarang: number): boolean {
  if (mulai === null || sekarang - mulai > BATAS_POLLING_MS) return false;
  return baris.some((b) => b.pdf === 'DIPROSES');
}

export function pdfBelumSiapSetelahBatas(baris: readonly Pick<RaporCatatanSiswa, 'pdf'>[], mulai: number | null, sekarang: number): boolean {
  return mulai !== null && sekarang - mulai > BATAS_POLLING_MS && baris.some((b) => b.pdf === 'DIPROSES');
}

export interface PesanAksi {
  warna: 'success' | 'warning' | 'danger';
  teks: string;
  /** Satu baris per siswa yang gagal: "Nama: alasan". */
  rincian: string[];
}

/** Ringkasan hasil aksi massal. `nama` memetakan id siswa ke nama; id tak dikenal ditulis apa adanya. */
export function pesanHasilAksi(h: HasilAksiRapor, kata: string, nama: (id: string) => string | undefined): PesanAksi {
  const rincian = h.hasil.filter((x) => !x.berhasil).map((x) => `${nama(x.id_siswa) ?? x.id_siswa}: ${x.pesan ?? 'ditolak'}`);
  if (h.gagal === 0) return { warna: 'success', teks: `${h.berhasil} rapor ${kata}.`, rincian };
  if (h.berhasil === 0) return { warna: 'danger', teks: `Tidak ada rapor yang ${kata}: ${h.gagal} ditolak.`, rincian };
  return { warna: 'warning', teks: `${h.berhasil} rapor ${kata}, ${h.gagal} ditolak.`, rincian };
}

/** Ringkasan "Hitung semua" (ADM-20). */
export function ringkasHitungRombel(h: HitungRaporRombelHasil): string {
  const dasar = `${h.mapel_diproses} dari ${h.mapel_total} mapel dihitung: ${h.rapor_dihitung} rapor lengkap, ${h.belum_lengkap} belum lengkap`;
  const kunci = h.terkunci > 0 ? `, ${h.terkunci} dilewati karena terkunci` : '';
  const gagal = h.gagal.length > 0 ? `. ${h.gagal.length} mapel gagal: ${[...new Set(h.gagal.map((g) => g.pesan))].join('; ')}` : '';
  return `${dasar}${kunci}${gagal}.`;
}

/** Label SO-02 menurut status dan PDF. */
export function labelRaporSiswa(status: StatusRapor, pdf: 'BELUM' | 'DIPROSES' | 'SIAP'): { teks: string; warna: string } {
  if (status !== 'DISETUJUI') return { teks: 'Rapor belum tersedia.', warna: 'secondary' };
  if (pdf === 'SIAP') return { teks: 'Rapor tersedia', warna: 'success' };
  return { teks: 'Rapor sedang disiapkan. Coba lagi beberapa menit lagi.', warna: 'info' };
}
