import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize, IsArray, IsBoolean, IsEmail, IsIn, IsInt, IsObject, IsOptional, IsString, IsUUID, Matches, Max, MaxLength, Min,
  MinLength, ValidateBy, ValidateNested, buildMessage,
} from 'class-validator';
import { WajibBilaAda } from '../../common/validators/wajib-bila-ada';
import { HUBUNGAN_ORTU_LIST, JENIS_KELAMIN_LIST, PESAN_NO_HP, POLA_NO_HP, STATUS_SISWA_LIST, type StatusSiswa } from '@siakad/shared-types';

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);
const POLA_TANGGAL = /^\d{4}-\d{2}-\d{2}$/;
const PESAN_TANGGAL = 'Format tanggal YYYY-MM-DD';

/** Tahun masuk 4 digit dan wajar: 1990 s.d. tahun ini, tidak boleh melebihi tahun sekarang (BUG-030). Tanpa batas, `2099` lolos. */
function TahunMasukWajar() {
  return ValidateBy({
    name: 'tahunMasukWajar',
    validator: {
      validate: (v: unknown) =>
        typeof v === 'string' && /^\d{4}$/.test(v) && Number(v) >= 1990 && Number(v) <= new Date().getFullYear(),
      defaultMessage: buildMessage(() => 'tahun_masuk harus 4 digit, 1990 s.d. tahun ini'),
    },
  });
}

class PaginasiQueryDto {
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) page?: number;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(100) limit?: number;
}

export class ListSiswaQueryDto extends PaginasiQueryDto {
  @IsOptional() @IsUUID() id_rombel?: string;
  @IsOptional() @IsIn(STATUS_SISWA_LIST) status_siswa?: string;
  /** PRM-08: tahun masuk (4 digit), tingkat kelas penempatan AKTIF, jenis kelamin, dan agama. */
  @IsOptional() @Matches(/^\d{4}$/, { message: 'tahun_masuk harus 4 digit' }) tahun_masuk?: string;
  @IsOptional() @Transform(trim) @IsString() @MaxLength(5) tingkat?: string;
  @IsOptional() @IsIn(JENIS_KELAMIN_LIST) jenis_kelamin?: string;
  @IsOptional() @Transform(trim) @IsString() @MaxLength(20) agama?: string;
  /**
   * BUG-077: `true` = hanya siswa AKTIF yang belum punya penempatan AKTIF di rombel pada `id_semester` (bawaan: semester aktif),
   * yaitu siswa yang masih perlu ditempatkan. Siswa tanpa rombel tidak mendapat tagihan, jadwal, dan nomor peserta ujian.
   */
  @IsOptional() @Transform(({ value }) => value === true || value === 'true') @IsBoolean() belum_berrombel?: boolean;
  @IsOptional() @IsUUID() id_semester?: string;
  /** Mencari nama (indeks trigram, SK1), serta awalan NISN atau NIS. */
  @IsOptional() @Transform(trim) @IsString() @MaxLength(100) q?: string;
}

/** `nisn` wajib: menjadi username akun siswa (USL-010, USL-012). `tanggal_lahir` wajib: dasar sandi awal (USL-012). */
export class CreateSiswaDto {
  @Matches(/^\d{10}$/, { message: 'nisn harus 10 digit angka' }) nisn!: string;
  @Transform(trim) @IsString() @MinLength(1) @MaxLength(20) nis!: string;
  @Transform(trim) @IsString() @MinLength(1) @MaxLength(150) nama_lengkap!: string;
  @IsOptional() @Transform(trim) @IsString() @MinLength(1) @MaxLength(30) nama_panggilan?: string;
  @IsOptional() @Transform(trim) @IsString() @MinLength(1) @MaxLength(100) tempat_lahir?: string;
  @Matches(POLA_TANGGAL, { message: PESAN_TANGGAL }) tanggal_lahir!: string;
  @IsIn(JENIS_KELAMIN_LIST) jenis_kelamin!: string;
  @IsOptional() @Transform(trim) @IsString() @MinLength(1) @MaxLength(20) agama?: string;
  @IsOptional() @Transform(trim) @IsString() @MinLength(1) @MaxLength(500) alamat?: string;
  @IsOptional() @Matches(/^\d{2}(\.\d{2}){2}\.\d{4}$/, { message: 'kode_wilayah desa/kelurahan, mis. 12.71.01.1001' }) kode_wilayah?: string;
  @IsOptional() @Matches(POLA_NO_HP, { message: PESAN_NO_HP }) no_hp?: string;
  @IsOptional() @Transform(trim) @IsEmail() @MaxLength(255) email?: string;
  @IsOptional() @TahunMasukWajar() tahun_masuk?: string;
  @IsOptional() @IsObject() atribut_spesifik?: Record<string, unknown>;
}

