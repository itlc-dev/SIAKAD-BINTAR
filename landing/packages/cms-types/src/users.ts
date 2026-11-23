import type { CmsRole, JenjangSlug } from './auth';

export interface CmsUserRow {
  id: string;
  username: string;
  email: string;
  nama_lengkap: string;
  role: CmsRole;
  jenjang_slug: JenjangSlug | null;
  aktif: boolean;
  created_at: string;
  updated_at: string;
}

export interface CreateCmsUserRequest {
  username: string;
  email: string;
  nama_lengkap: string;
  password: string;
  role: CmsRole;
  jenjang_slug?: JenjangSlug | null;
  aktif?: boolean;
}

export interface UpdateCmsUserRequest {
  email?: string;
  nama_lengkap?: string;
  password?: string;
  role?: CmsRole;
  jenjang_slug?: JenjangSlug | null;
  aktif?: boolean;
}
