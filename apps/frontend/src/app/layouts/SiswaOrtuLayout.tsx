import { AppShell } from '../../components/ui/AppShell';
import type { LayoutProps } from './types';

/**
 * Portal Siswa/Ortu (`/`): mobile-first (PLAN frontend §4.2, R19). Kerangka yang sama dengan kepadatan lebih longgar:
 * sidebar menjadi lapisan geser dan tertutup saat dibuka di ponsel, padding konten mengecil. Halaman SO-* menumpuk card
 * satu kolom dan mengganti tabel lebar dengan daftar kartu di bawah 576 px (PLAN §9.2).
 */
export function SiswaOrtuLayout({ def, children }: LayoutProps) {
  return (
    <AppShell def={def} kepadatan="longgar">
      {children}
    </AppShell>
  );
}
