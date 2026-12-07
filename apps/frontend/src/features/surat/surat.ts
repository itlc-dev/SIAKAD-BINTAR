import type {
  ApiFieldError,
  CreateSuratRequest,
  JenisSurat,
  Role,
  StatusPdfSurat,
  StatusSurat,
  SuratDigitalItem,
  TemplateSuratItem,
  UpdateSuratRequest,
} from '@siakad/shared-types';
import { JENIS_SURAT_LIST, PLACEHOLDER_OTOMATIS_SURAT, STATUS_SURAT_LIST } from '@siakad/shared-types';

/** Batas sama dengan `normalisasiDataIsian` di backend (modul `surat`, F5-03 / N7 / R6). */
export const MAKS_FIELD_ISIAN = 50;
export const MAKS_PANJANG_ISIAN = 2000;
const POLA_KUNCI_ISIAN = /^[a-zA-Z0-9_]{1,50}$/;

export const LABEL_JENIS: Record<JenisSurat, string> = {
  KETERANGAN_AKTIF: 'Keterangan aktif',
  MUTASI: 'Mutasi',
  BERKELAKUAN_BAIK: 'Berkelakuan baik',
  UNDANGAN: 'Undangan',
  LAINNYA: 'Lainnya',
};

export const LABEL_STATUS: Record<StatusSurat, string> = {
  DRAFT: 'Draf',
  DIAJUKAN: 'Menunggu tanda tangan',
  DITANDATANGANI: 'Ditandatangani',
};

export const WARNA_STATUS: Record<StatusSurat, string> = {
  DRAFT: 'secondary',
  DIAJUKAN: 'warning',
  DITANDATANGANI: 'success',
};

export const LABEL_PDF: Record<StatusPdfSurat, string> = {
  BELUM_SIAP: 'Belum ada PDF',
  DIPROSES: 'PDF sedang dibuat',
  SIAP: 'PDF siap',
};

export const PILIHAN_JENIS = JENIS_SURAT_LIST.map((v) => ({ value: v, label: LABEL_JENIS[v] }));
export const PILIHAN_STATUS = STATUS_SURAT_LIST.map((v) => ({ value: v, label: LABEL_STATUS[v] }));

/** `snake_case` → "Snake case" untuk label isian manual dari placeholder template. */
export function labelField(kunci: string): string {
  const teks = kunci.replace(/_/g, ' ').trim();
  return teks ? teks.charAt(0).toUpperCase() + teks.slice(1) : kunci;
}

const OTOMATIS = new Set<string>(PLACEHOLDER_OTOMATIS_SURAT);

/**
 * Placeholder yang harus diisi manual: semua `placeholder_fields` template di luar yang diisi otomatis server
 * (nomor, tanggal, data sekolah dan siswa). Urutan template dipertahankan, duplikat dibuang.
 */
export function fieldManual(template: Pick<TemplateSuratItem, 'placeholder_fields'> | null | undefined): string[] {
  if (!template) return [];
  const lihat = new Set<string>();
  const hasil: string[] = [];
  for (const f of template.placeholder_fields) {
    if (OTOMATIS.has(f) || lihat.has(f)) continue;
    lihat.add(f);
    hasil.push(f);
  }
  return hasil;
}

/** Isian awal untuk `field`: nilai yang sudah ada dipertahankan (mode ubah), sisanya kosong. */
export function isianAwal(field: string[], ada: Record<string, string> = {}): Record<string, string> {
  return Object.fromEntries(field.map((f) => [f, ada[f] ?? '']));
}

export interface FormSuratNilai {
  id_template: string;
  id_siswa: string;
  data_isian: Record<string, string>;
}

export function validasiFormSurat(n: FormSuratNilai, field: string[]): ApiFieldError[] {
  const galat: ApiFieldError[] = [];
  if (!n.id_template) galat.push({ field: 'id_template', message: 'Pilih template surat' });
  if (field.length > MAKS_FIELD_ISIAN) galat.push({ field: 'data_isian', message: `Template memiliki lebih dari ${MAKS_FIELD_ISIAN} isian` });
  for (const f of field) {
    if (!POLA_KUNCI_ISIAN.test(f)) galat.push({ field: `data_isian.${f}`, message: `Nama isian "${f}" tidak valid pada template` });
    else if ((n.data_isian[f] ?? '').trim().length > MAKS_PANJANG_ISIAN) {
      galat.push({ field: `data_isian.${f}`, message: `${labelField(f)} maksimal ${MAKS_PANJANG_ISIAN} karakter` });
    }
  }
  return galat;
}

/** Hanya isian milik template yang dikirim (isian template lama tidak ikut terbawa saat template diganti). */
function isianBersih(n: FormSuratNilai, field: string[]): Record<string, string> {
  return Object.fromEntries(field.map((f) => [f, (n.data_isian[f] ?? '').trim()]));
}

export function keBodyBuatSurat(n: FormSuratNilai, field: string[]): CreateSuratRequest {
  return {
    id_template: n.id_template,
    ...(n.id_siswa ? { id_siswa: n.id_siswa } : {}),
    data_isian: isianBersih(n, field),
  };
}

/** Saat ubah, `id_siswa: null` melepas siswa; template tidak diganti dari layar ini. */
export function keBodyUbahSurat(n: FormSuratNilai, field: string[]): UpdateSuratRequest {
  return { id_siswa: n.id_siswa || null, data_isian: isianBersih(n, field) };
}

type PerananSurat = Pick<SuratDigitalItem, 'status_surat' | 'is_locked'>;

/** Peran staf surat (`ROLE_STAF_SURAT` backend + `SUPER_ADMIN`): menyusun, mengubah, mengajukan. */
export const adalahStafSurat = (roles: Role[]): boolean =>
  roles.some((r) => r === 'SUPER_ADMIN' || r === 'ADMIN_JENJANG' || r === 'STAF_TU');

/** Surat yang masih bisa diubah: hanya `DRAFT` dan belum terkunci. */
export const bolehUbahSurat = (s: PerananSurat, roles: Role[]): boolean =>
  adalahStafSurat(roles) && s.status_surat === 'DRAFT' && !s.is_locked;

/** Pengajuan menerbitkan nomor surat; hanya dari `DRAFT`. */
export const bolehAjukanSurat = bolehUbahSurat;

/** Tanda tangan digital: kepala sekolah (atau SUPER_ADMIN), hanya untuk surat `DIAJUKAN`. */
export const bolehTandatangani = (s: Pick<SuratDigitalItem, 'status_surat'>, roles: Role[]): boolean =>
  roles.some((r) => r === 'SUPER_ADMIN' || r === 'KEPALA_SEKOLAH') && s.status_surat === 'DIAJUKAN';

/** PDF dapat dibuka setelah selesai dibuat; sebelum itu server menjawab 409 (sedang diproses) atau 404. */
export const pdfSiap = (s: Pick<SuratDigitalItem, 'status_pdf'>): boolean => s.status_pdf === 'SIAP';

/** Keterangan penerima: siswa terkait atau "Umum" untuk surat tanpa siswa (mis. undangan). */
export const labelPenerima = (s: Pick<SuratDigitalItem, 'nama_siswa' | 'nis'>): string =>
  s.nama_siswa ? (s.nis ? `${s.nama_siswa} (${s.nis})` : s.nama_siswa) : 'Umum';
