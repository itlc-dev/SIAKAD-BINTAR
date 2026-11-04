import type { ComponentType } from 'react';

type Halaman = () => Promise<{ default: ComponentType }>;

/**
 * Kode halaman → komponen (dimuat malas). Route di routes.config.ts tanpa entri di sini dilewati dan tidak muncul di menu
 * sampai halamannya dibangun.
 */
export const HALAMAN: Record<string, Halaman> = {
  'ADM-05': () => import('../features/siswa/pages/SiswaDaftarPage').then((m) => ({ default: m.SiswaDaftarPage })),
};
