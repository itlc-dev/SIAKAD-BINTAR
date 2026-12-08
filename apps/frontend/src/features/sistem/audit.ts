import { JENJANG_LIST, type AuditLogBaris, type ListAuditLogQuery } from '@siakad/shared-types';
import { NAMA_UNIT } from '../../lib/enums';
import { hariIniWib } from '../keuangan/laporan';

const ZONA_WIB_MS = 7 * 60 * 60 * 1000;

/** Pilihan filter aksi di Audit Log (selaras dengan trigger SQL + service aplikasi). */
export const AKSI_AUDIT_PILIHAN: readonly { value: string; label: string }[] = [
  { value: 'INSERT', label: 'Tambah Data' },
  { value: 'UPDATE', label: 'Ubah Data' },
  { value: 'DELETE', label: 'Hapus Data' },
  { value: 'INSERT_MASSAL', label: 'Input Massal' },
  { value: 'LOGIN_BERHASIL', label: 'Login Berhasil' },
  { value: 'LOGIN_GAGAL', label: 'Login Gagal' },
  { value: 'BULK_GENERATE', label: 'Generate Akun Massal' },
  { value: 'HAPUS_SISWA', label: 'Hapus Siswa' },
  { value: 'UBAH_STATUS_SISWA', label: 'Ubah Status Siswa' },
  { value: 'NAIK_SEMESTER', label: 'Naik Semester' },
  { value: 'GANTI_TAHUN_AJARAN', label: 'Ganti Tahun Ajaran' },
  { value: 'GANTI_SEMESTER', label: 'Ganti Semester' },
  { value: 'OVERRIDE_PERIODE', label: 'Override Periode Nilai' },
  { value: 'KEMBALIKAN_RAPOR', label: 'Kembalikan Rapor' },
  { value: 'BUKA_RAPOR', label: 'Buka Kunci Rapor' },
  { value: 'EKSPOR_RAPOR_ZIP', label: 'Ekspor Rapor ZIP' },
  { value: 'NONAKTIFKAN_PEGAWAI', label: 'Nonaktifkan Pegawai' },
  { value: 'FINALISASI', label: 'Finalisasi PPDB' },
  { value: 'BACA_NIK', label: 'Akses Data NIK' },
];

/** Pilihan filter modul domain di layar Audit Log (terhubung ke kamus backend). */
export const MODUL_AUDIT_PILIHAN: readonly { value: string; label: string }[] = [
  { value: 'auth', label: 'Autentikasi & Sesi' },
  { value: 'user', label: 'Pengguna & Hak Akses' },
  { value: 'siswa', label: 'Siswa, Ortu & Mutasi' },
  { value: 'guru', label: 'Guru & Staf' },
  { value: 'kelas', label: 'Tahun Ajaran, Kelas & Rombel' },
  { value: 'kurikulum', label: 'Kurikulum, Mapel & Bobot' },
  { value: 'jadwal', label: 'Jadwal & Jam Pelajaran' },
  { value: 'absensi', label: 'Absensi & Presensi' },
  { value: 'penilaian', label: 'Penilaian & Periode Input' },
  { value: 'rapor', label: 'Rapor & Kenaikan Kelas' },
  { value: 'keuangan', label: 'Keuangan, SPP & Kasir' },
  { value: 'ujian', label: 'Ujian & Kartu Ujian' },
  { value: 'perpustakaan', label: 'Perpustakaan' },
  { value: 'pengaduan', label: 'Pengaduan' },
  { value: 'surat', label: 'Surat Digital' },
  { value: 'inventaris', label: 'Sarana & Inventaris Aset' },
  { value: 'ppdb', label: 'PPDB Online' },
  { value: 'sistem', label: 'Unit, Pengumuman & Kalender' },
];

export const UNIT_AUDIT_PILIHAN: readonly { value: string; label: string }[] = [
  { value: 'YAYASAN', label: 'Yayasan (Global)' },
  ...JENJANG_LIST.map((j) => ({ value: j, label: NAMA_UNIT[j] ?? j })),
];

/** Warna badge CoreUI berdasarkan aksi audit. */
export function warnaAksiAudit(aksi: string): 'success' | 'warning' | 'danger' | 'info' | 'secondary' {
  switch (aksi.toUpperCase()) {
    case 'INSERT':
    case 'INSERT_MASSAL':
    case 'LOGIN_BERHASIL':
    case 'BULK_GENERATE':
    case 'NAIK_SEMESTER':
    case 'FINALISASI':
      return 'success';
    case 'UPDATE':
    case 'UBAH_STATUS_SISWA':
    case 'GANTI_TAHUN_AJARAN':
    case 'GANTI_SEMESTER':
    case 'OVERRIDE_PERIODE':
    case 'KEMBALIKAN_RAPOR':
    case 'BUKA_RAPOR':
      return 'warning';
    case 'DELETE':
    case 'HAPUS_SISWA':
    case 'LOGIN_GAGAL':
    case 'NONAKTIFKAN_PEGAWAI':
      return 'danger';
    default:
      return 'info';
  }
}

