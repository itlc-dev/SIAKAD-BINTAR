import { IsOptional, IsUUID } from 'class-validator';

export class KartuQueryDto {
  /** Wajib untuk ORT dan peran staf; SISWA hanya dirinya. */
  @IsOptional() @IsUUID() id_siswa?: string;
  /** Bawaan: periode ujian aktif. */
  @IsOptional() @IsUUID() id_periode_ujian?: string;
}
