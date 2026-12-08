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
 * Endpoint modul `pengaduan` (R12 / N8), route jenjang & yayasan (`/pengaduan/yayasan*` tanpa `X-Jenjang`).
 * Pelapor (SISWA, ORANG_TUA): `/saya`, buat, detail. Penangan: GURU_BK, ADMIN_JENJANG (balas, status, eskalasi),
 * YAYASAN & SUPER_ADMIN (lintas jenjang via `/pengaduan/yayasan/:jenjang/:id*` tanpa X-Jenjang). KEPALA_SEKOLAH: baca saja.
 */
export const daftarPengaduan = (q: ListPengaduanQuery) => ambil<PengaduanItem[]>('/pengaduan', { params: q });
export const daftarPengaduanYayasan = (q: ListPengaduanYayasanQuery) =>
  ambil<PengaduanItem[]>('/pengaduan/yayasan', { jenjang: null, params: q });
export const daftarPengaduanSaya = (q: ListPengaduanQuery) => ambil<PengaduanItem[]>('/pengaduan/saya', { params: q });
export const detailPengaduan = (id: string, jenjang?: Jenjang) =>
  jenjang
    ? ambil<PengaduanDetail>(`/pengaduan/yayasan/${jenjang}/${id}`, { jenjang: null })
    : ambil<PengaduanDetail>(`/pengaduan/${id}`);
export const buatPengaduan = (body: CreatePengaduanRequest) => kirim<PengaduanItem>('/pengaduan', body);
export const tambahRespon = (id: string, body: CreateResponPengaduanRequest, jenjang?: Jenjang) =>
  jenjang
    ? kirim<PengaduanResponItem>(`/pengaduan/yayasan/${jenjang}/${id}/respon`, body, { jenjang: null })
    : kirim<PengaduanResponItem>(`/pengaduan/${id}/respon`, body);
export const ubahStatusPengaduan = (id: string, body: UpdateStatusPengaduanRequest, jenjang?: Jenjang) =>
  jenjang
    ? ubah<PengaduanItem>(`/pengaduan/yayasan/${jenjang}/${id}/status`, body, { jenjang: null })
    : ubah<PengaduanItem>(`/pengaduan/${id}/status`, body);
export const eskalasiPengaduan = (id: string, body: EskalasiPengaduanRequest, jenjang?: Jenjang) =>
  kirim<PengaduanItem>(`/pengaduan/${id}/eskalasi`, body, opsiJenjang(jenjang));
