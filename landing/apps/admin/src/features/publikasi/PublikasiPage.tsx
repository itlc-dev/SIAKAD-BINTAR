import { CAlert, CBadge, CButton, CTable } from '@coreui/react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { RingkasanPublikasi, RiwayatPublikasiItem } from '@bintar-cms/types';
import { BlockingOverlay } from '../../components/ui/BlockingOverlay';
import { useDialog } from '../../components/ui/Dialogs';
import { PanelCard } from '../../components/ui/PanelCard';
import { formatTanggalWib } from '../../lib/access';
import { ambil, ApiError, kirim } from '../../lib/api-client';

export function PublikasiPage() {
  const qc = useQueryClient();
  const dialog = useDialog();

  const { data } = useQuery({
    queryKey: ['cms', 'publikasi-status'],
    queryFn: () => ambil<RingkasanPublikasi>('/publikasi/status').then((r) => r.data),
  });

  const buildMut = useMutation({
    mutationFn: () => kirim<RiwayatPublikasiItem>('/publikasi/build', {}),
    onSuccess: (res) => {
      void qc.invalidateQueries({ queryKey: ['cms'] });
      dialog.sukses(res.message);
    },
    onError: (err) => dialog.gagal(err instanceof ApiError ? err.message : 'Gagal mempublikasikan situs'),
  });

  const previewUrl = import.meta.env.DEV ? import.meta.env.VITE_CMS_SITE_PREVIEW_URL || '/index.html' : '/';

  return (
    <>
      <BlockingOverlay tampil={buildMut.isPending} pesan="Membangun seluruh halaman HTML statis…" />

      <PanelCard
        judul="Publikasikan Situs Statis"
        aksi={
          <div className="d-flex gap-2">
            <a href={previewUrl} target="_blank" rel="noopener noreferrer" className="btn btn-sm btn-outline-primary">
              Buka Situs Publik
            </a>
            <CButton color="primary" size="sm" onClick={() => buildMut.mutate()} disabled={buildMut.isPending}>
              Publikasikan Sekarang
            </CButton>
          </div>
        }
      >
        {data?.perlu_publikasi ? (
          <CAlert color="warning">
            Terdapat perubahan konten yang belum dipublikasikan ke situs HTML statis.
          </CAlert>
        ) : (
          <CAlert color="success">
            Situs publik sudah sinkron dengan konten database terbaru.
          </CAlert>
        )}

        <p className="text-body-secondary small mb-3">
          Proses publikasi merender halaman Beranda, 6 halaman Program Jenjang, Fasilitas, Tentang Kami, Kontak, serta
          Pos &amp; Berita (termasuk Prestasi) menjadi berkas HTML statis agar trafik pengunjung tidak membebani API
          maupun database.
        </p>

        <div className="table-responsive">
          <CTable small bordered striped hover className="table-aksen mb-0">
            <thead>
              <tr>
                <th>Waktu</th>
                <th>Pemicu</th>
                <th>Status</th>
                <th className="text-end">Halaman</th>
                <th className="text-end">Durasi</th>
                <th>Catatan</th>
              </tr>
            </thead>
            <tbody>
              {!data?.riwayat?.length ? (
                <tr>
                  <td colSpan={6} className="text-center text-body-secondary py-4">
                    Belum ada riwayat publikasi
                  </td>
                </tr>
              ) : (
                data.riwayat.map((r) => (
                  <tr key={r.id}>
                    <td>{formatTanggalWib(r.created_at)}</td>
                    <td>{r.nama_pemicu}</td>
                    <td>
                      <CBadge color={r.status === 'SUKSES' ? 'success' : 'danger'}>{r.status}</CBadge>
                    </td>
                    <td className="text-end">{r.jumlah_halaman}</td>
                    <td className="text-end">{r.durasi_ms} ms</td>
                    <td>{r.catatan ?? '—'}</td>
                  </tr>
                ))
              )}
            </tbody>
          </CTable>
        </div>
      </PanelCard>
    </>
  );
}
