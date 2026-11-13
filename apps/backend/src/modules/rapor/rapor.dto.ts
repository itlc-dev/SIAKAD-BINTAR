import { IsIn, IsOptional, IsUUID } from 'class-validator';
import { JENIS_RAPOR_LIST, type JenisRapor } from '@siakad/shared-types';

export class HitungRaporDto {
  @IsUUID() id_pengampu!: string;
  @IsOptional() @IsIn(JENIS_RAPOR_LIST) jenis_rapor?: JenisRapor;
}
