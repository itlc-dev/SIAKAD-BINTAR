import { Type } from 'class-transformer';
import {
  ArrayMaxSize, ArrayMinSize, IsArray, IsBoolean, IsIn, IsInt, IsISO8601, IsNumber, IsOptional, IsString, IsUUID, Max, MaxLength, Min, MinLength,
  ValidateIf, ValidateNested,
} from 'class-validator';
import {
  ASPEK_K13_LIST, JENIS_K13_LIST, JENIS_PERIODE_INPUT_LIST, JENIS_SUMATIF_LIST, NILAI_MAKS, NILAI_MIN,
  type AspekK13, type JenisNilaiK13, type JenisPeriodeInput, type JenisSumatif,
} from '@siakad/shared-types';

/** Batas satu PUT grid: 60 siswa × (16 TP + STS + SAS) dengan cadangan. */
const MAKS_SEL = 1500;

export class GridQueryDto {
  @IsUUID() id_pengampu!: string;
}

export class FormatifQueryDto extends GridQueryDto {
  /** Kosong = TP pertama mapel itu (urut LM, lalu TP). Wajib untuk PUT. */
  @IsOptional() @IsUUID() id_tp?: string;
}

/** Nilai 0-100, maksimal dua desimal (domain `nilai_angka`). Null = hapus sel. */
const Nilai = () => (target: object, key: string) => {
  ValidateIf((_, v) => v !== null)(target, key);
  IsNumber({ maxDecimalPlaces: 2, allowNaN: false, allowInfinity: false })(target, key);
  Min(NILAI_MIN)(target, key);
  Max(NILAI_MAKS)(target, key);
};

/** `versi` yang dipegang klien; null = sel baru. */
const Versi = () => (target: object, key: string) => {
  ValidateIf((_, v) => v !== null)(target, key);
  IsInt()(target, key);
  Min(1)(target, key);
};

export class SimpanSumatifItemDto {
  @IsUUID() id_siswa!: string;
  @IsIn(JENIS_SUMATIF_LIST) jenis_sumatif!: JenisSumatif;
  @ValidateIf((_, v) => v !== null) @IsUUID() id_tujuan_pembelajaran!: string | null;
  @Nilai() nilai!: number | null;
  @Versi() versi!: number | null;
}

export class SimpanSumatifDto {
  @IsArray() @ArrayMinSize(1) @ArrayMaxSize(MAKS_SEL) @ValidateNested({ each: true }) @Type(() => SimpanSumatifItemDto)
  items!: SimpanSumatifItemDto[];
  @IsOptional() @IsString() @MinLength(3) @MaxLength(500) alasan_override?: string;
}

export class SimpanFormatifItemDto {
  @IsUUID() id_siswa!: string;
  @Nilai() nilai!: number | null;
  @Versi() versi!: number | null;
  @IsOptional() @ValidateIf((_, v) => v !== null) @IsString() @MaxLength(30) teknik_penilaian?: string | null;
}

export class SimpanFormatifDto {
  @IsArray() @ArrayMinSize(1) @ArrayMaxSize(MAKS_SEL) @ValidateNested({ each: true }) @Type(() => SimpanFormatifItemDto)
  items!: SimpanFormatifItemDto[];
  @IsOptional() @IsString() @MinLength(3) @MaxLength(500) alasan_override?: string;
}

export class SimpanK13ItemDto {
  @IsUUID() id_siswa!: string;
  @IsIn(ASPEK_K13_LIST) aspek!: AspekK13;
  @IsIn(JENIS_K13_LIST) jenis!: JenisNilaiK13;
  @Type(() => Number) @IsInt() @Min(1) @Max(20) urutan!: number;
  @Nilai() nilai!: number | null;
  @Versi() versi!: number | null;
}

export class SimpanK13Dto {
  @IsArray() @ArrayMinSize(1) @ArrayMaxSize(MAKS_SEL) @ValidateNested({ each: true }) @Type(() => SimpanK13ItemDto)
  items!: SimpanK13ItemDto[];
  @IsOptional() @IsString() @MinLength(3) @MaxLength(500) alasan_override?: string;
}

export class ListPeriodeInputQueryDto {
  @IsOptional() @IsUUID() id_semester?: string;
}

export class CreatePeriodeInputDto {
  @IsOptional() @IsUUID() id_semester?: string;
  @IsOptional() @ValidateIf((_, v) => v !== null) @IsUUID() id_rombel?: string | null;
  @IsIn(JENIS_PERIODE_INPUT_LIST) jenis!: JenisPeriodeInput;
  @IsISO8601({ strict: true }) mulai!: string;
  @IsISO8601({ strict: true }) selesai!: string;
}

/** `PATCH /penilaian/periode-input/:id` (FITUR-02 / AUD-14). `id_semester` immutable. */
export class UpdatePeriodeInputDto {
  @IsOptional() @ValidateIf((_, v) => v !== null) @IsUUID() id_rombel?: string | null;
  @IsOptional() @IsIn(JENIS_PERIODE_INPUT_LIST) jenis?: JenisPeriodeInput;
  @IsOptional() @IsISO8601({ strict: true }) mulai?: string;
  @IsOptional() @IsISO8601({ strict: true }) selesai?: string;
}

/** `POST /penilaian/sumatif/hapus-kolom` (FITUR-03 / AUD-03). `id_semester` diturunkan dari pengampu. */
export class HapusKolomSumatifDto {
  @IsUUID() id_pengampu!: string;
  @IsIn(JENIS_SUMATIF_LIST) jenis_sumatif!: JenisSumatif;
  @IsOptional() @ValidateIf((_, v) => v !== null) @IsUUID() id_tujuan_pembelajaran?: string | null;
  @IsOptional() @IsBoolean() hapus_tp_rombel?: boolean;
  @IsOptional() @IsString() @MinLength(3) @MaxLength(500) alasan_override?: string;
}

/** `POST /penilaian/k13/hapus-kolom` (FITUR-03 / AUD-03 / AUD-08). */
export class HapusKolomK13Dto {
  @IsUUID() id_pengampu!: string;
  @IsIn(ASPEK_K13_LIST) aspek!: AspekK13;
  @IsIn(JENIS_K13_LIST) jenis!: JenisNilaiK13;
  @Type(() => Number) @IsInt() @Min(1) @Max(20) urutan!: number;
  @IsOptional() @IsString() @MinLength(3) @MaxLength(500) alasan_override?: string;
}
