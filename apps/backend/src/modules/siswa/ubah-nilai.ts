/**
 * Nilai kolom email pada PATCH: `undefined` = tidak berubah, `null` = dikosongkan, selain itu huruf kecil.
 * Sebelumnya `dto.email?.toLowerCase()` mengubah `null` menjadi `undefined`, sehingga email tidak pernah bisa dihapus (BUG-036).
 */
export function emailUbah(v: string | null | undefined): string | null | undefined {
  return v === null ? null : v?.toLowerCase();
}
