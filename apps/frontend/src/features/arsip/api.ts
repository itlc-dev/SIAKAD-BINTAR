import type { ArsipDokumen, ListArsipQuery, UpdateArsipRequest } from '@siakad/shared-types';
import { ambil, hapus, kirim, ubah } from '../../lib/api-client';

/** Endpoint modul `arsip` (R9 / ADM-30). Kelola: ADMIN_JENJANG, STAF_TU; Baca: + KEPALA_SEKOLAH. */
export const daftarArsip = (q: ListArsipQuery) => ambil<ArsipDokumen[]>('/arsip', { params: q });
export const detailArsip = (id: string) => ambil<ArsipDokumen>(`/arsip/${id}`);
export const unggahArsip = (form: FormData) => kirim<ArsipDokumen>('/arsip', form);
export const ubahArsip = (id: string, body: UpdateArsipRequest) => ubah<ArsipDokumen>(`/arsip/${id}`, body);
export const hapusArsip = (id: string) => hapus<null>(`/arsip/${id}`);
