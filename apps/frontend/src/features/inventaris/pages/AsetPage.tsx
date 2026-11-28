import { CBadge, CButton, CFormInput, CFormSelect, CSpinner } from '@coreui/react';
import type { Aset, AsetKategoriRingkas } from '@siakad/shared-types';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { host } from '../../../app/host';
import { DataTable, type Kolom } from '../../../components/ui/DataTable';
import { useDialog } from '../../../components/ui/Dialogs';
import { PanelCard } from '../../../components/ui/PanelCard';
import { hasRole } from '../../../lib/access';
import { ApiError } from '../../../lib/api-client';
import { useSesi } from '../../auth/sesi';
import { daftarAset, daftarKategoriAset, daftarRuanganInventaris, hapusAset } from '../api';
import {
  formatRupiah,
  SARAN_KONDISI_ASET,
  SARAN_STATUS_ASET,
  warnaKondisiAset,
  warnaStatusAset,
} from '../aset-form';
import { ModalFormAset } from '../components/ModalFormAset';

const pesanGalat = (err: unknown): string =>
  err instanceof ApiError ? err.message : 'Terjadi kesalahan pada server';

/**
 * ADM-34 · Inventaris Aset & Pemeliharaan (Gelombang 1 · Jalur 1A N2).
 * Kelola: STAF_TU, ADMIN_JENJANG (dan SUPER_ADMIN).
 * Lihat saja: KEPALA_SEKOLAH (tanpa tombol Tambah/Ubah/Hapus dan tanpa memanggil endpoint kategori/pemeliharaan khusus TU/AJ).
 */
