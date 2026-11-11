import { HUBUNGAN_ORTU_LIST, type HubunganOrtu, type SiswaDetail, type SiswaOrtuRingkas } from '@siakad/shared-types';
import type { NilaiForm } from '../../components/ui/FormBuilder';
import { keIsian, teks, teksOpsional } from '../master/util';
import type { BuatSiswaLengkap } from './api';

// Pembentuk payload form siswa (ADM-06). Modul murni agar mudah diuji (BUG-001, BUG-002).
// Backend memakai `forbidNonWhitelisted`: field di luar DTO ditolak 400, jadi hanya field DTO yang boleh dikirim.

/** Body `PATCH /siswa/:id` (`UpdateSiswaDto`): tanpa `nisn` (username akun) dan tanpa `status_siswa` (punya alur sendiri). */
export const bodyUbahSiswa = (n: NilaiForm): Omit<BuatSiswaLengkap, 'nisn'> => ({
  nis: teks(n.nis),
  nama_lengkap: teks(n.nama_lengkap),
  tempat_lahir: teks(n.tempat_lahir),
  tanggal_lahir: teks(n.tanggal_lahir),
  jenis_kelamin: teks(n.jenis_kelamin) === 'P' ? 'P' : 'L',
  agama: teks(n.agama),
  alamat: teksOpsional(n.alamat),
  no_hp: teksOpsional(n.no_hp),
  email: teksOpsional(n.email),
  tahun_masuk: teks(n.tahun_masuk),
});

/** Body `POST /siswa` (`CreateSiswaDto`). `tahun_masuk` string 4 digit, bukan angka. */
export const bodyBuatSiswa = (n: NilaiForm): BuatSiswaLengkap => ({ nisn: teks(n.nisn), ...bodyUbahSiswa(n) });

/** Isi awal form ubah. Kolom nullable di kontrak menjadi '' (bukan teks "null"). */
export const dariDetail = (s: SiswaDetail): NilaiForm => ({
  nisn: keIsian(s.nisn),
  nis: s.nis,
  nama_lengkap: s.nama_lengkap,
  tempat_lahir: keIsian(s.tempat_lahir),
  tanggal_lahir: keIsian(s.tanggal_lahir),
  jenis_kelamin: s.jenis_kelamin,
  agama: keIsian(s.agama),
  alamat: keIsian(s.alamat),
  no_hp: keIsian(s.no_hp),
  email: keIsian(s.email),
  tahun_masuk: keIsian(s.tahun_masuk),
});

/** Hubungan di luar AYAH/IBU/WALI (mis. data master lama) menjadi null, karena `SiswaOrtuItemDto` hanya menerima ketiganya. */
export const keHubungan = (v: string | null | undefined): HubunganOrtu | null => HUBUNGAN_ORTU_LIST.find((h) => h === v) ?? null;

/** Body `PUT /siswa/:id/orang-tua` dari daftar yang sedang diubah. Hanya field `SiswaOrtuItemDto`. */
export const bodySimpanOrtu = (d: SiswaOrtuRingkas[]) =>
  d.map((e) => ({ id_orang_tua: e.id_orang_tua, hubungan: keHubungan(e.hubungan), is_wali_utama: e.is_wali_utama }));
