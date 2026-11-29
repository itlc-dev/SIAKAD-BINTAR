import { CAlert, CBadge, CButton, CFormFeedback, CFormInput, CFormLabel, CSpinner } from '@coreui/react';
import type { LacakPpdb } from '@siakad/shared-types';
import { useMutation } from '@tanstack/react-query';
import { useState } from 'react';
import { ApiError } from '../../../lib/api-client';
import { lacakPpdb } from '../api';
import { PpdbShell } from '../components/PpdbShell';
import { LABEL_STATUS_PENDAFTARAN, PESAN_LACAK, validasiLacak, WARNA_STATUS_PENDAFTARAN } from '../ppdb';

/**
 * PUB-04 · Lacak pendaftaran. Hanya status yang dikembalikan server (tanpa biodata). Riwayat lacak tidak disimpan di
 * penyimpanan peramban. Hasil "tidak ditemukan" sengaja tidak menyebut bagian mana yang salah.
 */
export function PpdbLacakPage() {
  const [no, setNo] = useState('');
  const [lahir, setLahir] = useState('');
  const [galatForm, setGalatForm] = useState<{ field: string; message: string }[]>([]);
  const [hasil, setHasil] = useState<LacakPpdb | null>(null);
  const [pesanGalat, setPesanGalat] = useState<string | null>(null);

  const lacak = useMutation({
    mutationFn: () => lacakPpdb(no, lahir),
    onSuccess: (res) => {
      setHasil(res.data);
      setPesanGalat(null);
    },
    onError: (err) => {
      setHasil(null);
      // 404 dijawab pesan umum; 429 dan galat lain memakai `message` server apa adanya.
      setPesanGalat(err instanceof ApiError && err.status !== 404 ? err.message : 'Nomor pendaftaran atau tanggal lahir tidak cocok.');
    },
  });

  const pesan = (f: string) => galatForm.find((e) => e.field === f)?.message;

  function kirim() {
    const g = validasiLacak(no, lahir);
    setGalatForm(g);
    setHasil(null);
    setPesanGalat(null);
    if (g.length === 0) lacak.mutate();
  }

  return (
    <PpdbShell judul="Lacak pendaftaran">
      <form
        className="mb-4"
        style={{ maxWidth: '28rem' }}
        onSubmit={(e) => {
          e.preventDefault();
          kirim();
        }}
      >
        <div className="mb-3">
          <CFormLabel htmlFor="lacak-no">Nomor pendaftaran</CFormLabel>
          <CFormInput id="lacak-no" value={no} maxLength={30} autoComplete="off" invalid={pesan('no_pendaftaran') !== undefined} onChange={(e) => setNo(e.target.value)} />
          {pesan('no_pendaftaran') && <CFormFeedback invalid>{pesan('no_pendaftaran')}</CFormFeedback>}
        </div>
        <div className="mb-3">
          <CFormLabel htmlFor="lacak-lahir">Tanggal lahir calon siswa</CFormLabel>
          <CFormInput id="lacak-lahir" type="date" value={lahir} invalid={pesan('tanggal_lahir') !== undefined} onChange={(e) => setLahir(e.target.value)} />
          {pesan('tanggal_lahir') && <CFormFeedback invalid>{pesan('tanggal_lahir')}</CFormFeedback>}
        </div>
        <CButton type="submit" color="primary" disabled={lacak.isPending}>
          {lacak.isPending ? <CSpinner size="sm" /> : 'Lacak'}
        </CButton>
      </form>

      {pesanGalat && <CAlert color="warning">{pesanGalat}</CAlert>}
      {hasil && (
        <CAlert color="light" className="border">
          <div className="mb-1 small text-body-secondary">Status pendaftaran</div>
          <CBadge color={WARNA_STATUS_PENDAFTARAN[hasil.status_pendaftaran]} className="fs-6 mb-2">
            {LABEL_STATUS_PENDAFTARAN[hasil.status_pendaftaran]}
          </CBadge>
          <div>{PESAN_LACAK[hasil.status_pendaftaran]}</div>
        </CAlert>
      )}
    </PpdbShell>
  );
}
