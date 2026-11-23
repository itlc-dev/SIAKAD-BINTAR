import { HUBUNGAN_ORTU_LIST, PESAN_NO_HP, POLA_NO_HP, validasiUsiaSiswa, type ApiFieldError, type HubunganOrtu, type Jenjang, type SiswaDetail, type SiswaOrtuRingkas } from '@siakad/shared-types';
import type { NilaiForm } from '../../components/ui/FormBuilder';
import { hariIni } from '../../lib/format';
import { keIsian, teks, teksNullable, teksOpsional } from '../master/util';
import type { BuatSiswaLengkap, UbahSiswa } from './api';

// Pembentuk payload form siswa (ADM-06). Modul murni agar mudah diuji (BUG-001, BUG-002).
// Backend memakai `forbidNonWhitelisted`: field di luar DTO ditolak 400, jadi hanya field DTO yang boleh dikirim.

/**
 * Body `PATCH /siswa/:id` (`UpdateSiswaDto`): tanpa `nisn` (username akun) dan tanpa `status_siswa` (punya alur sendiri).
 * Kolom opsional yang dikosongkan dikirim `null` supaya benar-benar terhapus; membuangnya dari body membuat nilai lama kembali
 * (BUG-036). Kolom wajib (`nis`, `nama_lengkap`, `tanggal_lahir`, `jenis_kelamin`) tidak pernah `null`.
 */
export const bodyUbahSiswa = (n: NilaiForm): UbahSiswa => ({
  nis: teks(n.nis),
  nama_lengkap: teks(n.nama_lengkap),
  tempat_lahir: teksNullable(n.tempat_lahir),
  tanggal_lahir: teks(n.tanggal_lahir),
  jenis_kelamin: teks(n.jenis_kelamin) === 'P' ? 'P' : 'L',
  agama: teksNullable(n.agama),
  alamat: teksNullable(n.alamat),
  no_hp: teksNullable(n.no_hp),
  email: teksNullable(n.email),
  tahun_masuk: teksNullable(n.tahun_masuk),
});

/** Pola No HP: sumber tunggal di `@siakad/shared-types` (BUG-038), sama dengan DTO backend. */
export { POLA_NO_HP };

/** Validasi klien yang meniru DTO dan aturan usia jenjang (server tetap penentu). Field opsional di DTO tidak diwajibkan di sini (BUG-017, BUG-076). */
export function periksaSiswa(n: NilaiForm, hari: string = hariIni(), jenjang?: Jenjang): ApiFieldError[] {
  const galat: ApiFieldError[] = [];
  const nisn = teks(n.nisn);
  if (nisn && !/^\d{10}$/.test(nisn)) galat.push({ field: 'nisn', message: 'NISN harus 10 digit angka' });
  const lahir = teks(n.tanggal_lahir);
  const lahirMasaDepan = Boolean(lahir && lahir > hari);
  if (lahirMasaDepan) galat.push({ field: 'tanggal_lahir', message: 'Tanggal lahir tidak boleh di masa depan' });
  const email = teks(n.email);
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) galat.push({ field: 'email', message: 'Format email tidak valid' });
  const hp = teks(n.no_hp);
  if (hp && !POLA_NO_HP.test(hp)) galat.push({ field: 'no_hp', message: PESAN_NO_HP });
  const masuk = teks(n.tahun_masuk);
  let tahunMasukSah = true;
  if (masuk && !/^\d{4}$/.test(masuk)) {
    tahunMasukSah = false;
    galat.push({ field: 'tahun_masuk', message: 'Tahun masuk harus 4 digit' });
  } else if (masuk && Number(masuk) > Number(hari.slice(0, 4))) {
    tahunMasukSah = false;
    galat.push({ field: 'tahun_masuk', message: 'Tahun masuk tidak boleh melebihi tahun ini' });
  } else if (masuk && Number(masuk) < 1990) {
    tahunMasukSah = false;
    galat.push({ field: 'tahun_masuk', message: 'Tahun masuk minimal 1990' });
  }
  if (lahir && !lahirMasaDepan && tahunMasukSah) {
    if (jenjang) {
      const pesanUsia = validasiUsiaSiswa(lahir, jenjang, masuk || null, hari);
      if (pesanUsia) galat.push({ field: 'tanggal_lahir', message: pesanUsia });
    } else if (masuk && Number(masuk) < Number(lahir.slice(0, 4))) {
      galat.push({ field: 'tanggal_lahir', message: `Tanggal lahir tidak boleh sesudah tahun masuk (${masuk})` });
    }
  }
  return galat;
}

/** Body `POST /siswa` (`CreateSiswaDto`). `tahun_masuk` string 4 digit, bukan angka. Field opsional kosong dibuang (kolom baru, tidak ada nilai lama). */
export const bodyBuatSiswa = (n: NilaiForm): BuatSiswaLengkap => ({
  nisn: teks(n.nisn),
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

/**
 * Body `PUT /siswa/:id/orang-tua` dari daftar yang sedang diubah. `hubungan` sengaja TIDAK dikirim (BUG-034): sumber kebenarannya data
 * orang tua (halaman Orang Tua/Wali), dan server menyalinnya sendiri.
 */
export const bodySimpanOrtu = (d: SiswaOrtuRingkas[]) => d.map((e) => ({ id_orang_tua: e.id_orang_tua, is_wali_utama: e.is_wali_utama }));

/** Hubungan yang muncul lebih dari sekali padahal hanya boleh satu per siswa (AYAH, IBU), atau null (BUG-034). Server tetap penentu. */
export function hubunganGanda(d: Pick<SiswaOrtuRingkas, 'hubungan'>[]): 'AYAH' | 'IBU' | null {
  for (const h of ['AYAH', 'IBU'] as const) if (d.filter((e) => e.hubungan === h).length > 1) return h;
  return null;
}
