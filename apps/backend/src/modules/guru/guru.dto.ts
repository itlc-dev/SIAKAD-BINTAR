import { Transform, Type } from 'class-transformer';
import { IsBoolean, IsEmail, IsIn, IsInt, IsISO8601, IsOptional, IsString, Matches, Max, MaxLength, Min, MinLength } from 'class-validator';
import { JENIS_KELAMIN_LIST, PESAN_NO_HP, POLA_NO_HP, type JenisKelamin } from '@siakad/shared-types';
import { WajibBilaAda } from '../../common/validators/wajib-bila-ada';
import { POLA_USERNAME } from '../user/username';

export const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);
/** Query string "true"/"false" menjadi boolean (ValidationPipe transform tidak mengubahnya sendiri). */
export const keBoolean = ({ value }: { value: unknown }) => (value === 'true' ? true : value === 'false' ? false : value);

export class ListPegawaiQueryDto {
  @IsOptional() @Transform(trim) @IsString() @MaxLength(100) q?: string;
  @IsOptional() @Transform(keBoolean) @IsBoolean() is_active?: boolean;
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
