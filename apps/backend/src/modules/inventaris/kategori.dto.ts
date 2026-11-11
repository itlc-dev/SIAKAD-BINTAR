import { Transform, Type } from 'class-transformer';
import { IsInt, IsOptional, IsString, Max, MaxLength, Min, MinLength } from 'class-validator';

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);

export class ListKategoriAsetQueryDto {
  @IsOptional() @Transform(trim) @IsString() @MaxLength(100) q?: string;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) page?: number;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(100) limit?: number;
}

/** Batas panjang mengikuti kolom `kategori_aset` (VarChar). */
export class CreateKategoriAsetDto {
  @Transform(trim) @IsString() @MinLength(1) @MaxLength(20) kode_kategori!: string;
  @Transform(trim) @IsString() @MinLength(1) @MaxLength(100) nama_kategori!: string;
}
