import type {
  AbsensiHarian, AbsensiMapel, BuktiAbsensiHasil, KonflikAbsensi, RekapAbsensi, RekapAbsensiQuery, RiwayatAbsensiItem,
  RiwayatAbsensiQuery, RombelAbsensiSaya, SesiAbsensiMapel, SimpanAbsensiHasil, SimpanAbsensiItem, SimpanAbsensiMapelHasil,
  SimpanAbsensiMapelItem,
} from '@siakad/shared-types';
import { ambil, http, kirim, taruh } from '../../lib/api-client';

/** Endpoint modul `absensi` (F3-03; KEP-25 absensi dua buku: buku harian kelas dan buku mapel, independen). */
export const rombelAbsensiSaya = (id_semester?: string) =>
  ambil<RombelAbsensiSaya[]>('/absensi/rombel-saya', { params: id_semester ? { id_semester } : {} });
export const absensiHarian = (id_rombel: string, tanggal: string) => ambil<AbsensiHarian>('/absensi/harian', { params: { id_rombel, tanggal } });
export const simpanAbsensi = (id_rombel: string, tanggal: string, items: SimpanAbsensiItem[]) =>
  taruh<SimpanAbsensiHasil>('/absensi/harian', { items }, { params: { id_rombel, tanggal } });
export const rekapAbsensi = (q: RekapAbsensiQuery) => ambil<RekapAbsensi[]>('/absensi/rekap', { params: q });
export const riwayatAbsensi = (q: RiwayatAbsensiQuery) => ambil<RiwayatAbsensiItem[]>('/absensi/riwayat', { params: q });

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
/** Acuan sesi: jadwal yang berlaku, atau (sesi riwayat, BUG-095) pasangan pengampu + slot jam. */
export type AcuanSesi = { id_jadwal: string } | { id_pengampu: string; id_slot_jam: string };
export const acuanDariSesi = (s: Pick<SesiAbsensiMapel, 'id_jadwal' | 'id_pengampu' | 'id_slot_jam'>): AcuanSesi =>
  s.id_jadwal ? { id_jadwal: s.id_jadwal } : { id_pengampu: s.id_pengampu, id_slot_jam: s.id_slot_jam };
export const absensiMapel = (acuan: AcuanSesi, tanggal: string) => ambil<AbsensiMapel>('/absensi/mapel', { params: { ...acuan, tanggal } });
export const simpanAbsensiMapel = (acuan: AcuanSesi, tanggal: string, items: SimpanAbsensiMapelItem[]) =>
  taruh<SimpanAbsensiMapelHasil>('/absensi/mapel', { items }, { params: { ...acuan, tanggal } });
export const konflikAbsensi = (id_rombel: string, tanggal: string) => ambil<KonflikAbsensi[]>('/absensi/konflik', { params: { id_rombel, tanggal } });
