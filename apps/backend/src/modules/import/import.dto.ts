import { Transform, Type } from 'class-transformer';
import { IsIn, IsInt, IsOptional, IsString, Max, MaxLength, Min } from 'class-validator';
import { JENIS_IMPOR_LIST, type JenisImpor } from '@siakad/shared-types';

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);

export class UnggahImporQueryDto {
  @IsIn(JENIS_IMPOR_LIST) jenis!: JenisImpor;
  @IsOptional() @Transform(trim) @IsString() @MaxLength(255) nama_berkas?: string;
}

export class DetailImporQueryDto {
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) page?: number;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(100) limit?: number;
}
