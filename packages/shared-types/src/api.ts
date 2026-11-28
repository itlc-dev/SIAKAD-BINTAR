export interface ApiMeta { page: number; limit: number; total: number; total_pages: number }
export interface ApiFieldError { field: string; message: string }

/**
 * Kode galat mesin untuk kasus yang harus ditangani frontend secara khusus, bukan sekadar menampilkan `message`.
 * - `SANDI_HARUS_DIGANTI` (403, Tahap 2): token terbatas akun belum aktif memanggil route selain ganti sandi, `/auth/me`,
 *   dan logout. Frontend membuka halaman ganti sandi.
 * - `PORTAL_TIDAK_SESUAI` (403, Tahap 2): akun `ORANG_TUA` login di portal SIAKAD, atau role lain di portal orang tua.
 * - `FITUR_DALAM_PENGEMBANGAN` (503, F3-14): route fitur yang dikunci `SCOPE.md` §3 (PPDB, aset, pemeliharaan, dst.).
 *   Frontend menampilkan "Fitur ini sedang dalam pengembangan".
 * - `TOKEN_SEDANG_DIROTASI` (401, SSO internal): refresh token cookie baru saja dirotasi tab subdomain lain dalam jendela
 *   singkat. Browser sudah menerima cookie baru, sehingga klien web cukup mencoba `/auth/refresh` ulang sekali.
 */
export const KODE_GALAT_LIST = ['SANDI_HARUS_DIGANTI', 'PORTAL_TIDAK_SESUAI', 'FITUR_DALAM_PENGEMBANGAN', 'TOKEN_SEDANG_DIROTASI'] as const;
export type KodeGalat = (typeof KODE_GALAT_LIST)[number];

export interface ApiResponse<T> {
  success: boolean;
  message: string;
  data: T | null;
  meta: ApiMeta | null;
  errors: ApiFieldError[] | null;
  /** Hanya ada pada galat yang punya kode mesin (`KODE_GALAT_LIST`). Galat lain cukup `message` dan `errors`. */
  kode?: KodeGalat;
}
