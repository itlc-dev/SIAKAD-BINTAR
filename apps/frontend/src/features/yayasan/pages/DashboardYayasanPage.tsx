import {
  cilCommentBubble,
  cilMoney,
  cilPeople,
  cilWallet,
} from '@coreui/icons';
import { CAlert, CBadge, CButton, CCol, CRow, CSpinner, CTable } from '@coreui/react';
import type { Jenjang } from '@siakad/shared-types';
import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { aksesSemuaJenjang, urlUnit } from '../../../app/portal';
import { PanelCard } from '../../../components/ui/PanelCard';
import { StatCard } from '../../../components/ui/StatCard';
import { ApiError } from '../../../lib/api-client';
import { angkaIndonesia } from '../../../lib/format';
import { useSesi } from '../../auth/sesi';
import { daftarPengaduanYayasan } from '../../pengaduan/api';
import { tanggalMundurWib } from '../../sistem/audit';
import { dashboardYayasan } from '../api';
import { formatPersenKehadiran, formatPukulWib, LABEL_SINGKAT_JENJANG, rupiahString } from '../yayasan';

const pesanGalat = (err: unknown): string =>
  err instanceof ApiError ? err.message : 'Terjadi kesalahan pada server';

/**
 * YAY-01 · Dasbor Yayasan (`/yayasan/dasbor`, Portal Yayasan `admin.`, YAYASAN & SUPER_ADMIN, `UX-WF-B14`).
 * 1 baris 4 KPI eksekutif + sinyal pengaduan terbuka agar tabel 6 unit langsung tampil above the fold.
 */
