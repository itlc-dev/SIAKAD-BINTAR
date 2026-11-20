import type { FotoProfilHasil, Guru, SiswaDetail } from '@siakad/shared-types';
import { ambil, http, kirim } from '../../lib/api-client';

/** Endpoint Profil Saya. Siswa dan guru membaca baris dirinya sendiri; server memakai id dari token, bukan dari klien. */
export const siswaSaya = () => ambil<SiswaDetail>('/siswa/me');
export const guruSaya = () => ambil<Guru>('/guru/me');

/** POST /auth/me/foto (multipart, field `file`). JPEG atau PNG; foto lama diganti. */
export const unggahFoto = (berkas: File) => {
  const form = new FormData();
  form.append('file', berkas);
  return kirim<FotoProfilHasil>('/auth/me/foto', form);
};

/**
 * GET /auth/me/foto: berkas mentah (bukan envelope). Butuh header Authorization, jadi tidak bisa dipakai langsung sebagai `src` gambar:
 * diunduh sebagai Blob lalu dijadikan alamat objek lokal.
 */
export async function ambilFoto(): Promise<string> {
  const res = await http.get<Blob>('/auth/me/foto', { responseType: 'blob' });
  return URL.createObjectURL(res.data);
}
