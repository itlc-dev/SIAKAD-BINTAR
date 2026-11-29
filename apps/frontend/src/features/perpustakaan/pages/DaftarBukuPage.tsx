import { CBadge, CButton, CFormCheck, CFormSelect } from '@coreui/react';
import type { BukuItem } from '@siakad/shared-types';
import { useQuery } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { DataTable, type Kolom } from '../../../components/ui/DataTable';
import { PanelCard } from '../../../components/ui/PanelCard';
import { ApiError } from '../../../lib/api-client';
import { daftarBuku, daftarKategoriBuku } from '../api';
import { DetailBukuModal } from '../components/DetailBukuModal';
import { kunciPustaka } from '../components/kunci';
import { ModalBuku } from '../components/ModalBuku';
import { ModalKategori } from '../components/ModalKategori';
import { useAdalahPetugas } from '../components/peran';

const pesanGalat = (err: unknown): string => (err instanceof ApiError ? err.message : 'Terjadi kesalahan pada server');

/** Katalog (OPAC): semua pengguna mencari buku dan melihat ketersediaannya. */
export function KatalogPage() {
  return <DaftarBuku kelola={false} />;
}

/** Koleksi (ADM-31): petugas menambah dan mengubah buku, mengelola kategori dan eksemplar. */
export function KoleksiPage() {
  return <DaftarBuku kelola />;
}

function DaftarBuku({ kelola }: { kelola: boolean }) {
  const petugas = useAdalahPetugas();
  const bolehKelola = kelola && petugas;

  const [halaman, setHalaman] = useState(1);
  const [batas, setBatas] = useState(10);
  const [cari, setCari] = useState('');
  const [cariTunda, setCariTunda] = useState('');
  const [kategori, setKategori] = useState('');
  const [tersedia, setTersedia] = useState(false);
  const [detail, setDetail] = useState<string | null>(null);
  const [form, setForm] = useState<{ buku?: BukuItem } | null>(null);
  const [kategoriTerbuka, setKategoriTerbuka] = useState(false);

  useEffect(() => {
    const t = setTimeout(() => setCariTunda(cari.trim()), 300);
    return () => clearTimeout(t);
  }, [cari]);

  const daftarKategori = useQuery({ queryKey: [...kunciPustaka(), 'kategori'], queryFn: () => daftarKategoriBuku(), retry: false });

  const query = useQuery({
    queryKey: [...kunciPustaka(), 'buku-daftar', { halaman, batas, q: cariTunda, kategori, tersedia }],
    queryFn: () =>
      daftarBuku({
        page: halaman,
        limit: batas,
        ...(cariTunda ? { q: cariTunda } : {}),
        ...(kategori ? { id_kategori: kategori } : {}),
        ...(tersedia ? { tersedia: true } : {}),
      }),
  });

  const adaFilter = cari !== '' || kategori !== '' || tersedia;
  const saring = (fn: () => void) => {
    fn();
    setHalaman(1);
  };

  const kolom: Kolom<BukuItem>[] = [
    {
      judul: 'Judul',
      sel: (b) => (
        <div>
          <button type="button" className="btn btn-link p-0 text-start fw-medium" onClick={() => setDetail(b.id)}>
            {b.judul}
          </button>
          <small className="text-body-secondary d-block">{[b.pengarang, b.penerbit, b.tahun_terbit].filter(Boolean).join(' · ') || '-'}</small>
        </div>
      ),
    },
    { judul: 'Kategori', lebar: '11rem', sel: (b) => b.nama_kategori },
    { judul: 'Rak', lebar: '6rem', sel: (b) => b.lokasi_rak ?? '-' },
    {
      judul: 'Tersedia',
      lebar: '8rem',
      rata: 'tengah',
      sel: (b) => (
        <CBadge color={b.jumlah_tersedia > 0 ? 'success' : b.jumlah_eksemplar === 0 ? 'secondary' : 'danger'}>
          {b.jumlah_tersedia} / {b.jumlah_eksemplar}
        </CBadge>
      ),
    },
    ...(bolehKelola
      ? [
          {
            judul: 'Aksi',
            rata: 'tengah' as const,
            lebar: '9rem',
            sel: (b: BukuItem) => (
              <span className="d-inline-flex gap-1">
                <CButton size="sm" color="info" variant="outline" onClick={() => setDetail(b.id)}>
                  Eksemplar
                </CButton>
                <CButton size="sm" color="warning" variant="outline" onClick={() => setForm({ buku: b })}>
                  Ubah
                </CButton>
              </span>
            ),
          },
        ]
      : []),
  ];

  return (
    <>
      <PanelCard
        judul={kelola ? 'Koleksi Perpustakaan' : 'Katalog Perpustakaan'}
        aksi={
          bolehKelola && (
            <>
              <CButton size="sm" color="secondary" variant="outline" onClick={() => setKategoriTerbuka(true)}>
                Kategori
              </CButton>
              <CButton size="sm" color="primary" onClick={() => setForm({})}>
                + Tambah Buku
              </CButton>
            </>
          )
        }
      >
        <div className="d-flex flex-wrap align-items-end gap-3 mb-3">
          {!daftarKategori.isError && (
            <div>
              <label htmlFor="pus-f-kategori" className="form-label small mb-1">
                Kategori
              </label>
              <CFormSelect id="pus-f-kategori" size="sm" value={kategori} onChange={(e) => saring(() => setKategori(e.target.value))} style={{ width: '14rem' }}>
                <option value="">Semua kategori</option>
                {(daftarKategori.data?.data ?? []).map((k) => (
                  <option key={k.id} value={k.id}>
                    {k.nama_kategori}
                  </option>
                ))}
              </CFormSelect>
            </div>
          )}
          <CFormCheck id="pus-f-tersedia" label="Hanya yang tersedia" checked={tersedia} onChange={(e) => saring(() => setTersedia(e.target.checked))} />
          {adaFilter && (
            <CButton
              size="sm"
              color="secondary"
              variant="outline"
              onClick={() => {
                setCari('');
                setCariTunda('');
                setKategori('');
                setTersedia(false);
                setHalaman(1);
              }}
            >
              Reset
            </CButton>
          )}
        </div>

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
            cari={cari}
            loading={query.isFetching}
            placeholderCari="Judul, pengarang, atau ISBN"
            kunci={(b) => b.id}
            onHalaman={setHalaman}
            onBatas={(n) => {
              setBatas(n);
              setHalaman(1);
            }}
            onCari={(q) => {
              setCari(q);
              setHalaman(1);
            }}
          />
        )}
      </PanelCard>

      {detail && (
        <DetailBukuModal
          key={detail}
          id={detail}
          petugas={bolehKelola}
          onTutup={() => setDetail(null)}
          {...(bolehKelola
            ? {
                onUbah: () => {
                  const b = (query.data?.data ?? []).find((x) => x.id === detail);
                  setDetail(null);
                  if (b) setForm({ buku: b });
                },
              }
            : {})}
        />
      )}
      {form && <ModalBuku key={form.buku?.id ?? 'baru'} {...(form.buku ? { buku: form.buku } : {})} onTutup={() => setForm(null)} onSimpan={(b) => !form.buku && setDetail(b.id)} />}
      {kategoriTerbuka && <ModalKategori onTutup={() => setKategoriTerbuka(false)} />}
    </>
  );
}
