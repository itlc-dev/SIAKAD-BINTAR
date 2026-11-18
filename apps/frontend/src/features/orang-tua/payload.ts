import { PESAN_NO_HP, POLA_NO_HP, type ApiFieldError, type HubunganOrtu, type OrangTua } from '@siakad/shared-types';
import type { NilaiForm } from '../../components/ui/FormBuilder';
import { angkaNullable, angkaOpsional, keIsian, teks, teksNullable, teksOpsional } from '../master/util';

// Pembentuk payload form orang tua/wali (ADM-09). Modul murni agar mudah diuji (BUG-008).
// `CreateOrangTuaDto` dan `UpdateOrangTuaDto` (USL-025) memuat field yang sama dan TANPA `nik`: `forbidNonWhitelisted` menolak NIK 400
// (NIK dikerjakan F3-10, `55_nik.sql`). Tidak ada `DELETE /orang-tua/:id`.

/** Body POST (`mode` 'tambah': kolom kosong dibuang) dan PATCH (`mode` 'ubah': kolom kosong `null` supaya benar-benar terhapus, BUG-036). */
export interface BodyOrangTua {
  nama_lengkap: string;
  hubungan?: HubunganOrtu | null;
  pekerjaan?: string | null;
  no_hp?: string | null;
  email?: string | null;
  alamat?: string | null;
  penghasilan_bulanan?: number | null;
}

export const bodyOrangTua = (n: NilaiForm, mode: 'tambah' | 'ubah' = 'tambah'): BodyOrangTua => {
  if (mode === 'ubah') {
    return {
      nama_lengkap: teks(n.nama_lengkap),
      hubungan: teksNullable(n.hubungan) as HubunganOrtu | null,
      pekerjaan: teksNullable(n.pekerjaan),
      no_hp: teksNullable(n.no_hp),
      email: teksNullable(n.email),
      alamat: teksNullable(n.alamat),
      penghasilan_bulanan: angkaNullable(n.penghasilan_bulanan),
    };
  }
  return {
    nama_lengkap: teks(n.nama_lengkap),
    hubungan: teksOpsional(n.hubungan) as HubunganOrtu | undefined,
    pekerjaan: teksOpsional(n.pekerjaan),
    no_hp: teksOpsional(n.no_hp),
    email: teksOpsional(n.email),
    alamat: teksOpsional(n.alamat),
    penghasilan_bulanan: angkaOpsional(n.penghasilan_bulanan),
  };
};

export const dariOrangTua = (o: OrangTua): NilaiForm => ({
  nama_lengkap: o.nama_lengkap,
  hubungan: keIsian(o.hubungan),
  pekerjaan: keIsian(o.pekerjaan),
  no_hp: keIsian(o.no_hp),
  email: keIsian(o.email),
  alamat: keIsian(o.alamat),
  penghasilan_bulanan: keIsian(o.penghasilan_bulanan),
});

/** Validasi klien yang meniru DTO (server tetap penentu). */
export function periksaOrangTua(n: NilaiForm): ApiFieldError[] {
  const galat: ApiFieldError[] = [];
  const hp = teks(n.no_hp);
  if (hp && !POLA_NO_HP.test(hp)) galat.push({ field: 'no_hp', message: PESAN_NO_HP });
  const email = teks(n.email);
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) galat.push({ field: 'email', message: 'Format email tidak valid' });
  const gaji = angkaOpsional(n.penghasilan_bulanan);
  if (gaji !== undefined && !Number.isNaN(gaji) && (!Number.isInteger(gaji) || gaji < 0 || gaji > 999_999_999_999)) {
    galat.push({ field: 'penghasilan_bulanan', message: 'Penghasilan harus bilangan bulat rupiah, 0 sampai 999.999.999.999' });
  }
  return galat;
}
