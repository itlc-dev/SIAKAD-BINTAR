import { CAlert, CBadge, CButton, CCard, CCardBody, CCol, CFormLabel, CFormSelect, CRow, CSpinner, CTable } from '@coreui/react';
import {
  BULK_SUMBER_LIST, JENJANG_LIST, SANDI_MIN_PANJANG,
  type BulkGenerateUsersRequest, type BulkGenerateUsersResult, type BulkSumber, type Jenjang,
} from '@siakad/shared-types';
import { useMutation } from '@tanstack/react-query';
import { useState } from 'react';
import { host } from '../../../app/host';
import { useDialog } from '../../../components/ui/Dialogs';
import { InputSandi } from '../../../components/ui/InputSandi';
import { ApiError, kirim } from '../../../lib/api-client';
import { unduhCsv } from '../../../lib/download';
import { NAMA_UNIT } from '../../../lib/enums';

const pesanGalat = (e: unknown) => (e instanceof ApiError ? e.message : 'Terjadi kesalahan pada server');

const LABEL_SUMBER: Record<BulkSumber, string> = {
  SISWA: 'Siswa (sandi awal tanggal lahir ddmmyyyy, wajib ganti sandi)',
  GURU: 'Guru & Staf (sandi awal tanggal lahir ddmmyyyy, wajib ganti sandi)',
  ORTU: 'Orang Tua/Wali (username ortu.<NISN>, sandi bersama langsung aktif)',
};

/**
 * YAY-07 (`/yayasan/bulk-generate`) & ADM-57 (`/admin/users/bulk-generate`) - PRM-09 / K-03.
 * Hanya dapat dibuka dan dijalankan oleh role `DEVELOPER` (bahkan `SUPER_ADMIN` ditolak 403 oleh server).
 */
