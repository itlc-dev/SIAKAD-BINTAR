import type {
  BerkasPpdb,
  FinalisasiPpdbHasil,
  HasilSeleksi,
  LacakPpdb,
  PendaftaranDibuat,
  PendaftarPpdbDetail,
  PendaftarPpdbRingkas,
  PeriodePpdb,
  PeriodePpdbPublik,
  SeleksiPpdb,
  StatusPendaftaran,
  StatusPeriodePpdb,
  StatusVerifikasiBerkas,
} from '@siakad/shared-types';
import { ambil, kirim, ubah } from '../../lib/api-client';
import type { keBodyDaftar, keBodyPeriode } from './ppdb';

// Endpoint modul `ppdb` (Gelombang 3 · S1). Rute publik tanpa token (dibatasi laju dan captcha di server); rute admin
// membutuhkan ADMIN_JENJANG dan `X-Jenjang` (otomatis dari subdomain jenjang).

// ── Publik (portal `ppdb.`) ──
export const periodePublik = () => ambil<PeriodePpdbPublik[]>('/ppdb/periode');
export const daftarPpdb = (body: ReturnType<typeof keBodyDaftar>) => kirim<PendaftaranDibuat>('/ppdb/pendaftar', body);
export const lacakPpdb = (no_pendaftaran: string, tanggal_lahir: string) =>
  ambil<LacakPpdb>('/ppdb/pendaftar/lacak', { params: { no_pendaftaran: no_pendaftaran.trim(), tanggal_lahir } });
export const unggahBerkasPpdb = (idPendaftar: string, form: FormData) =>
  kirim<Pick<BerkasPpdb, 'id' | 'jenis_berkas' | 'status_verifikasi'>>(`/ppdb/pendaftar/${idPendaftar}/berkas`, form);

// ── Admin jenjang (ADM-35, ADM-36) ──
export interface QueryPeriode {
  tahun_ajaran?: string;
  status?: StatusPeriodePpdb;
  page?: number;
  limit?: number;
}
export const daftarPeriode = (q: QueryPeriode) => ambil<PeriodePpdb[]>('/ppdb/periode/semua', { params: q });
export const buatPeriode = (body: ReturnType<typeof keBodyPeriode>) => kirim<PeriodePpdb>('/ppdb/periode', body);
export const ubahPeriode = (id: string, body: Partial<ReturnType<typeof keBodyPeriode>> & { status?: StatusPeriodePpdb }) =>
  ubah<PeriodePpdb>(`/ppdb/periode/${id}`, body);

export interface QueryPendaftar {
  id_ppdb_periode?: string;
  status?: StatusPendaftaran;
  q?: string;
  page?: number;
  limit?: number;
}
export const daftarPendaftar = (q: QueryPendaftar) => ambil<PendaftarPpdbRingkas[]>('/ppdb/pendaftar', { params: q });
export const detailPendaftar = (id: string) => ambil<PendaftarPpdbDetail>(`/ppdb/pendaftar/${id}`);
export const bacaNikPendaftar = (id: string) => ambil<{ nik: string }>(`/ppdb/pendaftar/${id}/nik`);
export const verifikasiBerkas = (idBerkas: string, body: { status_verifikasi: StatusVerifikasiBerkas; catatan_verifikasi?: string }) =>
  ubah<BerkasPpdb>(`/ppdb/berkas/${idBerkas}/verifikasi`, body);
export const simpanSeleksi = (id: string, body: { hasil: HasilSeleksi; nilai_seleksi?: number; catatan?: string }) =>
  kirim<SeleksiPpdb>(`/ppdb/pendaftar/${id}/seleksi`, body);
export const finalisasiPendaftar = (id: string, body: { nis: string; nisn?: string }) =>
  kirim<FinalisasiPpdbHasil>(`/ppdb/pendaftar/${id}/finalisasi`, body);
