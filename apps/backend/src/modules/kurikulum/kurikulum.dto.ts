import { Transform, Type } from 'class-transformer';
import { IsBoolean, IsIn, IsInt, IsOptional, IsString, IsUUID, Max, MaxLength, Min, MinLength } from 'class-validator';
import { FASE_LIST, KELOMPOK_MAPEL_LIST, PROGRAM_KEAHLIAN_LIST, type Fase, type KelompokMapel, type ProgramKeahlian } from '@siakad/shared-types';

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);
const keBoolean = ({ value }: { value: unknown }) => (value === 'true' ? true : value === 'false' ? false : value);

class PaginasiQueryDto {
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) page?: number;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(100) limit?: number;
}

// ─── Mata pelajaran ─────────────────────────────────────────────────────────────────────────────

export class ListMapelQueryDto extends PaginasiQueryDto {
  @IsOptional() @Transform(trim) @IsString() @MaxLength(100) q?: string;
  @IsOptional() @IsString() @MaxLength(10) tingkat?: string;
  @IsOptional() @IsIn(KELOMPOK_MAPEL_LIST) kelompok_mapel?: KelompokMapel;
  @IsOptional() @Transform(keBoolean) @IsBoolean() is_active?: boolean;
}

export class UpdateMapelDto {
  @IsOptional() @Transform(trim) @IsString() @MinLength(1) @MaxLength(150) nama_mapel?: string;
  @IsOptional() @Transform(trim) @IsString() @MaxLength(150) nama_rapor?: string;
  @IsOptional() @IsIn(KELOMPOK_MAPEL_LIST) kelompok_mapel?: KelompokMapel;
  @IsOptional() @IsString() @MaxLength(10) tingkat?: string;
  @IsOptional() @IsIn(FASE_LIST) fase?: Fase;
  @IsOptional() @IsInt() @Min(0) @Max(40) jam_per_minggu?: number;
  @IsOptional() @IsIn(PROGRAM_KEAHLIAN_LIST) program_keahlian?: ProgramKeahlian;
  @IsOptional() @IsInt() @Min(0) @Max(999) urutan_rapor?: number;
  @IsOptional() @IsBoolean() is_muatan_lokal?: boolean;
  @IsOptional() @IsBoolean() is_active?: boolean;
}

export class CreateMapelDto extends UpdateMapelDto {
  /** Disimpan huruf besar. Unik per jenjang. */
  @Transform(({ value }) => (typeof value === 'string' ? value.trim().toUpperCase() : value))
  @IsString() @MinLength(1) @MaxLength(30) kode_mapel!: string;
  @Transform(trim) @IsString() @MinLength(1) @MaxLength(150) declare nama_mapel: string;
}

// ─── Pengampu ───────────────────────────────────────────────────────────────────────────────────

export class ListPengampuQueryDto extends PaginasiQueryDto {
  @IsOptional() @IsUUID() id_semester?: string;
  @IsOptional() @IsUUID() id_rombel?: string;
  @IsOptional() @IsUUID() id_guru?: string;
  @IsOptional() @IsUUID() id_mata_pelajaran?: string;
}

export class CreatePengampuDto {
  @IsUUID() id_guru!: string;
  @IsUUID() id_mata_pelajaran!: string;
  @IsUUID() id_rombel!: string;
  @IsUUID() id_semester!: string;
}
