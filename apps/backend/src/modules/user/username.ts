/**
 * Aturan username (KEP-06, diputuskan Yosua 2026-11-04 sesuai rekomendasi): ambil prefix email, bentrok → tambah angka
 * mulai 2 (`yosua`, `yosua2`, `yosua3`, ...). Username disimpan huruf kecil.
 */
export const POLA_USERNAME = /^[a-z0-9][a-z0-9._-]{2,49}$/;
const BATAS_ANGKA = 9999;

/** Huruf kecil, buang karakter di luar a-z 0-9 . _ -, potong 45 karakter (sisakan ruang untuk angka). */
export function bersihkanUsername(mentah: string): string {
  return mentah.trim().toLowerCase().replace(/[^a-z0-9._-]/g, '').replace(/^[._-]+/, '').slice(0, 45);
}

export function usernameDariEmail(email: string): string {
  // Buang tag subalamat (budi+sekolah@x.id -> budi): satu orang tidak boleh mendapat username berbeda dari satu kotak surat.
  return bersihkanUsername((email.split('@')[0] ?? '').split('+')[0] ?? '');
}

/**
 * Memilih username yang belum terpakai. `terpakai` berisi username yang sudah ada (huruf kecil), termasuk yang baru
 * dipilih dalam batch yang sama. Pemanggil menambahkan hasilnya ke `terpakai` sebelum memanggil lagi.
 * Hasil tetap harus dilindungi `ux_users_username` (balapan antar-request).
 */
export function pilihUsername(dasar: string, terpakai: ReadonlySet<string>): string {
  const b = bersihkanUsername(dasar);
  if (b.length < 3) throw new Error(`Username dasar "${dasar}" terlalu pendek (minimal 3 karakter setelah dibersihkan)`);
  if (!terpakai.has(b)) return b;
  for (let n = 2; n <= BATAS_ANGKA; n++) {
    const kandidat = `${b}${n}`;
    if (!terpakai.has(kandidat)) return kandidat;
  }
  throw new Error(`Semua varian username "${b}" sampai ${BATAS_ANGKA} sudah terpakai`);
}
