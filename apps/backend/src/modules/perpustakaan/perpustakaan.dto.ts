import {
  JENJANG_LIST,
  KONDISI_EKSEMPLAR_LIST,
  STATUS_PEMINJAMAN_LIST,
  type Jenjang,
  type KondisiEksemplar,
  type StatusPeminjaman,
} from '@siakad/shared-types';
import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
  ValidateIf,
  ValidateNested,
} from 'class-validator';

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);
const trimUpper = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim().toUpperCase() : value);
const keBoolean = ({ value }: { value: unknown }) => {
  if (value === true || value === 'true' || value === '1') return true;
  if (value === false || value === 'false' || value === '0') return false;
  return value;
};

const POLA_KODE = /^[A-Z0-9._-]{2,20}$/;
const POLA_KODE_EKSEMPLAR = /^[A-Z0-9._/-]{2,50}$/;
const POLA_TANGGAL = /^\d{4}-\d{2}-\d{2}$/;
const STATUS_EKSEMPLAR_UBAH = ['TERSEDIA', 'HILANG', 'RUSAK'] as const;

export class ListKategoriBukuQueryDto {
  @IsOptional() @Transform(trim) @IsString() @MaxLength(100) q?: string;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) page?: number;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(100) limit?: number;
}

export class CreateKategoriBukuDto {
  @Transform(trimUpper) @Matches(POLA_KODE, { message: 'kode_kategori 2-20 karakter: huruf kapital, angka, titik, garis bawah, atau strip' })
  kode_kategori!: string;
  @Transform(trim) @IsString() @MinLength(2) @MaxLength(100) nama_kategori!: string;
}

export class UpdateKategoriBukuDto {
  @ValidateIf((_, v) => v !== undefined)
  @Transform(trimUpper)
  @Matches(POLA_KODE, { message: 'kode_kategori 2-20 karakter: huruf kapital, angka, titik, garis bawah, atau strip' })
  kode_kategori?: string;

  @ValidateIf((_, v) => v !== undefined) @Transform(trim) @IsString() @MinLength(2) @MaxLength(100) nama_kategori?: string;
}

export class ListBukuQueryDto {
  @IsOptional() @Transform(trim) @IsString() @MaxLength(100) q?: string;
  @IsOptional() @IsUUID() id_kategori?: string;
  @IsOptional() @Transform(keBoolean) @IsBoolean() tersedia?: boolean;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) page?: number;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(100) limit?: number;
}

export class CreateBukuDto {
  @IsUUID() id_kategori!: string;
  @Transform(trim) @IsString() @MinLength(1) @MaxLength(255) judul!: string;
  @IsOptional() @Transform(trim) @IsString() @MinLength(4) @MaxLength(20) isbn?: string;
  @IsOptional() @Transform(trim) @IsString() @MinLength(1) @MaxLength(150) pengarang?: string;
  @IsOptional() @Transform(trim) @IsString() @MinLength(1) @MaxLength(150) penerbit?: string;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1900) @Max(2100) tahun_terbit?: number;
  @IsOptional() @Transform(trim) @IsString() @MinLength(1) @MaxLength(50) lokasi_rak?: string;
}

export class UpdateBukuDto {
  @ValidateIf((_, v) => v !== undefined) @IsUUID() id_kategori?: string;
  @ValidateIf((_, v) => v !== undefined) @Transform(trim) @IsString() @MinLength(1) @MaxLength(255) judul?: string;
  @IsOptional() @ValidateIf((_, v) => v !== null) @Transform(trim) @IsString() @MinLength(4) @MaxLength(20) isbn?: string | null;
  @IsOptional() @ValidateIf((_, v) => v !== null) @Transform(trim) @IsString() @MinLength(1) @MaxLength(150) pengarang?: string | null;
  @IsOptional() @ValidateIf((_, v) => v !== null) @Transform(trim) @IsString() @MinLength(1) @MaxLength(150) penerbit?: string | null;
  @IsOptional() @ValidateIf((_, v) => v !== null) @Type(() => Number) @IsInt() @Min(1900) @Max(2100) tahun_terbit?: number | null;
  @IsOptional() @ValidateIf((_, v) => v !== null) @Transform(trim) @IsString() @MinLength(1) @MaxLength(50) lokasi_rak?: string | null;
}

export class CreateEksemplarDto {
  @Transform(trimUpper)
  @Matches(POLA_KODE_EKSEMPLAR, { message: 'kode_eksemplar 2-50 karakter: huruf kapital, angka, titik, garis miring, garis bawah, atau strip' })
  kode_eksemplar!: string;

