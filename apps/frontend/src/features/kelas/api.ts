import { ambil, kirim, ubah } from '../../lib/api-client';
import type { Rombel, Semester, TahunAjaran } from '../master/tipe';

// Endpoint PR #123 (cabang feat/kelas-modul). Tipe sementara di features/master/tipe.ts.

export const daftarTahunAjaran = () => ambil<TahunAjaran[]>('/tahun-ajaran', { params: { limit: 100 } });
export const daftarSemester = () => ambil<Semester[]>('/semester', { params: { limit: 100 } });

export const buatTahunAjaran = (b: { kode: string; nama: string; tgl_mulai: string; tgl_selesai: string }) =>
  kirim<TahunAjaran>('/tahun-ajaran', b);
export const buatSemester = (b: { id_tahun_ajaran: string; semester_ke: 1 | 2; nama: string; tgl_mulai: string; tgl_selesai: string }) =>
  kirim<Semester>('/semester', b);
export const aktifkanTahunAjaran = (id: string) => ubah<TahunAjaran>(`/tahun-ajaran/${id}/aktifkan`);
export const aktifkanSemester = (id: string) => ubah<Semester>(`/semester/${id}/aktifkan`);

export const daftarRombel = (idSemester: string, halaman = 1, batas = 100) =>
  ambil<Rombel[]>('/rombel', { params: { id_semester: idSemester, page: halaman, limit: batas } });