/** Tanggal `YYYY-MM-DD` mundur `hari` hari menurut WIB. */
export function tanggalMundurWib(hari: number, sekarang: Date = new Date()): string {
  const target = new Date(sekarang.getTime() - hari * 86_400_000);
  return hariIniWib(target);
}

/** Rentang bawaan 30 hari terakhir (WIB) untuk mendukung partition pruning PostgreSQL. */
export function rentang30HariWib(sekarang: Date = new Date()): { dari: string; sampai: string } {
  return { dari: tanggalMundurWib(30, sekarang), sampai: hariIniWib(sekarang) };
}

/** Format waktu ISO menjadi tampilan tanggal & jam WIB (`23 Nov 2026, 18.30.12 WIB`). */
export function waktuAuditWib(iso: string): string {
  const t = Date.parse(iso);
  if (Number.isNaN(t)) return iso;
  return `${new Date(t).toLocaleString('id-ID', {
    day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', second: '2-digit', timeZone: 'Asia/Jakarta',
  })} WIB`;
}

/** Format JSON rapi untuk pratinjau teknis di modal detail audit log. */
export function formatJsonAudit(data: unknown): string {
  if (data === null || data === undefined) return '-';
  try {
    return JSON.stringify(data, null, 2);
  } catch {
    return String(data);
  }
}

/** Bentuk parameter query bersih untuk `GET /audit-log` (membuang nilai kosong). */
export function paramAuditLog(filter: {
  unit?: string; modul: string; aksi: string; tabel_target?: string; q?: string; dari: string; sampai: string; page: number; limit: number;
}): ListAuditLogQuery {
  return {
    ...(filter.unit?.trim() ? { unit: filter.unit.trim() } : {}),
    ...(filter.modul.trim() ? { modul: filter.modul.trim() } : {}),
    ...(filter.aksi.trim() ? { aksi: filter.aksi.trim() } : {}),
    ...(filter.tabel_target?.trim() ? { tabel_target: filter.tabel_target.trim() } : {}),
    ...(filter.q?.trim() ? { q: filter.q.trim() } : {}),
    ...(filter.dari.trim() ? { dari: filter.dari.trim() } : {}),
    ...(filter.sampai.trim() ? { sampai: filter.sampai.trim() } : {}),
    page: filter.page,
    limit: filter.limit,
  };
}

/** Ringkas User-Agent panjang menjadi label perangkat/browser yang mudah dibaca. */
export function ringkasUserAgent(ua: string | null): string {
  if (!ua) return 'Trigger Database / Sistem';
  const browser = /Edg\//i.test(ua) ? 'Edge'
    : /Chrome\//i.test(ua) ? 'Chrome'
    : /Firefox\//i.test(ua) ? 'Firefox'
    : /Safari\//i.test(ua) ? 'Safari'
    : /Postman|insomnia|curl/i.test(ua) ? 'API Client'
    : 'Browser';
  const os = /Windows/i.test(ua) ? 'Windows'
    : /Android/i.test(ua) ? 'Android'
    : /iPhone|iPad|iOS/i.test(ua) ? 'iOS'
    : /Mac OS/i.test(ua) ? 'macOS'
    : /Linux/i.test(ua) ? 'Linux'
    : '';
  return os ? `${browser} · ${os}` : browser;
}

const LABEL_KOLOM: Record<string, string> = {
  nama_lengkap: 'Nama Lengkap',
  nama_panggilan: 'Nama Panggilan',
  username: 'Username',
  nis: 'NIS',
  nisn: 'NISN',
  status: 'Status',
  status_siswa: 'Status Siswa',
  status_tagihan: 'Status Tagihan',
  status_rapor: 'Status Rapor',
  status_peminjaman: 'Status Pinjam',
  status_penempatan: 'Status Penempatan',
  status_akses: 'Status Akses Kartu',
  prioritas: 'Prioritas',
  is_active: 'Status Aktif',
  is_locked: 'Terkunci',
  is_anonim: 'Anonim',
  nominal: 'Nominal',
  nominal_bayar: 'Nominal Bayar',
  sisa_tagihan: 'Sisa Tagihan',
  total_penerimaan: 'Total Penerimaan',
  saldo_awal: 'Saldo Awal',
  saldo_akhir: 'Saldo Akhir',
  denda: 'Denda',
  tgl_mulai: 'Tanggal Mulai',
  tgl_selesai: 'Tanggal Selesai',
  tgl_jatuh_tempo: 'Jatuh Tempo',
  tgl_pinjam: 'Tanggal Pinjam',
  tgl_wajib_kembali: 'Batas Kembali',
  tgl_kembali: 'Tanggal Kembali',
  judul: 'Judul',
  subjek: 'Subjek',
  nama_rombel: 'Rombel',
  nama_mapel: 'Mata Pelajaran',
  nilai_akhir: 'Nilai Akhir',
  predikat: 'Predikat',
  keputusan: 'Keputusan',
  catatan: 'Catatan',
  catatan_wali_kelas: 'Catatan Wali Kelas',
  deskripsi_capaian_custom: 'Capaian Kompetensi (Manual)',
  ip_address: 'Alamat IP',
  kode_jenjang: 'Unit Jenjang',
  no_hp: 'No. HP',
  email: 'Email',
  alamat: 'Alamat',
};

