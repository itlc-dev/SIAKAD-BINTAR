import { CBadge, CButton, CFormSelect } from '@coreui/react';
import { JENJANG_LIST, type Jenjang, type PengaduanItem, type PrioritasPengaduan, type StatusPengaduan } from '@siakad/shared-types';
import { useQuery } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { DataTable, type Kolom } from '../../../components/ui/DataTable';
import { PanelCard } from '../../../components/ui/PanelCard';
import { roleDiJenjang } from '../../../lib/access';
import { ApiError } from '../../../lib/api-client';
import { NAMA_UNIT } from '../../../lib/enums';
import { tanggalIndonesia } from '../../../lib/format';
import { useSesi } from '../../auth/sesi';
import { daftarPengaduanYayasan } from '../api';
import { DetailPengaduanModal, kunciPengaduan } from '../components/DetailPengaduanModal';
import {
  labelJenis,
  LABEL_PRIORITAS,
  LABEL_STATUS,
  namaPelapor,
  PILIHAN_PRIORITAS,
  PILIHAN_STATUS,
  WARNA_PRIORITAS,
  WARNA_STATUS,
} from '../pengaduan';

const pesanGalat = (err: unknown): string => (err instanceof ApiError ? err.message : 'Terjadi kesalahan pada server');

/**
 * YAY-10 · Pengaduan Yayasan (`/yayasan/pengaduan`, Portal Yayasan `admin.`, YAYASAN & SUPER_ADMIN).
 * Memantau & menangani pengaduan tujuan `YAYASAN` (langsung maupun hasil eskalasi) lintas seluruh unit jenjang
 * (`GET /pengaduan/yayasan`), serta meneruskan `jenjang` item saat membuka detail/balasan/ubah status.
 */
