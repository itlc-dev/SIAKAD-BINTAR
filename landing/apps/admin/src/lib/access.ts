import type {
  CmsRole,
  CmsUserMe,
  JenjangSlug,
  StatusKonten,
  TemaJenjang,
  TingkatPrestasi,
  TipePos,
} from '@bintar-cms/types';

export const NAMA_ROLE: Record<CmsRole, string> = {
  SUPER_ADMIN: 'Super Admin',
  EDITOR: 'Editor Konten',
  OPERATOR_JENJANG: 'Operator Jenjang',
};

export const KODE_JENJANG: Record<JenjangSlug, string> = {
  sd: 'SD',
  smp: 'SMP',
  mts: 'MTs',
  sma: 'SMA',
  'smk-tr': 'SMK-TR',
  'smk-bm': 'SMK-BM',
};

export const TEMA_BY_SLUG: Record<JenjangSlug, TemaJenjang> = {
  sd: 'SD',
  smp: 'SMP',
  mts: 'MTS',
  sma: 'SMA',
  'smk-tr': 'SMKTR',
  'smk-bm': 'SMKBM',
};

export const LABEL_TIPE_POS: Record<TipePos, string> = {
  BERITA: 'Berita',
  PENGUMUMAN: 'Pengumuman',
  ARTIKEL: 'Artikel',
  PRESTASI: 'Prestasi',
};

export const LABEL_STATUS_KONTEN: Record<StatusKonten, { label: string; warna: string }> = {
  DRAFT: { label: 'Draft', warna: 'warning' },
  TERBIT: { label: 'Terbit', warna: 'success' },
  ARSIP: { label: 'Arsip', warna: 'secondary' },
};

export const LABEL_TINGKAT_PRESTASI: Record<TingkatPrestasi, string> = {
  KABUPATEN: 'Kabupaten',
  PROVINSI: 'Provinsi',
  NASIONAL: 'Nasional',
  INTERNASIONAL: 'Internasional',
};

export function bolehBuka(user: CmsUserMe | null, roles: readonly CmsRole[]): boolean {
  if (!user || !user.aktif) return false;
  return roles.includes(user.role);
}

export function temaUntukUser(user: CmsUserMe | null): TemaJenjang | null {
  if (!user || user.role !== 'OPERATOR_JENJANG' || !user.jenjang_slug) return null;
  return TEMA_BY_SLUG[user.jenjang_slug] ?? null;
}

export function formatTanggalWib(iso: string | null | undefined): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return `${new Intl.DateTimeFormat('id-ID', {
    timeZone: 'Asia/Jakarta',
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(d)} WIB`;
}

export function formatUkuran(byte: number): string {
  if (byte < 1024) return `${byte} B`;
  if (byte < 1024 * 1024) return `${(byte / 1024).toFixed(1)} KB`;
  return `${(byte / (1024 * 1024)).toFixed(2)} MB`;
}

export function resolveMediaUrl(url: string | null | undefined): string {
  if (!url) return '';
  if (/^https?:\/\//i.test(url) || url.startsWith('/')) return url;
  if (url.startsWith('assets/')) {
    if (!import.meta.env.DEV) return `/${url}`;
    const previewBase = import.meta.env.VITE_CMS_SITE_PREVIEW_URL;
    if (previewBase) {
      return `${previewBase.replace(/\/index\.html$/i, '').replace(/\/$/, '')}/${url}`;
    }
    return `/admin/${url.slice('assets/'.length)}`;
  }
  return url;
}

/** URL situs publik saat dibuka dari Panel Admin CMS (`cms.<domain>` -> `https://<domain>/`). */
export function urlSitusPublik(): string {
  if (import.meta.env.DEV) return import.meta.env.VITE_CMS_SITE_PREVIEW_URL || '/index.html';
  if (typeof window !== 'undefined' && window.location.hostname.startsWith('cms.')) {
    return `${window.location.protocol}//${window.location.hostname.slice(4)}/`;
  }
  return '/';
}
