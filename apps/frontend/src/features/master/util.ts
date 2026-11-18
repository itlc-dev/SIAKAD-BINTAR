import { keAngka, type NilaiField } from '../../components/ui/FormBuilder';

/** Teks form → nilai kirim: kosong dikirim sebagai undefined (field dihilangkan dari body). */
export function teksOpsional(v: NilaiField | undefined): string | undefined {
  const t = typeof v === 'string' ? v.trim() : '';
  return t === '' ? undefined : t;
}

export const teks = (v: NilaiField | undefined): string => (typeof v === 'string' ? v.trim() : '');

export function angkaOpsional(v: NilaiField | undefined): number | undefined {
  const t = teksOpsional(v);
  return t === undefined ? undefined : keAngka(t);
}

export const aktif = (v: NilaiField | undefined): boolean => v === true;

/** Nilai API (string, angka, atau null) → isian form. */
export const keIsian = (v: string | number | null | undefined): string => (v === null || v === undefined ? '' : String(v));

/**
 * Isian kosong → `null`, untuk PATCH: `null` mengosongkan kolom di database, sedangkan `undefined` (teksOpsional) membuang
 * field dari body sehingga nilai lama kembali tanpa tanda apa pun (BUG-036). Hanya untuk kolom yang nullable di database.
 */
export function teksNullable(v: NilaiField | undefined): string | null {
  return teksOpsional(v) ?? null;
}

export function angkaNullable(v: NilaiField | undefined): number | null {
  return angkaOpsional(v) ?? null;
}

/** Body PATCH: kolom `K` boleh `null` (dikosongkan, BUG-036). Tipe kontrak di `shared-types` hanya mengenal `undefined`. */
export type BolehKosong<T, K extends keyof T> = Omit<T, K> & { [P in K]?: Exclude<T[P], undefined> | null };
