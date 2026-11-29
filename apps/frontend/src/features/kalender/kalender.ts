import type {
  AgendaKalender,
  ApiFieldError,
  CreateAgendaKalenderRequest,
  JenisAgenda,
  Jenjang,
  UpdateAgendaKalenderRequest,
} from '@siakad/shared-types';
import { JENIS_AGENDA_LIST } from '@siakad/shared-types';

/** Batas sama dengan `CreateAgendaKalenderDto` di backend (modul `kalender`, F3-12 / R10). */
export const MAKS_JUDUL = 200;
export const MAKS_DESKRIPSI = 2000;
const POLA_TANGGAL = /^\d{4}-\d{2}-\d{2}$/;
const POLA_TAHUN_AJARAN = /^\d{4}\/\d{4}$/;

export const LABEL_JENIS: Record<JenisAgenda, string> = {
  AKADEMIK: 'Akademik',
  LIBUR: 'Libur',
  UJIAN: 'Ujian',
  KEGIATAN: 'Kegiatan',
  LAINNYA: 'Lainnya',
};

/** Warna lencana CoreUI per jenis. `LIBUR` merah: tanggalnya juga ditandai tanggal merah di grid. */
export const WARNA_JENIS: Record<JenisAgenda, string> = {
  AKADEMIK: 'primary',
  LIBUR: 'danger',
  UJIAN: 'warning',
  KEGIATAN: 'success',
  LAINNYA: 'secondary',
};

export const PILIHAN_JENIS = JENIS_AGENDA_LIST.map((v) => ({ value: v, label: LABEL_JENIS[v] }));

export const NAMA_HARI_SINGKAT = ['Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab', 'Min'] as const;
const NAMA_BULAN = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];

const pad = (n: number) => String(n).padStart(2, '0');

/** `YYYY-MM-DD` dari komponen UTC: semua hitungan kalender memakai UTC agar tidak bergeser oleh zona waktu browser. */
const keTanggal = (d: Date) => `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;

/** Bulan berjalan menurut zona waktu lokal browser, berformat `YYYY-MM`. */
export function bulanSekarang(sekarang: Date = new Date()): string {
  return `${sekarang.getFullYear()}-${pad(sekarang.getMonth() + 1)}`;
}

export function bulanValid(bulan: string): boolean {
  return /^\d{4}-(0[1-9]|1[0-2])$/.test(bulan);
}

/** Geser `YYYY-MM` sejauh `delta` bulan (boleh negatif, melewati pergantian tahun). */
export function geserBulan(bulan: string, delta: number): string {
  const [y, m] = bulan.split('-').map(Number) as [number, number];
  const d = new Date(Date.UTC(y, m - 1 + delta, 1));
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}`;
}

/** `2026-11` → `November 2026`. */
export function labelBulan(bulan: string): string {
  const [y, m] = bulan.split('-').map(Number) as [number, number];
  return `${NAMA_BULAN[m - 1] ?? bulan} ${y}`;
}

export interface SelHari {
  tanggal: string;
  /** Tanggal ini termasuk bulan yang ditampilkan (bukan limpahan bulan lain). */
  dalamBulan: boolean;
  /** `true` bila hari Minggu. */
  minggu: boolean;
}

/** Grid bulan: baris = minggu (Senin–Minggu); baris yang seluruhnya di luar bulan tidak dibuat. */
export function bangunGridBulan(bulan: string): SelHari[][] {
  const [y, m] = bulan.split('-').map(Number) as [number, number];
  const hariPertama = new Date(Date.UTC(y, m - 1, 1));
  const offset = (hariPertama.getUTCDay() + 6) % 7; // Senin = 0
  const hariDalamBulan = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const jumlahMinggu = Math.ceil((offset + hariDalamBulan) / 7);
  const minggu: SelHari[][] = [];
  for (let w = 0; w < jumlahMinggu; w++) {
    const baris: SelHari[] = [];
    for (let h = 0; h < 7; h++) {
      const d = new Date(Date.UTC(y, m - 1, 1 + w * 7 + h - offset));
      baris.push({ tanggal: keTanggal(d), dalamBulan: d.getUTCMonth() === m - 1, minggu: h === 6 });
    }
    minggu.push(baris);
  }
  return minggu;
}

/** Agenda yang mencakup `tanggal` (rentang mulai–selesai inklusif). Perbandingan string `YYYY-MM-DD` aman diurutkan. */
export const agendaPadaTanggal = (daftar: AgendaKalender[], tanggal: string): AgendaKalender[] =>
  daftar.filter((a) => a.tgl_mulai <= tanggal && tanggal <= a.tgl_selesai);

/** Tanggal merah: ada agenda `LIBUR` yang mencakup tanggal itu (hari Minggu ditandai terpisah oleh grid). */
export const adalahLibur = (daftar: AgendaKalender[], tanggal: string): boolean =>
  agendaPadaTanggal(daftar, tanggal).some((a) => a.jenis === 'LIBUR');

