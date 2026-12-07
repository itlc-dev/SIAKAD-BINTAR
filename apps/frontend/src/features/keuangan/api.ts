import type {
  BayarHasil, BayarRequest, BukaShiftRequest, GenerateTagihanHasil, GenerateTagihanRequest, JenisTagihan, KwitansiPembayaran,
  LaporanHarianResponse, LaporanRingkasanKeuanganResponse, PratinjauGenerateTagihan, Rombel, Semester, ShiftAktif, ShiftKasir, SiswaKasir,
  StatusTagihan, TagihanBaris, TagihanSaya, TutupShiftRequest,
} from '@siakad/shared-types';
import { ambil, kirim } from '../../lib/api-client';
import { ambilSemua } from '../master/semua';
import { opsiIdempotency } from '../../lib/idempotency';

/** Endpoint modul `keuangan` (route `/keuangan` dan `/kasir`, sprint Putaran 5). X-Jenjang dipasang interceptor dari subdomain. */
export const shiftAktif = () => ambil<ShiftAktif | null>('/kasir/shift/aktif');
export const bukaShift = (body: BukaShiftRequest) => kirim<ShiftKasir>('/kasir/shift/buka', body);
export const tutupShift = (id: string, body: TutupShiftRequest) => kirim<ShiftKasir>(`/kasir/shift/${id}/tutup`, body);
export const cariSiswaKasir = (q: string) => ambil<SiswaKasir[]>('/kasir/siswa', { params: { q } });

export const daftarTagihan = (p: { id_siswa?: string; status?: StatusTagihan; q?: string; page?: number; limit?: number }) =>
  ambil<TagihanBaris[]>('/keuangan/tagihan', { params: p });
export const tagihanSaya = (id_semester?: string, id_siswa?: string) =>
  ambil<TagihanSaya>('/keuangan/tagihan/saya', {
    params: {
      ...(id_semester ? { id_semester } : {}),
      ...(id_siswa ? { id_siswa } : {}),
    },
  });

/** `key` dibuat sekali per percobaan bayar (`buatPenyimpanKey`): kirim ulang setelah timeout memakai key yang sama. */
export const bayarTagihan = (body: BayarRequest, key: string) => kirim<BayarHasil>('/kasir/pembayaran', body, opsiIdempotency(key));
/** Data kwitansi pembayaran untuk cetak 1 halaman dan cetak ulang (BUG-073). */
export const ambilKwitansi = (id: string) => ambil<KwitansiPembayaran>(`/kasir/pembayaran/${id}/kwitansi`);

// ── Jenis tagihan dan generate tagihan massal (F4-02, KSR-04, KSR-05) ──
export const daftarJenisAktif = () => ambil<JenisTagihan[]>('/keuangan/jenis-tagihan', { params: { aktif: true, limit: 100 } });
export const pratinjauGenerate = (p: GenerateTagihanRequest) => ambil<PratinjauGenerateTagihan>('/keuangan/tagihan/generate/pratinjau', { params: p });
export const generateTagihan = (body: GenerateTagihanRequest) => kirim<GenerateTagihanHasil>('/keuangan/tagihan/generate', body);
/** Pemilih di KSR-05. Bendahara boleh membaca keduanya (GET /semester semua staf; GET /rombel GAP-04). */
export const daftarSemesterKeuangan = () => ambilSemua<Semester>('/semester');
export const daftarRombelSemester = (idSemester: string) => ambilSemua<Rombel>('/rombel', { id_semester: idSemester });


// ── Laporan Keuangan Unit (KSR-07A): BND, KS, AJ. Angka uang berupa string desimal dari server. ──
export const laporanHarian = (tanggal?: string) =>
  ambil<LaporanHarianResponse>('/keuangan/laporan/harian', { params: tanggal ? { tanggal } : {} });
export const laporanRingkasan = (dari?: string, sampai?: string) =>
  ambil<LaporanRingkasanKeuanganResponse>('/keuangan/laporan/ringkasan', { params: { ...(dari ? { dari } : {}), ...(sampai ? { sampai } : {}) } });
