import type {
  CreatePengaduanRequest,
  CreateResponPengaduanRequest,
  EskalasiPengaduanRequest,
  Jenjang,
  ListPengaduanQuery,
  ListPengaduanYayasanQuery,
  PengaduanDetail,
  PengaduanItem,
  PengaduanResponItem,
  UpdateStatusPengaduanRequest,
} from '@siakad/shared-types';
import { ambil, kirim, ubah } from '../../lib/api-client';

const opsiJenjang = (jenjang?: Jenjang) => (jenjang ? { jenjang } : undefined);

/**
 * Endpoint modul `pengaduan` (R12 / N8), route jenjang & yayasan (`GET /pengaduan/yayasan` tanpa `X-Jenjang`).
 * Pelapor (SISWA, ORANG_TUA): `/saya`, buat, detail. Penangan: GURU_BK, ADMIN_JENJANG (balas, status, eskalasi),
 * SUPER_ADMIN (lintas jenjang via `jenjang` override `X-Jenjang`). KEPALA_SEKOLAH: daftar dan detail saja.
 */
export const daftarPengaduan = (q: ListPengaduanQuery) => ambil<PengaduanItem[]>('/pengaduan', { params: q });
export const daftarPengaduanYayasan = (q: ListPengaduanYayasanQuery) =>
  ambil<PengaduanItem[]>('/pengaduan/yayasan', { jenjang: null, params: q });
export const daftarPengaduanSaya = (q: ListPengaduanQuery) => ambil<PengaduanItem[]>('/pengaduan/saya', { params: q });
export const detailPengaduan = (id: string, jenjang?: Jenjang) =>
  ambil<PengaduanDetail>(`/pengaduan/${id}`, opsiJenjang(jenjang));
export const buatPengaduan = (body: CreatePengaduanRequest) => kirim<PengaduanItem>('/pengaduan', body);
export const tambahRespon = (id: string, body: CreateResponPengaduanRequest, jenjang?: Jenjang) =>
  kirim<PengaduanResponItem>(`/pengaduan/${id}/respon`, body, opsiJenjang(jenjang));
export const ubahStatusPengaduan = (id: string, body: UpdateStatusPengaduanRequest, jenjang?: Jenjang) =>
  ubah<PengaduanItem>(`/pengaduan/${id}/status`, body, opsiJenjang(jenjang));
export const eskalasiPengaduan = (id: string, body: EskalasiPengaduanRequest, jenjang?: Jenjang) =>
  kirim<PengaduanItem>(`/pengaduan/${id}/eskalasi`, body, opsiJenjang(jenjang));
