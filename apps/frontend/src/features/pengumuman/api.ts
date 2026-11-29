import type {
  CreatePengumumanRequest,
  ListPengumumanQuery,
  PengumumanItem,
  UpdatePengumumanRequest,
} from '@siakad/shared-types';
import { ambil, hapus, kirim, ubah } from '../../lib/api-client';

/**
 * Endpoint modul `pengumuman` (R13 / N10). Baca: semua user login; kelola: SUPER_ADMIN, ADMIN_JENJANG, KEPALA_SEKOLAH,
 * WAKIL_KEPALA_SEKOLAH, STAF_TU. Route [Y]: di Portal Yayasan `host.jenjang` null, jadi `X-Jenjang` otomatis tidak dikirim.
 */
export const daftarPengumuman = (q: ListPengumumanQuery) => ambil<PengumumanItem[]>('/pengumuman', { params: q });
export const buatPengumuman = (body: CreatePengumumanRequest) => kirim<PengumumanItem>('/pengumuman', body);
export const ubahPengumuman = (id: string, body: UpdatePengumumanRequest) =>
  ubah<PengumumanItem>(`/pengumuman/${id}`, body);
export const hapusPengumuman = (id: string) => hapus<null>(`/pengumuman/${id}`);
