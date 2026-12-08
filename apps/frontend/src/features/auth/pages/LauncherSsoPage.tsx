import type { AuthMe } from '@siakad/shared-types';
import { useNavigate } from 'react-router-dom';
import { bolehPortalYayasan, tujuanUnitTersedia, urlPerpustakaan, urlSiakad } from '../../../app/portal';
import { NAMA_UNIT } from '../../../lib/enums';
import { DAFTAR_APLIKASI_SSO } from '../jenjang-login';
import { useSesi } from '../sesi';
import './LoginPage.css';

function ringkasanAksesSiakad(me: AuthMe): string {
  const unit = tujuanUnitTersedia(me);
  if (unit.length === 0) return 'Belum memiliki penugasan unit';
  const jenjang = unit.filter((u) => u !== 'admin').map((u) => NAMA_UNIT[u]);
  if (bolehPortalYayasan(me)) {
    return jenjang.length > 0 ? `Portal Yayasan · ${jenjang.length} unit sekolah` : 'Portal Yayasan';
  }
  return jenjang.length <= 3 ? `Akses: ${jenjang.join(', ')}` : `Akses: ${jenjang.length} unit sekolah`;
}

/**
 * Halaman Launcher Aplikasi pada host SSO (`sso.<domain>/aplikasi`).
 * Tampil bila pengguna membuka `sso.<domain>` langsung tanpa parameter `return_to` dari aplikasi tertentu.
 */
export function LauncherSsoPage({ pengguna }: { pengguna?: AuthMe } = {}) {
  const navigate = useNavigate();
  const { me: meSesi, keluar } = useSesi();
  const me = pengguna ?? meSesi;
  const baseUrl = import.meta.env.BASE_URL;

  if (!me) return null;

  const aksesSiakad = ringkasanAksesSiakad(me);
  const punyaSiakad = tujuanUnitTersedia(me).length > 0;
  const punyaPerpustakaan = me.roles.some((r) => r.role !== 'DEVELOPER' && r.role !== 'SEKRETARIS_KELAS');
  const aplikasiTersedia = DAFTAR_APLIKASI_SSO.filter((app) => (
    app.id === 'siakad' ? punyaSiakad : app.id === 'perpustakaan' ? punyaPerpustakaan : true
  ));

  return (
    <div className="login-bintar">
      <section className="login-bintar-panel" aria-label="Pilih layanan SSO Bina Taruna">
        <svg aria-hidden="true" width="170" height="170" viewBox="0 0 170 170" fill="none" className="login-bintar-deco login-bintar-deco-top">
          <path d="M0 0H62A62 62 0 0 1 0 62Z" fill="#2D4B9A" fillOpacity=".12" />
          <circle cx="0" cy="0" r="112" stroke="#2D4B9A" strokeOpacity=".18" strokeWidth="2" />
          <circle cx="0" cy="0" r="162" stroke="#2D4B9A" strokeOpacity=".12" strokeWidth="2" />
        </svg>
        <svg aria-hidden="true" width="150" height="150" viewBox="0 0 150 150" fill="none" className="login-bintar-deco login-bintar-deco-bottom">
          <path d="M0 150V50A100 100 0 0 1 100 150Z" fill="#2D4B9A" fillOpacity=".08" />
        </svg>

        <div className="login-bintar-body">
          <div className="login-bintar-form">
            <div className="login-bintar-brand">
              <img
                src={`${baseUrl}logo-bintar.png`}
                alt="Logo Yayasan Pendidikan Bina Taruna Jaya"
                className="login-bintar-logo"
              />
              <div className="login-bintar-brand-text">
                <h1 className="login-bintar-title">Layanan Bina Taruna</h1>
                <p className="login-bintar-subtitle">Halo, {me.nama_lengkap}</p>
              </div>
            </div>

            <p className="login-bintar-help">
              Sesi SSO Anda sudah aktif. Pilih layanan yayasan di bawah untuk langsung masuk tanpa login ulang.
            </p>

            <div className="login-bintar-unit-list" role="list">
              {aplikasiTersedia.map((app) => (
                <a
                  key={app.id}
                  role="listitem"
                  href={app.id === 'perpustakaan' ? urlPerpustakaan('/') : urlSiakad('/')}
                  className="login-bintar-unit-card"
                >
                  <span className="login-bintar-unit-badge">{app.abbr}</span>
                  <span className="login-bintar-unit-meta">
                    <span className="login-bintar-unit-name">{app.nama}</span>
                    <span className="login-bintar-unit-role">{app.id === 'perpustakaan' ? app.deskripsi : aksesSiakad}</span>
                  </span>
                  <span aria-hidden="true" className="login-bintar-unit-arrow">
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
                      <path d="M5 12h14" />
                      <path d="M13 6l6 6-6 6" />
                    </svg>
                  </span>
                </a>
              ))}
            </div>

            <button
              type="button"
              className="login-bintar-unit-logout"
              onClick={() => void keluar().then(() => navigate('/login', { replace: true }))}
            >
              Keluar dari akun ini
            </button>
          </div>
        </div>

        <div className="login-bintar-itlc">
          <img src={`${baseUrl}login/powered-by-itlc.png`} alt="Powered by ITLC, Create Beyond" width={144} height={69} />
        </div>

        <footer className="login-bintar-footer">© 2026 Yayasan Pendidikan Bina Taruna Jaya</footer>
      </section>

      <aside className="login-bintar-hero" aria-label="Foto sekolah">
        <img
          src={`${baseUrl}login/gerbang-bintar.jpg`}
          alt="Gerbang dan gedung sekolah Yayasan Pendidikan Bina Taruna Jaya yang dicat hijau"
          className="login-bintar-hero-img"
        />
        <div aria-hidden="true" className="login-bintar-hero-scrim" />

        <div className="login-bintar-pill">
          <span aria-hidden="true" className="login-bintar-pill-badge">SSO</span>
          <span>SSO Bina Taruna</span>
        </div>

        <div className="login-bintar-hero-copy">
          <h2 className="login-bintar-hero-title">Satu Akun untuk Semua Layanan Yayasan</h2>
          <p className="login-bintar-hero-desc">
            Gunakan satu sesi masuk untuk mengakses SIAKAD dan layanan digital Yayasan Pendidikan Bina Taruna Jaya.
          </p>
        </div>
      </aside>
    </div>
  );
}
