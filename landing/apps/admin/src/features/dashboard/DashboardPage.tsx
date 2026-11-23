import { CAlert, CBadge, CButton, CCol, CRow, CTable } from '@coreui/react';
import { cilBook, cilBuilding, cilGlobeAlt, cilNewspaper, cilStar } from '@coreui/icons';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { PosItem, RingkasanPublikasi, RiwayatPublikasiItem } from '@bintar-cms/types';
import { Link } from 'react-router-dom';
import { BlockingOverlay } from '../../components/ui/BlockingOverlay';
import { useDialog } from '../../components/ui/Dialogs';
import { PanelCard } from '../../components/ui/PanelCard';
import { StatCard } from '../../components/ui/StatCard';
import { StatusBadge } from '../../components/ui/StatusBadge';
import { bolehBuka, formatTanggalWib, LABEL_TIPE_POS } from '../../lib/access';
import { ambil, ApiError, kirim } from '../../lib/api-client';
import { useSesi } from '../auth/sesi';

export function DashboardPage() {
  const { user } = useSesi();
  const qc = useQueryClient();
  const dialog = useDialog();

  const { data: ringkasan, isLoading } = useQuery({
    queryKey: ['cms', 'publikasi-status'],
    queryFn: () => ambil<RingkasanPublikasi>('/publikasi/status').then((r) => r.data),
  });

  const { data: posTerbaru } = useQuery({
    queryKey: ['cms', 'pos-ringkas'],
    queryFn: () => ambil<PosItem[]>('/pos', { params: { page: 1, limit: 5 } }).then((r) => r.data),
  });

  const pubMut = useMutation({
    mutationFn: () => kirim<RiwayatPublikasiItem>('/publikasi/build', {}),
    onSuccess: (res) => {
      void qc.invalidateQueries({ queryKey: ['cms'] });
      dialog.sukses(res.message);
    },
    onError: (err) => {
      dialog.gagal(err instanceof ApiError ? err.message : 'Gagal mempublikasikan situs');
    },
  });

  const canKonten = bolehBuka(user, ['SUPER_ADMIN', 'EDITOR']);
  const previewUrl = import.meta.env.VITE_CMS_SITE_PREVIEW_URL || '/index.html';

  return (
    <>
      <BlockingOverlay tampil={pubMut.isPending} pesan="Membangun halaman statis landing page…" />

      {ringkasan?.perlu_publikasi && (
        <CAlert color="warning" className="d-flex flex-wrap justify-content-between align-items-center gap-2">
          <span>
            <strong>Ada perubahan konten yang belum dipublikasikan.</strong> Pengunjung situs statis baru melihat perubahan
            setelah situs dipublikasikan.
          </span>
          <CButton color="primary" size="sm" onClick={() => pubMut.mutate()} disabled={pubMut.isPending}>
            Publikasikan Sekarang
          </CButton>
        </CAlert>
      )}

      <CRow className="g-3 mb-4">
        <CCol sm={6} lg={3}>
          <StatCard
            label="Pos Terbit"
            nilai={ringkasan?.statistik.pos_terbit ?? 0}
            satuan="Pos"
            warna="info"
            ikon={cilNewspaper}
            tautan={canKonten ? '/konten/pos' : undefined}
            memuat={isLoading}
          />
        </CCol>
        <CCol sm={6} lg={3}>
          <StatCard
            label="Prestasi Terbit"
            nilai={ringkasan?.statistik.prestasi_terbit ?? 0}
            satuan="Prestasi"
            warna="success"
            ikon={cilStar}
            tautan={canKonten ? '/konten/prestasi' : undefined}
            memuat={isLoading}
          />
        </CCol>
        <CCol sm={6} lg={3}>
          <StatCard
            label="Fasilitas Aktif"
            nilai={ringkasan?.statistik.fasilitas_aktif ?? 0}
            satuan="Fasilitas"
            warna="warning"
            ikon={cilBuilding}
            tautan={canKonten ? '/konten/fasilitas' : undefined}
            memuat={isLoading}
          />
        </CCol>
        <CCol sm={6} lg={3}>
          <StatCard
            label="Program Jenjang"
            nilai={ringkasan?.statistik.program_jenjang ?? 6}
            satuan="Unit"
            warna="danger"
            ikon={cilBook}
            tautan="/profil/program"
            memuat={isLoading}
          />
        </CCol>
      </CRow>

      <CRow className="g-4">
        <CCol lg={7}>
          <PanelCard
            judul="Pos & Berita Terbaru"
            aksi={
              canKonten ? (
                <Link to="/konten/pos" className="btn btn-sm btn-outline-primary">
                  Kelola Pos
                </Link>
              ) : undefined
            }
          >
            <div className="table-responsive">
              <CTable small bordered striped hover className="table-aksen mb-0">
                <thead>
                  <tr>
                    <th>Judul</th>
                    <th style={{ width: '110px' }}>Tipe</th>
                    <th style={{ width: '90px' }}>Status</th>
                  </tr>
                </thead>
                <tbody>
                  {!posTerbaru?.length ? (
                    <tr>
                      <td colSpan={3} className="text-center text-body-secondary py-3">
                        Tidak ada data yang ditampilkan
                      </td>
                    </tr>
                  ) : (
                    posTerbaru.map((p) => (
                      <tr key={p.id}>
                        <td>{p.judul}</td>
                        <td>{LABEL_TIPE_POS[p.tipe]}</td>
                        <td>
                          <StatusBadge status={p.status} />
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </CTable>
            </div>
          </PanelCard>
        </CCol>

        <CCol lg={5}>
          <PanelCard
            judul="Status Publikasi Situs"
            aksi={
              <div className="d-flex gap-2">
                <a href={previewUrl} target="_blank" rel="noopener noreferrer" className="btn btn-sm btn-outline-primary">
                  Pratinjau
                </a>
                <CButton color="primary" size="sm" onClick={() => pubMut.mutate()} disabled={pubMut.isPending}>
                  Publikasikan
                </CButton>
              </div>
            }
          >
            {ringkasan?.publikasi_terakhir ? (
              <div className="mb-3">
                <div className="small text-body-secondary">Publikasi terakhir</div>
                <div className="fw-semibold">
                  {formatTanggalWib(ringkasan.publikasi_terakhir.created_at)}{' '}
                  <CBadge color={ringkasan.publikasi_terakhir.status === 'SUKSES' ? 'success' : 'danger'}>
                    {ringkasan.publikasi_terakhir.status}
                  </CBadge>
                </div>
                <div className="small text-body-secondary mt-1">
                  {ringkasan.publikasi_terakhir.jumlah_halaman} halaman dibangun oleh{' '}
                  {ringkasan.publikasi_terakhir.nama_pemicu} ({ringkasan.publikasi_terakhir.durasi_ms} ms)
                </div>
              </div>
            ) : (
              <p className="text-body-secondary small">Situs statis belum pernah dipublikasikan dari CMS.</p>
            )}

            <Link to="/publikasi" className="btn btn-sm btn-outline-secondary">
              Lihat Riwayat Publikasi
            </Link>
          </PanelCard>
        </CCol>
      </CRow>
    </>
  );
}

export { cilGlobeAlt };
