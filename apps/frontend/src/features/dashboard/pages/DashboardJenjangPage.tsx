import CIcon from '@coreui/icons-react';
import { cilCalendarCheck, cilEducation, cilMoney, cilPeople, cilSchool, cilStar } from '@coreui/icons';
import { CAlert, CCol, CRow, CSpinner, CTable } from '@coreui/react';
import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { host } from '../../../app/host';
import { hasRole } from '../../../lib/access';
import { useSesi } from '../../auth/sesi';
import { PanelCard } from '../../../components/ui/PanelCard';
import { StatCard } from '../../../components/ui/StatCard';
import { ApiError } from '../../../lib/api-client';
import { NAMA_UNIT } from '../../../lib/enums';
import { rupiah } from '../../keuangan/keuangan';
import { dashboardJenjang } from '../api';
import { judulRincian, kolomKunci, labelKunci, susunPengingat, tampilNilai, tampilPersen } from '../dashboard';

const pesanGalat = (e: unknown) => (e instanceof ApiError ? e.message : 'Terjadi kesalahan pada server');
const tanggal = (iso: string) => new Date(`${iso}T00:00:00`).toLocaleDateString('id-ID', { weekday: 'short', day: 'numeric', month: 'short' });

/**
 * ADM-01 Dashboard Jenjang (USL-030). Satu sekolah satu dashboard: SMK TR dan SMK BM masing-masing punya sendiri, dengan rincian per
 * peminatan (unit lain: per tingkat). Admin Jenjang melihat data master dan kehadiran; Kepala Sekolah menambah rata-rata nilai, tunggakan,
 * tren kehadiran, dan rapor menunggu. Tanpa grafik sampai GAP-24 dijawab (ADM-01 Aturan). Semua angka dari server (PLAN §7.2).
 */
