import { Transform, Type } from 'class-transformer';
import { IsIn, IsInt, IsOptional, IsString, IsUUID, MaxLength, MinLength } from 'class-validator';
import { HARI_DISPENSASI_LIST, type HariDispensasi } from '@siakad/shared-types';

export class KartuQueryDto {
  /** Wajib untuk ORT dan peran staf; SISWA hanya dirinya. */
  @IsOptional() @IsUUID() id_siswa?: string;
  /** Bawaan: periode ujian aktif. */
  @IsOptional() @IsUUID() id_periode_ujian?: string;
}

export class DispensasiDto {
  @IsUUID() id_siswa!: string;
  /** Bawaan: periode ujian aktif. */
  @IsOptional() @IsUUID() id_periode_ujian?: string;
  @Type(() => Number) @IsInt() @IsIn(HARI_DISPENSASI_LIST) hari!: HariDispensasi;
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value)) @IsString() @MinLength(3) @MaxLength(500) alasan_dispensasi!: string;
}

export class RiwayatDispensasiQueryDto {
  @IsOptional() @IsUUID() id_periode_ujian?: string;
}
