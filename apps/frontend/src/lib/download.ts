/** Unduh berkas dari browser (PLAN frontend §6.4). Dipakai templat CSV dan daftar kesalahan impor (ADM-07). */
export function unduhBlob(blob: Blob, namaBerkas: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = namaBerkas;
  document.body.append(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

/** Sel CSV: bungkus tanda kutip bila memuat koma, kutip, atau baris baru. Awalan rumus (=, +, -, @) dinetralkan. */
function selCsv(nilai: string | number): string {
  let teks = String(nilai);
  if (/^[=+\-@]/.test(teks)) teks = `'${teks}`;
  return /[",\n\r]/.test(teks) ? `"${teks.replace(/"/g, '""')}"` : teks;
}

export const buatCsv = (baris: (string | number)[][]): string => baris.map((b) => b.map(selCsv).join(',')).join('\r\n');

/** BOM di depan supaya Excel membaca UTF-8. */
export function unduhCsv(namaBerkas: string, baris: (string | number)[][]): void {
  unduhBlob(new Blob(['﻿', buatCsv(baris)], { type: 'text/csv;charset=utf-8' }), namaBerkas);
}
