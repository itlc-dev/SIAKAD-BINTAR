import { CAlert, CButton, CCol, CFormInput, CFormLabel, CFormFeedback, CRow, CSpinner } from '@coreui/react';
import { SANDI_MIN_PANJANG } from '@siakad/shared-types';
import { useState, type FormEvent } from 'react';
import { ApiError } from '../../../lib/api-client';
import { periksaFormSandi, type FieldSandi as Field } from '../sandi';
import { useSesi } from '../sesi';

/**
 * Aktivasi akun (T2-08, TAHAP_2_AKUN.md §5). Dirender WajibLogin menggantikan seluruh portal selama
 * `me.must_change_password` true, jadi AppShell dan menu tidak pernah tampil sebelum akun aktif.
 */
export function GantiSandiPage() {
  const { me, gantiSandi, keluar } = useSesi();
  const [lama, setLama] = useState('');
  const [baru, setBaru] = useState('');
  const [ulang, setUlang] = useState('');
  const [galat, setGalat] = useState<Partial<Record<Field, string>>>({});
  const [umum, setUmum] = useState<string | null>(null);
  const [kirim, setKirim] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    const g = periksaFormSandi(lama, baru, ulang);
    setGalat(g);
    setUmum(null);
    if (Object.keys(g).length) return;
    setKirim(true);
    try {
      await gantiSandi(lama, baru);
      // Berhasil: me.must_change_password=false, WajibLogin merender portal biasa.
    } catch (err) {
      if (err instanceof ApiError && err.errors?.length) {
        const dariServer: Partial<Record<Field, string>> = {};
        for (const x of err.errors) if (x.field === 'sandi_lama' || x.field === 'sandi_baru') dariServer[x.field] ??= x.message;
        setGalat(dariServer);
      } else {
        setUmum(err instanceof ApiError ? err.message : 'Terjadi kesalahan pada server');
      }
    } finally {
      setKirim(false);
    }
  }

  const input = (id: Field, label: string, nilai: string, ubah: (v: string) => void, auto: string) => (
    <div className="mb-3">
      <CFormLabel htmlFor={id}>{label}</CFormLabel>
      <CFormInput id={id} type="password" autoComplete={auto} value={nilai} invalid={!!galat[id]} onChange={(e) => ubah(e.target.value)} />
      {galat[id] && <CFormFeedback invalid>{galat[id]}</CFormFeedback>}
    </div>
  );

  return (
    <CRow className="g-0 min-vh-100">
      <CCol className="d-flex align-items-center justify-content-center p-4" style={{ background: 'var(--cui-tertiary-bg)' }}>
        <form onSubmit={(e) => void submit(e)} style={{ width: '100%', maxWidth: 420 }} noValidate>
          <h4 className="mb-1">Aktivasi akun</h4>
          <p className="text-body-secondary">
            Halo, <strong>{me?.nama_lengkap}</strong>. Sebelum memakai SIAKAD, ganti kata sandi awal Anda dengan kata sandi baru.
          </p>
          <CAlert color="info" className="py-2 small">
            Minimal {SANDI_MIN_PANJANG} karakter, tidak sama dengan kata sandi awal, NISN, atau tanggal lahir.
          </CAlert>
          {umum && <CAlert color="danger" className="py-2">{umum}</CAlert>}
          {input('sandi_lama', 'Kata sandi saat ini', lama, setLama, 'current-password')}
          {input('sandi_baru', 'Kata sandi baru', baru, setBaru, 'new-password')}
          {input('ulang', 'Ulangi kata sandi baru', ulang, setUlang, 'new-password')}
          <CButton type="submit" color="primary" className="w-100 mb-2" disabled={kirim}>
            {kirim && <CSpinner size="sm" className="me-2" />}SIMPAN DAN AKTIFKAN AKUN
          </CButton>
          <CButton type="button" color="link" className="w-100" onClick={() => void keluar()}>Keluar</CButton>
        </form>
      </CCol>
    </CRow>
  );
}
