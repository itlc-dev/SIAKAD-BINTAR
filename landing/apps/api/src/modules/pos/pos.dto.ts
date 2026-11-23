import { IsBoolean, IsIn, IsOptional, IsString, MaxLength } from 'class-validator';
import { STATUS_KONTEN_LIST, TIPE_POS_LIST, type StatusKonten, type TipePos } from '@bintar-cms/types';
import { PaginationQueryDto } from '../../common/utils/pagination.dto';

export class PosQueryDto extends PaginationQueryDto {
  @IsOptional()
  @IsIn(TIPE_POS_LIST)
  tipe?: TipePos;

  @IsOptional()
  @IsIn(STATUS_KONTEN_LIST)
  status?: StatusKonten;
}

export class CreatePosDto {
  @IsOptional()
  @IsString()
  @MaxLength(180)
  slug?: string;

  @IsIn(TIPE_POS_LIST)
  tipe!: TipePos;

  @IsString()
  @MaxLength(220)
  judul!: string;

  @IsString()
  @MaxLength(600)
  ringkasan!: string;

  @IsString()
  isi!: string;

  @IsString()
  @MaxLength(120)
  penulis!: string;

  @IsOptional()
  @IsString()
  @MaxLength(40)
  waktu_baca?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(255)
  sampul_url?: string | null;

  @IsOptional()
  @IsBoolean()
  disematkan?: boolean;

  @IsOptional()
  @IsString()
  berlaku_sampai?: string | null;

  @IsOptional()
  @IsIn(STATUS_KONTEN_LIST)
  status?: StatusKonten;
}

export class UpdatePosDto {
  @IsOptional()
  @IsString()
  @MaxLength(180)
  slug?: string;

  @IsOptional()
  @IsIn(TIPE_POS_LIST)
  tipe?: TipePos;

  @IsOptional()
  @IsString()
  @MaxLength(220)
  judul?: string;

  @IsOptional()
  @IsString()
  @MaxLength(600)
  ringkasan?: string;

  @IsOptional()
  @IsString()
  isi?: string;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  penulis?: string;

  @IsOptional()
  @IsString()
  @MaxLength(40)
  waktu_baca?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(255)
  sampul_url?: string | null;

  @IsOptional()
  @IsBoolean()
  disematkan?: boolean;

  @IsOptional()
  @IsString()
  berlaku_sampai?: string | null;

  @IsOptional()
  @IsIn(STATUS_KONTEN_LIST)
  status?: StatusKonten;
}
