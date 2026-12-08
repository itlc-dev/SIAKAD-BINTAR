import type { Jenjang, Role } from './tenant';

/**
 * Kontrak Auth dan Users (F1-06, Tahap 2 T2-01). Sumber: API_AND_DB_LOGIC.md §1.2 (Auth/Users), erd.md (users, user_roles,
 * D36 `riwayat_reset_sandi`), dan TAHAP_2_AKUN.md §2 (USL-012).
 * Nama field snake_case mengikuti payload API. Tanggal berupa string ISO 8601.
 */

export const AUTH_PROVIDER_LIST = ['LOCAL', 'GOOGLE'] as const;
export type AuthProvider = (typeof AUTH_PROVIDER_LIST)[number];

/**
 * Portal tempat login dilakukan (USL-012 butir 10). `ORANG_TUA` = `parents.ypbinatarunajaya.sch.id`, hanya menerima role
 * `ORANG_TUA`. `SIAKAD` = semua subdomain lain, menolak akun yang hanya punya role `ORANG_TUA`. Penolakan: 403.
 */
export const PORTAL_LOGIN_LIST = ['SIAKAD', 'ORANG_TUA'] as const;
export type PortalLogin = (typeof PORTAL_LOGIN_LIST)[number];

/** Satu role milik user. `jenjang: null` = role berlaku global (Delta D1), mis. SUPER_ADMIN. */
export interface RoleAssignment {
  role: Role;
  jenjang: Jenjang | null;
}

/** Isi JWT access token. Bentuknya sama dengan `AuthUser` di backend (`common/guards/access.ts`). */
export interface AccessTokenPayload {
  sub: string;
  jenjang: Jenjang[];
  roles: RoleAssignment[];
  /**
   * Token terbatas untuk akun belum aktif (Tahap 2). `true` = hanya boleh `POST /auth/ganti-sandi`, `GET /auth/me`, dan
   * `POST /auth/logout`; route lain 403 `SANDI_HARUS_DIGANTI`. Tidak ada atau `false` = token biasa.
   */
  must_change_password?: boolean;
  /** Portal tempat token diterbitkan. Tidak ada = `SIAKAD` (token lama sebelum Tahap 2). */
  portal?: PortalLogin;
}

// POST /auth/login (PUB). Rate limit 5x/menit per IP+username.
export interface LoginRequest {
  /** Siswa: NISN. Guru dan staf: aturan KEP-06. Orang tua: `ortu.<NISN anak>`; formulir portal orang tua menambahkan awalannya. */
  username: string;
  password: string;
  /** Tidak dikirim = `SIAKAD`. Frontend mengisi `ORANG_TUA` saat berjalan di host `parents`. */
  portal?: PortalLogin;
}

/** Hasil login, refresh, dan ganti sandi. Refresh token dirotasi: yang lama `is_revoked`. */
export interface TokenPair {
  access_token: string;
  refresh_token: string;
  /** Umur access token dalam detik. */
  expires_in: number;
}

// POST /auth/refresh (PUB). Akun belum aktif tetap mendapat token terbatas.
// Klien web SSO mengirim refresh token lewat HttpOnly cookie `siakad_rt` (body kosong `{}`); klien mobile mengirim di body.
export interface RefreshRequest {
  refresh_token?: string;
}

// POST /auth/logout (ALL). Klien web SSO mencabut lewat cookie `siakad_rt`; klien mobile mengirim di body.
export interface LogoutRequest {
  refresh_token?: string;
}

/** GET /auth/me (ALL, termasuk token terbatas): profil, role per jenjang, dan daftar jenjang yang boleh diakses. */
export interface AuthMe {
  id: string;
  username: string;
  nama_lengkap: string;
  email: string | null;
  avatar_url: string | null;
  roles: RoleAssignment[];
  jenjang: Jenjang[];
  /**
   * Tahap 2: `true` bila `users.activated_at` NULL (akun belum aktif). Frontend wajib langsung membuka halaman ganti sandi
   * dan tidak merender `AppShell` sampai `POST /auth/ganti-sandi` berhasil. Akun orang tua selalu `false`.
   */
  must_change_password: boolean;
}

