import { AppShell } from '../../components/ui/AppShell';
import type { LayoutProps } from './types';

/** Portal Perpustakaan Yayasan (`perpustakaan.<domain>`, semua peran, lintas jenjang): kerangka yang sama dengan Admin (PLAN frontend §4.2). */
export function PerpustakaanLayout({ def, children }: LayoutProps) {
  return <AppShell def={def}>{children}</AppShell>;
}
