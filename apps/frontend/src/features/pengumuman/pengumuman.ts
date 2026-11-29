import type {
  ApiFieldError,
  CreatePengumumanRequest,
  Jenjang,
  KategoriPengumuman,
  PengumumanItem,
  StatusPengumuman,
  TargetPeranPengumuman,
  UpdatePengumumanRequest,
} from '@siakad/shared-types';
import { KATEGORI_PENGUMUMAN_LIST, STATUS_PENGUMUMAN_LIST, TARGET_PERAN_PENGUMUMAN_LIST } from '@siakad/shared-types';

/** Batas sama dengan `CreatePengumumanDto` di backend (modul `pengumuman`, F5-21 / R13). */
export const MIN_JUDUL = 3;
export const MAKS_JUDUL = 200;
export const MIN_ISI = 5;
export const MAKS_ISI = 10000;

export const LABEL_KATEGORI: Record<KategoriPengumuman, string> = {
  UMUM: 'Umum',
  AKADEMIK: 'Akademik',
  KEUANGAN: 'Keuangan',
  KEGIATAN: 'Kegiatan',
  PENTING: 'Penting',
};

export const WARNA_KATEGORI: Record<KategoriPengumuman, string> = {
  UMUM: 'secondary',
  AKADEMIK: 'primary',
  KEUANGAN: 'warning',
  KEGIATAN: 'success',
  PENTING: 'danger',
};

export const LABEL_TARGET: Record<TargetPeranPengumuman, string> = {
  SEMUA: 'Semua',
  GURU: 'Guru',
  SISWA: 'Siswa',
  ORANG_TUA: 'Orang tua',
};

export const LABEL_STATUS: Record<StatusPengumuman, string> = {
  DRAFT: 'Draf',
  TERBIT: 'Terbit',
  ARSIP: 'Arsip',
};

export const WARNA_STATUS: Record<StatusPengumuman, string> = {
  DRAFT: 'secondary',
  TERBIT: 'success',
  ARSIP: 'dark',
};

export const PILIHAN_KATEGORI = KATEGORI_PENGUMUMAN_LIST.map((v) => ({ value: v, label: LABEL_KATEGORI[v] }));
export const PILIHAN_TARGET = TARGET_PERAN_PENGUMUMAN_LIST.map((v) => ({ value: v, label: LABEL_TARGET[v] }));
export const PILIHAN_STATUS = STATUS_PENGUMUMAN_LIST.map((v) => ({ value: v, label: LABEL_STATUS[v] }));

/** Nilai isian form. `kode_jenjang: ''` berarti seluruh yayasan (hanya SUPER_ADMIN). `kedaluwarsa` berformat `YYYY-MM-DD`. */
export interface FormPengumumanNilai {
  judul: string;
  isi: string;
  kategori: KategoriPengumuman;
  target_peran: TargetPeranPengumuman;
  kode_jenjang: Jenjang | '';
  disematkan: boolean;
  status: StatusPengumuman;
  kedaluwarsa: string;
}

export const formAwal = (kodeJenjang: Jenjang | ''): FormPengumumanNilai => ({
  judul: '',
  isi: '',
  kategori: 'UMUM',
  target_peran: 'SEMUA',
  kode_jenjang: kodeJenjang,
  disematkan: false,
  status: 'TERBIT',
  kedaluwarsa: '',
});

const pad = (n: number) => String(n).padStart(2, '0');

/** ISO UTC dari server → tanggal lokal `YYYY-MM-DD` untuk `<input type="date">`. Kosong bila tidak valid. */
export function isoKeTanggalLokal(iso: string | null | undefined): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/** Pengumuman berlaku sampai akhir hari yang dipilih (WIB), sehingga tetap tampil sepanjang hari itu. */
export function tanggalKeIsoAkhirHari(tanggal: string): string | null {
  return /^\d{4}-\d{2}-\d{2}$/.test(tanggal) ? `${tanggal}T23:59:59+07:00` : null;
}

export function dariItemKeForm(p: PengumumanItem): FormPengumumanNilai {
  return {
    judul: p.judul,
    isi: p.isi,
    kategori: p.kategori,
    target_peran: p.target_peran,
    kode_jenjang: p.kode_jenjang ?? '',
    disematkan: p.disematkan,
    status: p.status,
    kedaluwarsa: isoKeTanggalLokal(p.kedaluwarsa_pada),
  };
}

/** Pemeriksaan sisi klien sebelum kirim; server tetap memvalidasi ulang. */
export function validasiForm(n: FormPengumumanNilai): ApiFieldError[] {
  const galat: ApiFieldError[] = [];
  const judul = n.judul.trim();
  const isi = n.isi.trim();
  if (judul.length < MIN_JUDUL) galat.push({ field: 'judul', message: `Judul minimal ${MIN_JUDUL} karakter` });
  else if (judul.length > MAKS_JUDUL) galat.push({ field: 'judul', message: `Judul maksimal ${MAKS_JUDUL} karakter` });
  if (isi.length < MIN_ISI) galat.push({ field: 'isi', message: `Isi pengumuman minimal ${MIN_ISI} karakter` });
  else if (isi.length > MAKS_ISI) galat.push({ field: 'isi', message: `Isi pengumuman maksimal ${MAKS_ISI} karakter` });
  if (n.kedaluwarsa && tanggalKeIsoAkhirHari(n.kedaluwarsa) === null) {
    galat.push({ field: 'kedaluwarsa_pada', message: 'Tanggal kedaluwarsa tidak valid' });
  }
  return galat;
}

export function keBodyBuat(n: FormPengumumanNilai): CreatePengumumanRequest {
  return {
    judul: n.judul.trim(),
    isi: n.isi.trim(),
    kategori: n.kategori,
    target_peran: n.target_peran,
    kode_jenjang: n.kode_jenjang === '' ? null : n.kode_jenjang,
    disematkan: n.disematkan,
    status: n.status,
    kedaluwarsa_pada: tanggalKeIsoAkhirHari(n.kedaluwarsa),
  };
}

/** Pada ubah, semua field dikirim agar penghapusan tanggal kedaluwarsa (`null`) ikut tersimpan. */
export const keBodyUbah = (n: FormPengumumanNilai): UpdatePengumumanRequest => keBodyBuat(n);

/** Pengumuman sudah lewat masa berlaku (hanya relevan di mode kelola, yang menampilkan pengumuman kedaluwarsa). */
export function sudahKedaluwarsa(p: Pick<PengumumanItem, 'kedaluwarsa_pada'>, sekarang: Date = new Date()): boolean {
  if (!p.kedaluwarsa_pada) return false;
  const t = new Date(p.kedaluwarsa_pada).getTime();
  return !Number.isNaN(t) && t < sekarang.getTime();
}

/** Label cakupan: "Seluruh yayasan", "SMA", atau "SMA · X-1" bila khusus rombel. */
export function labelCakupan(p: Pick<PengumumanItem, 'kode_jenjang' | 'nama_rombel'>): string {
  if (!p.kode_jenjang) return 'Seluruh yayasan';
  return p.nama_rombel ? `${p.kode_jenjang} · ${p.nama_rombel}` : p.kode_jenjang;
}
