import type { ArsipDokumen, ListArsipQuery, UpdateArsipRequest } from '@siakad/shared-types';
import { ambil, hapus, http, kirim, ubah } from '../../lib/api-client';
import { unduhBlob } from '../../lib/download';

/** Endpoint modul `arsip` (R9 / ADM-30). Kelola: ADMIN_JENJANG, STAF_TU; Baca & pratinjau/unduh: + KEPALA_SEKOLAH. */
export const daftarArsip = (q: ListArsipQuery) => ambil<ArsipDokumen[]>('/arsip', { params: q });
export const detailArsip = (id: string) => ambil<ArsipDokumen>(`/arsip/${id}`);
export const unggahArsip = (form: FormData) => kirim<ArsipDokumen>('/arsip', form);
export const ubahArsip = (id: string, body: UpdateArsipRequest) => ubah<ArsipDokumen>(`/arsip/${id}`, body);
export const hapusArsip = (id: string) => hapus<null>(`/arsip/${id}`);

/** Mengambil berkas mentah arsip (`GET /arsip/:id/berkas`, GAP-11). */
export async function ambilBerkasArsip(id: string, unduh = false): Promise<Blob> {
  const res = await http.get<Blob>(`/arsip/${id}/berkas`, {
    params: unduh ? { unduh: true } : {},
    responseType: 'blob',
  });
  return res.data;
}

/** Mengunduh berkas arsip ke perangkat pengguna (`unduh=true`). */
export async function unduhBerkasArsip(id: string, namaBerkas: string): Promise<void> {
  const blob = await ambilBerkasArsip(id, true);
  unduhBlob(blob, namaBerkas);
}

/** Membuka berkas arsip di tab baru untuk pratinjau layar penuh. */
export async function bukaBerkasArsipTab(id: string): Promise<void> {
  const blob = await ambilBerkasArsip(id, false);
  const url = URL.createObjectURL(blob);
  window.open(url, '_blank', 'noopener');
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}
