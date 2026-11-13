import { AppShell } from '../../components/ui/AppShell';
import type { LayoutProps } from './types';

/**
 * Portal Kasir (`/kasir`): desktop-first, kerangka yang sama dengan Admin (PLAN frontend §4.2).
 * Dipisah supaya status shift di header (KSR-01) dan pengingat tutup shift saat keluar ditambahkan di sini tanpa menyentuh
 * portal lain.
 */
export function KasirLayout({ def, children }: LayoutProps) {
  return <AppShell def={def}>{children}</AppShell>;
}