/** `nisn` tidak bisa diubah (username akun). `status_siswa` diubah lewat `PATCH /siswa/:id/status`. */
export class UpdateSiswaDto {
  @WajibBilaAda() @Transform(trim) @IsString() @MinLength(1) @MaxLength(20) nis?: string;
  @WajibBilaAda() @Transform(trim) @IsString() @MinLength(1) @MaxLength(150) nama_lengkap?: string;
  @IsOptional() @Transform(trim) @IsString() @MinLength(1) @MaxLength(30) nama_panggilan?: string;
  @IsOptional() @Transform(trim) @IsString() @MinLength(1) @MaxLength(100) tempat_lahir?: string;
  @WajibBilaAda() @Matches(POLA_TANGGAL, { message: PESAN_TANGGAL }) tanggal_lahir?: string;
  @WajibBilaAda() @IsIn(JENIS_KELAMIN_LIST) jenis_kelamin?: string;
  @IsOptional() @Transform(trim) @IsString() @MinLength(1) @MaxLength(20) agama?: string;
  @IsOptional() @Transform(trim) @IsString() @MinLength(1) @MaxLength(500) alamat?: string;
  @IsOptional() @Matches(/^\d{2}(\.\d{2}){2}\.\d{4}$/, { message: 'kode_wilayah desa/kelurahan, mis. 12.71.01.1001' }) kode_wilayah?: string;
  @IsOptional() @Matches(POLA_NO_HP, { message: PESAN_NO_HP }) no_hp?: string;
  @IsOptional() @Transform(trim) @IsEmail() @MaxLength(255) email?: string;
  @IsOptional() @TahunMasukWajar() tahun_masuk?: string;
  @IsOptional() @IsObject() atribut_spesifik?: Record<string, unknown>;
}

/** `PATCH /siswa/:id/status`: ubah status siswa (Aktif, Lulus, Pindah, Keluar, Dikeluarkan) alih-alih menghapus data. */
export class UbahStatusSiswaDto {
  @Transform(trim) @IsIn(STATUS_SISWA_LIST) status_siswa!: StatusSiswa;
  @IsOptional() @Transform(trim) @IsString() @MaxLength(500) alasan?: string;
}

/** `DELETE /siswa/:id`: wajib konfirmasi ganda (ketik ulang NISN atau nama lengkap siswa) + alasan opsional untuk audit log. */
export class HapusSiswaDto {
  @Transform(trim) @IsString() @MinLength(1) @MaxLength(150) konfirmasi!: string;
  @IsOptional() @Transform(trim) @IsString() @MaxLength(500) alasan?: string;
}

// ─── Orang tua ──────────────────────────────────────────────────────────────────────────────────

export class ListOrangTuaQueryDto extends PaginasiQueryDto {
  @IsOptional() @Transform(trim) @IsString() @MaxLength(100) q?: string;
}

export class CreateOrangTuaDto {
  @Transform(trim) @IsString() @MinLength(1) @MaxLength(150) nama_lengkap!: string;
  @IsOptional() @IsIn(HUBUNGAN_ORTU_LIST) hubungan?: string;
  @IsOptional() @Transform(trim) @IsString() @MinLength(1) @MaxLength(100) pekerjaan?: string;
  @IsOptional() @Transform(trim) @IsString() @MinLength(1) @MaxLength(50) pendidikan_terakhir?: string;
  @IsOptional() @Matches(POLA_NO_HP, { message: PESAN_NO_HP }) no_hp?: string;
  @IsOptional() @Transform(trim) @IsEmail() @MaxLength(255) email?: string;
  @IsOptional() @Transform(trim) @IsString() @MinLength(1) @MaxLength(500) alamat?: string;
  @IsOptional() @Type(() => Number) @IsInt() @Min(0) @Max(999_999_999_999) penghasilan_bulanan?: number;
}

/**
 * PATCH /orang-tua/:id (USL-025, BUG-008). Hanya kolom yang dikirim yang berubah. `nik` dan `id_user` sengaja tidak ada:
 * `forbidNonWhitelisted` menolaknya 400 (NIK di F3-10, akun orang tua dari `bulk-generate` Tahap 2).
 */
export class UpdateOrangTuaDto {
  @WajibBilaAda() @Transform(trim) @IsString() @MinLength(1) @MaxLength(150) nama_lengkap?: string;
  @IsOptional() @IsIn(HUBUNGAN_ORTU_LIST) hubungan?: string;
  @IsOptional() @Transform(trim) @IsString() @MinLength(1) @MaxLength(100) pekerjaan?: string;
  @IsOptional() @Transform(trim) @IsString() @MinLength(1) @MaxLength(50) pendidikan_terakhir?: string;
  @IsOptional() @Matches(POLA_NO_HP, { message: PESAN_NO_HP }) no_hp?: string;
  @IsOptional() @Transform(trim) @IsEmail() @MaxLength(255) email?: string;
  @IsOptional() @Transform(trim) @IsString() @MinLength(1) @MaxLength(500) alamat?: string;
  @IsOptional() @Type(() => Number) @IsInt() @Min(0) @Max(999_999_999_999) penghasilan_bulanan?: number;
}

export class SiswaOrtuItemDto {
  @IsUUID() id_orang_tua!: string;
  @IsOptional() @IsIn(HUBUNGAN_ORTU_LIST) hubungan?: string;
  @IsOptional() @IsBoolean() is_wali_utama?: boolean;
}

/** Menggantikan seluruh daftar orang tua siswa. Daftar kosong melepas semuanya; daftar berisi wajib punya tepat satu wali utama. */
export class SetOrtuSiswaDto {
  @IsArray() @ArrayMaxSize(6) @ValidateNested({ each: true }) @Type(() => SiswaOrtuItemDto) orang_tua!: SiswaOrtuItemDto[];
}

/** `PUT /orang-tua/:id/nik` (F3-10): validasi 16 digit angka sebelum dikirim ke `sp_simpan_nik_ortu`. */
export class SimpanNikOrangTuaDto {
  @Transform(trim) @Matches(/^\d{16}$/, { message: 'NIK harus 16 digit angka' }) nik!: string;
}
