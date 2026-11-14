import type {
  BayarHasil, BayarRequest, BukaShiftRequest, ShiftAktif, ShiftKasir, SiswaKasir, StatusTagihan, TagihanBaris, TagihanSaya, TutupShiftRequest,
} from '@siakad/shared-types';
import { ambil, kirim } from '../../lib/api-client';
import { opsiIdempotency } from '../../lib/idempotency';

/** Endpoint modul `keuangan` (route `/keuangan` dan `/kasir`, sprint Putaran 5). X-Jenjang dipasang interceptor dari subdomain. */
export const shiftAktif = () => ambil<ShiftAktif | null>('/kasir/shift/aktif');
export const bukaShift = (body: BukaShiftRequest) => kirim<ShiftKasir>('/kasir/shift/buka', body);
export const tutupShift = (id: string, body: TutupShiftRequest) => kirim<ShiftKasir>(`/kasir/shift/${id}/tutup`, body);
export const cariSiswaKasir = (q: string) => ambil<SiswaKasir[]>('/kasir/siswa', { params: { q } });

export const daftarTagihan = (p: { id_siswa?: string; status?: StatusTagihan; page?: number; limit?: number }) =>
  ambil<TagihanBaris[]>('/keuangan/tagihan', { params: p });
export const tagihanSaya = (id_semester?: string) => ambil<TagihanSaya>('/keuangan/tagihan/saya', { params: id_semester ? { id_semester } : {} });

/** `key` dibuat sekali per percobaan bayar (`buatPenyimpanKey`): kirim ulang setelah timeout memakai key yang sama. */
export const bayarTagihan = (body: BayarRequest, key: string) => kirim<BayarHasil>('/kasir/pembayaran', body, opsiIdempotency(key));
