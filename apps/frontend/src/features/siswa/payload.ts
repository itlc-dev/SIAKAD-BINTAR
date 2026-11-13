import { HUBUNGAN_ORTU_LIST, type ApiFieldError, type HubunganOrtu, type SiswaDetail, type SiswaOrtuRingkas } from '@siakad/shared-types';
import type { NilaiForm } from '../../components/ui/FormBuilder';
import { hariIni } from '../../lib/format';
import { keIsian, teks, teksOpsional } from '../master/util';
import type { BuatSiswaLengkap } from './api';

// Pembentuk payload form siswa (ADM-06). Modul murni agar mudah diuji (BUG-001, BUG-002).
// Backend memakai `forbidNonWhitelisted`: field di luar DTO ditolak 400, jadi hanya field DTO yang boleh dikirim.

/** Body `PATCH /siswa/:id` (`UpdateSiswaDto`): tanpa `nisn` (username akun) dan tanpa `status_siswa` (punya alur sendiri). */
export const bodyUbahSiswa = (n: NilaiForm): Omit<BuatSiswaLengkap, 'nisn'> => ({
  nis: teks(n.nis),
  nama_lengkap: teks(n.nama_lengkap),
  // Opsional di DTO (BUG-017): kosong dihilangkan dari body, bukan dikirim "" (DTO menolak string kosong).
  tempat_lahir: teksOpsional(n.tempat_lahir),
  tanggal_lahir: teks(n.tanggal_lahir),
  jenis_kelamin: teks(n.jenis_kelamin) === 'P' ? 'P' : 'L',
  agama: teksOpsional(n.agama),
  alamat: teksOpsional(n.alamat),
  no_hp: teksOpsional(n.no_hp),
  email: teksOpsional(n.email),
  tahun_masuk: teksOpsional(n.tahun_masuk),
});

/** Pola No HP `CreateSiswaDto`/`UpdateSiswaDto` (`POLA_HP`): angka, `+`, `-`, spasi; 6-20 karakter. Telepon rumah ikut sah. */
export const POLA_NO_HP = /^[0-9+\-\s]{6,20}$/;

/** Validasi klien yang meniru DTO (server tetap penentu). Field opsional di DTO tidak diwajibkan di sini (BUG-017). */
export function periksaSiswa(n: NilaiForm, hari: string = hariIni()): ApiFieldError[] {
  const galat: ApiFieldError[] = [];
  const nisn = teks(n.nisn);
  if (nisn && !/^\d{10}$/.test(nisn)) galat.push({ field: 'nisn', message: 'NISN harus 10 digit angka' });
  const lahir = teks(n.tanggal_lahir);
  if (lahir && lahir > hari) galat.push({ field: 'tanggal_lahir', message: 'Tanggal lahir tidak boleh di masa depan' });
  const email = teks(n.email);
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) galat.push({ field: 'email', message: 'Format email tidak valid' });
  const hp = teks(n.no_hp);
  if (hp && !POLA_NO_HP.test(hp)) galat.push({ field: 'no_hp', message: 'No HP hanya boleh angka, +, -, dan spasi (6-20 karakter)' });
  const masuk = teks(n.tahun_masuk);
  if (masuk && !/^\d{4}$/.test(masuk)) galat.push({ field: 'tahun_masuk', message: 'Tahun masuk harus 4 digit' });
  return galat;
}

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