/** `5 Desember 2026` untuk satu hari, `5–9 Desember 2026` / `28 Nov – 2 Des 2026` untuk rentang. */
export function labelRentang(a: Pick<AgendaKalender, 'tgl_mulai' | 'tgl_selesai'>): string {
  const [y1, m1, d1] = a.tgl_mulai.split('-').map(Number) as [number, number, number];
  const [y2, m2, d2] = a.tgl_selesai.split('-').map(Number) as [number, number, number];
  const bln = (m: number) => NAMA_BULAN[m - 1] ?? '';
  if (a.tgl_mulai === a.tgl_selesai) return `${d1} ${bln(m1)} ${y1}`;
  if (y1 === y2 && m1 === m2) return `${d1}–${d2} ${bln(m1)} ${y1}`;
  if (y1 === y2) return `${d1} ${bln(m1).slice(0, 3)} – ${d2} ${bln(m2).slice(0, 3)} ${y1}`;
  return `${d1} ${bln(m1).slice(0, 3)} ${y1} – ${d2} ${bln(m2).slice(0, 3)} ${y2}`;
}

export const labelCakupan = (a: Pick<AgendaKalender, 'kode_jenjang'>): string => a.kode_jenjang ?? 'Seluruh yayasan';

/** Nilai isian form. `kode_jenjang: ''` = seluruh yayasan (hanya SUPER_ADMIN). */
export interface FormAgendaNilai {
  judul: string;
  deskripsi: string;
  jenis: JenisAgenda;
  tgl_mulai: string;
  tgl_selesai: string;
  kode_jenjang: Jenjang | '';
  tahun_ajaran: string;
}

export const formAwal = (kodeJenjang: Jenjang | '', tanggal = ''): FormAgendaNilai => ({
  judul: '',
  deskripsi: '',
  jenis: 'AKADEMIK',
  tgl_mulai: tanggal,
  tgl_selesai: tanggal,
  kode_jenjang: kodeJenjang,
  tahun_ajaran: '',
});

export const dariAgendaKeForm = (a: AgendaKalender): FormAgendaNilai => ({
  judul: a.judul,
  deskripsi: a.deskripsi ?? '',
  jenis: a.jenis,
  tgl_mulai: a.tgl_mulai,
  tgl_selesai: a.tgl_selesai,
  kode_jenjang: a.kode_jenjang ?? '',
  tahun_ajaran: a.tahun_ajaran ?? '',
});

/** Pemeriksaan sisi klien sebelum kirim; server tetap memvalidasi ulang. */
export function validasiForm(n: FormAgendaNilai): ApiFieldError[] {
  const galat: ApiFieldError[] = [];
  const judul = n.judul.trim();
  if (judul.length === 0) galat.push({ field: 'judul', message: 'Judul agenda wajib diisi' });
  else if (judul.length > MAKS_JUDUL) galat.push({ field: 'judul', message: `Judul maksimal ${MAKS_JUDUL} karakter` });
  if (n.deskripsi.trim().length > MAKS_DESKRIPSI) {
    galat.push({ field: 'deskripsi', message: `Deskripsi maksimal ${MAKS_DESKRIPSI} karakter` });
  }
  const mulaiSah = POLA_TANGGAL.test(n.tgl_mulai);
  const selesaiSah = POLA_TANGGAL.test(n.tgl_selesai);
  if (!mulaiSah) galat.push({ field: 'tgl_mulai', message: 'Tanggal mulai wajib diisi' });
  if (!selesaiSah) galat.push({ field: 'tgl_selesai', message: 'Tanggal selesai wajib diisi' });
  if (mulaiSah && selesaiSah && n.tgl_selesai < n.tgl_mulai) {
    galat.push({ field: 'tgl_selesai', message: 'Tanggal selesai tidak boleh sebelum tanggal mulai' });
  }
  const ta = n.tahun_ajaran.trim();
  if (ta && !POLA_TAHUN_AJARAN.test(ta)) {
    galat.push({ field: 'tahun_ajaran', message: 'Format tahun ajaran YYYY/YYYY, mis. 2026/2027' });
  }
  return galat;
}

export function keBodyBuat(n: FormAgendaNilai): CreateAgendaKalenderRequest {
  const deskripsi = n.deskripsi.trim();
  const ta = n.tahun_ajaran.trim();
  return {
    judul: n.judul.trim(),
    jenis: n.jenis,
    tgl_mulai: n.tgl_mulai,
    tgl_selesai: n.tgl_selesai,
    ...(deskripsi ? { deskripsi } : {}),
    ...(ta ? { tahun_ajaran: ta } : {}),
    // Server hanya menerima kode jenjang sah atau tidak dikirim: kosong = seluruh yayasan.
    ...(n.kode_jenjang ? { kode_jenjang: n.kode_jenjang } : {}),
  };
}

/** Pada ubah, deskripsi/tahun ajaran dikosongkan lewat `null` supaya penghapusan ikut tersimpan. */
export function keBodyUbah(n: FormAgendaNilai): UpdateAgendaKalenderRequest {
  return {
    judul: n.judul.trim(),
    jenis: n.jenis,
    tgl_mulai: n.tgl_mulai,
    tgl_selesai: n.tgl_selesai,
    deskripsi: n.deskripsi.trim() || null,
    tahun_ajaran: n.tahun_ajaran.trim() || null,
    kode_jenjang: n.kode_jenjang === '' ? null : n.kode_jenjang,
  };
}
