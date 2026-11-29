import type { HapusSiswaRequest, Siswa, SiswaDetail, UbahStatusSiswaRequest } from '@siakad/shared-types';
import { ambil, hapus, kirim, taruh, ubah } from '../../lib/api-client';
import { paramDaftarSiswa, type ListSiswaQuery } from './query';

export { paramDaftarSiswa, type ListSiswaQuery } from './query';

/** `GET /siswa` mengirim `Siswa` (kontrak F2-03). Tidak ada `rombel` maupun `punya_akun` (BUG-003). */
export const daftarSiswa = (q: ListSiswaQuery) => ambil<Siswa[]>('/siswa', { params: paramDaftarSiswa(q) });
export const ubahStatusSiswa = (id: string, body: UbahStatusSiswaRequest) => ubah<Siswa>(`/siswa/${id}/status`, body);
export const hapusSiswa = (id: string, body: HapusSiswaRequest) => hapus<null>(`/siswa/${id}`, { data: body });

export type { Siswa, SiswaDetail }; // Kontrak F2-03. Orang tua ikut di `orang_tua`; tidak ada GET /siswa/:id/orang-tua (BUG-001).

export interface BuatSiswaLengkap {
  nisn: string;
  nis: string;
  nama_lengkap: string;
  tempat_lahir?: string;
  tanggal_lahir: string;
  jenis_kelamin: 'L' | 'P';
  agama?: string;
  alamat?: string;
  no_hp?: string;
  email?: string;
  tahun_masuk?: string; // 4 digit (CreateSiswaDto). status_siswa tidak dikirim: diubah lewat alurnya sendiri (BUG-002).
}

/** Body `PATCH /siswa/:id`: kolom nullable dikirim `null` untuk mengosongkan (BUG-036); kolom wajib selalu terisi. */
export interface UbahSiswa {
  nis: string;
  nama_lengkap: string;
  tanggal_lahir: string;
  jenis_kelamin: 'L' | 'P';
  tempat_lahir: string | null;
  agama: string | null;
  alamat: string | null;
  no_hp: string | null;
  email: string | null;
  tahun_masuk: string | null;
}

export interface OrangTuaSiswa {
  id_orang_tua: string;
  nama_lengkap: string;
  hubungan: string | null;
  is_wali_utama: boolean;
}

export const ambilSiswa = (id: string) => ambil<SiswaDetail>(`/siswa/${id}`);
export const buatSiswaLengkap = (body: BuatSiswaLengkap) => kirim<SiswaDetail>('/siswa', body);
export const ubahSiswa = (id: string, body: UbahSiswa) => ubah<SiswaDetail>(`/siswa/${id}`, body);
export const simpanOrangTuaSiswa = (id: string, daftar: Pick<OrangTuaSiswa, 'id_orang_tua' | 'is_wali_utama'>[]) => // tanpa hubungan (BUG-034)
  taruh<null>(`/siswa/${id}/orang-tua`, { orang_tua: daftar });
