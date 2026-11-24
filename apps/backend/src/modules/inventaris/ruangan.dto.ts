import { Transform, Type } from 'class-transformer';
import { IsIn, IsInt, IsOptional, IsString, Max, MaxLength, Min, MinLength, ValidateIf } from 'class-validator';
import { JENIS_RUANGAN_MAKS, KETERANGAN_KONDISI_MAKS, KONDISI_RUANGAN_LIST, type KondisiRuangan } from '@siakad/shared-types';
import { WajibBilaAda } from '../../common/validators/wajib-bila-ada';

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);
const kondisiBesar = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim().toUpperCase() : value);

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
  @IsOptional() @Transform(trim) @IsString() @MinLength(1) @MaxLength(JENIS_RUANGAN_MAKS) jenis_ruangan?: string;
  // SEMENTARA: batas atas 1000 dipilih sendiri (belum ada aturan di erd.md); ubah bila sekolah punya aula lebih besar.
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(1000) kapasitas?: number;
  @IsOptional() @Transform(trim) @IsString() @MinLength(1) @MaxLength(10) lantai?: string;
  @IsOptional() @Transform(kondisiBesar) @IsIn(KONDISI_RUANGAN_LIST, { message: 'kondisi harus BAIK atau TIDAK BAIK' }) kondisi?: KondisiRuangan;
  @IsOptional() @Transform(trim) @IsString() @MinLength(1) @MaxLength(KETERANGAN_KONDISI_MAKS) keterangan_kondisi?: string;
}

/** PATCH: semua kolom opsional; kolom yang boleh kosong menerima `null`. Kode dan nama menolak `null` (BUG-037). */
export class UpdateRuanganDto {
  @WajibBilaAda() @Transform(trim) @IsString() @MinLength(1) @MaxLength(20) kode_ruangan?: string;
  @WajibBilaAda() @Transform(trim) @IsString() @MinLength(1) @MaxLength(100) nama_ruangan?: string;
  @IsOptional() @ValidateIf((_, v) => v !== null) @Transform(trim) @IsString() @MinLength(1) @MaxLength(JENIS_RUANGAN_MAKS) jenis_ruangan?: string | null;
  @IsOptional() @ValidateIf((_, v) => v !== null) @Type(() => Number) @IsInt() @Min(1) @Max(1000) kapasitas?: number | null;
  @IsOptional() @ValidateIf((_, v) => v !== null) @Transform(trim) @IsString() @MinLength(1) @MaxLength(10) lantai?: string | null;
  @IsOptional() @ValidateIf((_, v) => v !== null) @Transform(kondisiBesar) @IsIn(KONDISI_RUANGAN_LIST, { message: 'kondisi harus BAIK atau TIDAK BAIK' }) kondisi?: KondisiRuangan | null;
  @IsOptional() @ValidateIf((_, v) => v !== null) @Transform(trim) @IsString() @MinLength(1) @MaxLength(KETERANGAN_KONDISI_MAKS) keterangan_kondisi?: string | null;
}
