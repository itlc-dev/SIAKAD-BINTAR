import { Type } from 'class-transformer';
import { ArrayMaxSize, ArrayMinSize, IsArray, IsIn, IsInt, IsOptional, IsString, IsUUID, Max, MaxLength, Min, MinLength, ValidateIf } from 'class-validator';
import {
  JENIS_RAPOR_LIST, KEPUTUSAN_RAPOR_LIST, PREDIKAT_SIKAP_K13_LIST,
  type JenisRapor, type KeputusanRapor, type PredikatSikapK13,
} from '@siakad/shared-types';

export class HitungRaporDto {
  @IsUUID() id_pengampu!: string;
  @IsOptional() @IsIn(JENIS_RAPOR_LIST) jenis_rapor?: JenisRapor;
  @IsOptional() @IsString() @MinLength(3) @MaxLength(500) alasan_override?: string;
}

/** `POST /rapor/intrakurikuler/hitung-rombel`. */
export class HitungRombelDto {
  @IsUUID() id_rombel!: string;
  @IsUUID() id_semester!: string;
  @IsOptional() @IsIn(JENIS_RAPOR_LIST) jenis_rapor?: JenisRapor;
  @IsOptional() @IsString() @MinLength(3) @MaxLength(500) alasan_override?: string;
}

/** `GET /rapor/intrakurikuler`: siswa x mapel satu rombel (±500 baris), jadi `limit` boleh sampai 1000. */
export class DaftarRaporQueryDto {
  @IsUUID() id_rombel!: string;
  @IsUUID() id_semester!: string;
  @IsOptional() @IsIn(JENIS_RAPOR_LIST) jenis_rapor?: JenisRapor;
  @IsOptional() @IsUUID() id_mata_pelajaran?: string;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) page?: number;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(1000) limit?: number;
}

/** `GET /rapor/antrean-ringkasan` (UX-WF-A12): ringkasan antrean persetujuan lintas rombel. */
export class AntreanRingkasanQueryDto {
  @IsUUID() id_semester!: string;
}

/** `GET /rapor/catatan`: satu baris per siswa rombel itu. */
export class CatatanQueryDto {
  @IsUUID() id_rombel!: string;
  @IsUUID() id_semester!: string;
}

/** `POST /rapor/catatan/segarkan-absensi` (BUG-057). */
export class SegarkanAbsensiDto {
  @IsUUID() id_rombel!: string;
  @IsUUID() id_semester!: string;
  @IsOptional() @IsString() @MinLength(3) @MaxLength(500) alasan_override?: string;
}

export class UbahDeskripsiDto {
  @IsOptional() @ValidateIf((_, v) => v !== null) @IsString() @MaxLength(2000)
  deskripsi_capaian_custom?: string | null; // null = kembali ke deskripsi otomatis
  @IsOptional() @ValidateIf((_, v) => v !== null) @IsString() @MaxLength(2000)
  deskripsi_pengetahuan_custom?: string | null; // khusus K13; null = kembali ke otomatis
  @IsOptional() @ValidateIf((_, v) => v !== null) @IsString() @MaxLength(2000)
  deskripsi_keterampilan_custom?: string | null; // khusus K13; null = kembali ke otomatis
  @IsOptional() @IsString() @MinLength(3) @MaxLength(500) alasan_override?: string;
}

/** `GET /rapor/sikap-k13`: sikap spiritual & sosial K13 satu rombel. */
export class SikapK13QueryDto {
  @IsUUID() id_rombel!: string;
  @IsUUID() id_semester!: string;
}

