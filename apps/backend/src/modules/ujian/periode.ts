import type { ApiFieldError } from '@siakad/shared-types';

// Logika murni ADM-37 (periode ujian), dipisah dari service supaya bisa diuji tanpa database.

const tanggalIso = (d: Date): string => d.toISOString().slice(0, 10);

/** `YYYY-MM-DD` menjadi Date UTC, atau null bila bukan tanggal kalender yang sah (mis. 2026-02-30). */
export function tanggalSah(s: string): Date | null {
  const d = new Date(`${s}T00:00:00.000Z`);
  return Number.isNaN(d.getTime()) || tanggalIso(d) !== s ? null : d;
}

/** Galat per field untuk rentang tanggal periode; kosong bila sah. `tgl_selesai` boleh sama dengan `tgl_mulai` (ujian satu hari). */
export function periksaRentang(mulai: string, selesai: string): ApiFieldError[] {
  const galat: ApiFieldError[] = [];
  const m = tanggalSah(mulai);
  const s = tanggalSah(selesai);
  if (!m) galat.push({ field: 'tgl_mulai', message: 'Tanggal mulai tidak ada di kalender' });
  if (!s) galat.push({ field: 'tgl_selesai', message: 'Tanggal selesai tidak ada di kalender' });
  if (m && s && s < m) galat.push({ field: 'tgl_selesai', message: 'Tanggal selesai tidak boleh sebelum tanggal mulai' });
  return galat;
}

/**
 * Perlukah status kartu seluruh siswa dievaluasi ulang (`sp_generate_hak_akses`)? Ya bila periode menjadi aktif, atau periode yang
 * tetap aktif diubah `tgl_mulai`-nya (tunggakan dihitung sampai `tgl_mulai`, jadi siapa yang dianggap menunggak ikut berubah).
 */
export function perluEvaluasiKartu(sebelum: { is_active: boolean; tgl_mulai: string }, sesudah: { is_active: boolean; tgl_mulai: string }): boolean {
  if (!sesudah.is_active) return false;
  return !sebelum.is_active || sebelum.tgl_mulai !== sesudah.tgl_mulai;
}

/** Nol untuk keempat status kartu, supaya periode yang belum diaktifkan tetap punya kunci lengkap. */
export function kartuKosong(): Record<'REGULAR_UNLOCKED' | 'TEMPORARY_OVERRIDE' | 'EXPIRED_OVERRIDE' | 'BLOCKED', number> {
  return { REGULAR_UNLOCKED: 0, TEMPORARY_OVERRIDE: 0, EXPIRED_OVERRIDE: 0, BLOCKED: 0 };
}

/** Rentang tanggal semester (`YYYY-MM-DD`). */
export interface RentangSemester {
  tgl_mulai: string;
  tgl_selesai: string;
}

/** BUG-060: tanggal periode berada di dalam rentang semesternya. Perbandingan string `YYYY-MM-DD` sama dengan perbandingan tanggal. */
export function periksaDalamSemester(mulai: string, selesai: string, semester: RentangSemester): ApiFieldError[] {
  const galat: ApiFieldError[] = [];
  if (mulai < semester.tgl_mulai || mulai > semester.tgl_selesai) {
    galat.push({ field: 'tgl_mulai', message: `Tanggal mulai harus di dalam semester (${semester.tgl_mulai} s.d. ${semester.tgl_selesai})` });
  }
  if (selesai < semester.tgl_mulai || selesai > semester.tgl_selesai) {
    galat.push({ field: 'tgl_selesai', message: `Tanggal selesai harus di dalam semester (${semester.tgl_mulai} s.d. ${semester.tgl_selesai})` });
  }
  return galat;
}

/**
 * BUG-062: dalam satu semester PTS wajib selesai sebelum PAS mulai. `lain` = periode berjenis kebalikan pada semester yang sama
 * (null bila belum ada).
 */
export function periksaUrutan(jenis: 'PTS' | 'PAS', mulai: string, selesai: string, lain: { tgl_mulai: string; tgl_selesai: string } | null): ApiFieldError[] {
  if (!lain) return [];
  if (jenis === 'PAS' && mulai <= lain.tgl_selesai) return [{ field: 'tgl_mulai', message: `PAS harus mulai setelah PTS selesai (PTS selesai ${lain.tgl_selesai})` }];
  if (jenis === 'PTS' && selesai >= lain.tgl_mulai) return [{ field: 'tgl_selesai', message: `PTS harus selesai sebelum PAS mulai (PAS mulai ${lain.tgl_mulai})` }];
  return [];
}

/** BUG-067: jenis dan semester terkunci begitu nomor peserta dibuat (penempatan bukan BELUM) atau jadwal ujian sudah ada. */
export const periodeTerkunci = (statusPenempatan: string, jumlahJadwal: number): boolean => statusPenempatan !== 'BELUM' || jumlahJadwal > 0;
