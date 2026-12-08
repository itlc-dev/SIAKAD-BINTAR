import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize, ArrayMinSize, IsArray, IsBoolean, IsIn, IsInt, IsOptional, IsString, IsUUID, Matches, Max, MaxLength, Min, MinLength, ValidateBy,
  ValidateNested,
} from 'class-validator';
import {
  ENTITAS_IMPORT_TA_LIST, POLA_PEMINATAN, POSISI_TEMPLATE_KELAS_LIST, STATUS_PENEMPATAN_SISWA_LIST, validasiKodeTahunAjaran,
  type EntitasImportTa, type PosisiTemplateKelas, type StatusPenempatanSiswa,
} from '@siakad/shared-types';
import { WajibBilaAda } from '../../common/validators/wajib-bila-ada';

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);
/** Tanggal kalender `YYYY-MM-DD`. Kebenaran tanggalnya (mis. 31 Februari) diperiksa di `tanggal.ts`. */
const POLA_TANGGAL = /^\d{4}-\d{2}-\d{2}$/;
const PESAN_TANGGAL = 'Format tanggal YYYY-MM-DD';

function KodeTahunAjaranSah() {
  return ValidateBy({
    name: 'kodeTahunAjaranSah',
    validator: {
      validate: (v: unknown) => typeof v === 'string' && validasiKodeTahunAjaran(v) === null,
      defaultMessage: (args) =>
        (typeof args?.value === 'string' && validasiKodeTahunAjaran(args.value)) ||
        'Format kode tahun ajaran harus XXXX/XXXX (mis. 2026/2027)',
    },
  });
}

class PaginasiQueryDto {
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) page?: number;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(100) limit?: number;
}

// ─── Tahun ajaran dan semester ──────────────────────────────────────────────────────────────────

export class ListTahunAjaranQueryDto extends PaginasiQueryDto {}

export class CreateTahunAjaranDto {
  /** Wajib format `XXXX/XXXX` dengan tahun kedua = tahun pertama + 1, mis. `2026/2027`. */
  @Transform(trim) @KodeTahunAjaranSah() kode!: string;
  /** Opsional: selalu dibentuk otomatis mengikuti template `"Tahun Ajaran XXXX/XXXX (tgl mulai - tgl selesai)"`. */
  @IsOptional() @Transform(trim) @IsString() @MinLength(1) @MaxLength(100) nama?: string;
  @Matches(POLA_TANGGAL, { message: PESAN_TANGGAL }) tgl_mulai!: string;
  @Matches(POLA_TANGGAL, { message: PESAN_TANGGAL }) tgl_selesai!: string;
}

export class ListSemesterQueryDto extends PaginasiQueryDto {
  @IsOptional() @IsUUID() id_tahun_ajaran?: string;
}

export class CreateSemesterDto {
  @IsUUID() id_tahun_ajaran!: string;
  @Type(() => Number) @IsIn([1, 2]) semester_ke!: 1 | 2;
  /** Opsional: bila tidak dikirim, diisi otomatis oleh server menjadi "Semester Ganjil" / "Semester Genap". */
  @IsOptional() @Transform(trim) @IsString() @MinLength(1) @MaxLength(50) nama?: string;
  @Matches(POLA_TANGGAL, { message: PESAN_TANGGAL }) tgl_mulai!: string;
  @Matches(POLA_TANGGAL, { message: PESAN_TANGGAL }) tgl_selesai!: string;
}

/** Konfirmasi tingkat tinggi untuk `POST /semester/naik` (K-14 / BUG-112 / PRM-16). */
export class NaikSemesterDto {
  @IsUUID() id_semester_tujuan!: string;
  @Transform(trim) @IsString() @MinLength(1) @MaxLength(100) konfirmasi_nama!: string;
  @IsString() @MinLength(1) @MaxLength(128) kata_sandi!: string;
}

/** Query pratinjau dampak aktivasi tahun ajaran (`GET /tahun-ajaran/:id/pratinjau-aktifkan`, BUG-01). */
export class PratinjauAktivasiQueryDto {
  @IsOptional() @IsUUID() id_semester?: string;
}