export function DashboardJenjangPage() {
  const unit = NAMA_UNIT[host.jenjang ?? 'YAYASAN'] ?? '';
  const q = useQuery({ queryKey: [host.jenjang ?? 'YAYASAN', 'dashboard', 'jenjang'], queryFn: dashboardJenjang });
  const me = useSesi((s) => s.me);
  // Tautan hanya ke halaman yang boleh dibuka role ini: Guru dan Kelas milik Admin Jenjang, Siswa juga TU/KS, Tagihan juga Bendahara/KS.
  const aj = me !== null && hasRole(me, ['SUPER_ADMIN', 'ADMIN_JENJANG'], host.jenjang);
  const d = q.data?.data;
  const eks = d?.eksekutif;
  const pengingat = d ? susunPengingat(d.pintasan) : [];

  return (
    <>
      <h4 className="mb-1">Dashboard {unit}</h4>
      {d && (
        <p className="text-body-secondary mb-3">
          {d.tahun_ajaran && d.semester ? `${d.tahun_ajaran} · ${d.semester}` : 'Belum ada semester aktif'}
        </p>
      )}
      {q.isLoading && <CSpinner size="sm" />}
      {q.isError && <CAlert color="danger">{pesanGalat(q.error)}</CAlert>}

      {pengingat.map((p) => (
        <CAlert key={p.kode} color={p.warna} className="py-2">
          {p.teks} {(aj || p.kode === 'rapor') && <Link to={p.tautan}>Buka</Link>}
        </CAlert>
      ))}

      {d && (
        <>
          <CRow className="mb-1">
            <CCol sm={6} lg={3} className="mb-3">
              <StatCard label="Siswa Aktif" nilai={d.kartu.siswa_aktif} satuan="Siswa" warna="info" ikon={cilPeople} tautan="/admin/siswa" />
            </CCol>
            <CCol sm={6} lg={3} className="mb-3">
              <StatCard label="Guru" nilai={d.kartu.guru_aktif} satuan="Guru" warna="success" ikon={cilEducation} tautan={aj ? '/admin/guru' : undefined} />
            </CCol>
            <CCol sm={6} lg={3} className="mb-3">
              <StatCard label="Kelas / Rombel" nilai={`${d.kartu.kelas_aktif} / ${d.kartu.rombel_aktif}`} warna="warning" ikon={cilSchool} tautan={aj ? '/admin/kelas' : undefined} />
            </CCol>
            <CCol sm={6} lg={3} className="mb-3">
              <StatCard
                label={`Kehadiran Hari Ini`}
                nilai={tampilPersen(d.kehadiran.persen_hadir)}
                satuan={d.kehadiran.persen_hadir === null ? 'belum diisi' : `${d.kehadiran.tidak_hadir} tidak hadir`}
                warna="danger"
                ikon={cilCalendarCheck}
                tautan="/admin/absensi/rekap"
              />
            </CCol>
          </CRow>

          {eks && (
            <CRow className="mb-1">
              <CCol sm={6} lg={3} className="mb-3">
                <StatCard label="Rata-rata Nilai" nilai={tampilNilai(eks.rata_nilai)} warna="info" ikon={cilStar} />
              </CCol>
              <CCol sm={6} lg={3} className="mb-3">
                <StatCard label="Total Tunggakan" nilai={rupiah(eks.tunggakan_total)} warna="danger" ikon={cilMoney} tautan="/admin/keuangan/tagihan" />
              </CCol>
            </CRow>
          )}

          <PanelCard judul={judulRincian(d.dasar_rincian)}>
            {d.rincian.length === 0 ? (
              <p className="text-body-secondary mb-0">Belum ada siswa yang ditempatkan di rombel semester aktif.</p>
            ) : (
              <CTable small bordered responsive className="mb-0">
                <thead>
                  <tr>
                    <th>{kolomKunci(d.dasar_rincian)}</th>
                    <th className="text-end">Siswa</th>
                    <th className="text-end">Rombel</th>
                    <th className="text-end">Hadir Hari Ini</th>
                    {eks && <th className="text-end">Rata-rata Nilai</th>}
                    {eks && <th className="text-end">Tunggakan</th>}
                  </tr>
                </thead>
                <tbody>
                  {d.rincian.map((r) => (
                    <tr key={r.kunci}>
                      <td>{labelKunci(d.dasar_rincian, r.kunci)}</td>
                      <td className="text-end">{r.siswa}</td>
                      <td className="text-end">{r.rombel}</td>
                      <td className="text-end">{tampilPersen(r.persen_hadir)}</td>
                      {eks && <td className="text-end">{tampilNilai(r.rata_nilai)}</td>}
                      {eks && <td className="text-end">{rupiah(r.tunggakan ?? 0)}</td>}
                    </tr>
                  ))}
                </tbody>
              </CTable>
            )}
            {d.belum_ditempatkan > 0 && (
              <p className="small text-body-secondary mt-2 mb-0">
                <CIcon icon={cilPeople} size="sm" className="me-1" />
                {d.belum_ditempatkan} siswa aktif belum ditempatkan di rombel semester aktif, jadi belum masuk rincian di atas.{' '}
                {aj && <Link to="/admin/rombel">Atur Penempatan Rombel →</Link>}
              </p>
            )}
          </PanelCard>

          {eks && (
            <PanelCard judul="Tren Kehadiran 7 Hari">
              <CTable small bordered responsive className="mb-0">
                <thead>
                  <tr>
                    <th>Tanggal</th>
                    <th className="text-end">Tercatat</th>
                    <th className="text-end">Hadir</th>
                    <th className="text-end">Persen Hadir</th>
                  </tr>
                </thead>
                <tbody>
                  {eks.tren_kehadiran.map((t) => (
                    <tr key={t.tanggal}>
                      <td>{tanggal(t.tanggal)}</td>
                      <td className="text-end">{t.tercatat}</td>
                      <td className="text-end">{t.hadir}</td>
                      <td className="text-end">{tampilPersen(t.persen_hadir)}</td>
                    </tr>
                  ))}
                </tbody>
              </CTable>
            </PanelCard>
          )}
        </>
      )}
    </>
  );
}
