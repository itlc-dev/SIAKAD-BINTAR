import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize, ArrayMinSize, IsArray, IsBoolean, IsIn, IsInt, IsNumber, IsOptional, IsPositive, IsString, IsUUID, Matches, Max, MaxLength, Min,
  MinLength, ValidateNested,
} from 'class-validator';
import {
  FREKUENSI_TAGIHAN_LIST, KATEGORI_TAGIHAN_LIST, METODE_PEMBAYARAN_LIST, POLA_BULAN_TAGIHAN, STATUS_TAGIHAN_LIST, type FrekuensiTagihan,
  type KategoriTagihan, type MetodePembayaran, type StatusTagihan,
} from '@siakad/shared-types';
import { WajibBilaAda } from '../../common/validators/wajib-bila-ada';

export class DaftarTagihanQueryDto {
  @IsOptional() @IsUUID() id_siswa?: string;
  @IsOptional() @IsUUID() id_semester?: string;
  @IsOptional() @IsIn(STATUS_TAGIHAN_LIST) status?: StatusTagihan;
  /** Pencarian: nama siswa (mengandung), NIS/NISN (berawalan), atau nama jenis tagihan (mengandung). */
  @IsOptional() @IsString() @MaxLength(100) q?: string;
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

// ─── Jenis tagihan dan generate tagihan massal (F4-02, KSR-04, KSR-05) ───────────────────────────────────────────

const trimTeks = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);
const kodeBesar = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim().toUpperCase() : value);
const keBoolean = ({ value }: { value: unknown }) => (value === 'true' ? true : value === 'false' ? false : value);
const POLA_KODE_JENIS = /^[A-Z0-9_-]{2,30}$/;
const POLA_TANGGAL = /^\d{4}-\d{2}-\d{2}$/;
/** Batas wajar nominal satu tagihan (kolom DECIMAL(15,2) muat jauh lebih besar). */
const NOMINAL_MAKS = 9_999_999_999;

export class DaftarJenisTagihanQueryDto {
  @IsOptional() @Transform(trimTeks) @IsString() @MaxLength(100) q?: string;
  @IsOptional() @Transform(keBoolean) @IsBoolean() aktif?: boolean;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) page?: number;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(100) limit?: number;
}

export class CreateJenisTagihanDto {
  @Transform(kodeBesar) @Matches(POLA_KODE_JENIS, { message: 'kode 2-30 karakter: huruf besar, angka, garis bawah, atau strip' }) kode!: string;
  @Transform(trimTeks) @IsString() @MinLength(1) @MaxLength(100) nama!: string;
  @IsIn(KATEGORI_TAGIHAN_LIST) kategori!: KategoriTagihan;
  @Type(() => Number) @IsNumber({ maxDecimalPlaces: 2 }) @IsPositive() @Max(NOMINAL_MAKS) nominal_default!: number;
  @IsBoolean() is_recurring!: boolean;
  @IsOptional() @IsIn(FREKUENSI_TAGIHAN_LIST) frekuensi?: FrekuensiTagihan | null;
  @IsOptional() @IsBoolean() is_active?: boolean;
}

/** PATCH: kolom wajib tidak boleh `null` (BUG-037); `frekuensi: null` = jenis tidak berulang. */
export class UpdateJenisTagihanDto {
  @WajibBilaAda() @Transform(kodeBesar) @Matches(POLA_KODE_JENIS, { message: 'kode 2-30 karakter: huruf besar, angka, garis bawah, atau strip' }) kode?: string;
  @WajibBilaAda() @Transform(trimTeks) @IsString() @MinLength(1) @MaxLength(100) nama?: string;
  @WajibBilaAda() @IsIn(KATEGORI_TAGIHAN_LIST) kategori?: KategoriTagihan;
  @WajibBilaAda() @Type(() => Number) @IsNumber({ maxDecimalPlaces: 2 }) @IsPositive() @Max(NOMINAL_MAKS) nominal_default?: number;
  @WajibBilaAda() @IsBoolean() is_recurring?: boolean;
  @IsOptional() @IsIn(FREKUENSI_TAGIHAN_LIST) frekuensi?: FrekuensiTagihan | null;
  @WajibBilaAda() @IsBoolean() is_active?: boolean;
}

/** Body POST /keuangan/tagihan/generate, juga query GET /keuangan/tagihan/generate/pratinjau. */
export class GenerateTagihanDto {
  @IsUUID() id_jenis_tagihan!: string;
  @IsUUID() id_semester!: string;
  @IsOptional() @Matches(POLA_BULAN_TAGIHAN, { message: 'bulan berformat YYYY-MM' }) bulan?: string | null;
  @Matches(POLA_TANGGAL, { message: 'tgl_jatuh_tempo berformat YYYY-MM-DD' }) tgl_jatuh_tempo!: string;
  @IsOptional() @IsUUID() id_rombel?: string;
}

// ─── Laporan Keuangan Unit (KSR-07A) ─────────────────────────────────────────────────────────────────────────────

/** Query `GET /keuangan/laporan/harian?tanggal=YYYY-MM-DD`. Bawaan hari ini WIB. */
export class LaporanHarianQueryDto {
  @IsOptional() @Matches(POLA_TANGGAL, { message: 'tanggal berformat YYYY-MM-DD' }) tanggal?: string;
}

/** Query `GET /keuangan/laporan/ringkasan?dari=YYYY-MM-DD&sampai=YYYY-MM-DD`. Bawaan bulan berjalan WIB. */
export class LaporanRingkasanQueryDto {
  @IsOptional() @Matches(POLA_TANGGAL, { message: 'dari berformat YYYY-MM-DD' }) dari?: string;
  @IsOptional() @Matches(POLA_TANGGAL, { message: 'sampai berformat YYYY-MM-DD' }) sampai?: string;
}
