import { JENIS_AGENDA_LIST, JENJANG_LIST, type JenisAgenda, type Jenjang } from '@siakad/shared-types';
import { Transform, Type } from 'class-transformer';
import { IsBoolean, IsIn, IsInt, IsOptional, IsString, Matches, Max, MaxLength, Min, MinLength } from 'class-validator';
import { WajibBilaAda } from '../../common/validators/wajib-bila-ada';

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);
const keBoolean = ({ value }: { value: unknown }) => {
  if (value === true || value === 'true' || value === '1') return true;
  if (value === false || value === 'false' || value === '0') return false;
  return value;
};
const POLA_TANGGAL = /^\d{4}-\d{2}-\d{2}$/;
const PESAN_TANGGAL = 'Format tanggal harus YYYY-MM-DD';
const POLA_TA = /^\d{4}\/\d{4}$/;
const PESAN_TA = 'Format tahun_ajaran harus YYYY/YYYY, mis. 2026/2027';

export class ListKalenderQueryDto {
  @IsOptional() @Transform(trim) @IsIn(JENIS_AGENDA_LIST) jenis?: JenisAgenda;
  @IsOptional() @Transform(trim) @Matches(/^\d{4}-(0[1-9]|1[0-2])$/, { message: 'Format bulan harus YYYY-MM' }) bulan?: string;
  @IsOptional() @Transform(trim) @Matches(POLA_TANGGAL, { message: PESAN_TANGGAL }) dari?: string;
  @IsOptional() @Transform(trim) @Matches(POLA_TANGGAL, { message: PESAN_TANGGAL }) sampai?: string;
  @IsOptional() @Transform(trim) @IsIn(['YAYASAN', ...JENJANG_LIST]) jenjang?: Jenjang | 'YAYASAN';
  @IsOptional() @Transform(keBoolean) @IsBoolean() khusus_jenjang?: boolean;
  @IsOptional() @Transform(trim) @Matches(POLA_TA, { message: PESAN_TA }) tahun_ajaran?: string;
  @IsOptional() @Transform(trim) @IsString() @MaxLength(100) q?: string;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) page?: number;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(100) limit?: number;
}

export class CreateAgendaKalenderDto {
  @Transform(trim) @IsString() @MinLength(1) @MaxLength(200) judul!: string;
  @IsOptional() @Transform(trim) @IsString() @MaxLength(2000) deskripsi?: string;
  @IsOptional() @Transform(trim) @IsIn(JENIS_AGENDA_LIST) jenis?: JenisAgenda;
  @Transform(trim) @Matches(POLA_TANGGAL, { message: PESAN_TANGGAL }) tgl_mulai!: string;
  @Transform(trim) @Matches(POLA_TANGGAL, { message: PESAN_TANGGAL }) tgl_selesai!: string;
  @IsOptional() @Transform(trim) @IsIn(JENJANG_LIST) kode_jenjang?: Jenjang | null;
  @IsOptional() @Transform(trim) @Matches(POLA_TA, { message: PESAN_TA }) tahun_ajaran?: string;
  @IsOptional() @Transform(trim) @IsString() @MinLength(1) @MaxLength(20) warna?: string;
}

export class UpdateAgendaKalenderDto {
  @WajibBilaAda() @Transform(trim) @IsString() @MinLength(1) @MaxLength(200) judul?: string;
  @IsOptional() @Transform(trim) @IsString() @MaxLength(2000) deskripsi?: string | null;
  @WajibBilaAda() @Transform(trim) @IsIn(JENIS_AGENDA_LIST) jenis?: JenisAgenda;
  @WajibBilaAda() @Transform(trim) @Matches(POLA_TANGGAL, { message: PESAN_TANGGAL }) tgl_mulai?: string;
  @WajibBilaAda() @Transform(trim) @Matches(POLA_TANGGAL, { message: PESAN_TANGGAL }) tgl_selesai?: string;
  @IsOptional() @Transform(trim) @IsIn(JENJANG_LIST) kode_jenjang?: Jenjang | null;
  @IsOptional() @Transform(trim) @Matches(POLA_TA, { message: PESAN_TA }) tahun_ajaran?: string | null;
  @IsOptional() @Transform(trim) @IsString() @MinLength(1) @MaxLength(20) warna?: string | null;
}
