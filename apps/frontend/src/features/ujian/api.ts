import type { DispensasiHasil, DispensasiRequest, KartuUjian, RiwayatDispensasiHasil, StatusKartu } from '@siakad/shared-types';
import { ambil, kirim } from '../../lib/api-client';

/** Endpoint modul `ujian` bagian kartu (sprint Putaran 5). Periode bawaan = periode aktif. */
export const statusKartu = (id_siswa?: string) => ambil<StatusKartu>('/ujian/kartu/status', { params: id_siswa ? { id_siswa } : {} });
export const cetakKartu = (id_siswa?: string) => ambil<KartuUjian>('/ujian/kartu/cetak', { params: id_siswa ? { id_siswa } : {} });

/** ADM-38: TU mencari siswa lewat `GET /siswa?q=` (sudah terbuka untuk STAF_TU dan ADMIN_JENJANG). */
export interface SiswaCari { id: string; nama_lengkap: string; nis: string | null; nisn: string | null }
export const cariSiswa = (q: string) => ambil<SiswaCari[]>('/siswa', { params: { q, limit: 10 } });

// ── Dispensasi kartu ujian (KSR-03) dan riwayatnya (KSR-09) ──

export const beriDispensasi = (body: DispensasiRequest) => kirim<DispensasiHasil>('/ujian/kartu/dispensasi', body);
export const riwayatDispensasi = (id_periode_ujian?: string) =>
  ambil<RiwayatDispensasiHasil>('/ujian/kartu/riwayat-override', { params: id_periode_ujian ? { id_periode_ujian } : {} });
