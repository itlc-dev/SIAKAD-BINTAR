import type { AuthMe } from '@siakad/shared-types';
import { useNavigate } from 'react-router-dom';
import { hostLokal } from '../../../app/host';
import { tujuanUnitTersedia, urlSso, urlSsoBeranda, urlUnit, type TargetUnit } from '../../../app/portal';
import { roleDiJenjang } from '../../../lib/access';
import { NAMA_ROLE } from '../../../lib/enums';
import { infoTargetUnit } from '../jenjang-login';
import { useSesi } from '../sesi';
import './LoginPage.css';

/**
 * Halaman pemilih unit/portal di host SSO (`siakad.<domain>/pilih-unit`).
 * Tampil bagi akun multi-jenjang (guru lintas jenjang, Super Admin Yayasan, Developer) atau bila akun belum punya penugasan.
 */
export function PilihUnitPage({ pengguna }: { pengguna?: AuthMe } = {}) {
  const navigate = useNavigate();
  const { me: meSesi, keluar } = useSesi();
  const me = pengguna ?? meSesi;
  const baseUrl = import.meta.env.BASE_URL;

  if (!me) return null;

  const daftarUnit = tujuanUnitTersedia(me);

  function labelPeranUnit(target: TargetUnit): string {
    const peran = roleDiJenjang(me!.roles, target === 'admin' ? null : target)[0];
    return peran ? NAMA_ROLE[peran.role] : '';
  }

  return (
    <div className="login-bintar">
      <section className="login-bintar-panel" aria-label="Pilih unit SIAKAD">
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
                <h1 className="login-bintar-title">Pilih Unit SIAKAD</h1>
                <p className="login-bintar-subtitle">Halo, {me.nama_lengkap}</p>
              </div>
            </div>

            {daftarUnit.length === 0 ? (
              <div role="alert" className="login-bintar-alert login-bintar-alert-warning">
                Akun Anda belum memiliki akses jenjang atau portal. Hubungi admin yayasan atau tata usaha.
              </div>
            ) : (
              <>
                <p className="login-bintar-help">
                  Akun Anda memiliki akses ke beberapa unit. Pilih tujuan di bawah untuk masuk langsung tanpa login ulang.
                </p>
                <div className="login-bintar-unit-list" role="list">
                  {daftarUnit.map((target) => {
                    const info = infoTargetUnit(target);
                    const peran = labelPeranUnit(target);
                    return (
                      <a
                        key={target}
                        role="listitem"
                        href={urlUnit(target)}
                        className="login-bintar-unit-card"
                      >
                        <span className="login-bintar-unit-badge">{info.abbr}</span>
                        <span className="login-bintar-unit-meta">
                          <span className="login-bintar-unit-name">{info.nama}</span>
                          {peran && <span className="login-bintar-unit-role">{peran}</span>}
                        </span>
                        <span aria-hidden="true" className="login-bintar-unit-arrow">
                          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
                            <path d="M5 12h14" />
                            <path d="M13 6l6 6-6 6" />
                          </svg>
                        </span>
                      </a>
                    );
                  })}
                </div>
              </>
            )}

            <a href={urlSsoBeranda()} className="login-bintar-unit-logout" style={{ textDecoration: 'none', textAlign: 'center', display: 'block' }}>
              Semua Layanan SSO
            </a>

            <button
              type="button"
              className="login-bintar-unit-logout"
              onClick={() => void keluar().then(() => {
                if (!import.meta.env.DEV && !hostLokal(location.hostname)) {
                  window.location.replace(urlSso());
                } else {
                  void navigate('/login', { replace: true });
                }
              })}
            >
              Keluar dari akun ini
            </button>
          </div>
        </div>

        <div className="login-bintar-itlc">
          <img src={`${baseUrl}login/powered-by-itlc.png`} alt="Powered by ITLC, Create Beyond" width={136} height={69} />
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
          <span aria-hidden="true" className="login-bintar-pill-badge">SIAKAD</span>
          <span>SIAKAD Bina Taruna</span>
        </div>

        <div className="login-bintar-hero-copy">
          <h2 className="login-bintar-hero-title">Satu Akun untuk Semua Unit Bina Taruna</h2>
          <p className="login-bintar-hero-desc">Anda dapat berpindah antar-jenjang kapan saja melalui menu profil di pojok kanan atas.</p>
        </div>
      </aside>
    </div>
  );
}