const KOLOM_DIABAIKAN_DIFF = new Set(['updated_at', 'versi', '_konteks', 'alasan', 'last_login_at']);

export function labelKolomAudit(key: string): string {
  if (LABEL_KOLOM[key]) return LABEL_KOLOM[key]!;
  return key
    .replace(/^id_/, 'ID ')
    .replace(/_/g, ' ')
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

export function formatNilaiAudit(key: string, nilai: unknown): string {
  if (nilai === null || nilai === undefined || nilai === '') return '-';
  if (typeof nilai === 'boolean') return nilai ? 'Ya' : 'Tidak';
  if (typeof nilai === 'number' && /nominal|tagihan|saldo|denda|total/i.test(key)) {
    return `Rp ${nilai.toLocaleString('id-ID')}`;
  }
  if (typeof nilai === 'string') {
    if (/^\d+(?:\.\d+)?$/.test(nilai) && /nominal|tagihan|saldo|denda|total/i.test(key)) {
      const n = Number(nilai);
      if (!Number.isNaN(n)) return `Rp ${n.toLocaleString('id-ID')}`;
    }
    if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(nilai)) {
      const ms = Date.parse(nilai);
      if (!Number.isNaN(ms)) {
        return `${new Date(ms + ZONA_WIB_MS).toISOString().slice(0, 16).replace('T', ' ')} WIB`;
      }
    }
    return nilai;
  }
  return JSON.stringify(nilai);
}

export interface BarisDiffAudit {
  kolom: string;
  label: string;
  sebelum: string;
  sesudah: string;
  berubah: boolean;
}

function sebagaiObjek(v: unknown): Record<string, unknown> | null {
  return v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : null;
}

/**
 * Susun baris diff terstruktur untuk modal detail audit (`UX-05`).
 * Mengabaikan kolom teknis noise (`updated_at`, `versi`, `_konteks`, `alasan`) karena `alasan` ditampilkan tersendiri.
 */
export function susunDiffAudit(detail: Pick<AuditLogBaris, 'data_sebelum' | 'data_sesudah'>): {
  mode: 'DIFF' | 'BARU_SAJA' | 'HAPUS_SAJA' | 'KOSONG';
  alasan: string | null;
  baris: BarisDiffAudit[];
} {
  const sebelum = sebagaiObjek(detail.data_sebelum);
  const sesudah = sebagaiObjek(detail.data_sesudah);
  const alasan = typeof sesudah?.alasan === 'string' && sesudah.alasan.trim() ? sesudah.alasan.trim() : null;

  if (sebelum && sesudah) {
    const kunci = [...new Set([...Object.keys(sebelum), ...Object.keys(sesudah)])].filter((k) => !KOLOM_DIABAIKAN_DIFF.has(k));
    const baris = kunci.map((k) => {
      const sbl = formatNilaiAudit(k, sebelum[k]);
      const ssd = formatNilaiAudit(k, sesudah[k]);
      return { kolom: k, label: labelKolomAudit(k), sebelum: sbl, sesudah: ssd, berubah: sbl !== ssd };
    });
    return { mode: baris.length > 0 ? 'DIFF' : 'KOSONG', alasan, baris };
  }

  if (sesudah) {
    const kunci = Object.keys(sesudah).filter((k) => !KOLOM_DIABAIKAN_DIFF.has(k));
    const baris = kunci.map((k) => ({
      kolom: k,
      label: labelKolomAudit(k),
      sebelum: '-',
      sesudah: formatNilaiAudit(k, sesudah[k]),
      berubah: true,
    }));
    return { mode: baris.length > 0 ? 'BARU_SAJA' : 'KOSONG', alasan, baris };
  }

  if (sebelum) {
    const kunci = Object.keys(sebelum).filter((k) => !KOLOM_DIABAIKAN_DIFF.has(k));
    const baris = kunci.map((k) => ({
      kolom: k,
      label: labelKolomAudit(k),
      sebelum: formatNilaiAudit(k, sebelum[k]),
      sesudah: '-',
      berubah: true,
    }));
    return { mode: baris.length > 0 ? 'HAPUS_SAJA' : 'KOSONG', alasan, baris };
  }

  return { mode: 'KOSONG', alasan, baris: [] };
}
