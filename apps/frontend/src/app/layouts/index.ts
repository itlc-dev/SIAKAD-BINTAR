import type { ComponentType } from 'react';
import type { Portal } from '../routes.config';
import { AdminLayout } from './AdminLayout';
import { KasirLayout } from './KasirLayout';
import { PerpustakaanLayout } from './PerpustakaanLayout';
import { SiswaOrtuLayout } from './SiswaOrtuLayout';
import type { LayoutProps } from './types';
import { YayasanLayout } from './YayasanLayout';

export { AdminLayout, KasirLayout, PerpustakaanLayout, SiswaOrtuLayout, YayasanLayout };
export { PublicLayout } from './PublicLayout';
export type { LayoutProps } from './types';

/** Layout halaman berlogin per portal (PLAN frontend §4.2). Portal `publik` memakai `PublicLayout`, yang tidak mengenal `def`. */
export const LAYOUT_PORTAL: Record<Exclude<Portal, 'publik'>, ComponentType<LayoutProps>> = {
  'siswa-ortu': SiswaOrtuLayout,
  admin: AdminLayout,
  kasir: KasirLayout,
  yayasan: YayasanLayout,
  perpustakaan: PerpustakaanLayout,
};
