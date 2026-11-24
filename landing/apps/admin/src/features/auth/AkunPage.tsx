import { CButton, CCol, CFormInput, CFormLabel, CRow } from '@coreui/react';
import { useState, type FormEvent } from 'react';
import { useDialog } from '../../components/ui/Dialogs';
import { PanelCard } from '../../components/ui/PanelCard';
import { NAMA_ROLE } from '../../lib/access';
import { ApiError, kirim } from '../../lib/api-client';
import { useSesi } from '../auth/sesi';

export function AkunPage() {
  const { user, keluar } = useSesi();
  const dialog = useDialog();
  const [lama, setLama] = useState('');
  const [baru, setBaru] = useState('');
  const [kirimLoading, setKirimLoading] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setKirimLoading(true);
    try {
      await kirim('/auth/ganti-sandi', { password_lama: lama, password_baru: baru });
      setLama('');
      setBaru('');
      dialog.sukses('Kata sandi berhasil diubah. Silakan login ulang.');
      await keluar();
    } catch (err) {
      dialog.gagal(err instanceof ApiError ? err.message : 'Gagal mengubah kata sandi');
    } finally {
      setKirimLoading(false);
    }
  }

  return (
    <CRow className="g-4">
      <CCol lg={6}>
        <PanelCard judul="Informasi Akun">
          <p className="mb-1">
            <strong>Nama:</strong> {user?.nama_lengkap}
          </p>
          <p className="mb-1">
            <strong>Username:</strong> {user?.username}
          </p>
          <p className="mb-1">
            <strong>Email:</strong> {user?.email}
          </p>
          <p className="mb-0">
            <strong>Peran:</strong> {user ? NAMA_ROLE[user.role] : ''}
          </p>
        </PanelCard>
      </CCol>
      <CCol lg={6}>
        <PanelCard judul="Ganti Kata Sandi">
          <form onSubmit={(e) => void submit(e)}>
            <CRow className="mb-3">
              <CFormLabel className="col-sm-4 col-form-label">Sandi Lama</CFormLabel>
              <CCol sm={8}>
                <CFormInput type="password" required value={lama} onChange={(e) => setLama(e.target.value)} />
              </CCol>
            </CRow>
            <CRow className="mb-3">
              <CFormLabel className="col-sm-4 col-form-label">Sandi Baru</CFormLabel>
              <CCol sm={8}>
                <CFormInput
                  type="password"
                  required
                  minLength={8}
                  value={baru}
                  onChange={(e) => setBaru(e.target.value)}
                />
              </CCol>
            </CRow>
            <div className="d-flex justify-content-end">
              <CButton type="submit" color="primary" disabled={kirimLoading}>
                {kirimLoading ? 'Menyimpan…' : 'Simpan Kata Sandi'}
              </CButton>
            </div>
          </form>
        </PanelCard>
      </CCol>
    </CRow>
  );
}
