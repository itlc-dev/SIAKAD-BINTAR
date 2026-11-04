import { lazy, type ComponentType } from 'react';
import { createBrowserRouter, Navigate, type RouteObject } from 'react-router-dom';
import { AppShell } from '../components/ui/AppShell';
import { ROUTES } from './routes.config';

type Halaman = () => Promise<{ default: ComponentType }>;

/** Kode halaman → komponen. Route di routes.config.ts tanpa entri di sini dilewati sampai halamannya dibangun. */
const HALAMAN: Record<string, Halaman> = {
  'ADM-05': () => import('../features/siswa/pages/SiswaDaftarPage').then((m) => ({ default: m.SiswaDaftarPage })),
};

const rute: RouteObject[] = ROUTES.filter((r) => HALAMAN[r.kode]).map((r) => {
  const Isi = lazy(HALAMAN[r.kode]);
  return {
    path: r.path,
    element: (
      <AppShell breadcrumb={['Beranda', r.menu?.grup ?? r.kode, r.menu?.label ?? r.kode]}>
        <Isi />
      </AppShell>
    ),
  };
});

export const router = createBrowserRouter([
  { path: '/', element: <Navigate to="/admin/siswa" replace /> },
  ...rute,
]);
