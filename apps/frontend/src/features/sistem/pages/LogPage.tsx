import {
  CAlert, CBadge, CButton, CCard, CCardBody, CCol, CFormInput, CFormLabel, CFormSelect, CRow, CSpinner, CTable,
} from '@coreui/react';
import type { AuditLogBaris } from '@siakad/shared-types';
import { useQuery } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { ambil, ApiError } from '../../../lib/api-client';
import { NAMA_ROLE, NAMA_UNIT } from '../../../lib/enums';
import { hariIniWib } from '../../keuangan/laporan';
import {
  AKSI_AUDIT_PILIHAN,
  MODUL_AUDIT_PILIHAN,
  paramAuditLog,
  rentang30HariWib,
  tanggalMundurWib,
  UNIT_AUDIT_PILIHAN,
  waktuAuditWib,
  warnaAksiAudit,
} from '../audit';
import { AuditDetailModal } from '../components/AuditDetailModal';

const pesanGalat = (e: unknown) => (e instanceof ApiError ? e.message : 'Terjadi kesalahan pada server');
const BATAS = 20;

/**
 * YAY-06 (`/yayasan/audit-log`) & ADM-56 (`/admin/audit-log`) - PRM-01 / K-02, diperbarui BUG-04 & UX-05.
 * Layar baca saja atas seluruh `schema_yayasan.audit_log` lintas jenjang dengan ringkasan manusiawi dan modal diff.
 */