/**
 * Respons `POST /auth/me/foto` (multipart, field `file`, JPEG atau PNG). `avatar_url` berbentuk `auth/me/foto?v=<id>` untuk foto unggahan
 * (diunduh lewat `GET /auth/me/foto` dengan Authorization, jadi bukan alamat gambar publik) atau URL penuh untuk foto dari Google.
 */
export interface FotoProfilHasil {
  avatar_url: string;
}

/** Respons `POST /auth/login`. `user.must_change_password` menandai token terbatas. */
export type LoginResponse = TokenPair & { user: AuthMe };

// POST /auth/ganti-sandi (ALL, termasuk token terbatas). Tahap 2 (USL-012 butir 3).
// Sandi baru minimal 8 karakter, tidak sama dengan sandi lama, NISN, atau tanggal lahir `ddMMyyyy`; galat per field 422.
export interface GantiSandiRequest {
  sandi_lama: string;
  sandi_baru: string;
}

/** Berhasil: `activated_at` diisi, refresh token lain dicabut, pasangan token baru tanpa pembatasan. */
export type GantiSandiResponse = TokenPair & { user: AuthMe };

/** Panjang minimum sandi baru di `POST /auth/ganti-sandi`. */
export const SANDI_MIN_PANJANG = 8;

// ── Users (SA, AJ) ───────────────────────────────────────────────

/** Baris daftar user. `password_hash` tidak pernah dikirim ke klien. */
export interface UserRingkas {
  id: string;
  username: string;
  nama_lengkap: string;
  email: string | null;
  no_hp: string | null;
  auth_provider: AuthProvider;
  is_active: boolean;
  last_login_at: string | null;
  roles: RoleAssignment[];
}

// GET /users?jenjang=&role=&q=. AJ hanya melihat user jenjangnya.
export interface ListUsersQuery {
  jenjang?: Jenjang;
  role?: Role;
  /** Mencari nama lengkap, username, atau email (`ILIKE`). */
  q?: string;
  page?: number;
  limit?: number;
}

/** Satu penugasan role. `id_unit_jenjang: null` = global (Delta D1). */
export interface UserRoleInput {
  id_role: string;
  id_unit_jenjang: string | null;
}

// POST /users
export interface CreateUserRequest {
  username: string;
  nama_lengkap: string;
  email?: string;
  no_hp?: string;
  password: string;
  /** Role awal yang langsung ditetapkan secara atomik saat membuat user (opsional). */
  roles?: UserRoleInput[];
}

// PATCH /users/:id. DELETE /users/:id = soft delete (`deleted_at`).
export interface UpdateUserRequest {
  nama_lengkap?: string;
  email?: string;
  no_hp?: string;
  is_active?: boolean;
}

// PUT /users/:id/roles (SA penuh; AJ hanya role operasional pada jenjang wewenangnya).
export interface SetUserRolesRequest {
  roles: UserRoleInput[];
}

/** Satu baris `GET /roles` (SA penuh; AJ tersaring ke role operasional): sumber `id_role` untuk `PUT /users/:id/roles`. Urut `level_hierarki` tertinggi dulu. */
export interface RoleRef {
  id: string;
  nama_role: Role;
  deskripsi: string | null;
  level_hierarki: number;
}

/** Satu baris `GET /unit-jenjang` (SA penuh; AJ tersaring ke jenjang wewenangnya): sumber `id_unit_jenjang` untuk `PUT /users/:id/roles`. Urut `JENJANG_LIST`. */
export interface UnitJenjangRingkas {
  id: string;
  kode_jenjang: Jenjang;
  nama_jenjang: string;
  is_active: boolean;
}

// ── Bulk-generate akun (Tahap 2, USL-012) ────────────────────────

/** Domain email sekolah siswa: `<NISN>@students.ypbinatarunajaya.sch.id` (jamak, satu domain untuk semua jenjang). */
export const DOMAIN_EMAIL_SISWA = 'students.ypbinatarunajaya.sch.id';
/** Awalan username orang tua: `ortu.<NISN anak>`. */
export const AWALAN_USERNAME_ORTU = 'ortu.';

