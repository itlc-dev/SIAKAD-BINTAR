import {
  JENJANG_LIST,
  KATEGORI_PENGUMUMAN_LIST,
  STATUS_PENGUMUMAN_LIST,
  TARGET_PERAN_PENGUMUMAN_LIST,
  type Jenjang,
  type KategoriPengumuman,
  type StatusPengumuman,
  type TargetPeranPengumuman,
} from '@siakad/shared-types';
import { Transform, Type } from 'class-transformer';
import {
  IsBoolean,
  IsIn,
  IsInt,
  IsISO8601,
  IsOptional,
  IsString,
  IsUUID,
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

const JENJANG_FILTER = [...JENJANG_LIST, 'YAYASAN'] as const;

export class ListPengumumanQueryDto {
  @IsOptional() @Transform(trimUpper) @IsIn(KATEGORI_PENGUMUMAN_LIST) kategori?: KategoriPengumuman;
  @IsOptional() @Transform(trimUpper) @IsIn(TARGET_PERAN_PENGUMUMAN_LIST) target_peran?: TargetPeranPengumuman;
  @IsOptional() @Transform(trimUpper) @IsIn(STATUS_PENGUMUMAN_LIST) status?: StatusPengumuman;
  @IsOptional() @Transform(trimUpper) @IsIn(JENJANG_FILTER) jenjang?: Jenjang | 'YAYASAN';
  @IsOptional() @Transform(keBoolean) @IsBoolean() khusus_jenjang?: boolean;
  @IsOptional() @IsUUID() id_rombel?: string;
  @IsOptional() @Transform(keBoolean) @IsBoolean() kelola?: boolean;
  @IsOptional() @Transform(trim) @IsString() @MaxLength(100) q?: string;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) page?: number;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(100) limit?: number;
}

export class CreatePengumumanDto {
  @Transform(trim) @IsString() @MinLength(3) @MaxLength(200) judul!: string;
  @Transform(trim) @IsString() @MinLength(5) @MaxLength(10000) isi!: string;
  @IsOptional() @Transform(trimUpper) @IsIn(KATEGORI_PENGUMUMAN_LIST) kategori?: KategoriPengumuman;
  @IsOptional() @Transform(trimUpper) @IsIn(TARGET_PERAN_PENGUMUMAN_LIST) target_peran?: TargetPeranPengumuman;
  @IsOptional() @ValidateIf((_, v) => v !== null) @Transform(trimUpper) @IsIn(JENJANG_LIST) kode_jenjang?: Jenjang | null;
  @IsOptional() @ValidateIf((_, v) => v !== null) @IsUUID() id_rombel?: string | null;
  @IsOptional() @IsBoolean() disematkan?: boolean;
  @IsOptional() @Transform(trimUpper) @IsIn(STATUS_PENGUMUMAN_LIST) status?: StatusPengumuman;
  @IsOptional() @ValidateIf((_, v) => v !== null) @IsISO8601() kedaluwarsa_pada?: string | null;
}

export class UpdatePengumumanDto {
  @ValidateIf((_, v) => v !== undefined) @Transform(trim) @IsString() @MinLength(3) @MaxLength(200) judul?: string;
  @ValidateIf((_, v) => v !== undefined) @Transform(trim) @IsString() @MinLength(5) @MaxLength(10000) isi?: string;
  @ValidateIf((_, v) => v !== undefined) @Transform(trimUpper) @IsIn(KATEGORI_PENGUMUMAN_LIST) kategori?: KategoriPengumuman;
  @ValidateIf((_, v) => v !== undefined) @Transform(trimUpper) @IsIn(TARGET_PERAN_PENGUMUMAN_LIST) target_peran?: TargetPeranPengumuman;
  @IsOptional() @ValidateIf((_, v) => v !== null) @Transform(trimUpper) @IsIn(JENJANG_LIST) kode_jenjang?: Jenjang | null;
  @IsOptional() @ValidateIf((_, v) => v !== null) @IsUUID() id_rombel?: string | null;
  @ValidateIf((_, v) => v !== undefined) @IsBoolean() disematkan?: boolean;
  @ValidateIf((_, v) => v !== undefined) @Transform(trimUpper) @IsIn(STATUS_PENGUMUMAN_LIST) status?: StatusPengumuman;
  @IsOptional() @ValidateIf((_, v) => v !== null) @IsISO8601() kedaluwarsa_pada?: string | null;
}
