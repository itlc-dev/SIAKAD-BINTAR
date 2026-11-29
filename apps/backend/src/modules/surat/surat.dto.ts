import { JENIS_SURAT_LIST, STATUS_SURAT_LIST, type JenisSurat, type StatusSurat } from '@siakad/shared-types';
import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsObject,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
  ValidateIf,
} from 'class-validator';

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);
const trimUpper = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim().toUpperCase() : value);
const keBoolean = ({ value }: { value: unknown }) => {
  if (value === true || value === 'true' || value === '1') return true;
  if (value === false || value === 'false' || value === '0') return false;
  return value;
};

const POLA_KODE_TEMPLATE = /^[A-Z0-9_-]{2,50}$/;
const POLA_PLACEHOLDER = /^[a-zA-Z0-9_]{1,50}$/;

export class ListTemplateSuratQueryDto {
  @IsOptional() @Transform(trim) @IsString() @MaxLength(100) q?: string;
  @IsOptional() @Transform(trimUpper) @IsIn(JENIS_SURAT_LIST) jenis_surat?: JenisSurat;
  @IsOptional() @Transform(keBoolean) @IsBoolean() is_active?: boolean;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) page?: number;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(100) limit?: number;
}

export class CreateTemplateSuratDto {
  @Transform(trimUpper)
  @Matches(POLA_KODE_TEMPLATE, { message: 'kode_template 2-50 karakter: huruf kapital, angka, garis bawah, atau strip' })
  kode_template!: string;

  @Transform(trim) @IsString() @MinLength(3) @MaxLength(150) nama_template!: string;
  @Transform(trimUpper) @IsIn(JENIS_SURAT_LIST) jenis_surat!: JenisSurat;
  @IsString() @MinLength(10) @MaxLength(50000) template_html!: string;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(50)
  @Matches(POLA_PLACEHOLDER, { each: true, message: 'nama placeholder hanya boleh huruf, angka, atau garis bawah (maks 50 karakter)' })
  placeholder_fields?: string[];

  @IsOptional() @IsBoolean() is_active?: boolean;
}

export class UpdateTemplateSuratDto {
  @ValidateIf((_, v) => v !== undefined) @Transform(trim) @IsString() @MinLength(3) @MaxLength(150) nama_template?: string;
  @ValidateIf((_, v) => v !== undefined) @Transform(trimUpper) @IsIn(JENIS_SURAT_LIST) jenis_surat?: JenisSurat;
  @ValidateIf((_, v) => v !== undefined) @IsString() @MinLength(10) @MaxLength(50000) template_html?: string;

  @ValidateIf((_, v) => v !== undefined)
  @IsArray()
  @ArrayMaxSize(50)
  @Matches(POLA_PLACEHOLDER, { each: true, message: 'nama placeholder hanya boleh huruf, angka, atau garis bawah (maks 50 karakter)' })
  placeholder_fields?: string[];

  @ValidateIf((_, v) => v !== undefined) @IsBoolean() is_active?: boolean;
}

export class ListSuratQueryDto {
  @IsOptional() @Transform(trim) @IsString() @MaxLength(100) q?: string;
  @IsOptional() @Transform(trimUpper) @IsIn(STATUS_SURAT_LIST) status?: StatusSurat;
  @IsOptional() @Transform(trimUpper) @IsIn(JENIS_SURAT_LIST) jenis_surat?: JenisSurat;
  @IsOptional() @IsUUID() id_siswa?: string;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) page?: number;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(100) limit?: number;
}

export class ListSuratSayaQueryDto {
  @IsOptional() @IsUUID() id_siswa?: string;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) page?: number;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(100) limit?: number;
}

export class CreateSuratDto {
  @IsUUID() id_template!: string;
  @IsOptional() @IsUUID() id_siswa?: string;
  @IsOptional() @IsObject() data_isian?: Record<string, unknown>;
}

export class UpdateSuratDto {
  @ValidateIf((_, v) => v !== undefined) @IsUUID() id_template?: string;
  @IsOptional() @ValidateIf((_, v) => v !== null) @IsUUID() id_siswa?: string | null;
  @ValidateIf((_, v) => v !== undefined) @IsObject() data_isian?: Record<string, unknown>;
}
