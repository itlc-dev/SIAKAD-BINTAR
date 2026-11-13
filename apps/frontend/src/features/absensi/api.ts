import type { AbsensiHarian, RekapAbsensi, RekapAbsensiQuery, SimpanAbsensiHasil, SimpanAbsensiItem } from '@siakad/shared-types';
import { ambil, taruh } from '../../lib/api-client';

/** Endpoint modul `absensi` (F3-03 MVP). SEMENTARA: KEP-07, absensi harian per rombel oleh wali kelas. */
export const absensiHarian = (id_rombel: string, tanggal: string) => ambil<AbsensiHarian>('/absensi/harian', { params: { id_rombel, tanggal } });
export const simpanAbsensi = (id_rombel: string, tanggal: string, items: SimpanAbsensiItem[]) =>
  taruh<SimpanAbsensiHasil>('/absensi/harian', { items }, { params: { id_rombel, tanggal } });
export const rekapAbsensi = (q: RekapAbsensiQuery) => ambil<RekapAbsensi[]>('/absensi/rekap', { params: q });
