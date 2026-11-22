import { Transform, Type } from 'class-transformer';
import { IsBoolean, IsIn, IsInt, IsOptional, IsString, IsUUID, Matches, Max, MaxLength, Min, MinLength, ValidateIf } from 'class-validator';
import { AGAMA_LIST, FASE_LIST, KELOMPOK_MAPEL_LIST, POLA_PEMINATAN, type Agama, type Fase, type KelompokMapel, type ProgramKeahlian } from '@siakad/shared-types';
import { WajibBilaAda } from '../../common/validators/wajib-bila-ada';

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
  @WajibBilaAda() @Transform(trim) @IsString() @MinLength(1) @MaxLength(150) nama_mapel?: string;
  @IsOptional() @Transform(trim) @IsString() @MaxLength(150) nama_rapor?: string;
  @WajibBilaAda() @IsIn(KELOMPOK_MAPEL_LIST) kelompok_mapel?: KelompokMapel;
  @IsOptional() @IsString() @MaxLength(10) tingkat?: string;
  @IsOptional() @IsIn(FASE_LIST) fase?: Fase;
  @IsOptional() @IsInt() @Min(0) @Max(40) jam_per_minggu?: number;
  @IsOptional() @Transform(trim) @Matches(POLA_PEMINATAN, { message: 'Peminatan: 2-20 karakter huruf besar atau angka (mis. TKR, TSM)' }) program_keahlian?: ProgramKeahlian;
  @WajibBilaAda() @IsInt() @Min(0) @Max(999) urutan_rapor?: number;
  @WajibBilaAda() @IsBoolean() is_muatan_lokal?: boolean;
  /** Mapel khusus satu agama (BUG-110). `null` pada PATCH mengosongkan; huruf kecil dinormalkan. */
  @IsOptional() @ValidateIf((_, v) => v !== null) @Transform(({ value }) => (typeof value === 'string' ? value.trim().toUpperCase() : value))
  @IsIn(AGAMA_LIST, { message: 'untuk_agama harus salah satu dari ISLAM, KRISTEN, KATOLIK, HINDU, BUDDHA, KONGHUCU' }) untuk_agama?: Agama | null;
  @WajibBilaAda() @IsBoolean() is_active?: boolean;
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

/** `PATCH /pengampu/:id`: hanya mengganti guru (BUG-079). Rombel, mapel, dan semester tetap. */
export class UpdatePengampuDto {
  @IsUUID() id_guru!: string;
}

export class CreatePengampuDto {
  @IsUUID() id_guru!: string;
  @IsUUID() id_mata_pelajaran!: string;
  @IsUUID() id_rombel!: string;
  @IsUUID() id_semester!: string;
}
