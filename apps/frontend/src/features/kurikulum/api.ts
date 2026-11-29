import type {
  CreateKurikulumBerlakuRequest, CreateLingkupMateriRequest, CreateTpRequest, IntervalPredikat, KonfigurasiBobotNilai, KurikulumBerlaku,
  LingkupMateri, PilihanKurikulum, ReplaceIntervalPredikatRequest, SimpanBobotNilaiRequest, TujuanPembelajaran, UpdateLingkupMateriRequest,
  UpdateTpRequest,
} from '@siakad/shared-types';
import { ambil, hapus, kirim, taruh, ubah } from '../../lib/api-client';

// Penyiapan tahun ajaran baru (BUG-106): ADM-45 kurikulum berlaku dan ADM-50 rentang predikat.

export const daftarKurikulumBerlaku = (idTahunAjaran: string) =>
  ambil<KurikulumBerlaku[]>('/kurikulum/berlaku', { params: { id_tahun_ajaran: idTahunAjaran, limit: 100 } });
export const pilihanKurikulum = () => ambil<PilihanKurikulum[]>('/kurikulum/berlaku/pilihan');
export const buatKurikulumBerlaku = (b: CreateKurikulumBerlakuRequest) => kirim<KurikulumBerlaku>('/kurikulum/berlaku', b);

export const daftarIntervalPredikat = (idSemester: string) => ambil<IntervalPredikat[]>('/kurikulum/interval-predikat', { params: { id_semester: idSemester } });
export const gantiIntervalPredikat = (b: ReplaceIntervalPredikatRequest) => taruh<IntervalPredikat[]>('/kurikulum/interval-predikat', b);

// Lingkup Materi dan Tujuan Pembelajaran (BUG-105; ADM-16).
export const daftarLm = (idMapel: string) => ambil<LingkupMateri[]>('/lingkup-materi', { params: { id_mata_pelajaran: idMapel, limit: 100 } });
export const buatLm = (b: CreateLingkupMateriRequest) => kirim<LingkupMateri>('/lingkup-materi', b);
export const ubahLm = (id: string, b: UpdateLingkupMateriRequest) => ubah<LingkupMateri>(`/lingkup-materi/${id}`, b);
export const hapusLm = (id: string) => hapus<null>(`/lingkup-materi/${id}`);

export const daftarTp = (idMapel: string, idLm?: string) =>
  ambil<TujuanPembelajaran[]>('/tp', { params: { id_mata_pelajaran: idMapel, limit: 100, ...(idLm ? { id_lingkup_materi: idLm } : {}) } });
export const buatTp = (b: CreateTpRequest) => kirim<TujuanPembelajaran>('/tp', b);
export const ubahTp = (id: string, b: UpdateTpRequest) => ubah<TujuanPembelajaran>(`/tp/${id}`, b);
export const hapusTp = (id: string) => hapus<null>(`/tp/${id}`);

// Konfigurasi Bobot Nilai & KKM (ADM-17).
export const daftarBobotNilai = () => ambil<KonfigurasiBobotNilai[]>('/bobot-nilai');
export const simpanBobotNilai = (b: SimpanBobotNilaiRequest) => taruh<KonfigurasiBobotNilai>('/bobot-nilai', b);
export const hapusBobotNilai = (id: string) => hapus<null>(`/bobot-nilai/${id}`);