export function DashboardYayasanPage() {
  const me = useSesi((s) => s.me);
  const bisaBukaUnit = (jenjang: Jenjang) => me !== null && (aksesSemuaJenjang(me) || me.jenjang.includes(jenjang));
  const tampilKolomUnit = me !== null && (aksesSemuaJenjang(me) || me.jenjang.length > 0);
  const q = useQuery({
    queryKey: ['YAYASAN', 'dashboard-yayasan'],
    queryFn: dashboardYayasan,
  });
  const pengaduanBaruQ = useQuery({
    queryKey: ['YAYASAN', 'pengaduan', 'ringkas-baru'],
    queryFn: () => daftarPengaduanYayasan({ status: 'BARU', limit: 1 }),
    retry: false,
  });
  const pengaduanProsesQ = useQuery({
    queryKey: ['YAYASAN', 'pengaduan', 'ringkas-diproses'],
    queryFn: () => daftarPengaduanYayasan({ status: 'DIPROSES', limit: 1 }),
    retry: false,
  });

  const d = q.data?.data;
  const totalPengaduanTerbuka = (pengaduanBaruQ.data?.meta?.total ?? 0) + (pengaduanProsesQ.data?.meta?.total ?? 0);

  return (
    <>
      <div className="d-flex flex-wrap justify-content-between align-items-start gap-2 mb-3">
        <div>
          <h4 className="mb-1">Dasbor Yayasan</h4>
          <p className="text-body-secondary small mb-0">
            Ringkasan lintas 6 unit jenjang Yayasan Pendidikan Bina Taruna
            {d ? ` · Diperbarui pukul ${formatPukulWib(d.diperbarui_pada)}` : ''}
          </p>
        </div>
        <div className="d-flex flex-wrap gap-2">
          <Link to="/yayasan/keuangan" className="btn btn-sm btn-outline-primary">
            Laporan Keuangan
          </Link>
          <Link to="/yayasan/pengaduan" className="btn btn-sm btn-outline-primary">
            Pengaduan{totalPengaduanTerbuka > 0 ? ` (${angkaIndonesia(totalPengaduanTerbuka)})` : ''}
          </Link>
          <Link to="/yayasan/audit-log" className="btn btn-sm btn-outline-secondary">
            Audit Log
          </Link>
          <CButton size="sm" color="secondary" variant="outline" disabled={q.isFetching} onClick={() => void q.refetch()}>
            {q.isFetching ? <CSpinner size="sm" className="me-1" /> : null}
            Muat Ulang
          </CButton>
        </div>
      </div>

      {q.isLoading && <CSpinner size="sm" className="mb-3" />}
      {q.isError && (
        <CAlert color="danger" className="d-flex justify-content-between align-items-center">
          <span>{pesanGalat(q.error)}</span>
          <CButton size="sm" color="danger" variant="outline" onClick={() => void q.refetch()}>
            Coba Lagi
          </CButton>
        </CAlert>
      )}

      {d && (
        <>
          <CRow className="mb-2">
            <CCol sm={6} lg={3} className="mb-3">
              <StatCard
                label="Total Siswa Aktif"
                nilai={angkaIndonesia(d.ringkasan.total_siswa_aktif)}
                satuan={`Guru ${angkaIndonesia(d.ringkasan.total_guru)} · Staf ${angkaIndonesia(d.ringkasan.total_staf)}`}
                warna="info"
                ikon={cilPeople}
              />
            </CCol>
            <CCol sm={6} lg={3} className="mb-3">
              <StatCard
                label="Pendapatan Bulan Ini"
                nilai={rupiahString(d.ringkasan.pendapatan_bulan_ini)}
                warna="success"
                ikon={cilMoney}
                tautan="/yayasan/keuangan"
              />
            </CCol>
            <CCol sm={6} lg={3} className="mb-3">
              <StatCard
                label="Total Tunggakan Aktif"
                nilai={rupiahString(d.ringkasan.total_tunggakan)}
                warna="danger"
                ikon={cilWallet}
                tautan="/yayasan/keuangan"
              />
            </CCol>
            <CCol sm={6} lg={3} className="mb-3">
              <StatCard
                label="Pengaduan Terbuka"
                nilai={angkaIndonesia(totalPengaduanTerbuka)}
                satuan="Baru & Diproses"
                warna={totalPengaduanTerbuka > 0 ? 'warning' : 'success'}
                ikon={cilCommentBubble}
                tautan="/yayasan/pengaduan"
              />
            </CCol>
          </CRow>

          <div className="d-flex flex-wrap align-items-center gap-3 small text-body-secondary mb-3 px-1">
            <span>Rata-rata Kehadiran: <strong className="text-body">{formatPersenKehadiran(d.ringkasan.rata_kehadiran_persen)}</strong></span>
            <span>·</span>
            <span>Akun Aktif: <strong className="text-body">{angkaIndonesia(d.ringkasan_sistem.total_user_aktif)}</strong></span>
            <span>·</span>
            <Link to={`/yayasan/audit-log?dari=${tanggalMundurWib(1)}`} className="text-decoration-none">
              Aktivitas Audit 24 Jam: <strong>{angkaIndonesia(d.ringkasan_sistem.audit_log_24_jam)} peristiwa</strong> →
            </Link>
          </div>

          <PanelCard judul="Ringkasan Per Unit Jenjang">
            <div className="table-responsive">
              <CTable small bordered striped hover className="align-middle mb-0">
                <thead>
                  <tr>
                    <th>Unit Jenjang</th>
                    <th className="text-end">Siswa Aktif</th>
                    <th className="text-end">Guru</th>
                    <th className="text-end">Staf</th>
                    <th className="text-end">Pendapatan Bulan Ini</th>
                    <th className="text-end">Tunggakan</th>
                    <th className="text-end">Kehadiran</th>
                    {tampilKolomUnit && <th className="text-center" style={{ width: '7.5rem' }}>Portal Unit</th>}
                  </tr>
                </thead>
                <tbody>
                  {d.per_jenjang.map((row) => (
                    <tr key={row.jenjang}>
                      <td>
                        <CBadge color="secondary" className="me-2">{LABEL_SINGKAT_JENJANG[row.jenjang]}</CBadge>
                        <span className="fw-medium">{row.nama_jenjang}</span>
                      </td>
                      <td className="text-end">{angkaIndonesia(row.siswa_aktif)}</td>
                      <td className="text-end">{angkaIndonesia(row.guru_aktif)}</td>
                      <td className="text-end">{angkaIndonesia(row.staf_aktif)}</td>
                      <td className="text-end">{rupiahString(row.pendapatan_bulan_ini)}</td>
                      <td className="text-end">{rupiahString(row.total_tunggakan)}</td>
                      <td className="text-end">{formatPersenKehadiran(row.kehadiran_persen)}</td>
                      {tampilKolomUnit && (
                        <td className="text-center">
                          {bisaBukaUnit(row.jenjang) ? (
                            <a
                              href={urlUnit(row.jenjang, '/admin')}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="btn btn-sm btn-outline-primary"
                            >
                              Buka ↗
                            </a>
                          ) : (
                            <span className="text-body-secondary">-</span>
                          )}
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr className="table-light fw-semibold">
                    <td>Total Yayasan</td>
                    <td className="text-end">{angkaIndonesia(d.ringkasan.total_siswa_aktif)}</td>
                    <td className="text-end">{angkaIndonesia(d.ringkasan.total_guru)}</td>
                    <td className="text-end">{angkaIndonesia(d.ringkasan.total_staf)}</td>
                    <td className="text-end">{rupiahString(d.ringkasan.pendapatan_bulan_ini)}</td>
                    <td className="text-end">{rupiahString(d.ringkasan.total_tunggakan)}</td>
                    <td className="text-end">{formatPersenKehadiran(d.ringkasan.rata_kehadiran_persen)}</td>
                    {tampilKolomUnit && <td />}
                  </tr>
                </tfoot>
              </CTable>
            </div>
            <p className="small text-body-secondary mt-2 mb-0">
              Data agregat di-cache server selama 5 menit.
              {tampilKolomUnit && <> Klik <strong>Buka ↗</strong> untuk membuka dasbor unit pada tab baru.</>}
            </p>
          </PanelCard>

          <PanelCard
            judul="Statistik PPDB Lintas Jenjang"
            aksi={
              <div className="d-flex gap-2">
                <CBadge color="info">Pendaftar: {angkaIndonesia(d.ppdb.total_pendaftar)}</CBadge>
                <CBadge color="success">Diterima: {angkaIndonesia(d.ppdb.diterima)}</CBadge>
                <CBadge color="danger">Ditolak: {angkaIndonesia(d.ppdb.ditolak)}</CBadge>
              </div>
            }
          >
            <div className="table-responsive">
              <CTable small bordered hover className="align-middle mb-0">
                <thead>
                  <tr>
                    <th>Unit Jenjang</th>
                    <th className="text-end">Total Pendaftar</th>
                    <th className="text-end">Diterima / Daftar Ulang</th>
                    <th className="text-end">Ditolak</th>
                  </tr>
                </thead>
                <tbody>
                  {d.ppdb.per_jenjang.map((row) => (
                    <tr key={row.jenjang}>
                      <td>
                        <CBadge color="secondary" className="me-2">{LABEL_SINGKAT_JENJANG[row.jenjang]}</CBadge>
                        {row.nama_jenjang}
                      </td>
                      <td className="text-end">{angkaIndonesia(row.total_pendaftar)}</td>
                      <td className="text-end">{angkaIndonesia(row.diterima)}</td>
                      <td className="text-end">{angkaIndonesia(row.ditolak)}</td>
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr className="table-light fw-semibold">
                    <td>Total PPDB</td>
                    <td className="text-end">{angkaIndonesia(d.ppdb.total_pendaftar)}</td>
                    <td className="text-end">{angkaIndonesia(d.ppdb.diterima)}</td>
                    <td className="text-end">{angkaIndonesia(d.ppdb.ditolak)}</td>
                  </tr>
                </tfoot>
              </CTable>
            </div>
          </PanelCard>
        </>
      )}
    </>
  );
}