/** `PUT /rapor/sikap-k13` (WLK, AJ). */
export class SimpanSikapK13Dto {
  @IsUUID() id_siswa!: string;
  @IsUUID() id_semester!: string;
  @IsOptional() @ValidateIf((_, v) => v !== null) @IsIn(PREDIKAT_SIKAP_K13_LIST) predikat_spiritual?: PredikatSikapK13 | null;
  @IsOptional() @ValidateIf((_, v) => v !== null) @IsString() @MaxLength(2000) deskripsi_spiritual?: string | null;
  @IsOptional() @ValidateIf((_, v) => v !== null) @IsIn(PREDIKAT_SIKAP_K13_LIST) predikat_sosial?: PredikatSikapK13 | null;
  @IsOptional() @ValidateIf((_, v) => v !== null) @IsString() @MaxLength(2000) deskripsi_sosial?: string | null;
  @IsOptional() @IsString() @MinLength(3) @MaxLength(500) alasan_override?: string;
}

/** `GET /rapor/leger`: leger nilai satu rombel (Merdeka & K13). */
export class LegerQueryDto {
  @IsUUID() id_rombel!: string;
  @IsUUID() id_semester!: string;
  @IsOptional() @IsIn(JENIS_RAPOR_LIST) jenis_rapor?: JenisRapor;
}

export class SimpanCatatanDto {
  @IsUUID() id_siswa!: string;
  @IsUUID() id_semester!: string;
  @IsOptional() @ValidateIf((_, v) => v !== null) @IsString() @MaxLength(2000) catatan_wali_kelas?: string | null;
  @IsOptional() @Type(() => Number) @IsInt() @Min(0) @Max(366) sakit?: number;
  @IsOptional() @Type(() => Number) @IsInt() @Min(0) @Max(366) izin?: number;
  @IsOptional() @Type(() => Number) @IsInt() @Min(0) @Max(366) alpha?: number;
  @IsOptional() @ValidateIf((_, v) => v !== null) @IsIn(KEPUTUSAN_RAPOR_LIST) keputusan?: KeputusanRapor | null;
  @IsOptional() @IsString() @MinLength(3) @MaxLength(500) alasan_override?: string;
}

/** `POST /rapor/setujui`. Satu transaksi per siswa; maksimal 100 siswa per permintaan. */
export class AksiRaporDto {
  @IsArray() @ArrayMinSize(1) @ArrayMaxSize(100) @IsUUID('all', { each: true }) id_siswa!: string[];
  @IsUUID() id_semester!: string;
}

/** `POST /rapor/ajukan`. Admin wajib menyertakan `alasan_override` bila periode SAS sudah ditutup (K-13, BUG-117). */
export class AjukanRaporDto extends AksiRaporDto {
  @IsOptional() @IsString() @MinLength(3) @MaxLength(500) alasan_override?: string;
}

export class KembalikanRaporDto extends AksiRaporDto {
  @IsString() @MinLength(3) @MaxLength(500) catatan!: string;
}

/** `POST /rapor/buka-persetujuan` (AJ). Alasan wajib, disimpan di audit_log. */
export class BukaPersetujuanRaporDto extends AksiRaporDto {
  @IsString() @MinLength(3) @MaxLength(500) alasan!: string;
}

/** `GET /rapor/saya` dan `GET /rapor/transkrip-saya`. ORANG_TUA wajib mengirim `id_siswa` anak. */
export class RaporSayaQueryDto {
  @IsOptional() @IsUUID() id_siswa?: string;
}

/** `GET /rapor/transkrip-saya/pdf`. Tanpa `id_semester` = seluruh semester disetujui; dengan `id_semester` = satu semester tersebut. */
export class TranskripPdfQueryDto {
  @IsOptional() @IsUUID() id_siswa?: string;
  @IsOptional() @IsUUID() id_semester?: string;
}

/** `GET /rapor/:id_siswa/pdf`. */
export class RaporPdfQueryDto {
  @IsUUID() id_semester!: string;
}

/** `GET /rapor/ekspor-zip/ringkasan` dan `GET /rapor/ekspor-zip` (F5-16 / USL-020 / ADM-53). */
export class EksporRaporQueryDto {
  @IsUUID() id_semester!: string;
  @IsOptional() @IsUUID() id_rombel?: string;
}