export function LogPage() {
  const [searchParams] = useSearchParams();
  const bawaan30 = rentang30HariWib();

  const [unit, setUnit] = useState('');
  const [modul, setModul] = useState('');
  const [aksi, setAksi] = useState('');
  const [cari, setCari] = useState('');
  const [cariTunda, setCariTunda] = useState('');
  const [dari, setDari] = useState(() => searchParams.get('dari') ?? bawaan30.dari);
  const [sampai, setSampai] = useState(() => searchParams.get('sampai') ?? bawaan30.sampai);
  const [halaman, setHalaman] = useState(1);
  const [detail, setDetail] = useState<AuditLogBaris | null>(null);

  useEffect(() => {
    const t = setTimeout(() => {
      setCariTunda(cari);
      setHalaman(1);
    }, 300);
    return () => clearTimeout(t);
  }, [cari]);

  const params = paramAuditLog({ unit, modul, aksi, q: cariTunda, dari, sampai, page: halaman, limit: BATAS });
  const q = useQuery({
    queryKey: ['YAYASAN', 'audit-log', params],
    queryFn: () => ambil<AuditLogBaris[]>('/audit-log', { jenjang: null, params }),
    placeholderData: (sebelumnya) => sebelumnya,
  });

  const baris = q.data?.data ?? [];
  const meta = q.data?.meta;

  function setPresetTanggal(jenis: 'hari-ini' | '7' | '30' | 'semua') {
    const kini = hariIniWib();
    if (jenis === 'hari-ini') {
      setDari(kini);
      setSampai(kini);
    } else if (jenis === '7') {
      setDari(tanggalMundurWib(7));
      setSampai(kini);
    } else if (jenis === '30') {
      setDari(tanggalMundurWib(30));
      setSampai(kini);
    } else {
      setDari('');
      setSampai('');
    }
    setHalaman(1);
  }

  function resetFilter() {
    const r = rentang30HariWib();
    setUnit('');
    setModul('');
    setAksi('');
    setCari('');
    setCariTunda('');
    setDari(r.dari);
    setSampai(r.sampai);
    setHalaman(1);
  }

  return (
    <>
      <div className="d-flex justify-content-between align-items-center flex-wrap gap-2 mb-3">
        <div>
          <h4 className="mb-0">Audit Log Sistem</h4>
          <div className="small text-body-secondary">Catatan aktivitas lintas jenjang dengan ringkasan perubahan (nilai sensitif disembunyikan).</div>
        </div>
        <CButton size="sm" color="secondary" variant="outline" onClick={() => void q.refetch()} disabled={q.isFetching}>
          {q.isFetching && <CSpinner size="sm" className="me-1" />}Muat Ulang
        </CButton>
      </div>

      <CCard className="mb-3">
        <CCardBody>
          <div className="d-flex flex-wrap align-items-center gap-2 mb-3">
            <span className="small text-body-secondary">Rentang cepat:</span>
            <CButton size="sm" color="secondary" variant={dari === hariIniWib() && sampai === hariIniWib() ? undefined : 'outline'} onClick={() => setPresetTanggal('hari-ini')}>
              Hari Ini
            </CButton>
            <CButton size="sm" color="secondary" variant={dari === tanggalMundurWib(7) ? undefined : 'outline'} onClick={() => setPresetTanggal('7')}>
              7 Hari
            </CButton>
            <CButton size="sm" color="secondary" variant={dari === tanggalMundurWib(30) ? undefined : 'outline'} onClick={() => setPresetTanggal('30')}>
              30 Hari
            </CButton>
            <CButton size="sm" color="secondary" variant={dari === '' && sampai === '' ? undefined : 'outline'} onClick={() => setPresetTanggal('semua')}>
              Semua Waktu
            </CButton>
          </div>

          <CRow className="g-2 align-items-end">
            <CCol sm={6} md={2}>
              <CFormLabel htmlFor="log-unit" className="small mb-1">Unit</CFormLabel>
              <CFormSelect id="log-unit" size="sm" value={unit} onChange={(e) => { setUnit(e.target.value); setHalaman(1); }}>
                <option value="">Semua unit</option>
                {UNIT_AUDIT_PILIHAN.map((u) => <option key={u.value} value={u.value}>{u.label}</option>)}
              </CFormSelect>
            </CCol>
            <CCol sm={6} md={2}>
              <CFormLabel htmlFor="log-modul" className="small mb-1">Modul</CFormLabel>
              <CFormSelect id="log-modul" size="sm" value={modul} onChange={(e) => { setModul(e.target.value); setHalaman(1); }}>
                <option value="">Semua modul</option>
                {MODUL_AUDIT_PILIHAN.map((m) => <option key={m.value} value={m.value}>{m.label}</option>)}
              </CFormSelect>
            </CCol>
            <CCol sm={6} md={2}>
              <CFormLabel htmlFor="log-aksi" className="small mb-1">Jenis Aksi</CFormLabel>
              <CFormSelect id="log-aksi" size="sm" value={aksi} onChange={(e) => { setAksi(e.target.value); setHalaman(1); }}>
                <option value="">Semua aksi</option>
                {AKSI_AUDIT_PILIHAN.map((a) => <option key={a.value} value={a.value}>{a.label}</option>)}
              </CFormSelect>
            </CCol>
            <CCol sm={6} md={2}>
              <CFormLabel htmlFor="log-cari" className="small mb-1">Pelaku / Entitas</CFormLabel>
              <CFormInput id="log-cari" size="sm" placeholder="Nama, username, tabel" value={cari} onChange={(e) => setCari(e.target.value)} />
            </CCol>
            <CCol sm={6} md={2}>
              <CFormLabel htmlFor="log-dari" className="small mb-1">Dari Tanggal</CFormLabel>
              <CFormInput id="log-dari" size="sm" type="date" value={dari} onChange={(e) => { setDari(e.target.value); setHalaman(1); }} />
            </CCol>
            <CCol sm={6} md={2}>
              <CFormLabel htmlFor="log-sampai" className="small mb-1">Sampai Tanggal</CFormLabel>
              <CFormInput id="log-sampai" size="sm" type="date" value={sampai} onChange={(e) => { setSampai(e.target.value); setHalaman(1); }} />
            </CCol>
            <CCol xs={12} className="d-flex justify-content-end mt-2">
              <CButton size="sm" color="secondary" variant="outline" onClick={resetFilter}>Reset Filter</CButton>
            </CCol>
          </CRow>
        </CCardBody>
      </CCard>

      {q.isError && <CAlert color="danger">{pesanGalat(q.error)}</CAlert>}

      <CCard>
        <CCardBody>
          {q.isLoading ? <CSpinner size="sm" /> : (
            <CTable small responsive hover className="mb-2 align-middle">
              <thead>
                <tr>
                  <th>Waktu (WIB)</th>
                  <th>Pelaku</th>
                  <th>Unit</th>
                  <th>Aktivitas</th>
                  <th>Modul &amp; Entitas</th>
                  <th className="text-center">Detail</th>
                </tr>
              </thead>
              <tbody>
                {baris.length === 0 && (
                  <tr><td colSpan={6} className="text-center text-body-secondary py-4">Tidak ada catatan audit log yang cocok pada rentang ini.</td></tr>
                )}
                {baris.map((b) => {
                  const unitTampil = b.unit_jenjang === 'YAYASAN' ? 'Yayasan' : (NAMA_UNIT[b.unit_jenjang] ?? b.unit_jenjang);
                  return (
                    <tr key={b.id}>
                      <td className="text-nowrap small">{waktuAuditWib(b.created_at)}</td>
                      <td>
                        <div className="fw-semibold">{b.nama_lengkap ?? 'Sistem Otomatis'}</div>
                        <div className="small text-body-secondary">
                          {b.username ? `@${b.username}` : b.ip_address ?? '-'}
                          {b.role_pelaku.length > 0 ? ` · ${NAMA_ROLE[b.role_pelaku[0] as keyof typeof NAMA_ROLE] ?? b.role_pelaku[0]}` : ''}
                        </div>
                      </td>
                      <td>
                        <CBadge color="secondary">{unitTampil}</CBadge>
                      </td>
                      <td>
                        <div className="d-flex align-items-center gap-2 flex-wrap mb-1">
                          <CBadge color={warnaAksiAudit(b.aksi)}>{b.label_aksi}</CBadge>
                        </div>
                        <div className="small">{b.ringkasan}</div>
                      </td>
                      <td className="small">
                        <div className="fw-medium">{b.label_modul}</div>
                        <div className="text-body-secondary">{b.label_tabel}</div>
                      </td>
                      <td className="text-center">
                        <CButton size="sm" color="info" variant="outline" onClick={() => setDetail(b)}>Lihat</CButton>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </CTable>
          )}
          {meta && meta.total_pages > 1 && (
            <div className="d-flex justify-content-between align-items-center">
              <span className="small text-body-secondary">Halaman {meta.page} dari {meta.total_pages} ({meta.total} log)</span>
              <div className="d-flex gap-2">
                <CButton size="sm" color="secondary" variant="outline" disabled={halaman <= 1} onClick={() => setHalaman((h) => h - 1)}>Sebelumnya</CButton>
                <CButton size="sm" color="secondary" variant="outline" disabled={halaman >= meta.total_pages} onClick={() => setHalaman((h) => h + 1)}>Berikutnya</CButton>
              </div>
            </div>
          )}
        </CCardBody>
      </CCard>

      {detail && <AuditDetailModal detail={detail} onClose={() => setDetail(null)} />}
    </>
  );
}
