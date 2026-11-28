import { CSpinner } from '@coreui/react';
import { useEffect, type ReactNode } from 'react';
import { Navigate, Outlet, useLocation, useSearchParams } from 'react-router-dom';
import { GantiSandiPage } from '../features/auth/pages/GantiSandiPage';
import { HalamanSistemPage } from '../features/sistem/pages/HalamanSistemPage';
import { useSesi } from '../features/auth/sesi';
import { host, hostLokal } from './host';
import { bolehMasukHost, returnToSah, routeBoleh, tujuanSetelahLogin, tujuanUnitTersedia, urlSso, urlUnit } from './portal';
import type { RouteDef } from './routes.config';

function SpinnerPenuh() {
  return (
    <div className="min-vh-100 d-flex align-items-center justify-content-center" role="status" aria-label="Memuat">
      <CSpinner />
    </div>
  );
}

/** Redirect keluar menuju subdomain lain (SSO terpusat / unit tujuan). */
function AlihkanKe({ url }: { url: string }) {
  useEffect(() => {
    window.location.replace(url);
  }, [url]);
  return <SpinnerPenuh />;
}

/**
 * Route yang butuh login. Sesi belum dipulihkan → spinner.
 * Belum login: di produksi pada host jenjang/yayasan diarahkan ke pintu SSO terpusat (`siakad.<domain>/login?return_to=...`);
 * pada host SSO atau dev lokal diarahkan ke `/login`. Salah jenjang → PUB-06.
 */
export function WajibLogin() {
  const { status, me, alasanKeluar } = useSesi();
  const lokasi = useLocation();

  if (status === 'memuat') return <SpinnerPenuh />;
  if (status === 'keluar' || !me) {
    const perluRedirectSso = host.mode !== 'sso' && !import.meta.env.DEV && !hostLokal(location.hostname);
    if (perluRedirectSso) return <AlihkanKe url={alasanKeluar === 'logout' ? urlSso() : urlSso(location.href)} />;
    if (host.mode === 'sso') return <Navigate to={`/login${lokasi.search}`} replace />;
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

/** "/" pada host jenjang/yayasan mengarah ke halaman awal sesuai role dan portal (PLAN §4.4). */
export function Beranda() {
  const me = useSesi((s) => s.me);
  if (!me) return null;
  return <Navigate to={tujuanSetelahLogin(me, null) ?? '/belum-ada-halaman'} replace />;
}

/** "/" pada host SSO (`sso.<domain>`): antar ke `return_to` bila ada, atau tampilkan Launcher Aplikasi (`/aplikasi`). */
export function BerandaSso() {
  const me = useSesi((s) => s.me);
  const [params] = useSearchParams();
  if (!me) return null;

  const kembali = returnToSah(params.get('return_to'), me);
  if (kembali) return <AlihkanKe url={kembali} />;

  return <Navigate to="/aplikasi" replace />;
}

/** "/" pada host hub SIAKAD (`siakad.<domain>`): antar ke `return_to` unit atau unit tunggal; multi-unit ke `/pilih-unit`. */
export function BerandaSiakad() {
  const me = useSesi((s) => s.me);
  const [params] = useSearchParams();
  if (!me) return null;

  const kembali = returnToSah(params.get('return_to'), me, location, false);
  if (kembali) return <AlihkanKe url={kembali} />;

  const unit = tujuanUnitTersedia(me);
  if (unit.length === 1) return <AlihkanKe url={urlUnit(unit[0])} />;

  return <Navigate to="/pilih-unit" replace />;
}
