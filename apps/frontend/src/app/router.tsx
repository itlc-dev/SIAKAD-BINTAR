import { lazy } from 'react';
import { createBrowserRouter, Navigate, type RouteObject } from 'react-router-dom';
import { LauncherSsoPage } from '../features/auth/pages/LauncherSsoPage';
import { LoginPage } from '../features/auth/pages/LoginPage';
import { PilihUnitPage } from '../features/auth/pages/PilihUnitPage';
import { HalamanSistemPage } from '../features/sistem/pages/HalamanSistemPage';
import { PpdbBerandaPage } from '../features/ppdb/pages/PpdbBerandaPage';
import { PpdbFormulirPage } from '../features/ppdb/pages/PpdbFormulirPage';
import { PpdbLacakPage } from '../features/ppdb/pages/PpdbLacakPage';
import { VerifikasiBerandaPage } from '../features/verifikasi/pages/VerifikasiBerandaPage';
import { VerifikasiDokumenPage } from '../features/verifikasi/pages/VerifikasiDokumenPage';
import { Beranda, BerandaSiakad, BerandaSso, WajibLogin, WajibRole } from './guards';
import { HALAMAN } from './halaman';
import { host } from './host';
import { LAYOUT_PORTAL, PublicLayout } from './layouts';
import { ROUTES } from './routes.config';

const halaman: RouteObject[] = ROUTES.flatMap((r) => {
  if (r.portal === 'publik' || !HALAMAN[r.kode]) return [];
  const Isi = lazy(HALAMAN[r.kode]);
  const Layout = LAYOUT_PORTAL[r.portal];
  return [
    {
      path: r.path,
      element: (
        <WajibRole def={r}>
          <Layout def={r}>
            <Isi />
          </Layout>
        </WajibRole>
      ),
    },
  ];
});

// Alamat di luar sd/smp/mts/sma/smktr/smkbm/admin/sso/siakad (dan localhost di dev) hanya melihat PUB-06 (PLAN §4.1).
const rute: RouteObject[] =
  host.mode === 'invalid'
    ? [{ path: '*', element: <HalamanSistemPage jenis="alamat-tidak-dikenal" /> }]
    : host.mode === 'ppdb'
      ? [
          // Gelombang 3 · S1: portal pendaftar publik ppdb.<domain>, tanpa login (PUB-02, PUB-03, PUB-04).
          { path: '/', element: <PublicLayout><PpdbBerandaPage /></PublicLayout> },
          { path: '/daftar/:idPeriode', element: <PublicLayout><PpdbFormulirPage /></PublicLayout> },
          { path: '/lacak', element: <PublicLayout><PpdbLacakPage /></PublicLayout> },
          { path: '*', element: <HalamanSistemPage jenis="404" /> },
        ]
      : host.mode === 'verifikasi'
        ? [
            // Gelombang 3 · S3: verifikasi.<domain>, publik tanpa login. QR dokumen membuka /verifikasi/:token (PUB-05).
            { path: '/', element: <PublicLayout polos><VerifikasiBerandaPage /></PublicLayout> },
            { path: '/verifikasi/:token', element: <PublicLayout polos><VerifikasiDokumenPage /></PublicLayout> },
            { path: '*', element: <HalamanSistemPage jenis="404" /> },
          ]
      : host.mode === 'sso'
      ? [
          {
            path: '/login',
            element: (
              <PublicLayout polos>
                <LoginPage />
              </PublicLayout>
            ),
          },
          {
            path: '/verifikasi/:token',
            element: (
              <PublicLayout polos>
                <VerifikasiDokumenPage />
              </PublicLayout>
            ),
          },
          {
            element: <WajibLogin />,
            children: [
              { path: '/', element: <BerandaSso /> },
              {
                path: '/aplikasi',
                element: (
                  <PublicLayout polos>
                    <LauncherSsoPage />
                  </PublicLayout>
                ),
              },
            ],
          },
          { path: '*', element: <HalamanSistemPage jenis="404" /> },
        ]
      : host.mode === 'siakad'
        ? [
            {
              path: '/login',
              element: (
                <PublicLayout polos>
                  <LoginPage />
                </PublicLayout>
              ),
            },
            {
              path: '/verifikasi/:token',
              element: (
                <PublicLayout polos>
                  <VerifikasiDokumenPage />
                </PublicLayout>
              ),
            },
            {
              element: <WajibLogin />,
              children: [
                { path: '/', element: <BerandaSiakad /> },
                {
                  path: '/pilih-unit',
                  element: (
                    <PublicLayout polos>
                      <PilihUnitPage />
                    </PublicLayout>
                  ),
                },
              ],
            },
            { path: '*', element: <HalamanSistemPage jenis="404" /> },
          ]
        : [
        {
          path: '/login',
          element: (
            <PublicLayout polos>
              <LoginPage />
            </PublicLayout>
          ),
        },
        // PUB-05: publik tanpa login, untuk pemindai QR rapor (F5-07, BUG-041).
        {
          path: '/verifikasi/:token',
          element: (
            <PublicLayout polos>
              <VerifikasiDokumenPage />
            </PublicLayout>
          ),
        },
        {
          element: <WajibLogin />,
          children: [
            { path: '/', element: <Beranda /> },
            { path: '/pilih-portal', element: <HalamanSistemPage jenis="pilih-portal" /> },
            { path: '/belum-ada-halaman', element: <HalamanSistemPage jenis="belum-ada-halaman" /> },
            // Rute lama rapor siswa dialihkan ke Transkrip Nilai (SO-02).
            { path: '/rapor', element: <Navigate to="/transkrip-nilai" replace /> },
            ...halaman,
          ],
        },
        { path: '*', element: <HalamanSistemPage jenis="404" /> },
      ];

// Demo komponen hanya di dev. Pada build produksi cabang ini dibuang, termasuk chunk halamannya.
const DemoKomponen = import.meta.env.DEV ? lazy(() => import('../features/dev/pages/DemoKomponenPage').then((m) => ({ default: m.DemoKomponenPage }))) : null;
if (DemoKomponen) rute.unshift({ path: '/dev/komponen', element: <DemoKomponen /> });

export const router = createBrowserRouter(rute);
