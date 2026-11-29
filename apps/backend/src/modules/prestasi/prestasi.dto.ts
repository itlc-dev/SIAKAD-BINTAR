import { Transform, Type } from 'class-transformer';
import { IsIn, IsInt, IsOptional, IsString, IsUUID, Max, MaxLength, Min, MinLength } from 'class-validator';
import {
  JENIS_PRESTASI_LIST,
  TINGKAT_PRESTASI_LIST,
  type JenisPrestasi,
  type TingkatPrestasi,
} from '@siakad/shared-types';
import { WajibBilaAda } from '../../common/validators/wajib-bila-ada';

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);
const trimKosong = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() || undefined : value);

export class ListPrestasiQueryDto {
  @IsOptional() @Transform(trimKosong) @IsString() @MaxLength(100) q?: string;
  @IsOptional() @Transform(trimKosong) @IsUUID() id_siswa?: string;
  @IsOptional() @Transform(trimKosong) @IsUUID() id_semester?: string;
  @IsOptional() @Transform(trimKosong) @IsIn(JENIS_PRESTASI_LIST) jenis?: JenisPrestasi;
  @IsOptional() @Transform(trimKosong) @IsIn(TINGKAT_PRESTASI_LIST) tingkat?: TingkatPrestasi;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) page?: number;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(100) limit?: number;
}

export class CreatePrestasiDto {
  @IsUUID() id_siswa!: string;
  @IsUUID() id_semester!: string;
  @IsIn(JENIS_PRESTASI_LIST) jenis!: JenisPrestasi;
  @Transform(trim) @IsString() @MinLength(2) @MaxLength(200) nama!: string;
  @IsIn(TINGKAT_PRESTASI_LIST) tingkat!: TingkatPrestasi;
  @IsOptional() @Transform(trim) @IsString() @MaxLength(1000) keterangan?: string | null;
}

export class UpdatePrestasiDto {
  @WajibBilaAda() @IsUUID() id_semester?: string;
  @WajibBilaAda() @IsIn(JENIS_PRESTASI_LIST) jenis?: JenisPrestasi;
  @WajibBilaAda() @Transform(trim) @IsString() @MinLength(2) @MaxLength(200) nama?: string;
  @WajibBilaAda() @IsIn(TINGKAT_PRESTASI_LIST) tingkat?: TingkatPrestasi;
  @IsOptional() @Transform(trim) @IsString() @MaxLength(1000) keterangan?: string | null;
}
