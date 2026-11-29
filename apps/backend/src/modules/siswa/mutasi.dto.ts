import { Transform, Type } from 'class-transformer';
import {
  IsIn, IsInt, IsObject, IsOptional, IsString, IsUUID, Matches, Max, MaxLength, Min, MinLength, ValidateNested,
} from 'class-validator';
import {
  JENIS_MUTASI_LIST, STATUS_MUTASI_KELUAR_LIST, type JenisMutasi, type StatusMutasiKeluar,
} from '@siakad/shared-types';
import { WajibBilaAda } from '../../common/validators/wajib-bila-ada';
import { CreateSiswaDto } from './siswa.dto';

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);
const trimKosong = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() || undefined : value);
const POLA_TANGGAL = /^\d{4}-\d{2}-\d{2}$/;
const PESAN_TANGGAL = 'Format tanggal YYYY-MM-DD';

/** Query `GET /siswa/mutasi` (F3-16, ADM-49). */
export class ListMutasiSiswaQueryDto {
  @IsOptional() @Transform(trimKosong) @IsIn(JENIS_MUTASI_LIST) jenis?: JenisMutasi;
  @IsOptional() @Transform(trimKosong) @IsUUID() id_semester?: string;
  @IsOptional() @Transform(trimKosong) @IsUUID() id_tahun_ajaran?: string;
  @IsOptional() @Transform(trimKosong) @IsUUID() id_siswa?: string;
  @IsOptional() @Transform(trimKosong) @Matches(POLA_TANGGAL, { message: PESAN_TANGGAL }) tanggal_dari?: string;
  @IsOptional() @Transform(trimKosong) @Matches(POLA_TANGGAL, { message: PESAN_TANGGAL }) tanggal_sampai?: string;
  /** Mencari nama siswa, awalan NISN/NIS, nomor surat, atau nama sekolah asal/tujuan. */
  @IsOptional() @Transform(trimKosong) @IsString() @MaxLength(100) q?: string;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) page?: number;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(100) limit?: number;
}

/**
 * Payload `POST /siswa/mutasi` (F3-16, ADM-49).
 * - `KELUAR`: wajib `id_siswa` (berstatus `AKTIF`), opsional `status_keluar` (`PINDAH` | `KELUAR`).
 * - `MASUK`: isi salah satu dari `id_siswa` atau `siswa_baru` (mendaftar siswa baru + mutasi masuk secara atomik).
 */
export class CreateMutasiSiswaDto {
  @IsIn(JENIS_MUTASI_LIST) jenis!: JenisMutasi;
  @IsOptional() @IsUUID() id_siswa?: string;
  @IsOptional() @IsObject() @ValidateNested() @Type(() => CreateSiswaDto) siswa_baru?: CreateSiswaDto;
  @IsOptional() @IsUUID() id_semester?: string | null;
  @Matches(POLA_TANGGAL, { message: PESAN_TANGGAL }) tanggal!: string;
  @IsOptional() @Transform(trim) @IsString() @MinLength(1) @MaxLength(200) sekolah_asal_tujuan?: string | null;
  @IsOptional() @Transform(trim) @IsString() @MinLength(1) @MaxLength(1000) alasan?: string | null;
  @IsOptional() @Transform(trim) @IsString() @MinLength(1) @MaxLength(100) no_surat?: string | null;
  @IsOptional() @IsIn(STATUS_MUTASI_KELUAR_LIST) status_keluar?: StatusMutasiKeluar;
}

/**
 * Payload `PATCH /siswa/mutasi/:id` (F3-16, ADM-49).
 * `tanggal` wajib (NOT NULL) sehingga menolak `null` (BUG-037); kolom opsional menerima `null` untuk mengosongkan.
 * `jenis` dan `id_siswa` tidak dapat diubah di sini: hapus dan catat ulang bila salah jenis atau siswa.
 */
export class UpdateMutasiSiswaDto {
  @IsOptional() @IsUUID() id_semester?: string | null;
  @WajibBilaAda() @Matches(POLA_TANGGAL, { message: PESAN_TANGGAL }) tanggal?: string;
  @IsOptional() @Transform(trim) @IsString() @MinLength(1) @MaxLength(200) sekolah_asal_tujuan?: string | null;
  @IsOptional() @Transform(trim) @IsString() @MinLength(1) @MaxLength(1000) alasan?: string | null;
  @IsOptional() @Transform(trim) @IsString() @MinLength(1) @MaxLength(100) no_surat?: string | null;
}
