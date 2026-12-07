import { cilCalendar, cilCalendarCheck, cilMoney, cilSpreadsheet } from '@coreui/icons';
import { CAlert, CBadge, CCard, CCardBody, CCol, CRow, CSpinner } from '@coreui/react';
import type { StatusAksesKartu } from '@siakad/shared-types';
import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { host } from '../../../app/host';
import { PanelCard } from '../../../components/ui/PanelCard';
import { StatCard, type WarnaStatCard } from '../../../components/ui/StatCard';
import { ApiError } from '../../../lib/api-client';
import { tanggalIndonesia } from '../../../lib/format';
import { rupiah } from '../../keuangan/keuangan';
import { useAnakOrtu } from '../../orang-tua/AnakOrtuContext';
import { labelStatusKartu, namaJenisUjian } from '../../ujian/ujian';
import { dashboardSiswa } from '../api';

const pesanGalat = (e: unknown) => (e instanceof ApiError ? e.message : 'Terjadi kesalahan pada server');
const HARI_LABEL: Record<number, string> = {
  1: 'Senin',
  2: 'Selasa',
  3: 'Rabu',
  4: 'Kamis',
  5: 'Jumat',
  6: 'Sabtu',
  7: 'Minggu',
};

/**
 * SO-01 Beranda Portal Siswa & Orang Tua (ROLE-02).
 * Menampilkan ringkasan 4 pilar utama: jadwal hari ini, presensi bulan ini, status tagihan SPP, dan status rapor/transkrip.
 */
