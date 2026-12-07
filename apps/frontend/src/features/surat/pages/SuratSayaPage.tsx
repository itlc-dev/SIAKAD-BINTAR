import { CBadge, CButton } from '@coreui/react';
import type { SuratDigitalItem } from '@siakad/shared-types';
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { DataTable, type Kolom } from '../../../components/ui/DataTable';
import { useDialog } from '../../../components/ui/Dialogs';
import { PanelCard } from '../../../components/ui/PanelCard';
import { ApiError } from '../../../lib/api-client';
import { tanggalIndonesia } from '../../../lib/format';
import { useAnakOrtu } from '../../orang-tua/AnakOrtuContext';
import { bukaPdfSurat, daftarSuratSaya } from '../api';
import { DetailSuratModal } from '../components/DetailSuratModal';
import { kunciSurat } from '../components/kunci';
import { LABEL_JENIS, LABEL_PDF, LABEL_STATUS, pdfSiap, WARNA_STATUS } from '../surat';

const pesanGalat = (err: unknown): string => (err instanceof ApiError ? err.message : 'Terjadi kesalahan pada server');

/**
 * SO-08 · Surat Saya (R6 / N7). Siswa melihat surat resmi yang diterbitkan sekolah untuknya dan membuka PDF-nya setelah
 * ditandatangani. Hanya baca: surat disusun staf TU. Penerbitan surat atas permohonan siswa belum tersedia di API.
 */
export function SuratSayaPage() {
  const dialog = useDialog();
  const { idSiswaAktif, siap } = useAnakOrtu();
  const [halaman, setHalaman] = useState(1);
  const [batas, setBatas] = useState(10);
  const [dibuka, setDibuka] = useState<string | null>(null);
  const [mengunduhId, setMengunduhId] = useState<string | null>(null);

  const query = useQuery({
    queryKey: [...kunciSurat(), 'saya', idSiswaAktif ?? 'saya', { halaman, batas }],
    queryFn: () => daftarSuratSaya({ page: halaman, limit: batas, ...(idSiswaAktif ? { id_siswa: idSiswaAktif } : {}) }),
    enabled: siap,
  });

  async function unduh(id: string) {
    setMengunduhId(id);
    try {
      await bukaPdfSurat(id);
    } catch (err) {
      dialog.gagal(pesanGalat(err));
    } finally {
      setMengunduhId(null);
    }
  }

  const kolom: Kolom<SuratDigitalItem>[] = [
    {
      judul: 'Surat',
      sel: (s) => (
        <div>
          <button type="button" className="btn btn-link p-0 text-start fw-medium" onClick={() => setDibuka(s.id)}>
            {s.nama_template}
          </button>
          <small className="text-body-secondary d-block">{s.no_surat ?? 'Belum bernomor'}</small>
        </div>
      ),
    },
    { judul: 'Jenis', lebar: '10rem', sel: (s) => LABEL_JENIS[s.jenis_surat] },
    { judul: 'Status', lebar: '12rem', sel: (s) => <CBadge color={WARNA_STATUS[s.status_surat]}>{LABEL_STATUS[s.status_surat]}</CBadge> },
    {
      judul: 'PDF',
      lebar: '11rem',
      sel: (s) => {
        if (s.status_surat !== 'DITANDATANGANI') return '-';
        if (pdfSiap(s)) {
          return (
            <CButton
              size="sm"
              color="primary"
              variant="outline"
              disabled={mengunduhId === s.id}
              onClick={() => void unduh(s.id)}
            >
              {mengunduhId === s.id ? 'Membuka…' : 'Unduh PDF'}
            </CButton>
          );
        }
        return <CBadge color="warning">{LABEL_PDF[s.status_pdf]}</CBadge>;
      },
    },
    { judul: 'Tanggal', lebar: '9rem', sel: (s) => tanggalIndonesia(s.signed_at ?? s.created_at) },
  ];

  return (
    <>
      <PanelCard judul="Surat Saya">
        {query.isError ? (
          <div className="text-center py-4">
            <p className="text-danger">{pesanGalat(query.error)}</p>
            <CButton size="sm" color="primary" onClick={() => void query.refetch()}>
              Coba Lagi
            </CButton>
          </div>
        ) : (
          <DataTable
            kolom={kolom}
            baris={query.data?.data ?? []}
            total={query.data?.meta?.total ?? 0}
            halaman={halaman}
            batas={batas}
            cari=""
            tanpaCari
            loading={query.isFetching}
            kunci={(s) => s.id}
            onHalaman={setHalaman}
            onBatas={(n) => {
              setBatas(n);
              setHalaman(1);
            }}
            onCari={() => undefined}
          />
        )}
      </PanelCard>
      {dibuka && <DetailSuratModal key={dibuka} id={dibuka} roles={[]} onTutup={() => setDibuka(null)} />}
    </>
  );
}