/** Payload aktivasi / pergantian tahun ajaran dua arah terkontrol (`PATCH /tahun-ajaran/:id/aktifkan`, BUG-01 / AUD-02). */
export class AktifkanTahunAjaranDto {
  @IsOptional() @IsUUID() id_semester?: string;
  @IsOptional() @IsString() @MaxLength(128) kata_sandi?: string;
  @IsOptional() @Transform(trim) @IsString() @MaxLength(500) alasan?: string;
}

/** Payload aktivasi / pergantian semester dua arah terkontrol (`PATCH /semester/:id/aktifkan`, BUG-01 / AUD-02). */
export class AktifkanSemesterDto {
  @IsOptional() @IsString() @MaxLength(128) kata_sandi?: string;
  @IsOptional() @Transform(trim) @IsString() @MaxLength(500) alasan?: string;
}

/** Edit tahun ajaran (`PATCH /tahun-ajaran/:id`): `nama` selalu boleh; tanggal hanya untuk TA mendatang tanpa data transaksional. */
export class UpdateTahunAjaranDto {
  @WajibBilaAda() @Transform(trim) @IsString() @MinLength(1) @MaxLength(100) nama?: string;
  @WajibBilaAda() @Matches(POLA_TANGGAL, { message: PESAN_TANGGAL }) tgl_mulai?: string;
  @WajibBilaAda() @Matches(POLA_TANGGAL, { message: PESAN_TANGGAL }) tgl_selesai?: string;
}

/** Edit semester (`PATCH /semester/:id`): `nama` selalu boleh; tanggal hanya untuk semester mendatang tanpa data transaksional. */
export class UpdateSemesterDto {
  @WajibBilaAda() @Transform(trim) @IsString() @MinLength(1) @MaxLength(50) nama?: string;
  @WajibBilaAda() @Matches(POLA_TANGGAL, { message: PESAN_TANGGAL }) tgl_mulai?: string;
  @WajibBilaAda() @Matches(POLA_TANGGAL, { message: PESAN_TANGGAL }) tgl_selesai?: string;
}

/** Payload import konfigurasi & struktur akademik dari tahun ajaran sebelumnya (`POST /tahun-ajaran/:id/import`, FITUR-01 / AUD-06). */
export class ImportTahunAjaranDto {
  @IsUUID() id_tahun_ajaran_asal!: string;
  @IsOptional() @IsUUID() id_semester_asal?: string;
  @IsOptional() @IsUUID() id_semester_tujuan?: string;
  @IsArray() @ArrayMinSize(1) @IsIn(ENTITAS_IMPORT_TA_LIST, { each: true }) entitas!: EntitasImportTa[];
  @IsOptional() @IsBoolean() dry_run?: boolean;
}

// ─── Kelas ──────────────────────────────────────────────────────────────────────────────────────

export class ListKelasQueryDto extends PaginasiQueryDto {
  @IsOptional() @Transform(trim) @IsString() @MaxLength(10) tingkat?: string;
  @IsOptional() @Transform(({ value }) => (value === 'true' ? true : value === 'false' ? false : value)) @IsBoolean() is_active?: boolean;
  @IsOptional() @Transform(trim) @IsString() @MaxLength(50) q?: string;
}

/** `fase` tidak diterima dari klien: selalu diturunkan dari `tingkat` oleh service (`faseUntukTingkat`). */
export class CreateKelasDto {
  @Transform(trim) @IsString() @MinLength(1) @MaxLength(50) nama_kelas!: string;
  @Transform(trim) @IsString() @MinLength(1) @MaxLength(10) tingkat!: string;
  /** Peminatan (kompetensi keahlian): wajib di unit SMK, harus kosong di jenjang lain. Aturannya diperiksa di service (bergantung jenjang aktif). */
  @IsOptional() @Transform(trim) @Matches(POLA_PEMINATAN, { message: 'Peminatan: 2-20 karakter huruf besar atau angka (mis. TKR, TSM)' }) program_keahlian?: string;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(100) kapasitas?: number;
  @IsOptional() @IsUUID() id_ruangan?: string;
}

