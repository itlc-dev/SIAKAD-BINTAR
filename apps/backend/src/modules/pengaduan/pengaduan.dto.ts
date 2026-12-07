import {
  JENJANG_LIST,
  PRIORITAS_PENGADUAN_LIST,
  STATUS_PENGADUAN_LIST,
  TIPE_RESPON_INPUT_LIST,
  TUJUAN_PENGADUAN_LIST,
  type Jenjang,
  type PrioritasPengaduan,
  type StatusPengaduan,
  type TipeResponInput,
  type TujuanPengaduan,
} from '@siakad/shared-types';
import { Transform, Type } from 'class-transformer';
import { IsBoolean, IsIn, IsInt, IsOptional, IsString, IsUUID, Max, MaxLength, Min, MinLength, ValidateIf } from 'class-validator';

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);

export class CreatePengaduanDto {
  @Transform(trim) @IsString() @MinLength(2) @MaxLength(30) jenis_pengaduan!: string;
  @Transform(trim) @IsIn(TUJUAN_PENGADUAN_LIST) tujuan_pengaduan!: TujuanPengaduan;
  @Transform(trim) @IsString() @MinLength(3) @MaxLength(200) subjek!: string;
  @Transform(trim) @IsString() @MinLength(5) @MaxLength(5000) isi_pengaduan!: string;
  @IsOptional() @Transform(trim) @IsIn(PRIORITAS_PENGADUAN_LIST) prioritas?: PrioritasPengaduan;
  @IsOptional() @IsBoolean() is_anonim?: boolean;
}

export class ListPengaduanQueryDto {
  @IsOptional() @Transform(trim) @IsString() @MaxLength(100) q?: string;
  @IsOptional() @Transform(trim) @IsIn(STATUS_PENGADUAN_LIST) status?: StatusPengaduan;
  @IsOptional() @Transform(trim) @IsIn(TUJUAN_PENGADUAN_LIST) tujuan?: TujuanPengaduan;
  @IsOptional() @Transform(trim) @IsIn(PRIORITAS_PENGADUAN_LIST) prioritas?: PrioritasPengaduan;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(50) page?: number;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(100) limit?: number;
}

export class ListPengaduanYayasanQueryDto {
  @IsOptional() @Transform(trim) @IsIn(JENJANG_LIST) jenjang?: Jenjang;
  @IsOptional() @Transform(trim) @IsString() @MaxLength(100) q?: string;
  @IsOptional() @Transform(trim) @IsIn(STATUS_PENGADUAN_LIST) status?: StatusPengaduan;
  @IsOptional() @Transform(trim) @IsIn(PRIORITAS_PENGADUAN_LIST) prioritas?: PrioritasPengaduan;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(50) page?: number;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(100) limit?: number;
}

export class CreateResponPengaduanDto {
  @Transform(trim) @IsString() @MinLength(1) @MaxLength(3000) isi_respon!: string;
  @IsOptional() @Transform(trim) @IsIn(TIPE_RESPON_INPUT_LIST) tipe_respon?: TipeResponInput;
}

export class UpdateStatusPengaduanDto {
  @Transform(trim) @IsIn(STATUS_PENGADUAN_LIST) status!: StatusPengaduan;
  @IsOptional() @Transform(trim) @IsIn(PRIORITAS_PENGADUAN_LIST) prioritas?: PrioritasPengaduan;
  @IsOptional() @ValidateIf((_, v) => v !== null) @IsUUID() id_penanganan?: string | null;
}

export class EskalasiPengaduanDto {
  @Transform(trim) @IsString() @MinLength(3) @MaxLength(1000) alasan!: string;
}
