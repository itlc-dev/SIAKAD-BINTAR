import { Type } from 'class-transformer';
import { IsIn, IsInt, IsOptional, IsString, Max, MaxLength, Min } from 'class-validator';
import {
  JENJANG_SLUG_LIST,
  STATUS_KONTEN_LIST,
  TINGKAT_PRESTASI_LIST,
  type JenjangSlug,
  type StatusKonten,
  type TingkatPrestasi,
} from '@bintar-cms/types';
import { PaginationQueryDto } from '../../common/utils/pagination.dto';

export class PrestasiQueryDto extends PaginationQueryDto {
  @IsOptional()
  @IsIn(JENJANG_SLUG_LIST)
  slug_jenjang?: JenjangSlug;

  @IsOptional()
  @IsIn(TINGKAT_PRESTASI_LIST)
  tingkat?: TingkatPrestasi;

  @IsOptional()
  @IsIn(STATUS_KONTEN_LIST)
  status?: StatusKonten;
}

export class CreatePrestasiDto {
  @IsString()
  @MaxLength(220)
  judul!: string;

  @IsString()
  @MaxLength(150)
  nama_peraih!: string;

  @IsIn(JENJANG_SLUG_LIST)
  slug_jenjang!: JenjangSlug;

  @IsIn(TINGKAT_PRESTASI_LIST)
  tingkat!: TingkatPrestasi;

  @Type(() => Number)
  @IsInt()
  @Min(1990)
  @Max(2100)
  tahun!: number;

  @IsOptional()
  @IsString()
  tanggal?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(600)
  ringkasan?: string;

  @IsOptional()
  @IsString()
  @MaxLength(255)
  foto_url?: string | null;

  @IsOptional()
  @IsIn(STATUS_KONTEN_LIST)
  status?: StatusKonten;
}

export class UpdatePrestasiDto {
  @IsOptional()
  @IsString()
  @MaxLength(220)
  judul?: string;

  @IsOptional()
  @IsString()
  @MaxLength(150)
  nama_peraih?: string;

  @IsOptional()
  @IsIn(JENJANG_SLUG_LIST)
  slug_jenjang?: JenjangSlug;

  @IsOptional()
  @IsIn(TINGKAT_PRESTASI_LIST)
  tingkat?: TingkatPrestasi;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1990)
  @Max(2100)
  tahun?: number;

  @IsOptional()
  @IsString()
  tanggal?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(600)
  ringkasan?: string;

  @IsOptional()
  @IsString()
  @MaxLength(255)
  foto_url?: string | null;

  @IsOptional()
  @IsIn(STATUS_KONTEN_LIST)
  status?: StatusKonten;
}
