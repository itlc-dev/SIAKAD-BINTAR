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
