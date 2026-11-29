import type {
  CreatePengaduanRequest,
  CreateResponPengaduanRequest,
  EskalasiPengaduanRequest,
  ListPengaduanQuery,
  PengaduanDetail,
  PengaduanItem,
  PengaduanResponItem,
  UpdateStatusPengaduanRequest,
} from '@siakad/shared-types';
import { ambil, kirim, ubah } from '../../lib/api-client';

/**
 * Endpoint modul `pengaduan` (R12 / N8), route jenjang.
 * Pelapor (SISWA, ORANG_TUA): `/saya`, buat, detail. Penangan: GURU_BK, ADMIN_JENJANG (balas, status, eskalasi).
 * KEPALA_SEKOLAH: daftar dan detail saja.
 */
export const daftarPengaduan = (q: ListPengaduanQuery) => ambil<PengaduanItem[]>('/pengaduan', { params: q });
export const daftarPengaduanSaya = (q: ListPengaduanQuery) => ambil<PengaduanItem[]>('/pengaduan/saya', { params: q });
export const detailPengaduan = (id: string) => ambil<PengaduanDetail>(`/pengaduan/${id}`);
export const buatPengaduan = (body: CreatePengaduanRequest) => kirim<PengaduanItem>('/pengaduan', body);
export const tambahRespon = (id: string, body: CreateResponPengaduanRequest) =>
  kirim<PengaduanResponItem>(`/pengaduan/${id}/respon`, body);
export const ubahStatusPengaduan = (id: string, body: UpdateStatusPengaduanRequest) =>
  ubah<PengaduanItem>(`/pengaduan/${id}/status`, body);
export const eskalasiPengaduan = (id: string, body: EskalasiPengaduanRequest) =>
  kirim<PengaduanItem>(`/pengaduan/${id}/eskalasi`, body);
