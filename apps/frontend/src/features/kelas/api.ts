import type { HasilNaikSemester, KesiapanNaikSemester, NaikSemesterInput, PosisiTemplateKelas, TemplateKelas } from '@siakad/shared-types';
import { ambil, hapus, kirim, ubah } from '../../lib/api-client';
import type { Rombel, Semester, TahunAjaran } from '../master/tipe';
import { ambilSemua } from '../master/semua';

// Endpoint PR #123 (cabang feat/kelas-modul), K-14 (Naik Semester satu arah), dan template nama kelas (ADM-11).

export const daftarTahunAjaran = () => ambilSemua<TahunAjaran>('/tahun-ajaran');
export const daftarSemester = () => ambilSemua<Semester>('/semester');

export const buatTahunAjaran = (b: { kode: string; nama?: string; tgl_mulai: string; tgl_selesai: string }) =>
  kirim<TahunAjaran>('/tahun-ajaran', b);
export const buatSemester = (b: { id_tahun_ajaran: string; semester_ke: 1 | 2; nama?: string; tgl_mulai: string; tgl_selesai: string }) =>
  kirim<Semester>('/semester', b);
export const aktifkanTahunAjaran = (id: string) => ubah<TahunAjaran>(`/tahun-ajaran/${id}/aktifkan`);
export const aktifkanSemester = (id: string) => ubah<Semester>(`/semester/${id}/aktifkan`);
export const kesiapanNaikSemester = () => ambil<KesiapanNaikSemester>('/semester/kesiapan-naik');
export const naikSemester = (b: NaikSemesterInput) => kirim<HasilNaikSemester>('/semester/naik', b);

export interface PayloadPosisiTemplate {
  posisi?: PosisiTemplateKelas;
  tukar_dengan_id?: string;
  urutan?: number;
}

export const daftarTemplateKelas = (isActive?: boolean) =>
  ambil<TemplateKelas[]>('/kelas/template', { params: isActive === undefined ? {} : { is_active: isActive } });
export const buatTemplateKelas = (b: { nama_template: string } & PayloadPosisiTemplate) => kirim<TemplateKelas>('/kelas/template', b);
export const ubahTemplateKelas = (id: string, b: { nama_template?: string; is_active?: boolean } & PayloadPosisiTemplate) =>
  ubah<TemplateKelas>(`/kelas/template/${id}`, b);
export const hapusTemplateKelas = (id: string) => hapus<null>(`/kelas/template/${id}`);

export const daftarRombel = (idSemester: string, halaman = 1, batas = 100) =>
  ambil<Rombel[]>('/rombel', { params: { id_semester: idSemester, page: halaman, limit: batas } });
