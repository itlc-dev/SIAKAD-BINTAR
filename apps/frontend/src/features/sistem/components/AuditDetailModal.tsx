import {
  CAlert, CBadge, CButton, CCol, CCollapse, CModal, CModalBody, CModalFooter, CModalHeader, CModalTitle, CRow, CTable, CTableBody,
  CTableDataCell, CTableHead, CTableHeaderCell, CTableRow,
} from '@coreui/react';
import type { AuditLogBaris } from '@siakad/shared-types';
import { useState } from 'react';
import { NAMA_ROLE, NAMA_UNIT } from '../../../lib/enums';
import { formatJsonAudit, ringkasUserAgent, susunDiffAudit, waktuAuditWib, warnaAksiAudit } from '../audit';

/**
 * Modal detail Audit Log yang ramah pengguna (UX-05):
 * menampilkan ringkasan, metadata 2 kolom dengan tombol salin UUID, tabel perubahan adaptif, dan JSON mentah terlipat.
 */
export function AuditDetailModal({ detail, onClose }: { detail: AuditLogBaris; onClose: () => void }) {
  const [lihatJson, setLihatJson] = useState(false);
  const [salinId, setSalinId] = useState(false);
  const [salinJson, setSalinJson] = useState(false);

  const diff = susunDiffAudit(detail);
  const labelUnit = detail.unit_jenjang === 'YAYASAN' ? 'Yayasan' : (NAMA_UNIT[detail.unit_jenjang] ?? detail.unit_jenjang);

  async function salin(teks: string, setOk: (v: boolean) => void) {
    try {
      await navigator.clipboard?.writeText(teks);
      setOk(true);
      setTimeout(() => setOk(false), 2000);
    } catch {
      // Clipboard tidak tersedia
    }
  }

  return (
    <CModal visible size="lg" scrollable onClose={onClose}>
      <CModalHeader>
        <CModalTitle className="d-flex align-items-center flex-wrap gap-2 fs-6">
          <CBadge color={warnaAksiAudit(detail.aksi)}>{detail.label_aksi}</CBadge>
          <CBadge color="secondary">{labelUnit}</CBadge>
          <span>{detail.label_tabel !== '-' ? detail.label_tabel : detail.label_modul}</span>
        </CModalTitle>
      </CModalHeader>

      <CModalBody>
        <CAlert color="light" className="border py-2 px-3 mb-3">
          <div className="small text-body-secondary">Ringkasan Aktivitas</div>
          <div className="fw-semibold">{detail.ringkasan}</div>
        </CAlert>

        {diff.alasan && (
          <CAlert color="info" className="py-2 px-3 mb-3 small">
            <strong>Alasan / Keterangan:</strong> {diff.alasan}
          </CAlert>
        )}

        <CRow className="g-2 small mb-3 border rounded p-2 mx-0 bg-body-tertiary">
          <CCol sm={6}>
            <div className="text-body-secondary">Waktu (WIB)</div>
            <div className="fw-medium">{waktuAuditWib(detail.created_at)}</div>
          </CCol>
          <CCol sm={6}>
            <div className="text-body-secondary">Pelaku</div>
            <div className="fw-medium">
              {detail.nama_lengkap ?? 'Sistem Otomatis'}
              {detail.username ? ` (@${detail.username})` : ''}
            </div>
            {detail.role_pelaku.length > 0 && (
              <div className="d-flex flex-wrap gap-1 mt-1">
                {detail.role_pelaku.map((r) => (
                  <CBadge key={r} color="secondary" className="fw-normal">{NAMA_ROLE[r as keyof typeof NAMA_ROLE] ?? r}</CBadge>
                ))}
              </div>
            )}
          </CCol>
          <CCol sm={6}>
            <div className="text-body-secondary">Modul &amp; Entitas</div>
            <div className="fw-medium">{detail.label_modul} · {detail.label_tabel}</div>
            <div className="text-body-secondary" style={{ fontSize: '0.75rem' }}>
              <code>{detail.modul ?? '-'}</code> / <code>{detail.tabel_target ?? '-'}</code>
            </div>
          </CCol>
          <CCol sm={6}>
            <div className="text-body-secondary">ID Record Target</div>
            {detail.id_record_target ? (
              <div className="d-flex align-items-center gap-2 flex-wrap">
                <code className="text-break">{detail.id_record_target}</code>
                <CButton size="sm" color="secondary" variant="outline" className="py-0 px-2" onClick={() => void salin(detail.id_record_target!, setSalinId)}>
                  {salinId ? 'Tersalin' : 'Salin'}
                </CButton>
              </div>
            ) : (
              <div>-</div>
            )}
          </CCol>
          <CCol sm={6}>
            <div className="text-body-secondary">Alamat IP</div>
            <div>{detail.ip_address ?? '-'}</div>
          </CCol>
          <CCol sm={6}>
            <div className="text-body-secondary">Perangkat / Sumber</div>
            <div title={detail.user_agent ?? undefined}>{ringkasUserAgent(detail.user_agent)}</div>
          </CCol>
        </CRow>

        <div className="fw-semibold small mb-2">
          {diff.mode === 'DIFF' && 'Rincian Perubahan Data'}
          {diff.mode === 'BARU_SAJA' && 'Data Tercatat'}
          {diff.mode === 'HAPUS_SAJA' && 'Data Sebelum Dihapus'}
          {diff.mode === 'KOSONG' && 'Data Perubahan'}
        </div>

        {diff.mode === 'KOSONG' && (
          <p className="small text-body-secondary border rounded p-2 mb-3">
            Tidak ada rincian atribut tersimpan untuk aktivitas ini (mis. akses baca teraudit atau perubahan teknis sistem).
          </p>
        )}

        {diff.mode === 'DIFF' && (
          <CTable small bordered hover responsive className="small mb-3 align-middle">
            <CTableHead>
              <CTableRow className="table-light">
                <CTableHeaderCell style={{ width: '28%' }}>Kolom</CTableHeaderCell>
                <CTableHeaderCell style={{ width: '36%' }}>Sebelum</CTableHeaderCell>
                <CTableHeaderCell style={{ width: '36%' }}>Sesudah</CTableHeaderCell>
              </CTableRow>
            </CTableHead>
            <CTableBody>
              {diff.baris.map((b) => (
                <CTableRow key={b.kolom}>
                  <CTableDataCell className="fw-medium">{b.label}</CTableDataCell>
                  <CTableDataCell className={b.berubah ? 'table-danger text-break' : 'text-break'}>{b.sebelum}</CTableDataCell>
                  <CTableDataCell className={b.berubah ? 'table-success text-break' : 'text-break'}>{b.sesudah}</CTableDataCell>
                </CTableRow>
              ))}
            </CTableBody>
          </CTable>
        )}

        {(diff.mode === 'BARU_SAJA' || diff.mode === 'HAPUS_SAJA') && (
          <CTable small bordered hover responsive className="small mb-3 align-middle">
            <CTableHead>
              <CTableRow className="table-light">
                <CTableHeaderCell style={{ width: '34%' }}>Kolom</CTableHeaderCell>
                <CTableHeaderCell>{diff.mode === 'BARU_SAJA' ? 'Nilai' : 'Nilai Terakhir'}</CTableHeaderCell>
              </CTableRow>
            </CTableHead>
            <CTableBody>
              {diff.baris.map((b) => (
                <CTableRow key={b.kolom}>
                  <CTableDataCell className="fw-medium">{b.label}</CTableDataCell>
                  <CTableDataCell className={diff.mode === 'HAPUS_SAJA' ? 'table-danger text-break' : 'text-break'}>
                    {diff.mode === 'BARU_SAJA' ? b.sesudah : b.sebelum}
                  </CTableDataCell>
                </CTableRow>
              ))}
            </CTableBody>
          </CTable>
        )}

        <div className="d-flex justify-content-between align-items-center">
          <CButton size="sm" color="secondary" variant="ghost" onClick={() => setLihatJson((v) => !v)}>
            {lihatJson ? 'Sembunyikan JSON Mentah ▴' : 'Lihat JSON Mentah (Teknis) ▾'}
          </CButton>
          {lihatJson && (
            <CButton
              size="sm"
              color="secondary"
              variant="outline"
              onClick={() => void salin(JSON.stringify({ sebelum: detail.data_sebelum, sesudah: detail.data_sesudah }, null, 2), setSalinJson)}
            >
              {salinJson ? 'JSON Tersalin ✓' : 'Salin JSON'}
            </CButton>
          )}
        </div>

        <CCollapse visible={lihatJson}>
          <CRow className="g-2 mt-2">
            <CCol md={6}>
              <div className="fw-semibold small mb-1">Data Sebelum</div>
              <pre className="bg-body-tertiary border rounded p-2 small mb-0" style={{ maxHeight: 240, overflow: 'auto' }}>
                {formatJsonAudit(detail.data_sebelum)}
              </pre>
            </CCol>
            <CCol md={6}>
              <div className="fw-semibold small mb-1">Data Sesudah</div>
              <pre className="bg-body-tertiary border rounded p-2 small mb-0" style={{ maxHeight: 240, overflow: 'auto' }}>
                {formatJsonAudit(detail.data_sesudah)}
              </pre>
            </CCol>
          </CRow>
        </CCollapse>
      </CModalBody>

      <CModalFooter>
        <CButton color="secondary" variant="outline" onClick={onClose}>Tutup</CButton>
      </CModalFooter>
    </CModal>
  );
}
