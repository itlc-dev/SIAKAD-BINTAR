import { ARSIP_SORT_BY_LIST, ARSIP_SORT_ORDER_LIST, type ArsipSortBy, type ArsipSortOrder } from '@siakad/shared-types';
import { Transform, Type } from 'class-transformer';
import { IsBoolean, IsIn, IsInt, IsOptional, IsString, Matches, Max, MaxLength, Min, MinLength, ValidateIf } from 'class-validator';

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);
const keBoolean = ({ value }: { value: unknown }) => {
  if (value === true || value === 'true' || value === '1') return true;
  if (value === false || value === 'false' || value === '0') return false;
  return value;
};
/** Tahun arsip dalam 4 digit (kolom `tahun` VarChar(4)). */
const POLA_TAHUN = /^\d{4}$/;
const PESAN_TAHUN = 'tahun harus 4 digit, mis. 2026';

export class ListArsipQueryDto {
  @IsOptional() @Transform(trim) @IsString() @MaxLength(100) q?: string;
  @IsOptional() @Transform(trim) @IsString() @MaxLength(50) kategori?: string;
  @IsOptional() @Transform(trim) @Matches(POLA_TAHUN, { message: PESAN_TAHUN }) tahun?: string;
  @IsOptional() @Transform(trim) @IsIn(ARSIP_SORT_BY_LIST) sort_by?: ArsipSortBy;
  @IsOptional() @Transform(trim) @IsIn(ARSIP_SORT_ORDER_LIST) sort_order?: ArsipSortOrder;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) page?: number;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(100) limit?: number;
}

export class BerkasArsipQueryDto {
  @IsOptional() @Transform(keBoolean) @IsBoolean() unduh?: boolean;
}

/**
 * Field teks pada POST /arsip (multipart). `deskripsi` dibatasi 250 karakter: busboy membatasi satu field teks 1024 byte
 * (`StorageService`), dan satu karakter bisa sampai 4 byte.
 */
export class CreateArsipDto {
  @Transform(trim) @IsString() @MinLength(1) @MaxLength(255) judul!: string;
  @Transform(trim) @IsString() @MinLength(1) @MaxLength(50) kategori!: string;
  @IsOptional() @Transform(trim) @IsString() @MinLength(1) @MaxLength(100) nomor_dokumen?: string;
  @IsOptional() @Transform(trim) @Matches(POLA_TAHUN, { message: PESAN_TAHUN }) tahun?: string;
  @IsOptional() @Transform(trim) @IsString() @MinLength(1) @MaxLength(250) deskripsi?: string;
}

/** PATCH: field yang tidak dikirim tidak berubah. `null` mengosongkan kolom yang boleh kosong. Judul dan kategori menolak `null`. */
export class UpdateArsipDto {
  @ValidateIf((_, v) => v !== undefined) @Transform(trim) @IsString() @MinLength(1) @MaxLength(255) judul?: string;
  @ValidateIf((_, v) => v !== undefined) @Transform(trim) @IsString() @MinLength(1) @MaxLength(50) kategori?: string;
  @IsOptional() @Transform(trim) @IsString() @MinLength(1) @MaxLength(100) nomor_dokumen?: string | null;
  @IsOptional() @Transform(trim) @Matches(POLA_TAHUN, { message: PESAN_TAHUN }) tahun?: string | null;
  @IsOptional() @Transform(trim) @IsString() @MinLength(1) @MaxLength(2000) deskripsi?: string | null;
}