  @IsOptional() @Transform(trimUpper) @IsIn(KONDISI_EKSEMPLAR_LIST) kondisi?: KondisiEksemplar;
}

export class UpdateEksemplarDto {
  @ValidateIf((_, v) => v !== undefined) @Transform(trimUpper) @IsIn(KONDISI_EKSEMPLAR_LIST) kondisi?: KondisiEksemplar;
  @ValidateIf((_, v) => v !== undefined) @Transform(trimUpper) @IsIn(STATUS_EKSEMPLAR_UBAH) status?: (typeof STATUS_EKSEMPLAR_UBAH)[number];
}

export class CariEksemplarQueryDto {
  @Transform(trimUpper)
  @Matches(POLA_KODE_EKSEMPLAR, { message: 'kode 2-50 karakter: huruf kapital, angka, titik, garis miring, garis bawah, atau strip' })
  kode!: string;
}

export class ListPeminjamQueryDto {
  @IsOptional() @Transform(trim) @IsString() @MaxLength(100) q?: string;
  @IsOptional() @Transform(trimUpper) @IsIn(JENJANG_LIST) jenjang?: Jenjang;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(50) limit?: number;
}

export class ListPeminjamanQueryDto {
  @IsOptional() @Transform(trimUpper) @IsIn(STATUS_PEMINJAMAN_LIST) status?: StatusPeminjaman;
  @IsOptional() @Transform(trimUpper) @IsIn(JENJANG_LIST) jenjang?: Jenjang;
  @IsOptional() @IsUUID() id_peminjam?: string;
  @IsOptional() @Transform(keBoolean) @IsBoolean() terlambat?: boolean;
  @IsOptional() @Transform(trim) @IsString() @MaxLength(100) q?: string;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) page?: number;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(100) limit?: number;
}

export class ListPeminjamanSayaQueryDto {
  @IsOptional() @Transform(trimUpper) @IsIn(STATUS_PEMINJAMAN_LIST) status?: StatusPeminjaman;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) page?: number;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(100) limit?: number;
}

export class CreatePeminjamanDto {
  @IsUUID() id_peminjam!: string;
  @IsOptional() @IsUUID() id_eksemplar?: string;
  @IsOptional() @Transform(trimUpper) @Matches(POLA_KODE_EKSEMPLAR) kode_eksemplar?: string;
  @IsOptional() @Transform(trimUpper) @IsIn(JENJANG_LIST) kode_jenjang?: Jenjang;
  @IsOptional() @Matches(POLA_TANGGAL, { message: 'tgl_wajib_kembali harus berformat YYYY-MM-DD' }) tgl_wajib_kembali?: string;
  @IsOptional() @Transform(trim) @IsString() @MaxLength(500) catatan?: string;
}

export class KembalikanPeminjamanDto {
  @IsOptional() @Transform(trimUpper) @IsIn(KONDISI_EKSEMPLAR_LIST) kondisi?: KondisiEksemplar;
  @IsOptional() @Transform(trim) @IsString() @MaxLength(500) catatan?: string;
}

export class ImportBukuBarisDto {
  @Transform(trimUpper) @Matches(POLA_KODE) kode_kategori!: string;
  @IsOptional() @Transform(trim) @IsString() @MinLength(2) @MaxLength(100) nama_kategori?: string;
  @Transform(trim) @IsString() @MinLength(1) @MaxLength(255) judul!: string;
  @IsOptional() @Transform(trim) @IsString() @MinLength(4) @MaxLength(20) isbn?: string;
  @IsOptional() @Transform(trim) @IsString() @MinLength(1) @MaxLength(150) pengarang?: string;
  @IsOptional() @Transform(trim) @IsString() @MinLength(1) @MaxLength(150) penerbit?: string;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1900) @Max(2100) tahun_terbit?: number;
  @IsOptional() @Transform(trim) @IsString() @MinLength(1) @MaxLength(50) lokasi_rak?: string;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(50)
  @Transform(({ value }: { value: unknown }) => (Array.isArray(value) ? value.map((v) => (typeof v === 'string' ? v.trim().toUpperCase() : v)) : value))
  @Matches(POLA_KODE_EKSEMPLAR, { each: true })
  kode_eksemplar?: string[];
}

export class ImportBukuDto {
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(200)
  @ValidateNested({ each: true })
  @Type(() => ImportBukuBarisDto)
  items!: ImportBukuBarisDto[];
}
