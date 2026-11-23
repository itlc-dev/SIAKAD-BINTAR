import { useEffect, useState, type FormEvent, type KeyboardEvent } from 'react';
import { Link, Navigate, useNavigate, useSearchParams } from 'react-router-dom';
import { HALAMAN } from '../../../app/halaman';
import { host } from '../../../app/host';
import { bolehMasukHost, tujuanSetelahLogin, urlJenjang } from '../../../app/portal';
import { ApiError } from '../../../lib/api-client';
import { INFO_YAYASAN_LOGIN, infoJenjangAktif, PILIHAN_JENJANG_LOGIN, type TargetLoginJenjang } from '../jenjang-login';
import { useSesi } from '../sesi';
import './LoginPage.css';

const TUNGGU_429_DETIK = 60;

/**
 * PUB-01 Login. Tata letak terbelah sesuai Desain Login SIAKAD Bina Taruna:
 * panel form biru muda (#DDECFF) dengan pemilih jenjang di kiri dan foto gerbang sekolah di kanan (di atas pada ponsel).
 */
export function LoginPage() {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const { status, me, pesan, masuk } = useSesi();
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [lihatSandi, setLihatSandi] = useState(false);
  const [menuTerbuka, setMenuTerbuka] = useState(false);
  const [kirim, setKirim] = useState(false);
  const [galat, setGalat] = useState<string | null>(null);
  const [kosong, setKosong] = useState<{ username?: string; password?: string }>({});
  const [hitung, setHitung] = useState(0);

  const aktif = infoJenjangAktif(host);
  const next = params.get('next');
  const baseUrl = import.meta.env.BASE_URL;

  // Hitung mundur setelah 429 (PUB-01): tombol nonaktif 60 detik.
  useEffect(() => {
    if (hitung <= 0) return;
    const t = setTimeout(() => setHitung(hitung - 1), 1000);
    return () => clearTimeout(t);
  }, [hitung]);

  // User yang sudah login langsung diarahkan ke halaman awalnya.
  if (status === 'masuk' && me) {
    if (!bolehMasukHost(me)) return <Navigate to="/" replace />;
    return <Navigate to={tujuanSetelahLogin(me, next) ?? '/belum-ada-halaman'} replace />;
  }

  function pilihJenjang(target: TargetLoginJenjang) {
    setMenuTerbuka(false);
    if (target === aktif.id) return;
    // Muat ulang ke subdomain (produksi) atau ?jenjang= (lokal) agar `host`, tema, dan header X-Jenjang sinkron.
    window.location.assign(urlJenjang(target));
  }

  function saatTombolMenu(e: KeyboardEvent<HTMLDivElement>) {
    if (e.key === 'Escape') setMenuTerbuka(false);
  }

  async function submit(e: FormEvent) {
    e.preventDefault();
    const k: typeof kosong = {};
    if (!username.trim()) k.username = 'Username wajib diisi.';
    if (!password) k.password = 'Password wajib diisi.';
    setKosong(k);
    if (k.username || k.password) return;

    setKirim(true);
    setGalat(null);
    try {
      const user = await masuk(username.trim(), password);
      setPassword(''); // password tidak boleh tertinggal di state
      if (!bolehMasukHost(user)) return void navigate('/', { replace: true });
      void navigate(tujuanSetelahLogin(user, next) ?? '/belum-ada-halaman', { replace: true });
    } catch (err) {
      if (err instanceof ApiError && err.status === 429) {
        setHitung(TUNGGU_429_DETIK);
        setGalat('Terlalu banyak percobaan. Coba lagi dalam 1 menit.');
      } else if (err instanceof ApiError && err.status === 0) {
        setGalat('Tidak dapat terhubung ke server');
      } else {
        // 401/400: pesan server apa adanya, tanpa membedakan username salah dan password salah.
        setGalat(err instanceof ApiError ? err.message : 'Terjadi kesalahan pada server');
      }
    } finally {
      setKirim(false);
    }
  }

  return (
    <div className="login-bintar">
      <section className="login-bintar-panel" aria-label="Formulir masuk SIAKAD">
        <svg aria-hidden="true" width="170" height="170" viewBox="0 0 170 170" fill="none" className="login-bintar-deco login-bintar-deco-top">
          <path d="M0 0H62A62 62 0 0 1 0 62Z" fill="#2D4B9A" fillOpacity=".12" />
          <circle cx="0" cy="0" r="112" stroke="#2D4B9A" strokeOpacity=".18" strokeWidth="2" />
          <circle cx="0" cy="0" r="162" stroke="#2D4B9A" strokeOpacity=".12" strokeWidth="2" />
        </svg>
        <svg aria-hidden="true" width="150" height="150" viewBox="0 0 150 150" fill="none" className="login-bintar-deco login-bintar-deco-bottom">
          <path d="M0 150V50A100 100 0 0 1 100 150Z" fill="#2D4B9A" fillOpacity=".08" />
        </svg>

        <div className="login-bintar-body">
          <form className="login-bintar-form" onSubmit={(e) => void submit(e)} noValidate>
            <div className="login-bintar-brand">
              <img
                src={`${baseUrl}logo-bintar.png`}
                alt="Logo Yayasan Pendidikan Bina Taruna Jaya"
                className="login-bintar-logo"
              />
              <div className="login-bintar-brand-text">
                <h1 className="login-bintar-title">SIAKAD Bina Taruna</h1>
                <p className="login-bintar-subtitle">{aktif.subjudul}</p>
              </div>
            </div>

            <div className="login-bintar-group" onKeyDown={saatTombolMenu}>
              <span id="lbl-jenjang" className="login-bintar-label">Jenjang</span>
              <button
                type="button"
                className="login-bintar-trigger"
                aria-haspopup="listbox"
                aria-expanded={menuTerbuka}
                aria-labelledby="lbl-jenjang"
                onClick={() => setMenuTerbuka((v) => !v)}
              >
                <span className="login-bintar-trigger-text">
                  <span className="login-bintar-trigger-abbr">{aktif.abbr}</span>
                  <span className="login-bintar-trigger-name">{aktif.nama}</span>
                </span>
                <span aria-hidden="true" className="login-bintar-trigger-chip">
                  Ganti
                  <svg
                    width="18"
                    height="18"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2.4"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    className={`login-bintar-chev${menuTerbuka ? ' is-open' : ''}`}
                  >
                    <path d="M6 9l6 6 6-6" />
                  </svg>
                </span>
              </button>

              {menuTerbuka && (
                <>
                  <button
                    type="button"
                    tabIndex={-1}
                    aria-hidden="true"
                    className="login-bintar-backdrop"
                    onClick={() => setMenuTerbuka(false)}
                  />
                  <div role="listbox" aria-label="Ganti jenjang" className="login-bintar-popover">
                    <div className="login-bintar-popover-head">
                      <span className="login-bintar-popover-kicker">Ganti jenjang</span>
                      <span className="login-bintar-popover-sub">Pilih halaman masuk sesuai sekolah Anda.</span>
                    </div>
                    <div className="login-bintar-opt-grid">
                      {PILIHAN_JENJANG_LOGIN.map((item) => {
                        const terpilih = item.id === aktif.id;
                        return (
                          <button
                            key={item.id}
                            type="button"
                            role="option"
                            aria-selected={terpilih}
                            className={`login-bintar-opt${terpilih ? ' is-active' : ''}`}
                            onClick={() => pilihJenjang(item.id)}
                          >
                            <span className="login-bintar-opt-abbr">{item.abbr}</span>
                            <span className="login-bintar-opt-name">{item.nama}</span>
                            {terpilih && (
                              <svg
                                width="14"
                                height="14"
                                viewBox="0 0 24 24"
                                fill="none"
                                stroke="currentColor"
                                strokeWidth="3.4"
                                strokeLinecap="round"
                                strokeLinejoin="round"
                                aria-hidden="true"
                                className="login-bintar-opt-check"
                              >
                                <path d="M5 12.5 10 17.5 19 7" />
                              </svg>
                            )}
                          </button>
                        );
                      })}
                    </div>
                    <div className="login-bintar-popover-yayasan">
                      <button
                        type="button"
                        role="option"
                        aria-selected={aktif.id === INFO_YAYASAN_LOGIN.id}
                        className={`login-bintar-opt login-bintar-opt-compact${aktif.id === INFO_YAYASAN_LOGIN.id ? ' is-active' : ''}`}
                        onClick={() => pilihJenjang(INFO_YAYASAN_LOGIN.id)}
                      >
                        <span className="login-bintar-opt-abbr">{INFO_YAYASAN_LOGIN.abbr}</span>
                        <span className="login-bintar-opt-name">Portal Yayasan</span>
                        {aktif.id === INFO_YAYASAN_LOGIN.id && (
                          <svg
                            width="14"
                            height="14"
                            viewBox="0 0 24 24"
                            fill="none"
                            stroke="currentColor"
                            strokeWidth="3.4"
                            strokeLinecap="round"
                            strokeLinejoin="round"
                            aria-hidden="true"
                            className="login-bintar-opt-check"
                          >
                            <path d="M5 12.5 10 17.5 19 7" />
                          </svg>
                        )}
                      </button>
                    </div>
                  </div>
                </>
              )}
            </div>

            {(galat ?? pesan) && (
              <div
                role="alert"
                className={`login-bintar-alert ${galat ? 'login-bintar-alert-danger' : 'login-bintar-alert-warning'}`}
              >
                {galat ?? pesan}
              </div>
            )}

            <div className="login-bintar-group">
              <label htmlFor="username" className="login-bintar-label">Username</label>
              <div className={`login-bintar-field${kosong.username ? ' is-invalid' : ''}`}>
                <span aria-hidden="true" className="login-bintar-field-icon">
                  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                    <circle cx="12" cy="8" r="4" />
                    <path d="M4 21c0-4 3.6-7 8-7s8 3 8 7" />
                  </svg>
                </span>
                <input
                  id="username"
                  type="text"
                  className="login-bintar-input"
                  placeholder="Username"
                  autoComplete="username"
                  aria-label="Username"
                  aria-invalid={!!kosong.username}
                  value={username}
                  onChange={(e) => {
                    setUsername(e.target.value);
                    if (kosong.username) setKosong((prev) => ({ ...prev, username: undefined }));
                  }}
                />
              </div>
              {kosong.username && <p role="alert" className="login-bintar-err">{kosong.username}</p>}
              <p className="login-bintar-help">
                Username adalah bagian depan email sekolah Anda, mis. <code>yosua</code> untuk <code>yosua@&lt;domain&gt;</code>.
              </p>
            </div>

            <div className="login-bintar-group">
              <label htmlFor="password" className="login-bintar-label">Password</label>
              <div className={`login-bintar-field${kosong.password ? ' is-invalid' : ''}`}>
                <span aria-hidden="true" className="login-bintar-field-icon">
                  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                    <rect x="5" y="11" width="14" height="10" rx="2" />
                    <path d="M8 11V8a4 4 0 0 1 8 0v3" />
                  </svg>
                </span>
                <input
                  id="password"
                  type={lihatSandi ? 'text' : 'password'}
                  className="login-bintar-input"
                  placeholder="Password"
                  autoComplete="current-password"
                  aria-label="Password"
                  aria-invalid={!!kosong.password}
                  value={password}
                  onChange={(e) => {
                    setPassword(e.target.value);
                    if (kosong.password) setKosong((prev) => ({ ...prev, password: undefined }));
                  }}
                />
                <button
                  type="button"
                  className="login-bintar-pw-toggle"
                  aria-pressed={lihatSandi}
                  onClick={() => setLihatSandi((v) => !v)}
                >
                  {lihatSandi ? 'Sembunyikan' : 'Tampilkan'}
                </button>
              </div>
              {kosong.password && <p role="alert" className="login-bintar-err">{kosong.password}</p>}
            </div>

            <button type="submit" className="login-bintar-submit" disabled={kirim || hitung > 0}>
              {kirim ? (
                <>
                  <span className="login-bintar-spinner" aria-hidden="true" />
                  <span>MEMPROSES</span>
                </>
              ) : hitung > 0 ? (
                <span>COBA LAGI DALAM {hitung} DETIK</span>
              ) : (
                <>
                  <span>MASUK</span>
                  <span className="login-bintar-submit-arrow" aria-hidden="true">
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round">
                      <path d="M5 12h14" />
                      <path d="M13 6l6 6-6 6" />
                    </svg>
                  </span>
                </>
              )}
            </button>

            {import.meta.env.VITE_GOOGLE_SSO === 'true' && (
              // GAP-03: alur Google SSO belum didefinisikan. Tombol hanya tampil bila VITE_GOOGLE_SSO=true.
              <a className="login-bintar-sso" href={`${import.meta.env.VITE_API_BASE_URL}/auth/google`}>
                Masuk dengan Google
              </a>
            )}

            <div className="login-bintar-footnote">
              {/* BUG-035 (GAP-02): reset dilakukan admin lewat Manajemen User (POST /users/:id/reset-sandi), tanpa email. */}
              Lupa password? Hubungi admin jenjang atau tata usaha. Setelah direset, masuk dengan tanggal lahir (ddmmyyyy) lalu buat sandi baru.
              {host.mode === 'jenjang' && HALAMAN['PUB-02'] && (
                <div>
                  <Link to="/ppdb" className="login-bintar-ppdb-link">Informasi PPDB</Link>
                </div>
              )}
            </div>
          </form>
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
          <span aria-hidden="true" className="login-bintar-pill-badge">{aktif.abbr}</span>
          <span>{aktif.pillText}</span>
        </div>

        <div className="login-bintar-hero-copy">
          <h2 className="login-bintar-hero-title">Selamat Datang di SIAKAD Bina Taruna Medan Jaya</h2>
          <p className="login-bintar-hero-desc">Masuk sesuai jenjang Anda untuk membuka SIAKAD sekolah.</p>
        </div>
      </aside>
    </div>
  );
}
