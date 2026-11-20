/** Logika murni foto profil (Profil Saya). Tidak membaca `window` supaya bisa diuji Vitest. */

export const MAKS_FOTO_BYTE = 5 * 1024 * 1024;
export const TIPE_FOTO = ['image/jpeg', 'image/png'] as const;

/** Pemeriksaan sisi klien sebelum unggah. Server tetap memeriksa isi berkas (magic bytes) dan ukuran maksimum. Null = lolos. */
export function periksaBerkasFoto(berkas: { type: string; size: number }): string | null {
  if (!(TIPE_FOTO as readonly string[]).includes(berkas.type)) return 'Foto harus berformat JPG atau PNG';
  if (berkas.size === 0) return 'Berkas foto kosong';
  if (berkas.size > MAKS_FOTO_BYTE) return `Ukuran foto maksimal ${MAKS_FOTO_BYTE / 1024 / 1024} MB`;
  return null;
}

/** Tipe gambar dari ekstensi nama berkas, atau null bila bukan .jpg/.jpeg/.png. */
export const tipeDariNama = (nama: string): string | null => (/\.jpe?g$/i.test(nama) ? 'image/jpeg' : /\.png$/i.test(nama) ? 'image/png' : null);

/**
 * Sebagian komputer (asosiasi berkas Windows tidak terdaftar) memberi `File.type` kosong untuk .jpg dan .png, sehingga server
 * menolaknya. Tipe diisi dari ekstensi; keabsahan isinya tetap diperiksa server lewat magic bytes, jadi ini bukan celah.
 */
export function lengkapiTipeFoto(berkas: File): File {
  if (berkas.type) return berkas;
  const tipe = tipeDariNama(berkas.name);
  return tipe ? new File([berkas], berkas.name, { type: tipe }) : berkas;
}

/**
 * `users.avatar_url` berisi `auth/me/foto?v=<id>` untuk foto yang diunggah ke SIAKAD (butuh Authorization, jadi diunduh lewat axios),
 * atau URL penuh untuk foto dari akun Google (dipakai langsung sebagai alamat gambar).
 */
export const fotoUnggahan = (url: string | null | undefined): boolean => !!url && url.startsWith('auth/me/foto');

/** Dua huruf pertama nama, untuk avatar tanpa foto. */
export const inisial = (nama: string): string =>
  nama
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((k) => k[0]?.toUpperCase())
    .join('');
