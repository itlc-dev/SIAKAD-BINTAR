import { CSpinner } from '@coreui/react';
import { Navigate, Outlet, useLocation } from 'react-router-dom';
import { GantiSandiPage } from '../features/auth/pages/GantiSandiPage';
import { HalamanSistemPage } from '../features/sistem/pages/HalamanSistemPage';
import { useSesi } from '../features/auth/sesi';
import { bolehMasukHost, routeBoleh, tujuanSetelahLogin } from './portal';
import type { RouteDef } from './routes.config';
import type { ReactNode } from 'react';

/** Route yang butuh login. Sesi belum dipulihkan → spinner. Belum login → /login?next=. Salah jenjang → PUB-06. */
export function WajibLogin() {
  const { status, me } = useSesi();
  const lokasi = useLocation();

  if (status === 'memuat') {
    return (
      <div className="min-vh-100 d-flex align-items-center justify-content-center" role="status" aria-label="Memuat">
        <CSpinner />
      </div>
    );
  }
  if (status === 'keluar' || !me) {
    const next = lokasi.pathname === '/' ? '' : `?next=${encodeURIComponent(lokasi.pathname + lokasi.search)}`;
    return <Navigate to={`/login${next}`} replace />;
  }
  // T2-08: akun belum aktif hanya melihat halaman ganti sandi; AppShell tidak dirender sampai aktivasi berhasil.
  if (me.must_change_password) return <GantiSandiPage />;
  if (!bolehMasukHost(me)) return <HalamanSistemPage jenis="salah-jenjang" />;
  return <Outlet />;
}

/**
 * Pemeriksaan role dan jenjang per halaman, dari konfigurasi yang sama dengan menu (PLAN §5.3).
 * UI hanya menyembunyikan: penolakan sebenarnya tetap di backend.
 */
export function WajibRole({ def, children }: { def: RouteDef; children: ReactNode }) {
  const me = useSesi((s) => s.me);
  if (!me || !routeBoleh(me, def)) return <HalamanSistemPage jenis="403" />;
  return <>{children}</>;
}

/** "/" mengarah ke halaman awal sesuai role dan portal (PLAN §4.4). */
export function Beranda() {
  const me = useSesi((s) => s.me);
  if (!me) return null;
  return <Navigate to={tujuanSetelahLogin(me, null) ?? '/belum-ada-halaman'} replace />;
}
