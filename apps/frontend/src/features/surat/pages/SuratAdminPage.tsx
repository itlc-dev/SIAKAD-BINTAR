import { CBadge, CButton, CFormSelect } from '@coreui/react';
import type { JenisSurat, StatusSurat, SuratDigitalDetail, SuratDigitalItem } from '@siakad/shared-types';
import { useQuery } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { host } from '../../../app/host';
import { DataTable, type Kolom } from '../../../components/ui/DataTable';
import { PanelCard } from '../../../components/ui/PanelCard';
import { roleDiJenjang } from '../../../lib/access';
import { ApiError } from '../../../lib/api-client';
import { tanggalIndonesia } from '../../../lib/format';
import { useSesi } from '../../auth/sesi';
import { daftarSurat } from '../api';
import { DetailSuratModal } from '../components/DetailSuratModal';
import { kunciSurat } from '../components/kunci';
import { ModalFormSurat } from '../components/ModalFormSurat';
import { adalahStafSurat, LABEL_JENIS, LABEL_STATUS, labelPenerima, PILIHAN_JENIS, PILIHAN_STATUS, WARNA_STATUS } from '../surat';

const pesanGalat = (err: unknown): string => (err instanceof ApiError ? err.message : 'Terjadi kesalahan pada server');

/**
 * ADM-28 · Surat Digital (R6 / N7). Admin unit dan TU menyusun draf dari template dan mengajukannya; kepala sekolah
 * menandatangani (kode QR + PDF). Hanya staf yang melihat tombol susun; kepala sekolah melihat dan menandatangani.
 */
export function SuratAdminPage() {
  const me = useSesi((s) => s.me);
  const roles = me ? roleDiJenjang(me.roles, host.jenjang).map((r) => r.role) : [];
  const staf = adalahStafSurat(roles);

  const [halaman, setHalaman] = useState(1);
  const [batas, setBatas] = useState(10);
  const [cari, setCari] = useState('');
  const [cariTunda, setCariTunda] = useState('');
  const [status, setStatus] = useState<StatusSurat | ''>('');
  const [jenis, setJenis] = useState<JenisSurat | ''>('');
  const [dibuka, setDibuka] = useState<string | null>(null);
  const [form, setForm] = useState<{ detail?: SuratDigitalDetail } | null>(null);

  useEffect(() => {
    const t = setTimeout(() => setCariTunda(cari.trim()), 300);
    return () => clearTimeout(t);
  }, [cari]);

  const query = useQuery({
    queryKey: [...kunciSurat(), 'daftar', { halaman, batas, q: cariTunda, status, jenis }],
    queryFn: () =>
      daftarSurat({
        page: halaman,
        limit: batas,
        ...(cariTunda ? { q: cariTunda } : {}),
        ...(status ? { status } : {}),
        ...(jenis ? { jenis_surat: jenis } : {}),
      }),
  });

  const adaFilter = cari !== '' || status !== '' || jenis !== '';

  const kolom: Kolom<SuratDigitalItem>[] = [
    {
      judul: 'Surat',
      sel: (s) => (
        <div>
          <button type="button" className="btn btn-link p-0 text-start fw-medium" onClick={() => setDibuka(s.id)}>
            {s.no_surat ?? s.nama_template}
          </button>
          <small className="text-body-secondary d-block">{s.no_surat ? s.nama_template : 'Belum bernomor'}</small>
        </div>
      ),
    },
    { judul: 'Jenis', lebar: '10rem', sel: (s) => LABEL_JENIS[s.jenis_surat] },
    { judul: 'Untuk', sel: (s) => labelPenerima(s) },
    { judul: 'Status', lebar: '12rem', sel: (s) => <CBadge color={WARNA_STATUS[s.status_surat]}>{LABEL_STATUS[s.status_surat]}</CBadge> },
    { judul: 'Dibuat', lebar: '9rem', sel: (s) => tanggalIndonesia(s.created_at) },
    {
      judul: 'Aksi',
      rata: 'tengah',
      lebar: '6rem',
      sel: (s) => (
        <CButton size="sm" color="info" variant="outline" onClick={() => setDibuka(s.id)}>
          Buka
        </CButton>
      ),
    },
  ];

  return (
    <>
      <PanelCard
        judul="Surat Digital"
        aksi={
          staf && (
            <CButton size="sm" color="primary" onClick={() => setForm({})}>
              + Susun Surat
            </CButton>
          )
        }
      >
        <div className="d-flex flex-wrap align-items-end gap-3 mb-3">
          <div>
            <label htmlFor="srt-status" className="form-label small mb-1">
              Status
            </label>
            <CFormSelect
              id="srt-status"
              size="sm"
              value={status}
              onChange={(e) => {
                setStatus(e.target.value as StatusSurat | '');
                setHalaman(1);
              }}
              style={{ width: '14rem' }}
            >
              <option value="">Semua status</option>
              {PILIHAN_STATUS.map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
            </CFormSelect>
          </div>
          <div>
            <label htmlFor="srt-jenis" className="form-label small mb-1">
              Jenis
            </label>
            <CFormSelect
              id="srt-jenis"
              size="sm"
              value={jenis}
              onChange={(e) => {
                setJenis(e.target.value as JenisSurat | '');
                setHalaman(1);
              }}
              style={{ width: '12rem' }}
            >
              <option value="">Semua jenis</option>
              {PILIHAN_JENIS.map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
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
                setStatus('');
                setJenis('');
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
            placeholderCari="Nomor surat, nama siswa, atau template"
            kunci={(s) => s.id}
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

      {dibuka && !form && (
        <DetailSuratModal
          key={dibuka}
          id={dibuka}
          roles={roles}
          onTutup={() => setDibuka(null)}
          onUbah={(detail) => setForm({ detail })}
        />
      )}
      {form && (
        <ModalFormSurat
          key={form.detail?.id ?? 'baru'}
          {...(form.detail ? { detail: form.detail } : {})}
          onTutup={() => setForm(null)}
          onSimpan={(id) => {
            setForm(null);
            setDibuka(id);
          }}
        />
      )}
    </>
  );
}
