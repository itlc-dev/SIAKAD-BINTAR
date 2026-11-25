import { Transform, Type } from 'class-transformer';
import { IsArray, IsBoolean, IsIn, IsInt, IsOptional, IsString, MaxLength, Min } from 'class-validator';
import { JENJANG_SLUG_LIST, type JenjangSlug } from '@bintar-cms/types';
import { PaginationQueryDto } from '../../common/utils/pagination.dto';

export class FasilitasQueryDto extends PaginationQueryDto {
  @IsOptional()
  @IsIn(JENJANG_SLUG_LIST)
  slug_jenjang?: JenjangSlug;

  @IsOptional()
  @Transform(({ value }) => (value === 'true' ? true : value === 'false' ? false : value))
  @IsBoolean()
  aktif?: boolean;
}

export class CreateFasilitasDto {
  @IsString()
  @MaxLength(150)
  judul!: string;

  @IsOptional()
  @IsString()
  @MaxLength(255)
  gambar_url?: string | null;

  @IsOptional()
  @IsArray()
  @IsIn(JENJANG_SLUG_LIST, { each: true })
  jenjang_slugs?: JenjangSlug[];

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  urutan?: number;

  @IsOptional()
  @IsBoolean()
  aktif?: boolean;
}

export class UpdateFasilitasDto {
  @IsOptional()
  @IsString()
  @MaxLength(150)
  judul?: string;

  @IsOptional()
  @IsString()
  @MaxLength(255)
  gambar_url?: string | null;

  @IsOptional()
  @IsArray()
  @IsIn(JENJANG_SLUG_LIST, { each: true })
  jenjang_slugs?: JenjangSlug[];

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  urutan?: number;

  @IsOptional()
  @IsBoolean()
  aktif?: boolean;
}
