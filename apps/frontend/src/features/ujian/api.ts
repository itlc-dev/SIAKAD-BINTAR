import type {
  BuatJadwalUjianRequest, BuatPengawasUjianRequest, BuatRuangUjianRequest, BuatSesiUjianRequest, CetakKartuMassalHasil, CetakKartuMassalRequest,
  DaftarHadirRuang, DispensasiHasil, DispensasiRequest, GeneratePenempatanHasil, GeneratePenempatanRequest, JadwalUjianBaris, KartuUjian,
  PengawasUjianBaris, PeriodeUjianBaris, PeriodeUjianHasil, PeriodeUjianPatch, PeriodeUjianRequest, PeriodeUjianRingkas, PesertaUjianBaris,
  PindahPesertaRequest, RiwayatDispensasiHasil, RuangUjianBaris, SesiUjianBaris, StatusKartu, UbahJadwalUjianRequest, UbahRuangUjianRequest,
  UbahSesiUjianRequest,
} from '@siakad/shared-types';
import { ambil, hapus, kirim, taruh, ubah } from '../../lib/api-client';
import { ambilSemua } from '../master/semua';

/** Endpoint modul `ujian` bagian kartu (sprint Putaran 5, BUG-070). Periode bawaan = periode aktif. */
export const statusKartu = (id_siswa?: string, id_periode_ujian?: string) =>
  ambil<StatusKartu>('/ujian/kartu/status', { params: { ...(id_siswa ? { id_siswa } : {}), ...(id_periode_ujian ? { id_periode_ujian } : {}) } });
export const cetakKartu = (id_siswa?: string, id_periode_ujian?: string) =>
  ambil<KartuUjian>('/ujian/kartu/cetak', { params: { ...(id_siswa ? { id_siswa } : {}), ...(id_periode_ujian ? { id_periode_ujian } : {}) } });
export const cetakKartuMassal = (body: CetakKartuMassalRequest) => kirim<CetakKartuMassalHasil>('/ujian/kartu/cetak-massal', body, { timeout: 120_000 });
export const semuaPenempatanUjian = (id_periode_ujian: string) => ambilSemua<PesertaUjianBaris>('/ujian/penempatan', { id_periode_ujian });

/** ADM-38: TU mencari siswa lewat `GET /siswa?q=` (sudah terbuka untuk STAF_TU dan ADMIN_JENJANG). */
export interface SiswaCari { id: string; nama_lengkap: string; nis: string | null; nisn: string | null }
export const cariSiswa = (q: string) => ambil<SiswaCari[]>('/siswa', { params: { q, limit: 10 } });

// ── Dispensasi kartu ujian (KSR-03) dan riwayatnya (KSR-09) ──

export const beriDispensasi = (body: DispensasiRequest) => kirim<DispensasiHasil>('/ujian/kartu/dispensasi', body);
export const riwayatDispensasi = (id_periode_ujian?: string) =>
  ambil<RiwayatDispensasiHasil>('/ujian/kartu/riwayat-override', { params: id_periode_ujian ? { id_periode_ujian } : {} });

// ── ADM-37 Periode Ujian (AJ; GET juga WK dan STAF_TU untuk ADM-38 & ADM-42) ──

export const daftarPeriodeUjian = () => ambilSemua<PeriodeUjianBaris>('/ujian/periode');
export const buatPeriodeUjian = (body: PeriodeUjianRequest) => kirim<PeriodeUjianHasil>('/ujian/periode', body);
export const ubahPeriodeUjian = (id: string, body: PeriodeUjianPatch) => ubah<PeriodeUjianHasil>(`/ujian/periode/${id}`, body);
export const hapusPeriodeUjian = (id: string) => hapus(`/ujian/periode/${id}`);

// ── ADM-42/43 Sesi, Ruang, Jadwal, Penempatan, Daftar Hadir, dan Pengawas Ujian (F4-07, BUG-065) ──

export const daftarSesiUjian = (id_periode_ujian: string) => ambil<SesiUjianBaris[]>('/ujian/sesi', { params: { id_periode_ujian } });
export const buatSesiUjian = (body: BuatSesiUjianRequest) => kirim<SesiUjianBaris>('/ujian/sesi', body);
export const ubahSesiUjian = (id: string, body: UbahSesiUjianRequest) => ubah<SesiUjianBaris>(`/ujian/sesi/${id}`, body);
export const hapusSesiUjian = (id: string) => hapus<null>(`/ujian/sesi/${id}`);

export const daftarRuangUjian = (id_periode_ujian: string) => ambil<RuangUjianBaris[]>('/ujian/ruang', { params: { id_periode_ujian } });
export const buatRuangUjian = (body: BuatRuangUjianRequest) => kirim<RuangUjianBaris>('/ujian/ruang', body);
export const ubahRuangUjian = (id: string, body: UbahRuangUjianRequest) => ubah<RuangUjianBaris>(`/ujian/ruang/${id}`, body);
export const hapusRuangUjian = (id: string) => hapus<null>(`/ujian/ruang/${id}`);
export const daftarHadirRuang = (id_ruang_ujian: string) => ambil<DaftarHadirRuang>(`/ujian/ruang/${id_ruang_ujian}/daftar-hadir`);

export const daftarJadwalUjian = (params: { id_periode_ujian: string; tingkat?: string; program_keahlian?: string; tanggal?: string }) =>
  ambil<JadwalUjianBaris[]>('/ujian/jadwal', { params });
export const buatJadwalUjian = (body: BuatJadwalUjianRequest) => kirim<JadwalUjianBaris>('/ujian/jadwal', body);
export const ubahJadwalUjian = (id: string, body: UbahJadwalUjianRequest) => ubah<JadwalUjianBaris>(`/ujian/jadwal/${id}`, body);
export const hapusJadwalUjian = (id: string) => hapus<null>(`/ujian/jadwal/${id}`);

export const daftarPenempatanUjian = (params: { id_periode_ujian: string; id_ruang_ujian?: string; id_rombel?: string; search?: string; page?: number; limit?: number }) =>
  ambil<PesertaUjianBaris[]>('/ujian/penempatan', { params });
export const generatePenempatanUjian = (body: GeneratePenempatanRequest) => kirim<GeneratePenempatanHasil>('/ujian/penempatan/generate', body, { timeout: 120_000 });
export const pindahPesertaUjian = (body: PindahPesertaRequest) => taruh<PesertaUjianBaris>('/ujian/penempatan/pindah', body);
export const umumkanPenempatanUjian = (id_periode_ujian: string) => kirim<PeriodeUjianRingkas>('/ujian/penempatan/umumkan', { id_periode_ujian });

export const daftarPengawasUjian = (params: { id_periode_ujian: string; tanggal?: string; id_ruang_ujian?: string }) =>
  ambil<PengawasUjianBaris[]>('/ujian/pengawas', { params });
export const buatPengawasUjian = (body: BuatPengawasUjianRequest) => kirim<PengawasUjianBaris>('/ujian/pengawas', body);
export const hapusPengawasUjian = (id: string) => hapus<null>(`/ujian/pengawas/${id}`);
