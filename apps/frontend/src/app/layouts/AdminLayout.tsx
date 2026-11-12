import { AppShell } from '../../components/ui/AppShell';
import type { LayoutProps } from './types';

/** Portal Admin/Guru (`/admin`): desktop-first, kerangka penuh R1-R3 (PLAN frontend §4.2). */
export function AdminLayout({ def, children }: LayoutProps) {
  return <AppShell def={def}>{children}</AppShell>;
}
