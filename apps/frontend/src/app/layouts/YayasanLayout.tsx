import { AppShell } from '../../components/ui/AppShell';
import type { LayoutProps } from './types';

/** Portal Yayasan (`admin.<domain>`, SUPER_ADMIN global): desktop-first, kerangka yang sama dengan Admin (PLAN frontend §4.2). */
export function YayasanLayout({ def, children }: LayoutProps) {
  return <AppShell def={def}>{children}</AppShell>;
}
