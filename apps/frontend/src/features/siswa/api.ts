import { ambil, hapus, kirim, taruh, ubah } from '../../lib/api-client';
import type { SiswaBaris } from '../../mocks/siswa';
import { paramDaftarSiswa, type ListSiswaQuery } from './query';

// SEMENTARA: tipe payload siswa belum ada di shared-types (F2-03, Yosua). Dipakai SiswaBaris dari mocks sampai itu ada.
export type { SiswaBaris };

export { paramDaftarSiswa, type ListSiswaQuery } from './query';

export const daftarSiswa = (q: ListSiswaQuery) => ambil<SiswaBaris[]>('/siswa', { params: paramDaftarSiswa(q) });
export const hapusSiswa = (id: string) => hapus<null>(`/siswa/${id}`);

/** SEMENTARA (ADM-06): bentuk detail siswa menunggu F2-03. Field mengikuti halaman spesifikasi ADM-06. */
export interface SiswaDetail extends SiswaBaris {
  tempat_lahir: string;
  tanggal_lahir: string;
  agama: string;
  alamat: string | null;
  no_hp: string | null;
  email: string | null;
}

export interface BuatSiswaLengkap {
  nisn: string;
  nis: string;
  nama_lengkap: string;
  tempat_lahir: string;
  tanggal_lahir: string;
  jenis_kelamin: 'L' | 'P';
  agama: string;
  alamat?: string;
  no_hp?: string;
  email?: string;
  tahun_masuk: number;
  status_siswa: 'AKTIF' | 'LULUS' | 'PINDAH';
}

export interface OrangTuaSiswa {
  id_orang_tua: string;
  nama_lengkap: string;
  hubungan: string;
  no_hp: string;
  is_wali_utama: boolean;
}

export const ambilSiswa = (id: string) => ambil<SiswaDetail>(`/siswa/${id}`);
export const buatSiswaLengkap = (body: BuatSiswaLengkap) => kirim<SiswaDetail>('/siswa', body);
export const ubahSiswa = (id: string, body: Partial<BuatSiswaLengkap>) => ubah<SiswaDetail>(`/siswa/${id}`, body);
export const daftarOrangTuaSiswa = (id: string) => ambil<OrangTuaSiswa[]>(`/siswa/${id}/orang-tua`);
export const simpanOrangTuaSiswa = (id: string, daftar: Pick<OrangTuaSiswa, 'id_orang_tua' | 'hubungan' | 'is_wali_utama'>[]) =>
  taruh<null>(`/siswa/${id}/orang-tua`, { orang_tua: daftar });
