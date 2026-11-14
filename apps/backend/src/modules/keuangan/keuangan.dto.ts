import { Type } from 'class-transformer';
import {
  ArrayMaxSize, ArrayMinSize, IsArray, IsIn, IsInt, IsNumber, IsOptional, IsPositive, IsString, IsUUID, Max, MaxLength, Min,
  MinLength, ValidateNested,
} from 'class-validator';
import { METODE_PEMBAYARAN_LIST, STATUS_TAGIHAN_LIST, type MetodePembayaran, type StatusTagihan } from '@siakad/shared-types';

export class DaftarTagihanQueryDto {
  @IsOptional() @IsUUID() id_siswa?: string;
  @IsOptional() @IsUUID() id_semester?: string;
  @IsOptional() @IsIn(STATUS_TAGIHAN_LIST) status?: StatusTagihan;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) page?: number;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(100) limit?: number;
}

export class TagihanSayaQueryDto {
  /** Wajib untuk ORANG_TUA (anaknya); SISWA diabaikan bila bukan dirinya (403). */
  @IsOptional() @IsUUID() id_siswa?: string;
  /** Bawaan: semester aktif. */
  @IsOptional() @IsUUID() id_semester?: string;
}

export class CariSiswaKasirQueryDto {
  @IsString() @MinLength(2) @MaxLength(100) q!: string;
}

export class BukaShiftDto {
  @IsOptional() @Type(() => Number) @IsNumber({ maxDecimalPlaces: 2 }) @Min(0) saldo_awal?: number;
}

export class TutupShiftDto {
  @Type(() => Number) @IsNumber({ maxDecimalPlaces: 2 }) @Min(0) saldo_akhir!: number;
  @IsOptional() @IsString() @MaxLength(500) catatan_penutupan?: string;
}

export class ItemPembayaranDto {
  @IsUUID() id_tagihan!: string;
  @Type(() => Number) @IsNumber({ maxDecimalPlaces: 2 }) @IsPositive() nominal!: number;
}

export class BayarDto {
  @IsUUID() id_shift_kasir!: string;
  @IsArray() @ArrayMinSize(1) @ArrayMaxSize(24) @ValidateNested({ each: true }) @Type(() => ItemPembayaranDto)
  items!: ItemPembayaranDto[];
  @IsIn(METODE_PEMBAYARAN_LIST) metode_pembayaran!: MetodePembayaran;
  @IsOptional() @IsString() @MaxLength(100) no_referensi?: string;
  @IsOptional() @IsString() @MaxLength(500) catatan?: string;
}
