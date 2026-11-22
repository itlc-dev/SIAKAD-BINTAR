import {
  CAlert, CBadge, CButton, CCard, CCardBody, CCol, CFormInput, CFormLabel, CFormSelect, CModal, CModalBody, CModalFooter,
  CModalHeader, CModalTitle, CRow, CSpinner, CTable,
} from '@coreui/react';
import type { AuditLogBaris } from '@siakad/shared-types';
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { ambil, ApiError } from '../../../lib/api-client';
import { AKSI_AUDIT_PILIHAN, formatJsonAudit, MODUL_AUDIT_PILIHAN, paramAuditLog, waktuAuditWib, warnaAksiAudit } from '../audit';

const pesanGalat = (e: unknown) => (e instanceof ApiError ? e.message : 'Terjadi kesalahan pada server');
const BATAS = 20;

/**
 * YAY-06 (`/yayasan/audit-log`) & ADM-56 (`/admin/audit-log`) — PRM-01 / K-02.
 * Layar baca saja atas seluruh `schema_yayasan.audit_log` lintas jenjang untuk `DEVELOPER` dan `SUPER_ADMIN`.
 */
export function LogPage() {
  const [modul, setModul] = useState('');
  const [aksi, setAksi] = useState('');
  const [tabelTarget, setTabelTarget] = useState('');
  const [dari, setDari] = useState('');
  const [sampai, setSampai] = useState('');
  const [halaman, setHalaman] = useState(1);
  const [detail, setDetail] = useState<AuditLogBaris | null>(null);

  const params = paramAuditLog({ modul, aksi, tabel_target: tabelTarget, dari, sampai, page: halaman, limit: BATAS });
  const q = useQuery({
    queryKey: ['YAYASAN', 'audit-log', params],
    queryFn: () => ambil<AuditLogBaris[]>('/audit-log', { jenjang: null, params }),
    placeholderData: (sebelumnya) => sebelumnya,
  });

  const baris = q.data?.data ?? [];
  const meta = q.data?.meta;

  function resetFilter() {
    setModul('');
    setAksi('');
    setTabelTarget('');
    setDari('');
    setSampai('');
    setHalaman(1);
  }

  return (
    <>
      <div className="d-flex justify-content-between align-items-center mb-3">
        <div>
          <h4 className="mb-0">Audit Log Sistem</h4>
          <div className="small text-body-secondary">Catatan aktivitas lintas jenjang (baca saja, nilai sensitif disembunyikan).</div>
        </div>
        <CButton size="sm" color="secondary" variant="outline" onClick={() => void q.refetch()} disabled={q.isFetching}>
          {q.isFetching && <CSpinner size="sm" className="me-1" />}Muat Ulang
        </CButton>
      </div>

      <CCard className="mb-3">
        <CCardBody>
          <CRow className="g-2 align-items-end">
            <CCol sm={6} md={2}>
              <CFormLabel htmlFor="log-modul" className="small mb-1">Modul</CFormLabel>
              <CFormSelect id="log-modul" size="sm" value={modul} onChange={(e) => { setModul(e.target.value); setHalaman(1); }}>
                <option value="">Semua modul</option>
                {MODUL_AUDIT_PILIHAN.map((m) => <option key={m} value={m}>{m}</option>)}
              </CFormSelect>
            </CCol>
            <CCol sm={6} md={2}>
              <CFormLabel htmlFor="log-aksi" className="small mb-1">Aksi</CFormLabel>
              <CFormSelect id="log-aksi" size="sm" value={aksi} onChange={(e) => { setAksi(e.target.value); setHalaman(1); }}>
                <option value="">Semua aksi</option>
                {AKSI_AUDIT_PILIHAN.map((a) => <option key={a} value={a}>{a}</option>)}
              </CFormSelect>
            </CCol>
            <CCol sm={6} md={2}>
              <CFormLabel htmlFor="log-tabel" className="small mb-1">Tabel Target</CFormLabel>
              <CFormInput id="log-tabel" size="sm" placeholder="mis. users, staf" value={tabelTarget} onChange={(e) => { setTabelTarget(e.target.value); setHalaman(1); }} />
            </CCol>
            <CCol sm={6} md={2}>
              <CFormLabel htmlFor="log-dari" className="small mb-1">Dari Tanggal</CFormLabel>
              <CFormInput id="log-dari" size="sm" type="date" value={dari} onChange={(e) => { setDari(e.target.value); setHalaman(1); }} />
            </CCol>
            <CCol sm={6} md={2}>
              <CFormLabel htmlFor="log-sampai" className="small mb-1">Sampai Tanggal</CFormLabel>
              <CFormInput id="log-sampai" size="sm" type="date" value={sampai} onChange={(e) => { setSampai(e.target.value); setHalaman(1); }} />
            </CCol>
            <CCol sm={12} md={2} className="d-grid">
              <CButton size="sm" color="secondary" variant="outline" onClick={resetFilter}>Reset Filter</CButton>
            </CCol>
          </CRow>
        </CCardBody>
      </CCard>

      {q.isError && <CAlert color="danger">{pesanGalat(q.error)}</CAlert>}

      <CCard>
        <CCardBody>
          {q.isLoading ? <CSpinner size="sm" /> : (
            <CTable small responsive hover className="mb-2">
              <thead>
                <tr>
                  <th>Waktu</th>
                  <th>Pelaku</th>
                  <th>Aksi</th>
                  <th>Modul</th>
                  <th>Tabel Target</th>
                  <th>IP</th>
                  <th className="text-center">Detail</th>
                </tr>
              </thead>
              <tbody>
                {baris.length === 0 && (
                  <tr><td colSpan={7} className="text-center text-body-secondary py-4">Tidak ada catatan audit log yang cocok.</td></tr>
                )}
                {baris.map((b) => (
                  <tr key={b.id}>
                    <td className="text-nowrap small">{waktuAuditWib(b.created_at)}</td>
                    <td>
                      <div className="fw-semibold">{b.nama_lengkap ?? 'SYSTEM / Tidak dikenal'}</div>
                      {b.username && <div className="small text-body-secondary">@{b.username}</div>}
                    </td>
                    <td><CBadge color={warnaAksiAudit(b.aksi)}>{b.aksi}</CBadge></td>
                    <td><code>{b.modul ?? '-'}</code></td>
                    <td>
                      <code>{b.tabel_target ?? '-'}</code>
                      {b.id_record_target && <div className="small text-body-secondary text-truncate" style={{ maxWidth: 160 }} title={b.id_record_target}>{b.id_record_target}</div>}
                    </td>
                    <td className="small">{b.ip_address ?? '-'}</td>
                    <td className="text-center">
                      <CButton size="sm" color="info" variant="outline" onClick={() => setDetail(b)}>Lihat</CButton>
                    </td>
                  </tr>
                ))}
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

      {detail && (
        <CModal visible size="lg" scrollable onClose={() => setDetail(null)}>
          <CModalHeader><CModalTitle>Detail Audit Log · {detail.aksi}</CModalTitle></CModalHeader>
          <CModalBody>
            <dl className="row small mb-3">
              <dt className="col-sm-3">Waktu</dt><dd className="col-sm-9">{waktuAuditWib(detail.created_at)}</dd>
              <dt className="col-sm-3">Pelaku</dt><dd className="col-sm-9">{detail.nama_lengkap ?? '-'} {detail.username ? `(@${detail.username})` : ''}</dd>
              <dt className="col-sm-3">Modul / Tabel</dt><dd className="col-sm-9"><code>{detail.modul ?? '-'}</code> / <code>{detail.tabel_target ?? '-'}</code></dd>
              <dt className="col-sm-3">ID Record</dt><dd className="col-sm-9"><code>{detail.id_record_target ?? '-'}</code></dd>
              <dt className="col-sm-3">IP / User-Agent</dt><dd className="col-sm-9">{detail.ip_address ?? '-'} · {detail.user_agent ?? '-'}</dd>
            </dl>
            <CRow className="g-3">
              <CCol md={6}>
                <div className="fw-semibold small mb-1">Data Sebelum</div>
                <pre className="bg-body-tertiary border rounded p-2 small mb-0" style={{ maxHeight: 320, overflow: 'auto' }}>
                  {formatJsonAudit(detail.data_sebelum)}
                </pre>
              </CCol>
              <CCol md={6}>
                <div className="fw-semibold small mb-1">Data Sesudah</div>
                <pre className="bg-body-tertiary border rounded p-2 small mb-0" style={{ maxHeight: 320, overflow: 'auto' }}>
                  {formatJsonAudit(detail.data_sesudah)}
                </pre>
              </CCol>
            </CRow>
          </CModalBody>
          <CModalFooter>
            <CButton color="secondary" variant="outline" onClick={() => setDetail(null)}>Tutup</CButton>
          </CModalFooter>
        </CModal>
      )}
    </>
  );
}
