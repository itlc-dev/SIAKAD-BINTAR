import { Transform, Type } from 'class-transformer';
import { IsBoolean, IsIn, IsInt, IsOptional, IsString, IsUUID, Matches, Max, MaxLength, Min, MinLength } from 'class-validator';
import { HARI_DISPENSASI_LIST, POLA_JENIS_UJIAN, type HariDispensasi } from '@siakad/shared-types';
import { WajibBilaAda } from '../../common/validators/wajib-bila-ada';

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

// ── ADM-37 Periode Ujian ──

const POLA_TANGGAL = /^\d{4}-\d{2}-\d{2}$/;
const jenisBesar = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim().toUpperCase() : value);
const PESAN_JENIS = 'jenis_ujian 2-15 karakter: huruf besar, angka, garis bawah, atau strip (mis. PTS, PAS)';

export class DaftarPeriodeUjianQueryDto {
  @IsOptional() @IsUUID() id_semester?: string;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) page?: number;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(100) limit?: number;
}

export class BuatPeriodeUjianDto {
  @IsUUID() id_semester!: string;
  @Transform(jenisBesar) @Matches(POLA_JENIS_UJIAN, { message: PESAN_JENIS }) jenis_ujian!: string;
  @Matches(POLA_TANGGAL, { message: 'tgl_mulai berformat YYYY-MM-DD' }) tgl_mulai!: string;
  @Matches(POLA_TANGGAL, { message: 'tgl_selesai berformat YYYY-MM-DD' }) tgl_selesai!: string;
}

/** Semua kolom di sini NOT NULL, jadi `null` ditolak (BUG-037); semester tidak bisa dipindah. */
export class UbahPeriodeUjianDto {
  @WajibBilaAda() @Transform(jenisBesar) @Matches(POLA_JENIS_UJIAN, { message: PESAN_JENIS }) jenis_ujian?: string;
  @WajibBilaAda() @Matches(POLA_TANGGAL, { message: 'tgl_mulai berformat YYYY-MM-DD' }) tgl_mulai?: string;
  @WajibBilaAda() @Matches(POLA_TANGGAL, { message: 'tgl_selesai berformat YYYY-MM-DD' }) tgl_selesai?: string;
  @WajibBilaAda() @IsBoolean() is_active?: boolean;
}
