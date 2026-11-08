import { lazy } from 'react';
import { createBrowserRouter, type RouteObject } from 'react-router-dom';
import { AppShell } from '../components/ui/AppShell';
import { LoginPage } from '../features/auth/pages/LoginPage';
import { HalamanSistemPage } from '../features/sistem/pages/HalamanSistemPage';
import { Beranda, WajibLogin, WajibRole } from './guards';
import { HALAMAN } from './halaman';
import { host } from './host';
import { ROUTES } from './routes.config';

const halaman: RouteObject[] = ROUTES.filter((r) => r.portal !== 'publik' && HALAMAN[r.kode]).map((r) => {
  const Isi = lazy(HALAMAN[r.kode]);
  return {
    path: r.path,
    element: (
      <WajibRole def={r}>
        <AppShell def={r}>
          <Isi />
        </AppShell>
      </WajibRole>
    ),
  };
});

// Alamat di luar sd/smp/mts/sma/smk/admin (dan localhost di dev) hanya melihat PUB-06 (PLAN §4.1).
const rute: RouteObject[] =
  host.mode === 'invalid'
    ? [{ path: '*', element: <HalamanSistemPage jenis="alamat-tidak-dikenal" /> }]
    : [
        { path: '/login', element: <LoginPage /> },
        {
          element: <WajibLogin />,
          children: [
            { path: '/', element: <Beranda /> },
            { path: '/pilih-portal', element: <HalamanSistemPage jenis="pilih-portal" /> },
            { path: '/belum-ada-halaman', element: <HalamanSistemPage jenis="belum-ada-halaman" /> },
            ...halaman,
          ],
        },
        { path: '*', element: <HalamanSistemPage jenis="404" /> },
      ];

// Demo komponen hanya di dev. Pada build produksi cabang ini dibuang, termasuk chunk halamannya.
const DemoKomponen = import.meta.env.DEV ? lazy(() => import('../features/dev/pages/DemoKomponenPage').then((m) => ({ default: m.DemoKomponenPage }))) : null;
if (DemoKomponen) rute.unshift({ path: '/dev/komponen', element: <DemoKomponen /> });

export const router = createBrowserRouter(rute);
