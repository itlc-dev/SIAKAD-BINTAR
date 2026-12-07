import { Type } from 'class-transformer';
import {
  ArrayMaxSize, ArrayMinSize, IsArray, IsIn, IsInt, IsOptional, IsString, IsUUID, Matches, Max, MaxLength, Min, ValidateIf, ValidateNested,
} from 'class-validator';
import { STATUS_KEHADIRAN_LIST, type StatusKehadiran } from '@siakad/shared-types';

const POLA_TANGGAL = /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;

/** `GET /absensi/rombel-saya`: opsional `id_semester` (bawaan semester aktif; dipakai ADM-20 untuk BUG-054). */
export class RombelSayaQueryDto {
  @IsOptional() @IsUUID() id_semester?: string;
}

export class AbsensiHarianQueryDto {
  @IsUUID() id_rombel!: string;
  @Matches(POLA_TANGGAL, { message: 'tanggal harus berformat YYYY-MM-DD' }) tanggal!: string;
}

export class SimpanAbsensiItemDto {
  @IsUUID() id_siswa!: string;
  @IsIn(STATUS_KEHADIRAN_LIST) status_kehadiran!: StatusKehadiran;
  @IsOptional() @ValidateIf((_, v) => v !== null) @IsString() @MaxLength(255) keterangan?: string | null;
}

export class SimpanAbsensiDto {
  @IsArray() @ArrayMinSize(1) @ArrayMaxSize(200) @ValidateNested({ each: true }) @Type(() => SimpanAbsensiItemDto)
  items!: SimpanAbsensiItemDto[];
}

export class HitungRekapDto {
  @IsOptional() @IsInt() @Min(1) @Max(12) bulan?: number;
  @IsOptional() @IsInt() @Min(2000) @Max(2100) tahun?: number;
}

// ─── Buku mapel dan konflik (KEP-25) ────────────────────────────────────────────────────────────

export class SesiAbsensiMapelQueryDto {
  @Matches(POLA_TANGGAL, { message: 'tanggal harus berformat YYYY-MM-DD' }) tanggal!: string;
}

/** Satu dari: `id_jadwal` (jadwal yang berlaku) atau `id_pengampu` + `id_slot_jam` (sesi riwayat, BUG-095). Diperiksa di service. */
export class AbsensiMapelQueryDto {
  @IsOptional() @IsUUID() id_jadwal?: string;
  @IsOptional() @IsUUID() id_pengampu?: string;
  @IsOptional() @IsUUID() id_slot_jam?: string;
  @Matches(POLA_TANGGAL, { message: 'tanggal harus berformat YYYY-MM-DD' }) tanggal!: string;
}

export class SimpanAbsensiMapelItemDto {
  @IsUUID() id_siswa!: string;
  @IsIn(STATUS_KEHADIRAN_LIST) status_kehadiran!: StatusKehadiran;
  @IsOptional() @ValidateIf((_, v) => v !== null) @IsString() @MaxLength(255) alasan?: string | null;
}

export class SimpanAbsensiMapelDto {
  @IsArray() @ArrayMinSize(1) @ArrayMaxSize(200) @ValidateNested({ each: true }) @Type(() => SimpanAbsensiMapelItemDto)
  items!: SimpanAbsensiMapelItemDto[];
}

export class RekapAbsensiQueryDto {
  @IsOptional() @IsUUID() id_rombel?: string;
  @IsOptional() @IsUUID() id_siswa?: string;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(12) bulan?: number;
  @IsOptional() @Type(() => Number) @IsInt() @Min(2000) @Max(2100) tahun?: number;
}

export class RiwayatAbsensiQueryDto {
  @IsOptional() @IsUUID() id_siswa?: string;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(12) bulan?: number;
  @IsOptional() @Type(() => Number) @IsInt() @Min(2000) @Max(2100) tahun?: number;
}
