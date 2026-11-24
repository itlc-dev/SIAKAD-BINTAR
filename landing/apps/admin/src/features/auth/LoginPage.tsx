import { CAlert, CButton, CFormInput, CInputGroup, CInputGroupText, CSpinner } from '@coreui/react';
import CIcon from '@coreui/icons-react';
import { cilLockLocked, cilUser } from '@coreui/icons';
import { useState, type FormEvent } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';
import { ApiError } from '../../lib/api-client';
import { useSesi } from './sesi';

export function LoginPage() {
  const { status, user, pesan, masuk } = useSesi();
  const navigate = useNavigate();
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [lihatSandi, setLihatSandi] = useState(false);
  const [kirim, setKirim] = useState(false);
  const [galat, setGalat] = useState<string | null>(null);

  if (status === 'masuk' && user) {
    return <Navigate to="/" replace />;
  }

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!username.trim() || !password) {
      setGalat('Username dan kata sandi wajib diisi.');
      return;
    }
    setKirim(true);
    setGalat(null);
    try {
      await masuk(username.trim(), password);
      setPassword('');
      void navigate('/', { replace: true });
    } catch (err) {
      setGalat(err instanceof ApiError ? err.message : 'Tidak dapat terhubung ke server');
    } finally {
      setKirim(false);
    }
  }

  return (
    <div className="cms-login">
      <section className="cms-login-panel" aria-label="Formulir masuk CMS">
        <form onSubmit={(e) => void submit(e)} className="w-100 mx-auto" style={{ maxWidth: 400 }} noValidate>
          <div className="d-flex align-items-center gap-3 mb-4">
            <img src="/admin/logo-bintar.png" alt="Logo Bina Taruna" width={58} height={72} style={{ objectFit: 'contain' }} />
            <div>
              <h1 className="h4 fw-bold mb-1">CMS Bina Taruna</h1>
              <p className="text-body-secondary mb-0">Pengelola Situs Profil Sekolah</p>
            </div>
          </div>

          {(galat || pesan) && (
            <CAlert color={galat ? 'danger' : 'warning'} className="py-2">
              {galat ?? pesan}
            </CAlert>
          )}

          <div className="mb-3">
            <label htmlFor="cms-username" className="form-label fw-semibold">
              Username
            </label>
            <CInputGroup>
              <CInputGroupText>
                <CIcon icon={cilUser} />
              </CInputGroupText>
              <CFormInput
                id="cms-username"
                autoComplete="username"
                placeholder="Masukkan username CMS"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
              />
            </CInputGroup>
          </div>

          <div className="mb-4">
            <label htmlFor="cms-password" className="form-label fw-semibold">
              Kata Sandi
            </label>
            <CInputGroup>
              <CInputGroupText>
                <CIcon icon={cilLockLocked} />
              </CInputGroupText>
              <CFormInput
                id="cms-password"
                type={lihatSandi ? 'text' : 'password'}
                autoComplete="current-password"
                placeholder="Masukkan kata sandi"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />
              <CButton type="button" color="secondary" variant="outline" onClick={() => setLihatSandi((v) => !v)}>
                {lihatSandi ? 'Tutup' : 'Lihat'}
              </CButton>
            </CInputGroup>
          </div>

          <CButton type="submit" color="primary" className="w-100 fw-semibold py-2" disabled={kirim}>
            {kirim ? <CSpinner size="sm" className="me-2" /> : null}
            MASUK
          </CButton>

          <p className="small text-body-secondary text-center mt-4 mb-0">
            Sistem terisolasi dari SIAKAD · Yayasan Pendidikan Bina Taruna
          </p>
        </form>
      </section>

      <aside className="cms-login-hero" aria-hidden="true">
        <img src="/admin/foto-gerbang.jpeg" alt="" />
        <div className="cms-login-hero-copy">
          <h2 className="h2 fw-bold mb-2">Kelola profil, berita, prestasi, dan program sekolah.</h2>
          <p className="mb-0 text-white-50">
            Perubahan konten disimpan ke database CMS dan dipublikasikan menjadi halaman statis yang cepat serta aman.
          </p>
        </div>
      </aside>
    </div>
  );
}
