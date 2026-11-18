import { CAlert, CButton, CCol, CFormInput, CFormFeedback, CInputGroup, CInputGroupText, CRow, CSpinner } from '@coreui/react';
import CIcon from '@coreui/icons-react';
import { cilLockLocked, cilUser } from '@coreui/icons';
import { useEffect, useState, type FormEvent } from 'react';
import { Link, Navigate, useNavigate, useSearchParams } from 'react-router-dom';
import { HALAMAN } from '../../../app/halaman';
import { host } from '../../../app/host';
import { bolehMasukHost, tujuanSetelahLogin } from '../../../app/portal';
import { ApiError } from '../../../lib/api-client';
import { NAMA_UNIT } from '../../../lib/enums';
import { useSesi } from '../sesi';

const TUNGGU_429_DETIK = 60;

/** PUB-01 Login. Tata letak terbelah (R15): panel form 560 px abu muda, sisi kanan latar gelap (foto sekolah menyusul). */
export function LoginPage() {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const { status, me, pesan, masuk } = useSesi();
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [lihat, setLihat] = useState(false);
  const [kirim, setKirim] = useState(false);
  const [galat, setGalat] = useState<string | null>(null);
  const [kosong, setKosong] = useState<{ username?: string; password?: string }>({});
  const [hitung, setHitung] = useState(0);

  const unit = host.jenjang ? NAMA_UNIT[host.jenjang] : 'Yayasan';
  const next = params.get('next');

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

  async function submit(e: FormEvent) {
    e.preventDefault();
    const k: typeof kosong = {};
    if (!username.trim()) k.username = 'Username wajib diisi';
    if (!password) k.password = 'Password wajib diisi';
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
    <CRow className="g-0 min-vh-100">
      <CCol lg="auto" className="d-flex align-items-center justify-content-center p-4" style={{ background: 'var(--cui-tertiary-bg)', width: '100%', maxWidth: 560 }}>
        <form onSubmit={(e) => void submit(e)} style={{ width: '100%', maxWidth: 400 }} noValidate>
          <div className="text-center mb-4">
            {/* SEMENTARA: logo resmi menunggu aset sekolah (PLAN §9.3). */}
            <div className="rounded-circle mx-auto mb-3 d-flex align-items-center justify-content-center text-white fw-bold" style={{ width: 72, height: 72, background: 'var(--warna-aksen)' }} aria-hidden="true">
              {unit.slice(0, 3)}
            </div>
            <h4 className="mb-1">SIAKAD Bina Taruna</h4>
            <div className="text-body-secondary">{host.mode === 'yayasan' ? 'Portal Yayasan' : `Masuk ke SIAKAD ${unit}`}</div>
          </div>

          {(galat ?? pesan) && (
            <CAlert color={galat ? 'danger' : 'warning'} className="py-2">{galat ?? pesan}</CAlert>
          )}

          <CInputGroup className="mb-1">
            <CInputGroupText><CIcon icon={cilUser} /></CInputGroupText>
            <CFormInput
              placeholder="Username"
              autoComplete="username"
              aria-label="Username"
              value={username}
              invalid={!!kosong.username}
              onChange={(e) => setUsername(e.target.value)}
            />
          </CInputGroup>
          {kosong.username && <CFormFeedback invalid className="d-block">{kosong.username}</CFormFeedback>}
          <div className="small text-body-secondary mb-3">
            Username adalah bagian depan email sekolah Anda, mis. <code>yosua</code> untuk <code>yosua@&lt;domain&gt;</code>.
          </div>

          <CInputGroup className="mb-3">
            <CInputGroupText><CIcon icon={cilLockLocked} /></CInputGroupText>
            <CFormInput
              type={lihat ? 'text' : 'password'}
              placeholder="Password"
              autoComplete="current-password"
              aria-label="Password"
              value={password}
              invalid={!!kosong.password}
              onChange={(e) => setPassword(e.target.value)}
            />
            <CButton type="button" color="secondary" variant="outline" onClick={() => setLihat(!lihat)} aria-pressed={lihat}>
              {lihat ? 'Sembunyikan' : 'Tampilkan'}
            </CButton>
          </CInputGroup>
          {kosong.password && <CFormFeedback invalid className="d-block mb-3 mt-n2">{kosong.password}</CFormFeedback>}

          <CButton type="submit" color="primary" className="w-100 mb-3" disabled={kirim || hitung > 0}>
            {kirim && <CSpinner size="sm" className="me-2" />}
            {hitung > 0 ? `COBA LAGI DALAM ${hitung} DETIK` : 'MASUK'}
          </CButton>

          {import.meta.env.VITE_GOOGLE_SSO === 'true' && (
            // GAP-03: alur Google SSO belum didefinisikan. Tombol hanya tampil bila VITE_GOOGLE_SSO=true.
            <CButton type="button" color="secondary" variant="outline" className="w-100 mb-3" href={`${import.meta.env.VITE_API_BASE_URL}/auth/google`}>
              Masuk dengan Google
            </CButton>
          )}

          <div className="small text-center text-body-secondary">
            {/* BUG-035 (GAP-02): reset dilakukan admin lewat Manajemen User (POST /users/:id/reset-sandi), tanpa email. */}
            Lupa password? Hubungi admin jenjang atau tata usaha. Setelah direset, masuk dengan tanggal lahir (ddmmyyyy) lalu buat sandi baru.
            {host.mode === 'jenjang' && HALAMAN['PUB-02'] && (
              <div className="mt-2"><Link to="/ppdb">Informasi PPDB</Link></div>
            )}
          </div>
        </form>
      </CCol>
      <CCol className="d-none d-lg-block" style={{ background: 'var(--warna-sidebar)' }} aria-hidden="true" />
    </CRow>
  );
}
