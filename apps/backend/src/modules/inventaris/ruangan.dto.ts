import { Transform, Type } from 'class-transformer';
import { IsInt, IsOptional, IsString, Max, MaxLength, Min, MinLength } from 'class-validator';

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);

export class ListRuanganQueryDto {
  @IsOptional() @Transform(trim) @IsString() @MaxLength(100) q?: string;
  @IsOptional() @Transform(trim) @IsString() @MaxLength(30) jenis_ruangan?: string;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) page?: number;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(100) limit?: number;
}

/** Batas panjang mengikuti kolom `ruangan` (VarChar). */
export class CreateRuanganDto {
  @Transform(trim) @IsString() @MinLength(1) @MaxLength(20) kode_ruangan!: string;
  @Transform(trim) @IsString() @MinLength(1) @MaxLength(100) nama_ruangan!: string;
  @IsOptional() @Transform(trim) @IsString() @MinLength(1) @MaxLength(30) jenis_ruangan?: string;
  // SEMENTARA: batas atas 1000 dipilih sendiri (belum ada aturan di erd.md); ubah bila sekolah punya aula lebih besar.
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(1000) kapasitas?: number;
  @IsOptional() @Transform(trim) @IsString() @MinLength(1) @MaxLength(10) lantai?: string;
  @IsOptional() @Transform(trim) @IsString() @MinLength(1) @MaxLength(15) kondisi?: string;
}
