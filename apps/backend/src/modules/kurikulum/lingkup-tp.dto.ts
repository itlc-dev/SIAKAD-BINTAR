import { Transform, Type } from 'class-transformer';
import { IsInt, IsOptional, IsString, IsUUID, Max, MaxLength, Min, MinLength } from 'class-validator';
import { WajibBilaAda } from '../../common/validators/wajib-bila-ada';

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);

class PaginasiDto {
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) page?: number;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(100) limit?: number;
}

// ─── Lingkup Materi ───────────────────────────────────────────────────────────────────────────

export class ListLingkupMateriQueryDto extends PaginasiDto {
  @IsUUID() id_mata_pelajaran!: string;
  @IsOptional() @IsString() @MaxLength(10) tingkat?: string;
}

export class CreateLingkupMateriDto {
  @IsUUID() id_mata_pelajaran!: string;
  @Transform(trim) @IsString() @MinLength(1) @MaxLength(30) kode_lm!: string;
  @Transform(trim) @IsString() @MinLength(1) @MaxLength(255) nama_lingkup_materi!: string;
  @IsOptional() @Type(() => Number) @IsInt() @Min(0) @Max(9999) urutan?: number;
  @IsOptional() @Transform(trim) @IsString() @MaxLength(10) tingkat?: string;
}

export class UpdateLingkupMateriDto {
  @WajibBilaAda() @Transform(trim) @IsString() @MinLength(1) @MaxLength(30) kode_lm?: string;
  @WajibBilaAda() @Transform(trim) @IsString() @MinLength(1) @MaxLength(255) nama_lingkup_materi?: string;
  @IsOptional() @Type(() => Number) @IsInt() @Min(0) @Max(9999) urutan?: number;
}

// ─── Tujuan Pembelajaran ──────────────────────────────────────────────────────────────────────

export class ListTpQueryDto extends PaginasiDto {
  @IsUUID() id_mata_pelajaran!: string;
  @IsOptional() @IsUUID() id_lingkup_materi?: string;
}

export class CreateTpDto {
  @IsUUID() id_mata_pelajaran!: string;
  @IsUUID() id_lingkup_materi!: string;
  @Transform(trim) @IsString() @MinLength(1) @MaxLength(30) kode_tp!: string;
  /** Kalimat ini masuk ke deskripsi rapor. Batas karakter resmi menunggu Excel rapor (data_inventory §9.1 no. 2): sementara 1000. */
  @Transform(trim) @IsString() @MinLength(1) @MaxLength(1000) deskripsi_tp!: string;
  @IsOptional() @Type(() => Number) @IsInt() @Min(0) @Max(9999) urutan?: number;
  @IsOptional() @IsUUID() id_rombel?: string | null;
}

export class UpdateTpDto {
  @WajibBilaAda() @Transform(trim) @IsString() @MinLength(1) @MaxLength(30) kode_tp?: string;
  @WajibBilaAda() @Transform(trim) @IsString() @MinLength(1) @MaxLength(1000) deskripsi_tp?: string;
  @IsOptional() @Type(() => Number) @IsInt() @Min(0) @Max(9999) urutan?: number;
}
