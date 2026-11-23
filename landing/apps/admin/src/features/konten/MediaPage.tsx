import { CBadge, CButton, CCard, CCardBody, CCol, CFormSelect, CRow } from '@coreui/react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { MediaItem } from '@bintar-cms/types';
import { useState } from 'react';
import { useDialog } from '../../components/ui/Dialogs';
import { FileUploader } from '../../components/ui/FileUploader';
import { PanelCard } from '../../components/ui/PanelCard';
import { bolehBuka, formatTanggalWib, formatUkuran } from '../../lib/access';
import { ambil, ApiError, hapus } from '../../lib/api-client';
import { useSesi } from '../auth/sesi';

export function MediaPage() {
  const { user } = useSesi();
  const qc = useQueryClient();
  const dialog = useDialog();
  const [kategori, setKategori] = useState('');

  const { data } = useQuery({
    queryKey: ['cms', 'media', kategori],
    queryFn: () =>
      ambil<MediaItem[]>('/media', {
        params: { page: 1, limit: 60, kategori: kategori || undefined },
      }),
  });

  const hapusMut = useMutation({
    mutationFn: (id: string) => hapus(`/media/${id}`),
    onSuccess: (res) => {
      void qc.invalidateQueries({ queryKey: ['cms', 'media'] });
      dialog.sukses(res.message);
    },
    onError: (err) => dialog.gagal(err instanceof ApiError ? err.message : 'Gagal menghapus berkas'),
  });

  async function salinUrl(url: string) {
    await navigator.clipboard.writeText(url);
    dialog.sukses('URL berkas disalin ke papan klip');
  }

  async function konfirmasiHapus(item: MediaItem) {
    const ya = await dialog.konfirmasi({ pesan: `Hapus berkas "${item.nama_asli}" secara permanen?` });
    if (ya) hapusMut.mutate(item.id);
  }

  const bolehHapus = bolehBuka(user, ['SUPER_ADMIN', 'EDITOR']);

  return (
    <PanelCard
      judul="Pustaka Media & Brosur"
      aksi={
        <div className="d-flex flex-wrap gap-2 align-items-center">
          <CFormSelect
            size="sm"
            style={{ width: 'auto' }}
            value={kategori}
            onChange={(e) => setKategori(e.target.value)}
          >
            <option value="">Semua Kategori</option>
            <option value="GAMBAR">Gambar (JPEG/PNG/WebP)</option>
            <option value="BROSUR">Brosur PDF</option>
          </CFormSelect>
          <FileUploader
            terima="SEMUA"
            label="+ Unggah Gambar / PDF"
            onSelesai={() => {
              void qc.invalidateQueries({ queryKey: ['cms', 'media'] });
              dialog.sukses('Berkas berhasil diunggah');
            }}
          />
        </div>
      }
    >
      {!data?.data?.length ? (
        <p className="text-center text-body-secondary py-4 mb-0">Belum ada media yang diunggah.</p>
      ) : (
        <CRow className="g-3">
          {data.data.map((m) => (
            <CCol sm={6} md={4} lg={3} key={m.id}>
              <CCard className="h-100">
                {m.kategori === 'GAMBAR' ? (
                  <img
                    src={m.url_publik}
                    alt={m.nama_asli}
                    style={{ width: '100%', aspectRatio: '16/10', objectFit: 'cover' }}
                  />
                ) : (
                  <div
                    className="d-flex align-items-center justify-content-center bg-light border-bottom"
                    style={{ aspectRatio: '16/10' }}
                  >
                    <CBadge color="primary">PDF BROSUR</CBadge>
                  </div>
                )}
                <CCardBody className="d-flex flex-column gap-2 p-2">
                  <div className="fw-semibold small text-truncate" title={m.nama_asli}>
                    {m.nama_asli}
                  </div>
                  <div className="text-body-secondary" style={{ fontSize: '0.75rem' }}>
                    {formatUkuran(m.ukuran_byte)} · {formatTanggalWib(m.created_at)}
                  </div>
                  <div className="mt-auto d-flex gap-1">
                    <CButton size="sm" color="primary" variant="outline" className="flex-grow-1" onClick={() => void salinUrl(m.url_publik)}>
                      Salin URL
                    </CButton>
                    {bolehHapus && (
                      <CButton size="sm" color="danger" variant="outline" onClick={() => void konfirmasiHapus(m)}>
                        Hapus
                      </CButton>
                    )}
                  </div>
                </CCardBody>
              </CCard>
            </CCol>
          ))}
        </CRow>
      )}
    </PanelCard>
  );
}
