import type { JenisNilaiK13, JenisPeriodeInput, JenisSumatif, PeriodeInputNilai } from '@siakad/shared-types';

/**
 * Status periode input nilai untuk satu jenis, satu semester, dan satu rombel (BUG-116). Meniru `fn_guard_periode_input`
 * (25_periode_input.sql): periode yang relevan = semester dan jenis sama, rombelnya kosong (semua rombel) atau rombel itu.
 * Tanpa periode = tidak dibatasi (sekolah belum mengatur). Ada periode tetapi tidak ada yang sedang berlaku = nilai tidak bisa
 * diubah (423), kecuali Admin Jenjang. Rentang [mulai, selesai): tepat pada `selesai` sudah tutup.
 */
export type StatusPeriode =
  | { status: 'TIDAK_DIBATASI' }
  | { status: 'DIBUKA'; sampai: string }
  | { status: 'BELUM_DIBUKA'; mulai: string }
  | { status: 'DITUTUP'; sejak: string };

export function statusPeriode(
  daftar: readonly PeriodeInputNilai[], jenis: JenisPeriodeInput, idSemester: string, idRombel: string | null, sekarang: Date = new Date(),
): StatusPeriode {
  const relevan = daftar.filter((p) => p.id_semester === idSemester && p.jenis === jenis && (p.id_rombel === null || p.id_rombel === idRombel));
  if (relevan.length === 0) return { status: 'TIDAK_DIBATASI' };
  const t = sekarang.getTime();
  const waktu = (iso: string) => Date.parse(iso);
  const berlaku = relevan.filter((p) => waktu(p.mulai) <= t && t < waktu(p.selesai));
  if (berlaku.length > 0) return { status: 'DIBUKA', sampai: berlaku.reduce((a, p) => (waktu(p.selesai) > waktu(a) ? p.selesai : a), berlaku[0]!.selesai) };
  const depan = relevan.filter((p) => waktu(p.mulai) > t).sort((a, b) => waktu(a.mulai) - waktu(b.mulai));
  if (depan.length > 0) return { status: 'BELUM_DIBUKA', mulai: depan[0]!.mulai };
  return { status: 'DITUTUP', sejak: relevan.reduce((a, p) => (waktu(p.selesai) > waktu(a) ? p.selesai : a), relevan[0]!.selesai) };
}

/** True bila jenis periode ini sudah diatur untuk semester/rombel dan saat ini belum dibuka atau sudah ditutup (BUG-117). */
export function periodeTertutup(
  daftar: readonly PeriodeInputNilai[], jenis: JenisPeriodeInput, idSemester: string, idRombel: string | null, sekarang: Date = new Date(),
): boolean {
  const s = statusPeriode(daftar, jenis, idSemester, idRombel, sekarang).status;
  return s === 'DITUTUP' || s === 'BELUM_DIBUKA';
}

/** Jenis periode untuk satu jenis sumatif: SLM, formatif, dan nilai harian memakai HARIAN; STS dan SAS memakai jenisnya sendiri. */
export const jenisPeriodeSumatif = (j: JenisSumatif): JenisPeriodeInput => (j === 'STS' ? 'STS' : j === 'SAS' ? 'SAS' : 'HARIAN');

/** Jenis periode untuk satu jenis nilai K13 (sama dengan `fn_guard_periode_input`, 25_periode_input.sql). */
export const jenisPeriodeK13 = (j: JenisNilaiK13): JenisPeriodeInput => (j === 'PTS' ? 'STS' : j === 'PAS' ? 'SAS' : 'HARIAN');

export const NAMA_JENIS_PERIODE: Record<JenisPeriodeInput, string> = {
  HARIAN: 'Nilai harian (formatif dan SLM)',
  STS: 'Sumatif tengah semester (STS)',
  SAS: 'Sumatif akhir semester (SAS)',
  KOKURIKULER: 'Kokurikuler',
};

/** Waktu sekolah memakai WIB. `2026-11-23T06:00:00Z` → `23 Nov 2026 13.00 WIB`. */
export function waktuWib(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return `${new Intl.DateTimeFormat('id-ID', { timeZone: 'Asia/Jakarta', day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false }).format(d)} WIB`;
}

/** Tanggal `YYYY-MM-DD` dan jam `HH:MM` (WIB) menjadi ISO 8601 dengan zona +07:00. Null bila tidak valid. */
export function keIsoWib(tanggal: string, jam: string): string | null {
  const m = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(jam.trim());
  if (!m || !/^\d{4}-\d{2}-\d{2}$/.test(tanggal)) return null;
  const iso = `${tanggal}T${m[1]}:${m[2]}:00+07:00`;
  return Number.isNaN(Date.parse(iso)) ? null : iso;
}

/** ISO 8601 menjadi `{ tanggal: 'YYYY-MM-DD', jam: 'HH:MM' }` pada zona waktu WIB (`Asia/Jakarta`, FITUR-02). */
export function dariIsoWib(iso: string): { tanggal: string; jam: string } {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return { tanggal: '', jam: '' };
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Jakarta',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).formatToParts(d);
  const ambil = (t: Intl.DateTimeFormatPartTypes) => parts.find((p) => p.type === t)?.value ?? '';
  const jamRaw = ambil('hour');
  const jam = `${jamRaw === '24' ? '00' : jamRaw}:${ambil('minute')}`;
  const tanggal = `${ambil('year')}-${ambil('month')}-${ambil('day')}`;
  return { tanggal, jam };
}