export function AsetPage() {
  const jenjang = host.jenjang ?? 'YAYASAN';
  const navigate = useNavigate();
  const dialog = useDialog();
  const qc = useQueryClient();
  const me = useSesi((s) => s.me);
  const bolehKelola = me !== null && hasRole(me, ['SUPER_ADMIN', 'ADMIN_JENJANG', 'STAF_TU'], host.jenjang);

  const [halaman, setHalaman] = useState(1);
  const [batas, setBatas] = useState(10);
  const [cari, setCari] = useState('');
  const [cariTunda, setCariTunda] = useState('');
  const [idKategori, setIdKategori] = useState('');
  const [idRuangan, setIdRuangan] = useState('');
  const [kondisi, setKondisi] = useState('');
  const [kondisiTunda, setKondisiTunda] = useState('');
  const [status, setStatus] = useState('');
  const [statusTunda, setStatusTunda] = useState('');
  const [formState, setFormState] = useState<{ mode: 'tambah' | 'ubah'; aset?: Aset } | null>(null);

  useEffect(() => {
    const t = setTimeout(() => setCariTunda(cari.trim()), 300);
    return () => clearTimeout(t);
  }, [cari]);

  useEffect(() => {
    const t = setTimeout(() => setKondisiTunda(kondisi.trim()), 300);
    return () => clearTimeout(t);
  }, [kondisi]);

  useEffect(() => {
    const t = setTimeout(() => setStatusTunda(status.trim()), 300);
    return () => clearTimeout(t);
  }, [status]);

  const kunciAset = [jenjang, 'inventaris-aset'] as const;

  const query = useQuery({
    queryKey: [
      ...kunciAset,
      'daftar',
      { halaman, batas, q: cariTunda, idKategori, idRuangan, kondisi: kondisiTunda, status: statusTunda },
    ],
    queryFn: () =>
      daftarAset({
        page: halaman,
        limit: batas,
        ...(cariTunda ? { q: cariTunda } : {}),
        ...(idKategori ? { id_kategori: idKategori } : {}),
        ...(idRuangan ? { id_ruangan: idRuangan } : {}),
        ...(kondisiTunda ? { kondisi: kondisiTunda } : {}),
        ...(statusTunda ? { status: statusTunda } : {}),
      }),
  });

  // GET /inventaris/kategori hanya untuk STAF_TU dan ADMIN_JENJANG (403 untuk KEPALA_SEKOLAH).
  const kategoriQ = useQuery({
    queryKey: [jenjang, 'inventaris-kategori-opsi'],
    queryFn: daftarKategoriAset,
    enabled: bolehKelola,
  });

  const ruanganQ = useQuery({
    queryKey: [jenjang, 'inventaris-ruangan-opsi'],
    queryFn: daftarRuanganInventaris,
  });

  const hapusMut = useMutation({
    mutationFn: (id: string) => hapusAset(id),
    onSuccess: async (res) => {
      await qc.invalidateQueries({ queryKey: kunciAset });
      dialog.sukses(res.message || 'Aset berhasil dihapus');
    },
    onError: (err) => dialog.gagal(pesanGalat(err)),
  });

  async function konfirmasiHapus(a: Aset) {
    const ya = await dialog.konfirmasi({
      pesan: `Aset "${a.kode_aset} — ${a.nama_aset}" akan dihapus dari daftar (soft delete). Riwayat pemeliharaan tetap tersimpan di database. Lanjutkan?`,
      tombol: 'Ya, Hapus!',
    });
    if (ya) hapusMut.mutate(a.id);
  }

  // Untuk KS yang tidak bisa mengakses GET /inventaris/kategori, susun pilihan kategori dari data aset yang tampil.
  const pilihanKategori: AsetKategoriRingkas[] = useMemo(() => {
    if (bolehKelola && kategoriQ.data?.data) return kategoriQ.data.data;
    const peta = new Map<string, AsetKategoriRingkas>();
    for (const a of query.data?.data ?? []) peta.set(a.kategori.id, a.kategori);
    return [...peta.values()].sort((a, b) => a.nama_kategori.localeCompare(b.nama_kategori, 'id'));
  }, [bolehKelola, kategoriQ.data, query.data]);

  const adaFilter =
    cari !== '' || idKategori !== '' || idRuangan !== '' || kondisi !== '' || status !== '';

  function resetFilter() {
    setCari('');
    setCariTunda('');
    setIdKategori('');
    setIdRuangan('');
    setKondisi('');
    setKondisiTunda('');
    setStatus('');
    setStatusTunda('');
    setHalaman(1);
  }

  const kolom: Kolom<Aset>[] = [
    { judul: 'Kode Aset', lebar: '9rem', sel: (a) => <span className="fw-medium">{a.kode_aset}</span> },
    {
      judul: 'Nama Aset',
      sel: (a) => (
        <div>
          <div className="fw-medium">{a.nama_aset}</div>
          {a.merk && <small className="text-body-secondary">{a.merk}</small>}
        </div>
      ),
    },
    { judul: 'Kategori', sel: (a) => a.kategori.nama_kategori },
    { judul: 'Ruangan', sel: (a) => a.ruangan?.nama_ruangan ?? '-' },
    { judul: 'Tahun', rata: 'tengah', lebar: '5rem', sel: (a) => a.tahun_perolehan ?? '-' },
    { judul: 'Harga Perolehan', rata: 'kanan', lebar: '9.5rem', sel: (a) => formatRupiah(a.harga_perolehan) },
    {
      judul: 'Kondisi',
      rata: 'tengah',
      lebar: '7.5rem',
      sel: (a) => <CBadge color={warnaKondisiAset(a.kondisi)}>{a.kondisi}</CBadge>,
    },
    {
      judul: 'Status',
      rata: 'tengah',
      lebar: '7.5rem',
      sel: (a) => <CBadge color={warnaStatusAset(a.status)}>{a.status}</CBadge>,
    },
    {
      judul: 'Aksi',
      rata: 'tengah',
      lebar: bolehKelola ? '13rem' : '6rem',
      sel: (a) => (
        <span className="d-inline-flex gap-1">
          <CButton size="sm" color="info" variant="outline" onClick={() => void navigate(`/admin/inventaris/${a.id}`)}>
            Detail
          </CButton>
          {bolehKelola && (
            <>
              <CButton size="sm" color="warning" variant="outline" onClick={() => setFormState({ mode: 'ubah', aset: a })}>
                Ubah
              </CButton>
              <CButton size="sm" color="danger" disabled={hapusMut.isPending} onClick={() => void konfirmasiHapus(a)}>
                Hapus
              </CButton>
            </>
          )}
        </span>
      ),
    },
  ];

  return (
    <>
      <PanelCard
        judul="Daftar Inventaris Aset"
        aksi={
          bolehKelola && (
            <CButton size="sm" color="primary" onClick={() => setFormState({ mode: 'tambah' })}>
              + Tambah Aset
            </CButton>
          )
        }
      >
        <div className="d-flex flex-wrap align-items-end gap-3 mb-3">
          <div>
            <label htmlFor="filter-aset-kategori" className="form-label small mb-1">
              Kategori
            </label>
            <CFormSelect
              id="filter-aset-kategori"
              size="sm"
              value={idKategori}
              onChange={(e) => {
                setIdKategori(e.target.value);
                setHalaman(1);
              }}
              style={{ width: '12rem' }}
            >
              <option value="">Semua kategori</option>
              {pilihanKategori.map((k) => (
                <option key={k.id} value={k.id}>
                  {k.nama_kategori}
                </option>
              ))}
            </CFormSelect>
          </div>

          <div>
            <label htmlFor="filter-aset-ruangan" className="form-label small mb-1">
              Ruangan
            </label>
            <CFormSelect
              id="filter-aset-ruangan"
              size="sm"
              value={idRuangan}
              onChange={(e) => {
                setIdRuangan(e.target.value);
                setHalaman(1);
              }}
              style={{ width: '12rem' }}
            >
              <option value="">Semua ruangan</option>
              {(ruanganQ.data?.data ?? []).map((r) => (
                <option key={r.id} value={r.id}>
                  {r.nama_ruangan}
                </option>
              ))}
            </CFormSelect>
          </div>

          <div>
            <label htmlFor="filter-aset-kondisi" className="form-label small mb-1">
              Kondisi
            </label>
            <CFormInput
              id="filter-aset-kondisi"
              size="sm"
              list="filter-aset-kondisi-saran"
              placeholder="Semua kondisi"
              maxLength={15}
              value={kondisi}
              onChange={(e) => {
                setKondisi(e.target.value);
                setHalaman(1);
              }}
              style={{ width: '10rem' }}
            />
            <datalist id="filter-aset-kondisi-saran">
              {SARAN_KONDISI_ASET.map((x) => (
                <option key={x} value={x} />
              ))}
            </datalist>
          </div>

          <div>
            <label htmlFor="filter-aset-status" className="form-label small mb-1">
              Status
            </label>
            <CFormInput
              id="filter-aset-status"
              size="sm"
              list="filter-aset-status-saran"
              placeholder="Semua status"
              maxLength={15}
              value={status}
              onChange={(e) => {
                setStatus(e.target.value);
                setHalaman(1);
              }}
              style={{ width: '10rem' }}
            />
            <datalist id="filter-aset-status-saran">
              {SARAN_STATUS_ASET.map((x) => (
                <option key={x} value={x} />
              ))}
            </datalist>
          </div>

          {adaFilter && (
            <CButton size="sm" color="secondary" variant="outline" onClick={resetFilter}>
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
          <>
            {query.isFetching && <CSpinner size="sm" className="mb-2" />}
            <DataTable
              kolom={kolom}
              baris={query.data?.data ?? []}
              total={query.data?.meta?.total ?? 0}
              halaman={halaman}
              batas={batas}
              cari={cari}
              loading={query.isFetching}
              placeholderCari="Kode atau nama aset"
              kunci={(a) => a.id}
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
          </>
        )}
      </PanelCard>

      {formState && (
        <ModalFormAset
          key={`${formState.mode}-${formState.aset?.id ?? 'baru'}`}
          mode={formState.mode}
          aset={formState.aset}
          kategori={kategoriQ.data?.data ?? []}
          ruangan={ruanganQ.data?.data ?? []}
          onTutup={() => setFormState(null)}
        />
      )}
    </>
  );
}