export function PengaduanYayasanPage() {
  const me = useSesi((s) => s.me);
  const roles = me ? roleDiJenjang(me.roles, null).map((r) => r.role) : [];

  const [halaman, setHalaman] = useState(1);
  const [batas, setBatas] = useState(10);
  const [cari, setCari] = useState('');
  const [cariTunda, setCariTunda] = useState('');
  const [jenjang, setJenjang] = useState<Jenjang | ''>('');
  const [status, setStatus] = useState<StatusPengaduan | ''>('');
  const [prioritas, setPrioritas] = useState<PrioritasPengaduan | ''>('');
  const [dibuka, setDibuka] = useState<{ id: string; jenjang: Jenjang } | null>(null);

  useEffect(() => {
    const t = setTimeout(() => setCariTunda(cari.trim()), 300);
    return () => clearTimeout(t);
  }, [cari]);

  const query = useQuery({
    queryKey: [...kunciPengaduan(), 'yayasan', { halaman, batas, q: cariTunda, jenjang, status, prioritas }],
    queryFn: () =>
      daftarPengaduanYayasan({
        page: halaman,
        limit: batas,
        ...(jenjang ? { jenjang } : {}),
        ...(cariTunda ? { q: cariTunda } : {}),
        ...(status ? { status } : {}),
        ...(prioritas ? { prioritas } : {}),
      }),
  });

  const adaFilter = cari !== '' || jenjang !== '' || status !== '' || prioritas !== '';
  const saring = (fn: () => void) => {
    fn();
    setHalaman(1);
  };

  const kolom: Kolom<PengaduanItem>[] = [
    {
      judul: 'Unit',
      lebar: '6.5rem',
      sel: (p) => <CBadge color="secondary">{NAMA_UNIT[p.jenjang] ?? p.jenjang}</CBadge>,
    },
    {
      judul: 'Subjek',
      sel: (p) => (
        <div>
          <button type="button" className="btn btn-link p-0 text-start fw-medium" onClick={() => setDibuka({ id: p.id, jenjang: p.jenjang })}>
            {p.subjek}
          </button>
          <small className="text-body-secondary d-block">
            {labelJenis(p.jenis_pengaduan)} · {p.jumlah_respon} tanggapan
          </small>
        </div>
      ),
    },
    { judul: 'Pelapor', sel: (p) => namaPelapor(p) },
    {
      judul: 'Prioritas',
      lebar: '7rem',
      sel: (p) => <CBadge color={WARNA_PRIORITAS[p.prioritas]}>{LABEL_PRIORITAS[p.prioritas]}</CBadge>,
    },
    {
      judul: 'Status',
      lebar: '8rem',
      sel: (p) => (
        <span className="d-inline-flex flex-column gap-1 align-items-start">
          <CBadge color={WARNA_STATUS[p.status]}>{LABEL_STATUS[p.status]}</CBadge>
          {p.sudah_dieskalasi && <CBadge color="danger">Eskalasi</CBadge>}
        </span>
      ),
    },
    { judul: 'Masuk', lebar: '9rem', sel: (p) => tanggalIndonesia(p.created_at) },
    {
      judul: 'Aksi',
      rata: 'tengah',
      lebar: '6rem',
      sel: (p) => (
        <CButton size="sm" color="info" variant="outline" onClick={() => setDibuka({ id: p.id, jenjang: p.jenjang })}>
          Buka
        </CButton>
      ),
    },
  ];

  return (
    <>
      <PanelCard judul="Pengaduan ke Yayasan">
        <div className="d-flex flex-wrap gap-2 mb-3">
          <CButton
            size="sm"
            color="secondary"
            variant={status === '' && prioritas === '' ? undefined : 'outline'}
            onClick={() => saring(() => { setStatus(''); setPrioritas(''); })}
          >
            Semua
          </CButton>
          <CButton
            size="sm"
            color="primary"
            variant={status === 'BARU' && prioritas === '' ? undefined : 'outline'}
            onClick={() => saring(() => { setStatus('BARU'); setPrioritas(''); })}
          >
            Perlu Ditanggapi
          </CButton>
          <CButton
            size="sm"
            color="warning"
            variant={status === 'DIPROSES' && prioritas === '' ? undefined : 'outline'}
            onClick={() => saring(() => { setStatus('DIPROSES'); setPrioritas(''); })}
          >
            Sedang Diproses
          </CButton>
          <CButton
            size="sm"
            color="danger"
            variant={prioritas === 'TINGGI' ? undefined : 'outline'}
            onClick={() => saring(() => { setStatus(''); setPrioritas('TINGGI'); })}
          >
            Prioritas Tinggi
          </CButton>
        </div>

        <div className="d-flex flex-wrap align-items-end gap-3 mb-3">
          <div>
            <label htmlFor="adu-yay-jenjang" className="form-label small mb-1">
              Unit Jenjang
            </label>
            <CFormSelect
              id="adu-yay-jenjang"
              size="sm"
              value={jenjang}
              onChange={(e) => saring(() => setJenjang(e.target.value as Jenjang | ''))}
              style={{ width: '10rem' }}
            >
              <option value="">Semua unit</option>
              {JENJANG_LIST.map((j) => (
                <option key={j} value={j}>
                  {NAMA_UNIT[j] ?? j}
                </option>
              ))}
            </CFormSelect>
          </div>
          <div>
            <label htmlFor="adu-yay-status" className="form-label small mb-1">
              Status
            </label>
            <CFormSelect
              id="adu-yay-status"
              size="sm"
              value={status}
              onChange={(e) => saring(() => setStatus(e.target.value as StatusPengaduan | ''))}
              style={{ width: '10rem' }}
            >
              <option value="">Semua status</option>
              {PILIHAN_STATUS.map((s) => (
                <option key={s.value} value={s.value}>
                  {s.label}
                </option>
              ))}
            </CFormSelect>
          </div>
          <div>
            <label htmlFor="adu-yay-prioritas" className="form-label small mb-1">
              Prioritas
            </label>
            <CFormSelect
              id="adu-yay-prioritas"
              size="sm"
              value={prioritas}
              onChange={(e) => saring(() => setPrioritas(e.target.value as PrioritasPengaduan | ''))}
              style={{ width: '10rem' }}
            >
              <option value="">Semua prioritas</option>
              {PILIHAN_PRIORITAS.map((s) => (
                <option key={s.value} value={s.value}>
                  {s.label}
                </option>
              ))}
            </CFormSelect>
          </div>
          {adaFilter && (
            <CButton
              size="sm"
              color="secondary"
              variant="outline"
              onClick={() => {
                setCari('');
                setCariTunda('');
                setJenjang('');
                setStatus('');
                setPrioritas('');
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
            placeholderCari="Subjek atau isi pengaduan"
            kunci={(p) => `${p.jenjang}:${p.id}`}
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

      {dibuka && (
        <DetailPengaduanModal
          key={`${dibuka.jenjang}:${dibuka.id}`}
          id={dibuka.id}
          jenjang={dibuka.jenjang}
          roles={roles}
          onTutup={() => setDibuka(null)}
        />
      )}
    </>
  );
}
