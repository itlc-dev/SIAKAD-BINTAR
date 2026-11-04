import type { Jenjang, Role } from './tenant';

/**
 * Kontrak Auth dan Users (F1-06). Sumber: API_AND_DB_LOGIC.md §1.1 (Auth/Users) dan erd.md (users, user_roles).
 * Nama field snake_case mengikuti payload API. Tanggal berupa string ISO 8601.
 * Ditulis sebelum controller Auth (F1-05) agar backend dan frontend (Login PUB-01) memakai satu kontrak.
 */

export const AUTH_PROVIDER_LIST = ['LOCAL', 'GOOGLE'] as const;
export type AuthProvider = (typeof AUTH_PROVIDER_LIST)[number];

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
}

// POST /auth/login (PUB). Rate limit 5x/menit per IP+username.
export interface LoginRequest {
  username: string;
  password: string;
}

/** Hasil login dan refresh. Refresh token dirotasi: yang lama `is_revoked`. */
export interface TokenPair {
  access_token: string;
  refresh_token: string;
  /** Umur access token dalam detik. */
  expires_in: number;
}

// POST /auth/refresh (PUB)
export interface RefreshRequest {
  refresh_token: string;
}

// POST /auth/logout (ALL)
export interface LogoutRequest {
  refresh_token: string;
}

/** GET /auth/me (ALL): profil, role per jenjang, dan daftar jenjang yang boleh diakses. */
export interface AuthMe {
  id: string;
  username: string;
  nama_lengkap: string;
  email: string | null;
  avatar_url: string | null;
  roles: RoleAssignment[];
  jenjang: Jenjang[];
}

export type LoginResponse = TokenPair & { user: AuthMe };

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

// GET /users?jenjang=&role=. AJ hanya melihat user jenjangnya.
export interface ListUsersQuery {
  jenjang?: Jenjang;
  role?: Role;
  page?: number;
  limit?: number;
}

// POST /users
export interface CreateUserRequest {
  username: string;
  nama_lengkap: string;
  email?: string;
  no_hp?: string;
  password: string;
}

// PATCH /users/:id. DELETE /users/:id = soft delete (`deleted_at`).
export interface UpdateUserRequest {
  nama_lengkap?: string;
  email?: string;
  no_hp?: string;
  is_active?: boolean;
}

/** Satu penugasan role. `id_unit_jenjang: null` = global (Delta D1). */
export interface UserRoleInput {
  id_role: string;
  id_unit_jenjang: string | null;
}

// PUT /users/:id/roles (SA). Mengganti seluruh daftar role user.
export interface SetUserRolesRequest {
  roles: UserRoleInput[];
}

export const BULK_SUMBER_LIST = ['SISWA', 'GURU', 'ORTU'] as const;
export type BulkSumber = (typeof BULK_SUMBER_LIST)[number];

// POST /users/bulk-generate (SA, AJ). Username dari prefix email.
export interface BulkGenerateUsersRequest {
  sumber: BulkSumber;
}

export interface BulkGenerateUsersResult {
  dibuat: number;
  dilewati: number;
}
