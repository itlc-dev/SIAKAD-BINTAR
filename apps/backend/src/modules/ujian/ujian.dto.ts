import { Transform, Type } from 'class-transformer';
import { ArrayMaxSize, ArrayMinSize, IsArray, IsBoolean, IsIn, IsInt, IsOptional, IsString, IsUUID, Matches, Max, MaxLength, Min, MinLength } from 'class-validator';
import {
  HARI_DISPENSASI_LIST, POLA_JENIS_UJIAN, POLA_PEMINATAN, STRATEGI_PENEMPATAN_LIST, type HariDispensasi, type StrategiPenempatan,
} from '@siakad/shared-types';
import { WajibBilaAda } from '../../common/validators/wajib-bila-ada';

export class KartuQueryDto {
  /** Wajib untuk ORT dan peran staf; SISWA hanya dirinya. */
  @IsOptional() @IsUUID() id_siswa?: string;
  /** Bawaan: periode ujian aktif. */
  @IsOptional() @IsUUID() id_periode_ujian?: string;
}

/** POST /ujian/kartu/cetak-massal (TU, AJ; PRM-05). Maks 100 siswa per permintaan. */
export class CetakKartuMassalDto {
  @IsOptional() @IsUUID() id_periode_ujian?: string;
  @IsArray() @ArrayMinSize(1) @ArrayMaxSize(100) @IsUUID('4', { each: true }) id_siswa!: string[];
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

// ── F4-07 Sesi, Ruang, Jadwal, Penempatan, dan Pengawas Ujian (BUG-065) ──

const POLA_JAM = /^([01]\d|2[0-3]):[0-5]\d$/;
const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);
const trimOps = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() || undefined : value);
const peminatanOps = ({ value }: { value: unknown }) => {
  if (value === null) return null;
  if (typeof value !== 'string') return value;
  const s = value.trim().toUpperCase();
  return s === '' ? null : s;
};

export class PeriodeWajibQueryDto {
  @IsUUID() id_periode_ujian!: string;
}

export class BuatSesiUjianDto {
  @IsUUID() id_periode_ujian!: string;
  @Type(() => Number) @IsInt() @Min(1) @Max(20) no_sesi!: number;
  @Matches(POLA_JAM, { message: 'jam_mulai berformat HH:mm' }) jam_mulai!: string;
  @Matches(POLA_JAM, { message: 'jam_selesai berformat HH:mm' }) jam_selesai!: string;
}

export class UbahSesiUjianDto {
  @WajibBilaAda() @Type(() => Number) @IsInt() @Min(1) @Max(20) no_sesi?: number;
  @WajibBilaAda() @Matches(POLA_JAM, { message: 'jam_mulai berformat HH:mm' }) jam_mulai?: string;
  @WajibBilaAda() @Matches(POLA_JAM, { message: 'jam_selesai berformat HH:mm' }) jam_selesai?: string;
}

export class BuatRuangUjianDto {
  @IsUUID() id_periode_ujian!: string;
  @IsUUID() id_ruangan!: string;
  @Type(() => Number) @IsInt() @Min(1) @Max(500) kapasitas_ujian!: number;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(999) urutan?: number;
}

export class UbahRuangUjianDto {
  @WajibBilaAda() @Type(() => Number) @IsInt() @Min(1) @Max(500) kapasitas_ujian?: number;
  @WajibBilaAda() @Type(() => Number) @IsInt() @Min(1) @Max(999) urutan?: number;
}

export class DaftarJadwalUjianQueryDto {
  @IsUUID() id_periode_ujian!: string;
  @IsOptional() @Transform(trimOps) @IsString() @MaxLength(10) tingkat?: string;
  @IsOptional() @Transform(trimOps) @IsString() @MaxLength(50) program_keahlian?: string;
  @IsOptional() @Matches(POLA_TANGGAL, { message: 'tanggal berformat YYYY-MM-DD' }) tanggal?: string;
}

export class BuatJadwalUjianDto {
  @IsUUID() id_periode_ujian!: string;
  @IsUUID() id_sesi_ujian!: string;
  @Matches(POLA_TANGGAL, { message: 'tanggal berformat YYYY-MM-DD' }) tanggal!: string;
  @IsUUID() id_mata_pelajaran!: string;
  @Transform(trim) @IsString() @MinLength(1) @MaxLength(10) tingkat!: string;
  @IsOptional() @Transform(peminatanOps) @Matches(POLA_PEMINATAN, { message: 'program_keahlian 2-20 huruf besar atau angka' }) program_keahlian?: string | null;
}

export class UbahJadwalUjianDto {
  @WajibBilaAda() @IsUUID() id_sesi_ujian?: string;
  @WajibBilaAda() @Matches(POLA_TANGGAL, { message: 'tanggal berformat YYYY-MM-DD' }) tanggal?: string;
  @WajibBilaAda() @IsUUID() id_mata_pelajaran?: string;
  @WajibBilaAda() @Transform(trim) @IsString() @MinLength(1) @MaxLength(10) tingkat?: string;
  @IsOptional() @Transform(peminatanOps) @Matches(POLA_PEMINATAN, { message: 'program_keahlian 2-20 huruf besar atau angka' }) program_keahlian?: string | null;
}

export class GeneratePenempatanDto {
  @IsUUID() id_periode_ujian!: string;
  @IsIn(STRATEGI_PENEMPATAN_LIST) strategi!: StrategiPenempatan;
}

export class DaftarPenempatanQueryDto {
  @IsUUID() id_periode_ujian!: string;
  @IsOptional() @IsUUID() id_ruang_ujian?: string;
  @IsOptional() @IsUUID() id_rombel?: string;
  @IsOptional() @Transform(trimOps) @IsString() @MaxLength(100) search?: string;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) page?: number;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(100) limit?: number;
}

export class PindahPesertaDto {
  @IsUUID() id_periode_ujian!: string;
  @IsUUID() id_siswa!: string;
  @IsUUID() id_ruang_ujian!: string;
  @Type(() => Number) @IsInt() @Min(1) @Max(500) no_kursi!: number;
}

export class UmumkanPenempatanDto {
  @IsUUID() id_periode_ujian!: string;
}

export class DaftarPengawasQueryDto {
  @IsUUID() id_periode_ujian!: string;
  @IsOptional() @Matches(POLA_TANGGAL, { message: 'tanggal berformat YYYY-MM-DD' }) tanggal?: string;
  @IsOptional() @IsUUID() id_ruang_ujian?: string;
}

export class BuatPengawasUjianDto {
  @IsUUID() id_periode_ujian!: string;
  @IsUUID() id_ruang_ujian!: string;
  @IsUUID() id_sesi_ujian!: string;
  @Matches(POLA_TANGGAL, { message: 'tanggal berformat YYYY-MM-DD' }) tanggal!: string;
  @IsUUID() id_guru!: string;
}

export class JadwalUjianSayaQueryDto {
  @IsOptional() @IsUUID() id_periode_ujian?: string;
  @IsOptional() @IsUUID() id_siswa?: string;
}
