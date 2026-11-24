export const CMS_ROLE_LIST = ['SUPER_ADMIN', 'EDITOR', 'OPERATOR_JENJANG'] as const;
export type CmsRole = (typeof CMS_ROLE_LIST)[number];

export const JENJANG_SLUG_LIST = ['sd', 'smp', 'mts', 'sma', 'smk-tr', 'smk-bm'] as const;
export type JenjangSlug = (typeof JENJANG_SLUG_LIST)[number];

export const TEMA_JENJANG_LIST = ['SD', 'SMP', 'MTS', 'SMA', 'SMKTR', 'SMKBM'] as const;
export type TemaJenjang = (typeof TEMA_JENJANG_LIST)[number];

export interface CmsUserMe {
  id: string;
  username: string;
  email: string;
  nama_lengkap: string;
  role: CmsRole;
  jenjang_slug: JenjangSlug | null;
  aktif: boolean;
}

export interface LoginRequest {
  username: string;
  password: string;
}

export interface LoginResponse {
  access_token: string;
  refresh_token: string;
  user: CmsUserMe;
}

export interface RefreshRequest {
  refresh_token: string;
}

export interface GantiSandiRequest {
  password_lama: string;
  password_baru: string;
}
