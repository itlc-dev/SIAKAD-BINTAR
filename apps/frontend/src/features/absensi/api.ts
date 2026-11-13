import type { AbsensiHarian, BuktiAbsensiHasil, RekapAbsensi, RekapAbsensiQuery, SimpanAbsensiHasil, SimpanAbsensiItem } from '@siakad/shared-types';
import { ambil, http, kirim, taruh } from '../../lib/api-client';

/** Endpoint modul `absensi` (F3-03 MVP). SEMENTARA: KEP-07, absensi harian per rombel oleh wali kelas. */
export const absensiHarian = (id_rombel: string, tanggal: string) => ambil<AbsensiHarian>('/absensi/harian', { params: { id_rombel, tanggal } });
export const simpanAbsensi = (id_rombel: string, tanggal: string, items: SimpanAbsensiItem[]) =>
  taruh<SimpanAbsensiHasil>('/absensi/harian', { items }, { params: { id_rombel, tanggal } });
export const rekapAbsensi = (q: RekapAbsensiQuery) => ambil<RekapAbsensi[]>('/absensi/rekap', { params: q });

/** POST /absensi/:id/bukti (multipart). `id` = `AbsensiHarianBaris.id`; hanya catatan SAKIT atau IZIN. Unggahan baru menggantikan yang lama. */
export const unggahBukti = (id: string, berkas: File) => {
  const form = new FormData();
  form.append('file', berkas);
  return kirim<BuktiAbsensiHasil>(`/absensi/${id}/bukti`, form);
};

/** GET /absensi/:id/bukti: berkas mentah (bukan envelope), dibuka di tab baru. Galat server tampil lewat ApiError (body Blob dibaca). */
export async function lihatBukti(id: string): Promise<void> {
  const res = await http.get<Blob>(`/absensi/${id}/bukti`, { responseType: 'blob' });
  const url = URL.createObjectURL(res.data);
  window.open(url, '_blank', 'noopener');
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}
