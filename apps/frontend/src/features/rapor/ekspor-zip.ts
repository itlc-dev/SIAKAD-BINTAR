import type { RingkasanEksporRapor, RingkasanEksporRaporRombel } from '@siakad/shared-types';

/**
 * Logika murni ADM-53 Ekspor Rapor ZIP per Jenjang (F5-17 / USL-020 / R4).
 * Tanpa React dan tanpa `window`.
 */

/** Format estimasi ukuran berkas ZIP (B, KB, MB, GB) dengan koma desimal Indonesia. */
export function formatUkuranZip(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${Math.round(bytes)} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1).replace('.', ',')} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(2).replace('.', ',')} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2).replace('.', ',')} GB`;
}

/**
 * Membaca nama berkas dari header `Content-Disposition` (`filename*=UTF-8''...` atau `filename="..."`).
 * Jatuh ke `fallback` bila header kosong atau tidak valid.
 */
export function ekstrakNamaBerkasDisposition(header: string | null | undefined, fallback: string): string {
  if (!header) return fallback;
  const rfc5987 = /filename\*\s*=\s*(?:UTF-8''|utf-8'')([^;\r\n]+)/i.exec(header);
  if (rfc5987?.[1]) {
    try {
      const hasil = decodeURIComponent(rfc5987[1].trim().replace(/^"|"$/g, ''));
      if (hasil) return hasil;
    } catch {
      // jatuh ke pola filename biasa
    }
  }
  const biasa = /filename\s*=\s*"?([^";\r\n]+)"?/i.exec(header);
  const bersih = biasa?.[1]?.trim();
  return bersih || fallback;
}

/** Nama berkas ZIP bawaan apabila header Content-Disposition tidak terbaca (mis. CORS tanpa Expose-Headers). */
export function namaFileZipFallback(
  r: Pick<RingkasanEksporRapor, 'jenjang' | 'kode_tahun_ajaran' | 'nama_semester' | 'nama_rombel'>,
): string {
  const bersih = (teks: string) =>
    teks
      .trim()
      .replace(/[/\\:*?"<>|]+/g, '-')
      .replace(/\s+/g, '-');
  const dasar = `${bersih(r.jenjang)}_${bersih(r.kode_tahun_ajaran)}_${bersih(r.nama_semester)}`;
  const rombel = r.nama_rombel ? `_${bersih(r.nama_rombel)}` : '';
  return `${dasar}${rombel}.zip`;
}

/** Persentase rapor siap ekspor (0–100, bilangan bulat). */
export function persenKesiapanRapor(siap: number, total: number): number {
  if (total <= 0) return 0;
  return Math.min(100, Math.max(0, Math.round((siap / total) * 100)));
}

/** Status badge kesiapan per rombel untuk tabel ADM-53. */
export function statusKesiapanRombel(
  r: Pick<RingkasanEksporRaporRombel, 'total_siswa' | 'siap' | 'diproses' | 'belum_final'>,
): { label: string; warna: 'success' | 'warning' | 'secondary' } {
  if (r.total_siswa === 0) return { label: 'Tanpa siswa', warna: 'secondary' };
  if (r.siap === r.total_siswa) return { label: 'Lengkap', warna: 'success' };
  if (r.siap > 0) return { label: 'Sebagian siap', warna: 'warning' };
  if (r.diproses > 0) return { label: 'Sedang diproses', warna: 'warning' };
  return { label: 'Belum final', warna: 'secondary' };
}
