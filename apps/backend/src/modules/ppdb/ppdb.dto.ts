import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize, IsArray, IsBoolean, IsIn, IsInt, IsNumber, IsOptional, IsString, IsUUID, Matches, Max, MaxLength, Min, MinLength,
  ValidateNested,
} from 'class-validator';
import {
  HASIL_SELEKSI_LIST, JENJANG_LIST, STATUS_PENDAFTARAN_LIST, STATUS_PERIODE_PPDB_LIST, STATUS_VERIFIKASI_BERKAS_LIST,
} from '@siakad/shared-types';
import { WajibBilaAda } from '../../common/validators/wajib-bila-ada';

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);
const besar = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim().toUpperCase() : value);
/** Lokal: JENIS_KELAMIN_LIST milik shared-types siswa (F2-03, PR terpisah); menyatukan bila keduanya sudah di main. */
const JENIS_KELAMIN = ['L', 'P'] as const;
const POLA_TANGGAL = /^\d{4}-\d{2}-\d{2}$/;
const PESAN_TANGGAL = 'Format tanggal YYYY-MM-DD';
/** Nomor HP Indonesia: `08…` atau `+628…` (PUB-03). */
const POLA_HP_INDONESIA = /^(\+62|0)8\d{7,12}$/;

class PaginasiQueryDto {
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) page?: number;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(100) limit?: number;
}

// ─── Periode ────────────────────────────────────────────────────────────────────────────────────

export class PersyaratanDto {
  @Transform(besar) @Matches(/^[A-Z0-9_]{1,30}$/, { message: 'jenis_berkas: huruf besar, angka, garis bawah (maks. 30)' }) jenis_berkas!: string;
  @Transform(trim) @IsString() @MinLength(1) @MaxLength(100) nama!: string;
  @IsBoolean() wajib!: boolean;
}

/** Jenjang diambil dari header X-Jenjang, bukan dari body: periode selalu milik jenjang tempat admin bekerja. */
export class CreatePeriodeDto {
  @Matches(/^\d{4}\/\d{4}$/, { message: 'tahun_ajaran berbentuk 2026/2027' }) tahun_ajaran!: string;
  @Transform(trim) @IsString() @MinLength(1) @MaxLength(100) nama_periode!: string;
  @Matches(POLA_TANGGAL, { message: PESAN_TANGGAL }) tgl_buka!: string;
  @Matches(POLA_TANGGAL, { message: PESAN_TANGGAL }) tgl_tutup!: string;
  @Type(() => Number) @IsInt() @Min(0) @Max(100_000) kuota!: number;
  @IsOptional() @IsArray() @ArrayMaxSize(20) @ValidateNested({ each: true }) @Type(() => PersyaratanDto) persyaratan?: PersyaratanDto[];
}

/** PATCH periode PPDB: seluruh kolom NOT NULL menolak `null` (BUG-037). */
export class UpdatePeriodeDto {
  @WajibBilaAda() @Matches(/^\d{4}\/\d{4}$/, { message: 'tahun_ajaran berbentuk 2026/2027' }) tahun_ajaran?: string;
  @WajibBilaAda() @Transform(trim) @IsString() @MinLength(1) @MaxLength(100) nama_periode?: string;
  @WajibBilaAda() @Matches(POLA_TANGGAL, { message: PESAN_TANGGAL }) tgl_buka?: string;
  @WajibBilaAda() @Matches(POLA_TANGGAL, { message: PESAN_TANGGAL }) tgl_tutup?: string;
  @WajibBilaAda() @Type(() => Number) @IsInt() @Min(0) @Max(100_000) kuota?: number;
  @WajibBilaAda() @IsArray() @ArrayMaxSize(20) @ValidateNested({ each: true }) @Type(() => PersyaratanDto) persyaratan?: PersyaratanDto[];
  @WajibBilaAda() @IsIn(STATUS_PERIODE_PPDB_LIST) status?: string;
}

export class ListPeriodePublikQueryDto {
  @IsOptional() @Transform(besar) @IsIn(JENJANG_LIST) jenjang?: string;
}

export class ListPeriodeQueryDto extends PaginasiQueryDto {
  @IsOptional() @Matches(/^\d{4}\/\d{4}$/, { message: 'tahun_ajaran berbentuk 2026/2027' }) tahun_ajaran?: string;
  @IsOptional() @IsIn(STATUS_PERIODE_PPDB_LIST) status?: string;
}

