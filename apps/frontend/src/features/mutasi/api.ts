import type {
  CreateMutasiSiswaRequest,
  HapusMutasiSiswaResult,
  ListMutasiSiswaQuery,
  MutasiSiswa,
  UpdateMutasiSiswaRequest,
} from '@siakad/shared-types';
import { ambil, hapus, kirim, ubah } from '../../lib/api-client';

/**
 * Endpoint Mutasi Siswa (F3-16 / N6 / R6), route jenjang di modul `siswa`.
 * Baca: AJ, TU, KS, WKS, Guru BK, Wali Kelas. Catat, ubah, hapus: AJ dan TU.
 */
export const daftarMutasi = (q: ListMutasiSiswaQuery) => ambil<MutasiSiswa[]>('/siswa/mutasi', { params: q });
export const catatMutasi = (body: CreateMutasiSiswaRequest) => kirim<MutasiSiswa>('/siswa/mutasi', body);
export const ubahMutasi = (id: string, body: UpdateMutasiSiswaRequest) => ubah<MutasiSiswa>(`/siswa/mutasi/${id}`, body);
export const hapusMutasi = (id: string) => hapus<HapusMutasiSiswaResult>(`/siswa/mutasi/${id}`);
