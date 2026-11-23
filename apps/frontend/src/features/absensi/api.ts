import type {
  AbsensiHarian, AbsensiMapel, BuktiAbsensiHasil, KonflikAbsensi, RekapAbsensi, RekapAbsensiQuery, RombelAbsensiSaya, SesiAbsensiMapel,
  SimpanAbsensiHasil, SimpanAbsensiItem, SimpanAbsensiMapelHasil, SimpanAbsensiMapelItem,
} from '@siakad/shared-types';
import { ambil, http, kirim, taruh } from '../../lib/api-client';

/** Endpoint modul `absensi` (F3-03; KEP-25 absensi dua buku: buku harian kelas dan buku mapel, independen). */
export const rombelAbsensiSaya = (id_semester?: string) =>
  ambil<RombelAbsensiSaya[]>('/absensi/rombel-saya', { params: id_semester ? { id_semester } : {} });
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

// Buku mapel (ADM-54) dan konflik dua buku (panel ADM-25).
export const sesiAbsensiMapel = (tanggal: string) => ambil<SesiAbsensiMapel[]>('/absensi/mapel/sesi', { params: { tanggal } });
export const absensiMapel = (id_jadwal: string, tanggal: string) => ambil<AbsensiMapel>('/absensi/mapel', { params: { id_jadwal, tanggal } });
export const simpanAbsensiMapel = (id_jadwal: string, tanggal: string, items: SimpanAbsensiMapelItem[]) =>
  taruh<SimpanAbsensiMapelHasil>('/absensi/mapel', { items }, { params: { id_jadwal, tanggal } });
export const konflikAbsensi = (id_rombel: string, tanggal: string) => ambil<KonflikAbsensi[]>('/absensi/konflik', { params: { id_rombel, tanggal } });
