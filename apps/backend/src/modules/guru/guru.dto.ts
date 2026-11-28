import { Transform, Type } from 'class-transformer';
import { IsBoolean, IsEmail, IsIn, IsInt, IsISO8601, IsOptional, IsString, IsUUID, Matches, Max, MaxLength, Min, MinLength } from 'class-validator';
import { FASE_LIST, JENIS_KELAMIN_LIST, JENIS_TENDIK_LIST, PESAN_NO_HP, POLA_NO_HP, type Fase, type JenisKelamin, type JenisTendik } from '@siakad/shared-types';
import { WajibBilaAda } from '../../common/validators/wajib-bila-ada';
import { POLA_USERNAME } from '../user/username';

export const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);
/** Query string "true"/"false" menjadi boolean (ValidationPipe transform tidak mengubahnya sendiri). */
export const keBoolean = ({ value }: { value: unknown }) => (value === 'true' ? true : value === 'false' ? false : value);

export class ListPegawaiQueryDto {
  @IsOptional() @Transform(trim) @IsString() @MaxLength(100) q?: string;
  @IsOptional() @Transform(keBoolean) @IsBoolean() is_active?: boolean;
  /** PRM-18: jabatan (mengandung teks), status kepegawaian (persis), dan ada tidaknya NIP. */
  @IsOptional() @Transform(trim) @IsString() @MaxLength(100) jabatan?: string;
  @IsOptional() @Transform(trim) @IsString() @MaxLength(30) status_kepegawaian?: string;
  @IsOptional() @Transform(keBoolean) @IsBoolean() ada_nip?: boolean;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) page?: number;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(100) limit?: number;
}

/** `GET /guru` (PRM-18, PRM-19): ditambah mapel yang diampu dan fase yang diajar. */
export class ListGuruQueryDto extends ListPegawaiQueryDto {
  @IsOptional() @IsUUID() id_mata_pelajaran?: string;
  @IsOptional() @IsIn(FASE_LIST) fase?: Fase;
}

/** `GET /staf` (PRM-18): ditambah bagian. */
export class ListStafQueryDto extends ListPegawaiQueryDto {
  @IsOptional() @Transform(trim) @IsString() @MaxLength(100) bagian?: string;
}

/** `GET /guru/direktori` (R8 / F3-13 / N11): pencarian data umum guru & staf tanpa data pribadi. */
export class DirektoriTendikQueryDto {
  @IsOptional() @Transform(trim) @IsString() @MaxLength(100) q?: string;
  @IsOptional() @Transform(trim) @IsIn(JENIS_TENDIK_LIST) jenis?: JenisTendik;
  @IsOptional() @Transform(trim) @IsString() @MaxLength(100) jabatan?: string;
  @IsOptional() @IsUUID() id_mata_pelajaran?: string;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) page?: number;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(100) limit?: number;
}

/** Kolom bersama guru dan staf. Batas panjang mengikuti kolom tabel (VarChar). */
export class ProfilPegawaiDto {
  @IsOptional() @Transform(trim) @IsString() @MinLength(1) @MaxLength(30) nip?: string;
  @IsOptional() @Transform(trim) @IsString() @MinLength(1) @MaxLength(100) jabatan?: string;
  @IsOptional() @Transform(trim) @IsString() @MinLength(1) @MaxLength(30) status_kepegawaian?: string;
  // Pola bersama siswa/orang tua (BUG-038): sebelumnya teks apa pun 1-20 karakter lolos, termasuk `abc` dan `------`.
  @IsOptional() @Transform(trim) @Matches(POLA_NO_HP, { message: PESAN_NO_HP }) no_hp?: string;
}

export class CreateGuruDto extends ProfilPegawaiDto {
  @IsOptional() @Matches(POLA_USERNAME, { message: 'username 3-50 karakter: huruf kecil, angka, titik, garis bawah, atau strip' })
  username?: string;
  @IsOptional() @Transform(trim) @IsEmail() @MaxLength(255) email?: string;
  @IsString() @MinLength(8) @MaxLength(72) password!: string;
  @Transform(trim) @IsString() @MinLength(1) @MaxLength(150) nama_lengkap!: string;
  @IsOptional() @Transform(trim) @IsString() @MinLength(1) @MaxLength(30) nuptk?: string;
  @IsOptional() @Transform(trim) @IsString() @MinLength(1) @MaxLength(100) tempat_lahir?: string;
  @IsOptional() @IsISO8601({ strict: true }) @Matches(/^\d{4}-\d{2}-\d{2}$/, { message: 'tanggal_lahir harus berformat YYYY-MM-DD' })
  tanggal_lahir?: string;
  @IsOptional() @IsIn(JENIS_KELAMIN_LIST) jenis_kelamin?: JenisKelamin;
  @IsOptional() @Transform(trim) @IsString() @MinLength(1) @MaxLength(20) agama?: string;
  @IsOptional() @Transform(trim) @IsString() @MinLength(1) @MaxLength(50) pendidikan_terakhir?: string;
}

/**
 * `POST /guru/tautkan` (AJ; BUG-094): menautkan akun yang SUDAH ada (guru di jenjang lain) sebagai guru jenjang ini, tanpa membuat akun
 * kedua. Akun dikenali dari `username` atau `email`. Nama diambil dari akun; kolom profil lain opsional.
 */
export class TautkanGuruDto extends ProfilPegawaiDto {
  @IsOptional() @Transform(trim) @IsString() @MinLength(3) @MaxLength(50) username?: string;
  @IsOptional() @Transform(trim) @IsEmail() @MaxLength(255) email?: string;
  @IsOptional() @Transform(trim) @IsString() @MinLength(1) @MaxLength(30) nuptk?: string;
}

export class UpdateGuruDto extends ProfilPegawaiDto {
  @WajibBilaAda() @Transform(trim) @IsString() @MinLength(1) @MaxLength(150) nama_lengkap?: string;
  @IsOptional() @Transform(trim) @IsEmail() @MaxLength(255) email?: string;
  @IsOptional() @Transform(trim) @IsString() @MinLength(1) @MaxLength(30) nuptk?: string;
  @IsOptional() @Transform(trim) @IsString() @MinLength(1) @MaxLength(100) tempat_lahir?: string;
  @IsOptional() @IsISO8601({ strict: true }) @Matches(/^\d{4}-\d{2}-\d{2}$/, { message: 'tanggal_lahir harus berformat YYYY-MM-DD' })
  tanggal_lahir?: string;
  @IsOptional() @IsIn(JENIS_KELAMIN_LIST) jenis_kelamin?: JenisKelamin;
  @IsOptional() @Transform(trim) @IsString() @MinLength(1) @MaxLength(20) agama?: string;
  @IsOptional() @Transform(trim) @IsString() @MinLength(1) @MaxLength(50) pendidikan_terakhir?: string;
  @WajibBilaAda() @IsBoolean() is_active?: boolean;
}
