import { Transform, Type } from 'class-transformer';
import { IsISO8601, IsInt, IsNumber, IsOptional, IsString, IsUUID, Matches, Max, MaxLength, Min, MinLength } from 'class-validator';

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);

// SEMENTARA: batas biaya dipilih sendiri; mengikuti numeric(15,2).
const BIAYA_MAKS = 9_999_999_999_999.99;

export class ListPemeliharaanQueryDto {
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) page?: number;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(100) limit?: number;
}

/** Batas panjang mengikuti kolom `pemeliharaan_aset`. `jenis_pemeliharaan` teks bebas (nilainya belum ditetapkan, GAP-07). */
export class CreatePemeliharaanDto {
  @IsISO8601({ strict: true }) @Matches(/^\d{4}-\d{2}-\d{2}$/, { message: 'tanggal harus berformat YYYY-MM-DD' }) tanggal!: string;
  @Transform(trim) @IsString() @MinLength(1) @MaxLength(30) jenis_pemeliharaan!: string;
  @IsOptional() @Transform(trim) @IsString() @MinLength(1) @MaxLength(2000) deskripsi?: string;
  @IsOptional() @Type(() => Number) @IsNumber({ maxDecimalPlaces: 2 }) @Min(0) @Max(BIAYA_MAKS) biaya?: number;
  @IsOptional() @IsUUID() id_penanggung_jawab?: string;
}
