import type {
  FormatifGrid, HitungRaporHasil, JenisRapor, Pengampu, SimpanFormatifItem, SimpanNilaiHasil, SimpanSumatifItem, SumatifGrid,
} from '@siakad/shared-types';
import { ambil, kirim, taruh } from '../../lib/api-client';

/** Endpoint modul `penilaian` (F5-02 MVP) dan hitung rapor (`rapor`, Putaran 3). */
export const gridSumatif = (id_pengampu: string) => ambil<SumatifGrid>('/penilaian/sumatif/grid', { params: { id_pengampu } });
export const simpanSumatif = (id_pengampu: string, items: SimpanSumatifItem[]) =>
  taruh<SimpanNilaiHasil>('/penilaian/sumatif/grid', { items }, { params: { id_pengampu } });
export const gridFormatif = (id_pengampu: string, id_tp?: string) =>
  ambil<FormatifGrid>('/penilaian/formatif', { params: { id_pengampu, ...(id_tp ? { id_tp } : {}) } });
export const simpanFormatif = (id_pengampu: string, id_tp: string, items: SimpanFormatifItem[]) =>
  taruh<SimpanNilaiHasil>('/penilaian/formatif', { items }, { params: { id_pengampu, id_tp } });
export const hitungRapor = (id_pengampu: string, jenis_rapor: JenisRapor) =>
  kirim<HitungRaporHasil>('/rapor/intrakurikuler/hitung', { id_pengampu, jenis_rapor });
/** Pengampu semester itu. GURU hanya menerima miliknya (backend), admin semua. */
export const daftarPengampu = (id_semester: string) => ambil<Pengampu[]>('/pengampu', { params: { id_semester, limit: 100 } });
