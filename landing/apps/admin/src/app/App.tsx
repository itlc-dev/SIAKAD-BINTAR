import { CSpinner } from '@coreui/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AppShell } from '../components/ui/AppShell';
import { DialogProvider } from '../components/ui/Dialogs';
import { AkunPage } from '../features/auth/AkunPage';
import { LoginPage } from '../features/auth/LoginPage';
import { SesiProvider, useSesi } from '../features/auth/sesi';
import { DashboardPage } from '../features/dashboard/DashboardPage';
import { FasilitasPage } from '../features/konten/FasilitasPage';
import { MediaPage } from '../features/konten/MediaPage';
import { PosPage } from '../features/konten/PosPage';
import { PrestasiPage } from '../features/konten/PrestasiPage';
import { PengaturanPage } from '../features/profil/PengaturanPage';
import { ProgramPage } from '../features/profil/ProgramPage';
import { PublikasiPage } from '../features/publikasi/PublikasiPage';
import { UsersPage } from '../features/users/UsersPage';
import { bolehBuka } from '../lib/access';
import { ROUTES, type RouteDef } from './routes.config';

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 30_000,
      retry: false,
      refetchOnWindowFocus: false,
    },
  },
});

function HalamanTerlindungi({ def, elemen }: { def: RouteDef; elemen: ReactNode }) {
  const { status, user } = useSesi();
  if (status === 'memuat') {
    return (
      <div className="d-flex min-vh-100 align-items-center justify-content-center">
        <CSpinner color="primary" />
      </div>
    );
  }
  if (status === 'keluar' || !user) return <Navigate to="/login" replace />;
  if (!bolehBuka(user, def.roles)) {
    return (
      <AppShell def={def}>
        <div className="alert alert-danger">Anda tidak memiliki izin mengakses halaman ini (403).</div>
      </AppShell>
    );
  }
  return <AppShell def={def}>{elemen}</AppShell>;
}

const HALAMAN_MAP: Record<string, ReactNode> = {
  'CMS-01': <DashboardPage />,
  'CMS-02': <PosPage />,
  'CMS-03': <PrestasiPage />,
  'CMS-04': <FasilitasPage />,
  'CMS-05': <MediaPage />,
  'CMS-06': <ProgramPage />,
  'CMS-07': <PengaturanPage />,
  'CMS-08': <PublikasiPage />,
  'CMS-09': <UsersPage />,
  'CMS-10': <AkunPage />,
};

export function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <DialogProvider>
        <SesiProvider>
          <BrowserRouter basename="/admin">
            <Routes>
              <Route path="/login" element={<LoginPage />} />
              {ROUTES.map((r) => (
                <Route
                  key={r.kode}
                  path={r.path}
                  element={<HalamanTerlindungi def={r} elemen={HALAMAN_MAP[r.kode]} />}
                />
              ))}
              <Route path="*" element={<Navigate to="/" replace />} />
            </Routes>
          </BrowserRouter>
        </SesiProvider>
      </DialogProvider>
    </QueryClientProvider>
  );
}
