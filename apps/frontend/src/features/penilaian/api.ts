import type {
  CreatePeriodeInputRequest, FormatifGrid, HitungRaporHasil, JenisRapor, Pengampu, PeriodeInputNilai, SimpanFormatifItem, SimpanNilaiHasil, SimpanSumatifItem, SumatifGrid,
} from '@siakad/shared-types';
import { ambil, hapus, kirim, taruh } from '../../lib/api-client';
import { ambilSemua } from '../master/semua';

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
export const daftarPengampu = (id_semester: string) => ambilSemua<Pengampu>('/pengampu', { id_semester });

/** Periode input nilai (ADM-52). Tanpa id_semester = semester aktif. GURU dan WALI_KELAS boleh membaca untuk banner buka/tutup. */
export const daftarPeriodeInput = (id_semester?: string) =>
  ambil<PeriodeInputNilai[]>('/penilaian/periode-input', { params: id_semester ? { id_semester } : {} });
export const buatPeriodeInput = (b: CreatePeriodeInputRequest) => kirim<PeriodeInputNilai>('/penilaian/periode-input', b);
export const hapusPeriodeInput = (id: string) => hapus<null>(`/penilaian/periode-input/${id}`);