export function BulkGeneratePage() {
  const [jenjang, setJenjang] = useState<Jenjang>(host.jenjang ?? 'SD');
  const [sumber, setSumber] = useState<BulkSumber>('SISWA');
  const [sandiBersama, setSandiBersama] = useState('');
  const [galat, setGalat] = useState<string | null>(null);
  const [hasil, setHasil] = useState<BulkGenerateUsersResult | null>(null);
  const dialog = useDialog();

  const jalankan = useMutation({
    mutationFn: () => {
      const body: BulkGenerateUsersRequest = sumber === 'ORTU'
        ? { sumber: 'ORTU', jenjang, sandi_bersama: sandiBersama }
        : { sumber, jenjang };
      return kirim<BulkGenerateUsersResult>('/users/bulk-generate', body, { jenjang: null, timeout: 120_000 });
    },
    onSuccess: (r) => {
      setGalat(null);
      setHasil(r.data);
      dialog.sukses(r.message);
    },
    onError: (e) => setGalat(pesanGalat(e)),
  });

  async function klikJalankan() {
    if (sumber === 'ORTU' && (sandiBersama.length < SANDI_MIN_PANJANG || sandiBersama.length > 72)) {
      setGalat(`Sandi bersama orang tua wajib ${SANDI_MIN_PANJANG}-72 karakter`);
      return;
    }
    setGalat(null);
    const ya = await dialog.konfirmasi({
      pesan: `Jalankan bulk generate akun ${sumber} untuk jenjang ${NAMA_UNIT[jenjang] ?? jenjang}? Hanya akun yang belum punya sandi/akun yang diproses; akun yang sudah aktif dilewati.`,
      tombol: 'Ya, Jalankan!',
    });
    if (ya) jalankan.mutate();
  }

  return (
    <>
      <h4 className="mb-1">Bulk Generate Akun</h4>
      <div className="small text-body-secondary mb-3">Khusus Developer (K-03). Semua eksekusi dicatat ke Audit Log tanpa menyimpan sandi.</div>

      <CCard className="mb-3">
        <CCardBody>
          <CRow className="g-3">
            <CCol md={4}>
              <CFormLabel htmlFor="bg-jenjang">Unit Jenjang</CFormLabel>
              <CFormSelect id="bg-jenjang" value={jenjang} disabled={host.jenjang !== null} onChange={(e) => setJenjang(e.target.value as Jenjang)}>
                {JENJANG_LIST.map((j) => <option key={j} value={j}>{NAMA_UNIT[j] ?? j}</option>)}
              </CFormSelect>
            </CCol>
            <CCol md={8}>
              <CFormLabel htmlFor="bg-sumber">Sumber Data</CFormLabel>
              <CFormSelect id="bg-sumber" value={sumber} onChange={(e) => { setSumber(e.target.value as BulkSumber); setHasil(null); }}>
                {BULK_SUMBER_LIST.map((s) => <option key={s} value={s}>{LABEL_SUMBER[s]}</option>)}
              </CFormSelect>
            </CCol>
            {sumber === 'ORTU' && (
              <CCol md={6}>
                <CFormLabel htmlFor="bg-sandi">Sandi Bersama Orang Tua</CFormLabel>
                <InputSandi
                  id="bg-sandi"
                  maxLength={72}
                  placeholder={`Minimal ${SANDI_MIN_PANJANG} karakter`}
                  value={sandiBersama}
                  onChange={setSandiBersama}
                />
              </CCol>
            )}
          </CRow>
          {galat && <CAlert color="danger" className="mt-3 mb-0">{galat}</CAlert>}
          <div className="mt-3">
            <CButton color="primary" disabled={jalankan.isPending} onClick={() => void klikJalankan()}>
              {jalankan.isPending && <CSpinner size="sm" className="me-2" />}
              Jalankan Bulk Generate
            </CButton>
          </div>
        </CCardBody>
      </CCard>

      {hasil && (
        <CCard>
          <CCardBody>
            <h6 className="mb-2">Ringkasan Hasil</h6>
            <div className="d-flex flex-wrap justify-content-between align-items-center gap-2 mb-3">
              <div className="d-flex flex-wrap gap-2">
                <CBadge color="success" className="fs-6">Dibuat: {hasil.dibuat}</CBadge>
                <CBadge color="secondary" className="fs-6">Dilewati: {hasil.dilewati}</CBadge>
                <CBadge color={hasil.tanpa_sandi.length ? 'warning' : 'light'} textColor={hasil.tanpa_sandi.length ? undefined : 'dark'} className="fs-6">
                  Tanpa Sandi: {hasil.tanpa_sandi.length}
                </CBadge>
              </div>
              {hasil.tanpa_sandi.length > 0 && (
                <CButton
                  size="sm"
                  color="success"
                  variant="outline"
                  onClick={() => unduhCsv(
                    `bulk-generate-tanpa-sandi-${jenjang.toLowerCase()}-${sumber.toLowerCase()}.csv`,
                    [
                      ['ID Sumber', 'Nama Lengkap', 'Alasan'],
                      ...hasil.tanpa_sandi.map((x) => [
                        x.id_sumber,
                        x.nama_lengkap,
                        x.alasan === 'TANPA_TANGGAL_LAHIR' ? 'Tanggal lahir belum diisi' : x.alasan,
                      ]),
                    ],
                  )}
                >
                  Unduh CSV Tanpa Sandi
                </CButton>
              )}
            </div>
            {hasil.tanpa_sandi.length > 0 && (
              <CTable small bordered responsive className="mb-0">
                <thead>
                  <tr><th>Nama Lengkap</th><th>Alasan</th></tr>
                </thead>
                <tbody>
                  {hasil.tanpa_sandi.map((x) => (
                    <tr key={x.id_sumber}>
                      <td>{x.nama_lengkap}</td>
                      <td>{x.alasan === 'TANPA_TANGGAL_LAHIR' ? 'Tanggal lahir belum diisi' : x.alasan}</td>
                    </tr>
                  ))}
                </tbody>
              </CTable>
            )}
          </CCardBody>
        </CCard>
      )}
    </>
  );
}
