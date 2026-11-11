import { Transform, Type } from 'class-transformer';
import { IsInt, IsNumber, IsOptional, IsString, IsUUID, Max, MaxLength, Min, MinLength, ValidateIf } from 'class-validator';

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);

// SEMENTARA: rentang tahun dan batas harga dipilih sendiri (belum ada aturan di erd.md). Harga mengikuti numeric(15,2).
const TAHUN_MIN = 1900;
const TAHUN_MAKS = 2100;
const HARGA_MAKS = 9_999_999_999_999.99;

export class ListAsetQueryDto {
  @IsOptional() @Transform(trim) @IsString() @MaxLength(100) q?: string;
  @IsOptional() @IsUUID() id_kategori?: string;
  @IsOptional() @IsUUID() id_ruangan?: string;
  @IsOptional() @Transform(trim) @IsString() @MaxLength(15) kondisi?: string;
  @IsOptional() @Transform(trim) @IsString() @MaxLength(15) status?: string;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) page?: number;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(100) limit?: number;
}

/** Batas panjang mengikuti kolom `inventaris_aset` (VarChar). Nilai `kondisi`, `status`, `sumber_dana` teks bebas (GAP-07). */
export class CreateAsetDto {
  @Transform(trim) @IsString() @MinLength(1) @MaxLength(50) kode_aset!: string;
  @Transform(trim) @IsString() @MinLength(1) @MaxLength(200) nama_aset!: string;
  @IsUUID() id_kategori!: string;
  @IsOptional() @IsUUID() id_ruangan?: string;
  @IsOptional() @Transform(trim) @IsString() @MinLength(1) @MaxLength(100) merk?: string;
  @IsOptional() @Type(() => Number) @IsInt() @Min(TAHUN_MIN) @Max(TAHUN_MAKS) tahun_perolehan?: number;
  @IsOptional() @Type(() => Number) @IsNumber({ maxDecimalPlaces: 2 }) @Min(0) @Max(HARGA_MAKS) harga_perolehan?: number;
  @IsOptional() @Transform(trim) @IsString() @MinLength(1) @MaxLength(50) sumber_dana?: string;
  @IsOptional() @Transform(trim) @IsString() @MinLength(1) @MaxLength(15) kondisi?: string;
  @IsOptional() @Transform(trim) @IsString() @MinLength(1) @MaxLength(15) status?: string;
  @IsOptional() @Transform(trim) @IsString() @MinLength(1) @MaxLength(2000) catatan?: string;
}

/**
 * PATCH: field yang tidak dikirim tidak berubah. Kolom yang boleh kosong (ruangan, merk, tahun, harga, sumber dana, catatan)
 * menerima `null` untuk mengosongkannya. Kolom wajib (kode, nama, kategori, kondisi, status) menolak `null`.
 */
export class UpdateAsetDto {
  @ValidateIf((_, v) => v !== undefined) @Transform(trim) @IsString() @MinLength(1) @MaxLength(50) kode_aset?: string;
  @ValidateIf((_, v) => v !== undefined) @Transform(trim) @IsString() @MinLength(1) @MaxLength(200) nama_aset?: string;
  @ValidateIf((_, v) => v !== undefined) @IsUUID() id_kategori?: string;
  @IsOptional() @IsUUID() id_ruangan?: string | null;
  @IsOptional() @Transform(trim) @IsString() @MinLength(1) @MaxLength(100) merk?: string | null;
  @IsOptional() @Type(() => Number) @IsInt() @Min(TAHUN_MIN) @Max(TAHUN_MAKS) tahun_perolehan?: number | null;
  @IsOptional() @Type(() => Number) @IsNumber({ maxDecimalPlaces: 2 }) @Min(0) @Max(HARGA_MAKS) harga_perolehan?: number | null;
  @IsOptional() @Transform(trim) @IsString() @MinLength(1) @MaxLength(50) sumber_dana?: string | null;
  @ValidateIf((_, v) => v !== undefined) @Transform(trim) @IsString() @MinLength(1) @MaxLength(15) kondisi?: string;
  @ValidateIf((_, v) => v !== undefined) @Transform(trim) @IsString() @MinLength(1) @MaxLength(15) status?: string;
  @IsOptional() @Transform(trim) @IsString() @MinLength(1) @MaxLength(2000) catatan?: string | null;
}