/** `tingkat` dan `program_keahlian` tidak bisa diubah: rombel dan kurikulum berlaku bergantung padanya. */
export class UpdateKelasDto {
  @WajibBilaAda() @Transform(trim) @IsString() @MinLength(1) @MaxLength(50) nama_kelas?: string;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(100) kapasitas?: number;
  @IsOptional() @IsUUID() id_ruangan?: string;
  @WajibBilaAda() @IsBoolean() is_active?: boolean;
}

// ─── Template rombel (akhiran/paralel nama rombel untuk dropdown ADM-12) ────────────────────────

export class ListTemplateKelasQueryDto {
  @IsOptional() @Transform(({ value }) => (value === 'true' ? true : value === 'false' ? false : value)) @IsBoolean() is_active?: boolean;
}

export class CreateTemplateKelasDto {
  /** Akhiran/paralel rombel, mis. `A`, `B`, `1`, `Unggulan`. */
  @Transform(trim) @IsString() @MinLength(1) @MaxLength(30) nama_template!: string;
  /** Penempatan urutan: `ATAS` (urutan 1), `BAWAH` (urutan terakhir, bawaan), atau `TUKAR` (tukar dengan `tukar_dengan_id`). */
  @IsOptional() @IsIn(POSISI_TEMPLATE_KELAS_LIST) posisi?: PosisiTemplateKelas;
  /** Wajib saat `posisi = 'TUKAR'`: ID template yang posisinya ditukar dengan template baru. */
  @IsOptional() @IsUUID() tukar_dengan_id?: string;
  /** Opsional (kompatibilitas): dirapatkan otomatis ke 1..N tanpa loncat atau ganda. */
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(999) urutan?: number;
}

export class UpdateTemplateKelasDto {
  @WajibBilaAda() @Transform(trim) @IsString() @MinLength(1) @MaxLength(30) nama_template?: string;
  @IsOptional() @IsIn(POSISI_TEMPLATE_KELAS_LIST) posisi?: PosisiTemplateKelas;
  @IsOptional() @IsUUID() tukar_dengan_id?: string;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(999) urutan?: number;
  @WajibBilaAda() @IsBoolean() is_active?: boolean;
}

// ─── Rombel ─────────────────────────────────────────────────────────────────────────────────────

export class ListRombelQueryDto extends PaginasiQueryDto {
  @IsOptional() @IsUUID() id_semester?: string;
  @IsOptional() @IsUUID() id_kelas?: string;
  @IsOptional() @IsUUID() id_wali_kelas?: string;
}

export class CreateRombelDto {
  @IsUUID() id_kelas!: string;
  @IsUUID() id_semester!: string;
  @IsOptional() @IsUUID() id_wali_kelas?: string;
  @IsOptional() @IsUUID() id_user_sekretaris?: string; // KEP-25: akun sekretaris kelas (role SEKRETARIS_KELAS diberikan otomatis)
  @IsOptional() @IsUUID() id_ruangan?: string;
  @Transform(trim) @IsString() @MinLength(1) @MaxLength(50) nama_rombel!: string;
}

export class UpdateRombelDto {
  @WajibBilaAda() @Transform(trim) @IsString() @MinLength(1) @MaxLength(50) nama_rombel?: string;
  @IsOptional() @IsUUID() id_wali_kelas?: string | null; // null = kosongkan wali (role WALI_KELAS wali lama dicabut)
  @IsOptional() @IsUUID() id_user_sekretaris?: string | null; // null = lepas akun sekretaris (role dicabut bila tak dipakai rombel lain)
  @IsOptional() @IsUUID() id_ruangan?: string;
  @WajibBilaAda() @IsBoolean() is_active?: boolean;
}

/** `GET /rombel/:id/siswa` (USL-025). Tanpa `status` = hanya `AKTIF`. */
export class AnggotaRombelQueryDto {
  @IsOptional() @IsIn(STATUS_PENEMPATAN_SISWA_LIST) status?: StatusPenempatanSiswa;
}

export class PenempatanItemDto {
  @IsUUID() id_siswa!: string;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(1000) nomor_urut?: number;
}

/** Menggantikan seluruh daftar siswa AKTIF di rombel itu. Daftar kosong mengosongkan rombel. */
export class SetPenempatanDto {
  @IsArray() @ArrayMaxSize(200) @ValidateNested({ each: true }) @Type(() => PenempatanItemDto) siswa!: PenempatanItemDto[];
}
