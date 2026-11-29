import { Type } from 'class-transformer';
import { IsIn, IsInt, IsNumber, IsObject, IsOptional, IsString, IsUUID, Max, MaxLength, Min, ValidateIf } from 'class-validator';
import {
  FASE_LIST, METODE_NILAI_AKHIR_LIST, SUMBER_DESKRIPSI_LIST,
  type Fase, type MetodeNilaiAkhir, type ProgramKeahlian, type SumberDeskripsi,
} from '@siakad/shared-types';

/** `PUT /bobot-nilai` (ADM-17). Jika `id` diisi = ubah baris; kosong = tambah konfigurasi baru. */
export class SimpanBobotNilaiDto {
  @IsOptional() @IsUUID() id?: string;
  @IsOptional() @ValidateIf((_, v) => v !== null) @IsUUID() id_mata_pelajaran?: string | null;
  @IsOptional() @ValidateIf((_, v) => v !== null) @IsUUID() id_semester?: string | null;
  @IsOptional() @ValidateIf((_, v) => v !== null) @IsString() @MaxLength(10) tingkat?: string | null;
  @IsOptional() @ValidateIf((_, v) => v !== null) @IsIn(FASE_LIST) fase?: Fase | null;
  @IsOptional() @ValidateIf((_, v) => v !== null) @IsString() @MaxLength(50) program_keahlian?: ProgramKeahlian | null;

  @Type(() => Number) @IsNumber({ maxDecimalPlaces: 2, allowNaN: false, allowInfinity: false }) @Min(0) @Max(100)
  bobot_sumatif_lm!: number;

  @Type(() => Number) @IsNumber({ maxDecimalPlaces: 2, allowNaN: false, allowInfinity: false }) @Min(0) @Max(100)
  bobot_sumatif_akhir!: number;

  @IsOptional() @ValidateIf((_, v) => v !== null)
  @Type(() => Number) @IsNumber({ maxDecimalPlaces: 2, allowNaN: false, allowInfinity: false }) @Min(0) @Max(100)
  kkm?: number | null;

  @IsOptional() @IsObject()
  bobot_tambahan?: Record<string, number>;

  @IsIn(METODE_NILAI_AKHIR_LIST)
  metode_nilai_akhir!: MetodeNilaiAkhir;

  @IsIn(SUMBER_DESKRIPSI_LIST)
  sumber_deskripsi!: SumberDeskripsi;

  @IsOptional() @Type(() => Number) @IsInt() @Min(0) @Max(2)
  pembulatan?: number;
}