export function DashboardSiswaOrtuPage() {
  const jenjang = host.jenjang ?? 'YAYASAN';
  const { idSiswaAktif, siap } = useAnakOrtu();

  const q = useQuery({
    queryKey: [jenjang, 'dashboard', 'siswa', idSiswaAktif ?? 'saya'],
    queryFn: () => dashboardSiswa(idSiswaAktif),
    enabled: siap,
  });

  const d = q.data?.data;

  const nilaiRapor = (): { teks: string; satuan?: string; warna: WarnaStatCard } => {
    const r = d?.rapor_semester_ini;
    if (!r) return { teks: 'Belum ada', warna: 'info' };
    if (r.status_rapor !== 'DISETUJUI') {
      return {
        teks: r.status_rapor === 'DIAJUKAN' ? 'Diajukan' : 'Belum terbit',
        satuan: 'Menunggu KS',
        warna: 'info',
      };
    }
    if (r.spp_lunas === false) {
      return {
        teks: 'Tertahan SPP',
        satuan: 'Lunasi SPP',
        warna: 'warning',
      };
    }
    return {
      teks: r.rata_rata_nilai !== null ? r.rata_rata_nilai.toFixed(2) : 'Disetujui',
      satuan: r.rata_rata_nilai !== null ? 'rata-rata' : undefined,
      warna: 'success',
    };
  };

  const infoRapor = nilaiRapor();
  const totalTunggakan = d ? Number(d.tagihan.total_tunggakan) : 0;
  const labelKartu = d?.kartu_ujian.status_akses ? labelStatusKartu(d.kartu_ujian.status_akses as StatusAksesKartu) : null;

  return (
    <>
      <h4 className="mb-1">Beranda</h4>
      {d && (
        <p className="text-body-secondary mb-3">
          {d.siswa.nama_lengkap} · {d.siswa.nama_rombel ?? 'Belum ada rombel'}
          {d.tahun_ajaran && d.semester ? ` · ${d.tahun_ajaran} (${d.semester})` : ''}
        </p>
      )}

      {!siap && !q.isLoading && null}
      {siap && q.isLoading && <CSpinner size="sm" />}
      {q.isError && <CAlert color="danger">{pesanGalat(q.error)}</CAlert>}

      {d && (
        <>
          <CRow className="mb-1">
            <CCol sm={6} lg={3} className="mb-3">
              <StatCard
                label={`Jadwal ${HARI_LABEL[d.hari] ?? 'Hari Ini'}`}
                nilai={d.jadwal_hari_ini.length}
                satuan="mapel"
                warna="info"
                ikon={cilCalendar}
                tautan="/jadwal"
              />
            </CCol>
            <CCol sm={6} lg={3} className="mb-3">
              <StatCard
                label="Kehadiran Bulan Ini"
                nilai={d.presensi_bulan_ini.persen_hadir !== null ? `${d.presensi_bulan_ini.persen_hadir}%` : '-'}
                satuan={`${d.presensi_bulan_ini.hadir} hadir`}
                warna={d.presensi_bulan_ini.persen_hadir !== null && d.presensi_bulan_ini.persen_hadir < 80 ? 'warning' : 'success'}
                ikon={cilCalendarCheck}
                tautan="/presensi"
              />
            </CCol>
            <CCol sm={6} lg={3} className="mb-3">
              <StatCard
                label="Tagihan Belum Lunas"
                nilai={totalTunggakan > 0 ? rupiah(totalTunggakan) : 'Lunas'}
                satuan={d.tagihan.jumlah_belum_lunas > 0 ? `${d.tagihan.jumlah_belum_lunas} tagihan` : undefined}
                warna={totalTunggakan > 0 ? 'warning' : 'success'}
                ikon={cilMoney}
                tautan="/tagihan"
              />
            </CCol>
            <CCol sm={6} lg={3} className="mb-3">
              <StatCard
                label="Rapor Semester Ini"
                nilai={infoRapor.teks}
                satuan={infoRapor.satuan}
                warna={infoRapor.warna}
                ikon={cilSpreadsheet}
                tautan="/transkrip-nilai"
              />
            </CCol>
          </CRow>

          <CRow className="g-3">
            <CCol lg={7}>
              <PanelCard
                judul={`Jadwal Pelajaran · ${HARI_LABEL[d.hari] ?? 'Hari Ini'}`}
                aksi={<Link to="/jadwal" className="btn btn-sm btn-outline-primary">Jadwal Lengkap</Link>}
              >
                {d.jadwal_hari_ini.length === 0 ? (
                  <p className="text-body-secondary mb-0">Tidak ada jadwal pelajaran untuk hari ini.</p>
                ) : (
                  <div className="d-flex flex-column gap-2">
                    {d.jadwal_hari_ini.map((j) => (
                      <div key={j.id_jadwal} className="d-flex justify-content-between align-items-start border-bottom pb-2">
                        <div>
                          <div className="fw-semibold">{j.nama_mapel}</div>
                          <div className="small text-body-secondary">
                            {j.nama_guru} · {j.nama_ruangan ?? 'Ruang belum ditentukan'}
                          </div>
                        </div>
                        <div className="text-end small fw-medium text-nowrap ms-2">
                          <div>Jam {j.jam_ke}</div>
                          <div className="text-body-secondary">{j.jam_mulai}–{j.jam_selesai}</div>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </PanelCard>
            </CCol>

            <CCol lg={5}>
              <PanelCard judul="Ringkasan Akademik & Keuangan">
                <div className="small d-flex flex-column gap-2">
                  <div className="d-flex justify-content-between border-bottom pb-2">
                    <span className="text-body-secondary">Wali Kelas</span>
                    <span className="fw-medium">{d.siswa.nama_wali_kelas ?? '-'}</span>
                  </div>
                  <div className="d-flex justify-content-between border-bottom pb-2">
                    <span className="text-body-secondary">Rekap Presensi Bulan Ini</span>
                    <span>
                      H: <strong>{d.presensi_bulan_ini.hadir}</strong> · S: <strong>{d.presensi_bulan_ini.sakit}</strong> · I: <strong>{d.presensi_bulan_ini.izin}</strong> · A: <strong>{d.presensi_bulan_ini.alpha}</strong>
                    </span>
                  </div>
                  <div className="d-flex justify-content-between border-bottom pb-2">
                    <span className="text-body-secondary">Jatuh Tempo Terdekat</span>
                    <span className="fw-medium">
                      {d.tagihan.jatuh_tempo_terdekat ? tanggalIndonesia(d.tagihan.jatuh_tempo_terdekat) : '-'}
                    </span>
                  </div>
                  {d.kartu_ujian.ada_periode_aktif && (
                    <div className="d-flex justify-content-between align-items-center pt-1">
                      <span className="text-body-secondary">
                        Kartu {d.kartu_ujian.jenis_ujian ? namaJenisUjian(d.kartu_ujian.jenis_ujian) : 'Ujian'}
                      </span>
                      <div className="d-flex align-items-center gap-2">
                        {labelKartu && <CBadge color={labelKartu.warna}>{labelKartu.teks}</CBadge>}
                        <Link to="/kartu-ujian" className="btn btn-sm btn-outline-primary py-0 px-2">Buka</Link>
                      </div>
                    </div>
                  )}
                </div>

                {d.rapor_semester_ini?.status_rapor === 'DISETUJUI' && d.rapor_semester_ini.spp_lunas === false && (
                  <CAlert color="warning" className="mt-3 mb-0 py-2 small">
                    Rapor semester ini sudah disetujui Kepala Sekolah, namun nilai tertahan karena SPP semester belum lunas.{' '}
                    <Link to="/tagihan" className="alert-link">Lihat tagihan</Link>.
                  </CAlert>
                )}
              </PanelCard>

              <CCard className="mb-4">
                <CCardBody className="py-2 d-flex flex-wrap gap-2">
                  <Link to="/pengumuman" className="btn btn-sm btn-outline-secondary">Pengumuman</Link>
                  <Link to="/kalender" className="btn btn-sm btn-outline-secondary">Kalender Akademik</Link>
                  <Link to="/surat" className="btn btn-sm btn-outline-secondary">Surat Digital</Link>
                  <Link to="/pengaduan" className="btn btn-sm btn-outline-secondary">Pengaduan</Link>
                </CCardBody>
              </CCard>
            </CCol>
          </CRow>
        </>
      )}
    </>
  );
}
