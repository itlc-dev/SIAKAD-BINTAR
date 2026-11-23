import type {
  CreateKurikulumBerlakuRequest, IntervalPredikat, KurikulumBerlaku, PilihanKurikulum, ReplaceIntervalPredikatRequest,
} from '@siakad/shared-types';
import { ambil, kirim, taruh } from '../../lib/api-client';

// Penyiapan tahun ajaran baru (BUG-106): ADM-45 kurikulum berlaku dan ADM-50 rentang predikat.

export const daftarKurikulumBerlaku = (idTahunAjaran: string) =>
  ambil<KurikulumBerlaku[]>('/kurikulum/berlaku', { params: { id_tahun_ajaran: idTahunAjaran, limit: 100 } });
export const pilihanKurikulum = () => ambil<PilihanKurikulum[]>('/kurikulum/berlaku/pilihan');
export const buatKurikulumBerlaku = (b: CreateKurikulumBerlakuRequest) => kirim<KurikulumBerlaku>('/kurikulum/berlaku', b);

export const daftarIntervalPredikat = (idSemester: string) => ambil<IntervalPredikat[]>('/kurikulum/interval-predikat', { params: { id_semester: idSemester } });
export const gantiIntervalPredikat = (b: ReplaceIntervalPredikatRequest) => taruh<IntervalPredikat[]>('/kurikulum/interval-predikat', b);