/** `GURU` mencakup guru dan staf. */
export const BULK_SUMBER_LIST = ['SISWA', 'GURU', 'ORTU'] as const;
export type BulkSumber = (typeof BULK_SUMBER_LIST)[number];

/**
 * POST /users/bulk-generate (khusus DEVELOPER - PRM-09 / K-03; jenjang dari body `jenjang` atau header `X-Jenjang`).
 * Hanya menginisialisasi akun/sandi untuk data yang belum punya sandi/akun:
 * - `SISWA`: sandi awal tanggal lahir `ddMMyyyy`, belum aktif; email diisi `<NISN>@students.ypbinatarunajaya.sch.id` bila kosong.
 * - `GURU` (guru dan staf): sandi awal tanggal lahir `ddMMyyyy`, belum aktif.
 * - `ORTU`: username `ortu.<NISN anak>`, sandi bersama dari `sandi_bersama`, langsung aktif.
 * Data tanpa tanggal lahir tidak diberi sandi dan dilaporkan di `tanpa_sandi`.
 */
export type BulkGenerateUsersRequest =
  | { sumber: 'SISWA'; jenjang?: Jenjang }
  | { sumber: 'GURU'; jenjang?: Jenjang }
  | { sumber: 'ORTU'; jenjang?: Jenjang; /** Minimal `SANDI_MIN_PANJANG` karakter. */ sandi_bersama: string };

export const ALASAN_TANPA_SANDI_LIST = ['TANPA_TANGGAL_LAHIR'] as const;
export type AlasanTanpaSandi = (typeof ALASAN_TANPA_SANDI_LIST)[number];

/** Satu data sumber yang akunnya tidak diberi sandi. */
export interface BulkGenerateTanpaSandi {
  /** `id` baris sumber (`siswa`, `guru`, `staf`, atau `orang_tua`). */
  id_sumber: string;
  nama_lengkap: string;
  alasan: AlasanTanpaSandi;
}

export interface BulkGenerateUsersResult {
  dibuat: number;
  /** Sudah punya akun, atau username bentrok dengan akun lain. */
  dilewati: number;
  tanpa_sandi: BulkGenerateTanpaSandi[];
}

// ── Reset sandi oleh admin (Tahap 2, USL-012 butir 4-6) ──────────

/** Sama dengan enum PostgreSQL `alasan_reset_sandi` (erd.md D36). */
export const ALASAN_RESET_SANDI_LIST = ['LUPA_SANDI', 'AKUN_TERKUNCI', 'DIDUGA_BOCOR', 'LAINNYA'] as const;
export type AlasanResetSandi = (typeof ALASAN_RESET_SANDI_LIST)[number];

/**
 * POST /users/:id/reset-sandi (SA, AJ). Tanpa `alasan` 422; `LAINNYA` tanpa `catatan` 422; target = diri sendiri 403;
 * AJ ke akun di luar jenjangnya atau ke akun admin 403. Hasil: sandi kembali ke sandi awal, akun kembali belum aktif
 * (akun orang tua: sandi bersama, tetap aktif), semua sesi dicabut. Respons `data: null`.
 */
export interface ResetSandiRequest {
  alasan: AlasanResetSandi;
  /** Wajib bila `alasan` = `LAINNYA`. Maksimum 500 karakter. */
  catatan?: string;
}

/** Satu baris `GET /users/:id/riwayat-reset` (SA, AJ; hak sama dengan reset). Urut terbaru dulu. Sandi tidak pernah dicatat. */
export interface RiwayatResetSandi {
  id: string;
  id_user_target: string;
  id_admin: string;
  /** Nama admin yang mereset, untuk tabel riwayat di ADM-04. */
  nama_admin: string;
  alasan: AlasanResetSandi;
  catatan: string | null;
  /** Tiket permohonan reset (F5-03). NULL selama Tahap 2. */
  id_permohonan: string | null;
  created_at: string;
}
