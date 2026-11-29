import { CAlert, CBadge, CButton, CModal, CModalBody, CModalFooter, CModalHeader, CModalTitle, CSpinner } from '@coreui/react';
import type { Role, SuratDigitalDetail } from '@siakad/shared-types';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useDialog } from '../../../components/ui/Dialogs';
import { ApiError } from '../../../lib/api-client';
import { tanggalIndonesia } from '../../../lib/format';
import { ajukanSurat, bukaPdfSurat, detailSurat, tandatanganiSurat } from '../api';
import {
  bolehAjukanSurat,
  bolehTandatangani,
  bolehUbahSurat,
  LABEL_JENIS,
  LABEL_PDF,
  LABEL_STATUS,
  labelPenerima,
  pdfSiap,
  WARNA_STATUS,
} from '../surat';
import { kunciSurat } from './kunci';
import { PratinjauSurat } from './PratinjauSurat';

const pesanGalat = (err: unknown): string => (err instanceof ApiError ? err.message : 'Terjadi kesalahan pada server');

/**
 * Detail surat: pratinjau isi terender, status, dan aksi sesuai peran. `roles` = peran di unit ini; kosong (siswa, orang
 * tua) = hanya baca dan buka PDF. Aksi mengikuti alur server: draf → diajukan (nomor terbit) → ditandatangani kepala sekolah.
 */
export function DetailSuratModal(p: { id: string; roles: Role[]; onTutup: () => void; onUbah?: (detail: SuratDigitalDetail) => void }) {
  const dialog = useDialog();
  const qc = useQueryClient();
  const query = useQuery({ queryKey: [...kunciSurat(), 'detail', p.id], queryFn: () => detailSurat(p.id) });
  const s = query.data?.data;
  const segarkan = () => qc.invalidateQueries({ queryKey: kunciSurat() });

  const ajukan = useMutation({
    mutationFn: () => ajukanSurat(p.id),
    onSuccess: async (res) => {
      await segarkan();
      dialog.sukses(res.message || 'Surat diajukan untuk ditandatangani');
    },
    onError: (err) => dialog.gagal(pesanGalat(err)),
  });

  const tandatangani = useMutation({
    mutationFn: () => tandatanganiSurat(p.id),
    onSuccess: async (res) => {
      await segarkan();
      dialog.sukses(res.message || 'Surat ditandatangani. PDF sedang dibuat');
    },
    onError: (err) => dialog.gagal(pesanGalat(err)),
  });

  const pdf = useMutation({ mutationFn: () => bukaPdfSurat(p.id), onError: (err) => dialog.gagal(pesanGalat(err)) });

  async function konfirmasiAjukan() {
    const ya = await dialog.konfirmasi({
      pesan: 'Nomor surat akan diterbitkan dan draf tidak dapat diubah lagi. Ajukan untuk ditandatangani kepala sekolah?',
      tombol: 'Ya, Ajukan',
    });
    if (ya) ajukan.mutate();
  }

  async function konfirmasiTandatangan() {
    const ya = await dialog.konfirmasi({
      pesan: 'Surat akan dikunci dan ditandatangani secara digital dengan kode QR. Tindakan ini tidak dapat dibatalkan. Lanjutkan?',
      tombol: 'Ya, Tandatangani',
    });
    if (ya) tandatangani.mutate();
  }

  return (
    <CModal visible size="xl" scrollable onClose={p.onTutup}>
      <CModalHeader>
        <CModalTitle>{s ? (s.no_surat ?? s.nama_template) : 'Detail Surat'}</CModalTitle>
      </CModalHeader>
      <CModalBody>
        {query.isPending && (
          <div className="text-center py-4">
            <CSpinner size="sm" />
          </div>
        )}
        {query.isError && <CAlert color="danger">{pesanGalat(query.error)}</CAlert>}
        {s && (
          <>
            <div className="d-flex flex-wrap gap-2 mb-2">
              <CBadge color={WARNA_STATUS[s.status_surat]}>{LABEL_STATUS[s.status_surat]}</CBadge>
              <CBadge color="light" className="text-dark">
                {LABEL_JENIS[s.jenis_surat]}
              </CBadge>
              {s.status_surat === 'DITANDATANGANI' && <CBadge color={pdfSiap(s) ? 'success' : 'warning'}>{LABEL_PDF[s.status_pdf]}</CBadge>}
            </div>
            <small className="text-body-secondary d-block mb-3">
              {s.nama_template} · Untuk: {labelPenerima(s)} · Dibuat {tanggalIndonesia(s.created_at)}
              {s.signed_at ? ` · Ditandatangani ${tanggalIndonesia(s.signed_at)}${s.nama_penanda_tangan ? ` oleh ${s.nama_penanda_tangan}` : ''}` : ''}
            </small>
            <PratinjauSurat html={s.konten_final} />
            {s.sha256_hash && (
              <small className="text-body-secondary d-block mt-2 text-break">SHA-256: {s.sha256_hash}</small>
            )}
          </>
        )}
      </CModalBody>
      <CModalFooter>
        {s && bolehUbahSurat(s, p.roles) && p.onUbah && (
          <CButton color="warning" variant="outline" onClick={() => p.onUbah?.(s)}>
            Ubah Draf
          </CButton>
        )}
        {s && bolehAjukanSurat(s, p.roles) && (
          <CButton color="primary" disabled={ajukan.isPending} onClick={() => void konfirmasiAjukan()}>
            {ajukan.isPending ? <CSpinner size="sm" /> : 'Ajukan untuk Tanda Tangan'}
          </CButton>
        )}
        {s && bolehTandatangani(s, p.roles) && (
          <CButton color="success" disabled={tandatangani.isPending} onClick={() => void konfirmasiTandatangan()}>
            {tandatangani.isPending ? <CSpinner size="sm" /> : 'Tandatangani'}
          </CButton>
        )}
        {s && s.status_surat === 'DITANDATANGANI' && (
          <CButton color="info" variant="outline" disabled={pdf.isPending} onClick={() => pdf.mutate()}>
            {pdf.isPending ? <CSpinner size="sm" /> : 'Buka PDF'}
          </CButton>
        )}
        <CButton color="secondary" variant="outline" onClick={p.onTutup}>
          Tutup
        </CButton>
      </CModalFooter>
    </CModal>
  );
}