// ─── Pendaftar (publik) ─────────────────────────────────────────────────────────────────────────

/** Kolom wajib mengikuti PUB-03. NIK dienkripsi di database dan tidak pernah dikembalikan. */
export class DaftarDto {
  @IsUUID() id_ppdb_periode!: string;
  @Transform(trim) @IsString() @MinLength(1) @MaxLength(150) nama_lengkap!: string;
  @IsOptional() @Matches(/^\d{10}$/, { message: 'nisn harus 10 digit angka' }) nisn?: string;
  @Matches(/^\d{16}$/, { message: 'nik harus 16 digit angka' }) nik!: string;
  @Transform(trim) @IsString() @MinLength(1) @MaxLength(100) tempat_lahir!: string;
  @Matches(POLA_TANGGAL, { message: PESAN_TANGGAL }) tanggal_lahir!: string;
  @IsIn(JENIS_KELAMIN) jenis_kelamin!: string;
  @Transform(trim) @IsString() @MinLength(1) @MaxLength(20) agama!: string;
  @Transform(trim) @IsString() @MinLength(1) @MaxLength(500) alamat!: string;
  @Transform(trim) @Matches(POLA_HP_INDONESIA, { message: 'no_hp_ortu: nomor Indonesia 08… atau +628…' }) no_hp_ortu!: string;
  @IsOptional() @Transform(trim) @IsString() @MinLength(1) @MaxLength(150) nama_ayah?: string;
  @IsOptional() @Transform(trim) @IsString() @MinLength(1) @MaxLength(150) nama_ibu?: string;
  @IsOptional() @Transform(trim) @IsString() @MinLength(1) @MaxLength(100) pekerjaan_ayah?: string;
  @IsOptional() @Transform(trim) @IsString() @MinLength(1) @MaxLength(100) pekerjaan_ibu?: string;
  @IsOptional() @Transform(trim) @IsString() @MinLength(1) @MaxLength(150) asal_sekolah?: string;
  /** Token widget captcha (Turnstile). Wajib bila `TURNSTILE_SECRET_KEY` diisi di server. */
  @IsOptional() @IsString() @MaxLength(2048) captcha_token?: string;
}

export class LacakQueryDto {
  @Transform(besar) @IsString() @MinLength(1) @MaxLength(30) no_pendaftaran!: string;
  @Matches(POLA_TANGGAL, { message: PESAN_TANGGAL }) tanggal_lahir!: string;
}

// ─── Pendaftar, berkas, seleksi (admin) ─────────────────────────────────────────────────────────

export class ListPendaftarQueryDto extends PaginasiQueryDto {
  @IsOptional() @IsUUID() id_ppdb_periode?: string;
  @IsOptional() @IsIn(STATUS_PENDAFTARAN_LIST) status?: string;
  /** Nama (trigram) atau awalan nomor pendaftaran. */
  @IsOptional() @Transform(trim) @IsString() @MaxLength(100) q?: string;
}

export class VerifikasiBerkasDto {
  @IsIn(STATUS_VERIFIKASI_BERKAS_LIST) status_verifikasi!: string;
  /** Wajib bila DITOLAK: pendaftar perlu tahu apa yang harus diperbaiki. */
  @IsOptional() @Transform(trim) @IsString() @MinLength(1) @MaxLength(255) catatan_verifikasi?: string;
}

export class SeleksiDto {
  @IsOptional() @Type(() => Number) @IsNumber({ maxDecimalPlaces: 2 }) @Min(0) @Max(100) nilai_seleksi?: number;
  @IsIn(HASIL_SELEKSI_LIST) hasil!: string;
  @IsOptional() @Transform(trim) @IsString() @MinLength(1) @MaxLength(1000) catatan?: string;
}

/**
 * Pelengkap kontrak (USL-015): `nis` ditetapkan sekolah saat finalisasi (pendaftar belum punya), dan `nisn` boleh diisi di sini
 * bila saat mendaftar kosong (mis. SD kelas 1). NISN menjadi username akun siswa (USL-010), jadi wajib ada saat finalisasi.
 */
export class FinalisasiDto {
  @Transform(trim) @IsString() @MinLength(1) @MaxLength(20) nis!: string;
  @IsOptional() @Matches(/^\d{10}$/, { message: 'nisn harus 10 digit angka' }) nisn?: string;
}
