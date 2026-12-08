import type {
  CreatePeriodeInputRequest, FormatifGrid, HapusKolomHasil, HapusKolomK13Request, HapusKolomSumatifRequest, HitungRaporHasil, JenisRapor,
  K13Grid, Pengampu, PeriodeInputNilai, SimpanFormatifItem, SimpanK13Item, SimpanNilaiHasil, SimpanSumatifItem, SumatifGrid,
  UpdatePeriodeInputRequest,
} from '@siakad/shared-types';
import { ambil, hapus, kirim, taruh, ubah } from '../../lib/api-client';
import { ambilSemua } from '../master/semua';

/** Endpoint modul `penilaian` (F5-02 MVP) dan hitung rapor (`rapor`, Putaran 3). */
export const gridSumatif = (id_pengampu: string) => ambil<SumatifGrid>('/penilaian/sumatif/grid', { params: { id_pengampu } });
export const simpanSumatif = (id_pengampu: string, items: SimpanSumatifItem[], alasan_override?: string) =>
  taruh<SimpanNilaiHasil>('/penilaian/sumatif/grid', { items, ...(alasan_override ? { alasan_override } : {}) }, { params: { id_pengampu } });
export const hapusKolomSumatif = (body: HapusKolomSumatifRequest) =>
  kirim<HapusKolomHasil>('/penilaian/sumatif/hapus-kolom', body);
export const gridFormatif = (id_pengampu: string, id_tp?: string) =>
  ambil<FormatifGrid>('/penilaian/formatif', { params: { id_pengampu, ...(id_tp ? { id_tp } : {}) } });
export const simpanFormatif = (id_pengampu: string, id_tp: string, items: SimpanFormatifItem[], alasan_override?: string) =>
  taruh<SimpanNilaiHasil>('/penilaian/formatif', { items, ...(alasan_override ? { alasan_override } : {}) }, { params: { id_pengampu, id_tp } });
export const gridK13 = (id_pengampu: string) => ambil<K13Grid>('/penilaian/k13/grid', { params: { id_pengampu } });
export const simpanK13 = (id_pengampu: string, items: SimpanK13Item[], alasan_override?: string) =>
  taruh<SimpanNilaiHasil>('/penilaian/k13/grid', { items, ...(alasan_override ? { alasan_override } : {}) }, { params: { id_pengampu } });
export const hapusKolomK13 = (body: HapusKolomK13Request) =>
  kirim<HapusKolomHasil>('/penilaian/k13/hapus-kolom', body);
export const hitungRapor = (id_pengampu: string, jenis_rapor: JenisRapor, alasan_override?: string) =>
  kirim<HitungRaporHasil>('/rapor/intrakurikuler/hitung', { id_pengampu, jenis_rapor, ...(alasan_override ? { alasan_override } : {}) });
/** Pengampu semester itu. GURU hanya menerima miliknya (backend), admin semua. */
export const daftarPengampu = (id_semester: string) => ambilSemua<Pengampu>('/pengampu', { id_semester });

/** Periode input nilai (ADM-52). Tanpa id_semester = semester aktif. GURU dan WALI_KELAS boleh membaca untuk banner buka/tutup. */
export const daftarPeriodeInput = (id_semester?: string) =>
  ambil<PeriodeInputNilai[]>('/penilaian/periode-input', { params: id_semester ? { id_semester } : {} });
export const buatPeriodeInput = (b: CreatePeriodeInputRequest) => kirim<PeriodeInputNilai>('/penilaian/periode-input', b);
export const ubahPeriodeInput = (id: string, b: UpdatePeriodeInputRequest) => ubah<PeriodeInputNilai>(`/penilaian/periode-input/${id}`, b);
export const hapusPeriodeInput = (id: string) => hapus<null>(`/penilaian/periode-input/${id}`);
