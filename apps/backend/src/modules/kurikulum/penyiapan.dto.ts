import { Transform, Type } from 'class-transformer';
import { ArrayMaxSize, ArrayMinSize, IsArray, IsBoolean, IsInt, IsNumber, IsOptional, IsString, IsUUID, Matches, Max, MaxLength, Min, ValidateNested } from 'class-validator';
import { POLA_PEMINATAN } from '@siakad/shared-types';

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);

// ─── Kurikulum berlaku (ADM-45) ────────────────────────────────────────────────────────────────

export class ListKurikulumBerlakuQueryDto {
  @IsOptional() @IsUUID() id_tahun_ajaran?: string;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) page?: number;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(100) limit?: number;
}

export class CreateKurikulumBerlakuDto {
  @IsUUID() id_tahun_ajaran!: string;
  @Transform(trim) @IsString() @MaxLength(10) tingkat!: string;
  /** Peminatan; kosong = berlaku untuk semua peminatan. Hanya unit SMK (diperiksa di service). */
  @IsOptional() @Transform(trim) @Matches(POLA_PEMINATAN, { message: 'Peminatan: 2-20 karakter huruf besar atau angka (mis. TKR, TSM)' }) program_keahlian?: string;
  @IsUUID() id_kurikulum!: string;
  @IsOptional() @IsBoolean() terapkan_ke_rombel?: boolean;
}

export class UpdateKurikulumBerlakuDto {
  @IsUUID() id_kurikulum!: string;
  @IsOptional() @IsBoolean() terapkan_ke_rombel?: boolean;
}

// ─── Interval predikat (ADM-50) ────────────────────────────────────────────────────────────────

export class ListIntervalPredikatQueryDto {
  @IsUUID() id_semester!: string;
}

export class ItemIntervalPredikatDto {
  /** Huruf predikat, 1-2 karakter huruf besar (kolom `predikat` varchar(2)). */
  @Transform(trim) @Matches(/^[A-Z]{1,2}$/, { message: 'Predikat: 1-2 huruf besar (mis. A)' }) predikat!: string;
  @Type(() => Number) @IsNumber({ maxDecimalPlaces: 2 }) @Min(0) @Max(100) nilai_min!: number;
  @Type(() => Number) @IsNumber({ maxDecimalPlaces: 2 }) @Min(0) @Max(100) nilai_maks!: number;
  @IsOptional() @Transform(trim) @IsString() @MaxLength(100) keterangan?: string | null;
}

export class ReplaceIntervalPredikatDto {
  @IsUUID() id_semester!: string;
  @IsArray() @ArrayMinSize(1) @ArrayMaxSize(10) @ValidateNested({ each: true }) @Type(() => ItemIntervalPredikatDto) items!: ItemIntervalPredikatDto[];
}
