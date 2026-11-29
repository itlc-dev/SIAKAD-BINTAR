import type { CreatePrestasiRequest, ListPrestasiQuery, PrestasiSiswaItem, UpdatePrestasiRequest } from '@siakad/shared-types';
import { ambil, hapus, kirim, ubah } from '../../lib/api-client';

/**
 * Endpoint modul `prestasi` (N12), route jenjang.
 * Baca: AJ, TU, KS, WKS, guru, wali kelas, Guru BK. Tambah/ubah: AJ, TU, wali kelas, Guru BK. Hapus: AJ, TU.
 * Siswa membaca prestasinya sendiri lewat `/prestasi/saya`.
 */
export const daftarPrestasi = (q: ListPrestasiQuery) => ambil<PrestasiSiswaItem[]>('/prestasi', { params: q });
export const daftarPrestasiSaya = (q: ListPrestasiQuery) => ambil<PrestasiSiswaItem[]>('/prestasi/saya', { params: q });
export const buatPrestasi = (body: CreatePrestasiRequest) => kirim<PrestasiSiswaItem>('/prestasi', body);
export const ubahPrestasi = (id: string, body: UpdatePrestasiRequest) => ubah<PrestasiSiswaItem>(`/prestasi/${id}`, body);
export const hapusPrestasi = (id: string) => hapus<null>(`/prestasi/${id}`);
