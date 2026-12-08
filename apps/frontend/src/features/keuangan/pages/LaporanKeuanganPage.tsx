import { cilCalendarCheck, cilMoney, cilNotes, cilPeople, cilWallet } from '@coreui/icons';
import { CAlert, CBadge, CButton, CCol, CFormInput, CNav, CNavItem, CNavLink, CRow, CSpinner, CTable } from '@coreui/react';
import type { LaporanHarianResponse, LaporanRingkasanKeuanganResponse } from '@siakad/shared-types';
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { host } from '../../../app/host';
import { KopLaporanCetak, TandaTanganLaporanCetak } from '../../../components/ui/KopLaporanCetak';
import { PanelCard } from '../../../components/ui/PanelCard';
import { StatCard } from '../../../components/ui/StatCard';
import { ApiError } from '../../../lib/api-client';
import { unduhCsv } from '../../../lib/download';
import { angkaIndonesia, tanggalIndonesia } from '../../../lib/format';
import { formatPukulWib, rupiahString } from '../../yayasan/yayasan';
import { laporanHarian, laporanRingkasan } from '../api';
import {
  barisCsvHarian,
  barisCsvRingkasan,
  CSS_CETAK_LAPORAN_KEUANGAN,
  hariIniWib,
  jumlahNominalString,
  labelStatusShift,
  presetRentangKeuanganWib,
  rentangBulanIniWib,
  tanggalKalenderSah,
  validasiRentangRingkasan,
  type FilterRingkasan,
  type PresetPeriodeKeuangan,
} from '../laporan';

const pesanGalat = (err: unknown): string => (err instanceof ApiError ? err.message : 'Terjadi kesalahan pada server');

/**
 * KSR-07A · Laporan Keuangan Unit (`/admin/keuangan/laporan`). Baca-saja untuk BENDAHARA, KEPALA_SEKOLAH, ADMIN_JENJANG.
 * Tab Harian: penerimaan per shift dan per jenis tagihan (shift yang masih berjalan dipisahkan dari total).
 * Tab Ringkasan: penerimaan periode, tunggakan unit, dispensasi aktif, dan siswa dengan tunggakan terbesar.
 */
export function LaporanKeuanganPage() {
  const [tab, setTab] = useState<'harian' | 'ringkasan'>('harian');
  return (
    <div className="laporan-keuangan-cetak">
      <style>{CSS_CETAK_LAPORAN_KEUANGAN}</style>
      <h4 className="mb-3 d-print-none">Laporan Keuangan</h4>
      <CNav variant="tabs" className="mb-3 d-print-none">
        <CNavItem>
          <CNavLink href="#" active={tab === 'harian'} onClick={(e) => { e.preventDefault(); setTab('harian'); }}>Harian</CNavLink>
        </CNavItem>
        <CNavItem>
          <CNavLink href="#" active={tab === 'ringkasan'} onClick={(e) => { e.preventDefault(); setTab('ringkasan'); }}>Ringkasan &amp; Tunggakan</CNavLink>
        </CNavItem>
      </CNav>
      {tab === 'harian' ? <TabHarian /> : <TabRingkasan />}
    </div>
  );
}

function AksiLaporan(p: { adaData: boolean; onCsv: () => void }) {
  return (
    <div className="d-flex flex-wrap gap-2 d-print-none">
      <CButton size="sm" color="success" variant="outline" disabled={!p.adaData} onClick={p.onCsv}>Unduh CSV</CButton>
      <CButton size="sm" color="primary" variant="outline" disabled={!p.adaData} onClick={() => window.print()}>Cetak (A4)</CButton>
    </div>
  );
}

function BlokGalat(p: { galat: unknown; onUlang: () => void }) {
  return (
    <CAlert color="danger" className="d-flex justify-content-between align-items-center">
      <span>{pesanGalat(p.galat)}</span>
      <CButton size="sm" color="danger" variant="outline" onClick={p.onUlang}>Coba Lagi</CButton>
    </CAlert>
  );
}

function TabelPerJenis(p: { data: { jenis_tagihan: string; total: string; jumlah_transaksi: number }[]; kosong: string }) {
  if (p.data.length === 0) return <p className="text-body-secondary mb-0">{p.kosong}</p>;
  const totalNominal = jumlahNominalString(p.data.map((j) => j.total));
  const totalTransaksi = p.data.reduce((a, j) => a + j.jumlah_transaksi, 0);
  return (
    <div className="table-responsive">
      <CTable small bordered striped hover className="align-middle mb-0">
        <thead>
          <tr>
            <th>Jenis Tagihan</th>
            <th className="text-end">Total Penerimaan</th>
            <th className="text-end">Transaksi</th>
          </tr>
        </thead>
        <tbody>
          {p.data.map((j) => (
            <tr key={j.jenis_tagihan}>
              <td>{j.jenis_tagihan}</td>
              <td className="text-end">{rupiahString(j.total)}</td>
              <td className="text-end">{angkaIndonesia(j.jumlah_transaksi)}</td>
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr className="table-light fw-semibold">
            <td>Total Penerimaan</td>
            <td className="text-end">{rupiahString(totalNominal)}</td>
            <td className="text-end">{angkaIndonesia(totalTransaksi)}</td>
          </tr>
        </tfoot>
      </CTable>
    </div>
  );
}

function TabHarian() {
  const jenjang = host.jenjang ?? 'YAYASAN';
  const [tanggal, setTanggal] = useState(hariIniWib());
  const sah = tanggalKalenderSah(tanggal);

  const q = useQuery({
    queryKey: [jenjang, 'laporan-keuangan', 'harian', tanggal],
    queryFn: () => laporanHarian(tanggal),
    enabled: sah,
  });
  const d: LaporanHarianResponse | undefined = sah ? q.data?.data : undefined;
  const shiftBerjalan = d ? d.per_shift.filter((s) => !s.masuk_laporan) : [];

  return (
    <>
      <div className="d-print-none">
        <PanelCard judul="Pilih Tanggal">
          <div className="d-flex flex-wrap align-items-end justify-content-between gap-3">
            <div>
              <label htmlFor="lap-harian-tanggal" className="form-label small mb-1">Tanggal</label>
              <CFormInput
                id="lap-harian-tanggal"
                size="sm"
                type="date"
                value={tanggal}
                invalid={!sah}
                onChange={(e) => setTanggal(e.target.value)}
                style={{ width: '10.5rem' }}
              />
            </div>
            <AksiLaporan adaData={d !== undefined} onCsv={() => d && unduhCsv(`laporan-harian-${d.tanggal}.csv`, barisCsvHarian(d))} />
          </div>
          {!sah && <CAlert color="warning" className="mt-2 mb-0 py-2 small">Pilih tanggal yang valid.</CAlert>}
          {d && <p className="small text-body-secondary mt-2 mb-0">Laporan penerimaan tanggal {tanggalIndonesia(d.tanggal)} (WIB).</p>}
        </PanelCard>
      </div>

      {sah && q.isLoading && <CSpinner size="sm" className="mb-3" />}
      {sah && q.isError && <BlokGalat galat={q.error} onUlang={() => void q.refetch()} />}

      {d && (
        <>
          <KopLaporanCetak judul="LAPORAN PENERIMAAN KEUANGAN HARIAN" periode={`${tanggalIndonesia(d.tanggal)} (WIB)`} />

          {d.catatan_shift_terbuka && <CAlert color="warning" className="py-2 d-print-none">{d.catatan_shift_terbuka}</CAlert>}
          <CRow className="mb-1 d-print-none">
            <CCol sm={6} lg={3} className="mb-3">
              <StatCard label="Total Penerimaan" nilai={rupiahString(d.ringkasan.total_penerimaan)} warna="success" ikon={cilMoney} />
            </CCol>
            <CCol sm={6} lg={3} className="mb-3">
              <StatCard label="Jumlah Transaksi" nilai={angkaIndonesia(d.ringkasan.jumlah_transaksi)} satuan="Transaksi" warna="info" ikon={cilNotes} />
            </CCol>
            <CCol sm={6} lg={3} className="mb-3">
              <StatCard label="Shift Ditutup" nilai={angkaIndonesia(d.ringkasan.jumlah_shift_tutup)} satuan="Shift" warna="success" ikon={cilCalendarCheck} />
            </CCol>
            <CCol sm={6} lg={3} className="mb-3">
              <StatCard label="Shift Berjalan" nilai={angkaIndonesia(d.ringkasan.jumlah_shift_buka)} satuan="Shift" warna="warning" ikon={cilWallet} />
            </CCol>
          </CRow>

          <div className="d-none d-print-block cetak-blok-utuh mb-3">
            <CTable small bordered className="mb-0">
              <thead>
                <tr className="table-light">
                  <th>Total Penerimaan (Shift Ditutup)</th>
                  <th className="text-end">Jumlah Transaksi</th>
                  <th className="text-end">Shift Ditutup</th>
                  <th className="text-end">Shift Berjalan</th>
                </tr>
              </thead>
              <tbody>
                <tr className="fw-semibold">
                  <td>{rupiahString(d.ringkasan.total_penerimaan)}</td>
                  <td className="text-end">{angkaIndonesia(d.ringkasan.jumlah_transaksi)}</td>
                  <td className="text-end">{angkaIndonesia(d.ringkasan.jumlah_shift_tutup)}</td>
                  <td className="text-end">{angkaIndonesia(d.ringkasan.jumlah_shift_buka)}</td>
                </tr>
              </tbody>
            </CTable>
          </div>

          <PanelCard judul="Rekap Per Shift">
            {d.per_shift.length === 0 ? (
              <p className="text-body-secondary mb-0">Tidak ada shift kasir pada tanggal ini.</p>
            ) : (
              <div className="table-responsive">
                <CTable small bordered striped hover className="align-middle mb-0">
                  <thead>
                    <tr>
                      <th>Petugas</th>
                      <th>Buka</th>
                      <th>Tutup</th>
                      <th className="text-end">Saldo Awal</th>
                      <th className="text-end">Saldo Akhir</th>
                      <th className="text-end">Penerimaan</th>
                      <th className="text-end">Transaksi</th>
                      <th className="text-center">Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {d.per_shift.map((s) => {
                      const st = labelStatusShift(s.status_shift);
                      return (
                        <tr key={s.id_shift}>
                          <td className="kolom-cetak-wrap">
                            <div className="fw-medium">{s.nama_petugas}</div>
                            {s.catatan_penutupan && <small className="text-body-secondary">{s.catatan_penutupan}</small>}
                          </td>
                          <td className="text-nowrap kolom-cetak-wrap">{formatPukulWib(s.waktu_buka)}</td>
                          <td className="text-nowrap kolom-cetak-wrap">{s.waktu_tutup ? formatPukulWib(s.waktu_tutup) : '-'}</td>
                          <td className="text-end text-nowrap">{rupiahString(s.saldo_awal)}</td>
                          <td className="text-end text-nowrap">{s.saldo_akhir === null ? '-' : rupiahString(s.saldo_akhir)}</td>
                          <td className="text-end text-nowrap">{rupiahString(s.total_penerimaan)}</td>
                          <td className="text-end">{angkaIndonesia(s.jumlah_transaksi)}</td>
                          <td className="text-center">
                            <CBadge color={st.warna}>{st.teks}</CBadge>
                            {!s.masuk_laporan && <div className="small text-body-secondary">belum masuk total</div>}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                  <tfoot>
                    <tr className="table-light fw-semibold">
                      <td colSpan={5}>Total Masuk Laporan (Shift Ditutup)</td>
                      <td className="text-end text-nowrap">{rupiahString(d.ringkasan.total_penerimaan)}</td>
                      <td className="text-end">{angkaIndonesia(d.ringkasan.jumlah_transaksi)}</td>
                      <td />
                    </tr>
                    {shiftBerjalan.length > 0 && (
                      <tr className="fst-italic text-body-secondary">
                        <td colSpan={5}>Shift Berjalan (Belum Masuk Total)</td>
                        <td className="text-end text-nowrap">{rupiahString(jumlahNominalString(shiftBerjalan.map((s) => s.total_penerimaan)))}</td>
                        <td className="text-end">{angkaIndonesia(shiftBerjalan.reduce((a, s) => a + s.jumlah_transaksi, 0))}</td>
                        <td />
                      </tr>
                    )}
                  </tfoot>
                </CTable>
              </div>
            )}
            <p className="small text-body-secondary mt-2 mb-0">Shift yang belum ditutup tidak termasuk dalam total penerimaan laporan harian.</p>
          </PanelCard>

          <PanelCard judul="Penerimaan Per Jenis Tagihan">
            <TabelPerJenis data={d.per_jenis} kosong="Belum ada penerimaan dari shift yang ditutup pada tanggal ini." />
          </PanelCard>

          <TandaTanganLaporanCetak />
        </>
      )}
    </>
  );
}

function TabRingkasan() {
  const jenjang = host.jenjang ?? 'YAYASAN';
  const location = useLocation();
  const pathTagihan = location.pathname.startsWith('/kasir') ? '/kasir/tagihan' : '/admin/keuangan/tagihan';
  const awal: FilterRingkasan = rentangBulanIniWib();
  const [isian, setIsian] = useState<FilterRingkasan>(awal);
  const [terapan, setTerapan] = useState<FilterRingkasan>(awal);
  const [galatFilter, setGalatFilter] = useState<string | null>(null);

  const q = useQuery({
    queryKey: [jenjang, 'laporan-keuangan', 'ringkasan', terapan],
    queryFn: () => laporanRingkasan(terapan.dari, terapan.sampai),
  });
  const d: LaporanRingkasanKeuanganResponse | undefined = q.data?.data;

  function terapkan() {
    const galat = validasiRentangRingkasan(isian);
    setGalatFilter(galat);
    if (!galat) setTerapan({ ...isian });
  }

  function pilihPreset(p: PresetPeriodeKeuangan) {
    const rentang = presetRentangKeuanganWib(p);
    setGalatFilter(null);
    setIsian(rentang);
    setTerapan(rentang);
  }

  function reset() {
    pilihPreset('bulan_ini');
  }

  return (
    <>
      <div className="d-print-none">
        <PanelCard judul="Filter Periode Penerimaan">
          <div className="d-flex flex-wrap gap-1 mb-2">
            {([
              ['bulan_ini', 'Bulan Ini'],
              ['bulan_lalu', 'Bulan Lalu'],
              ['triwulan', 'Triwulan'],
              ['tahun_ini', 'Tahun Ini'],
            ] as const).map(([kode, label]) => (
              <CButton key={kode} size="sm" color="secondary" variant="outline" disabled={q.isFetching} onClick={() => pilihPreset(kode)}>
                {label}
              </CButton>
            ))}
          </div>
          <div className="d-flex flex-wrap align-items-end justify-content-between gap-3">
            <div className="d-flex flex-wrap align-items-end gap-3">
              <div>
                <label htmlFor="lap-ring-dari" className="form-label small mb-1">Dari Tanggal</label>
                <CFormInput id="lap-ring-dari" size="sm" type="date" value={isian.dari} onChange={(e) => setIsian((s) => ({ ...s, dari: e.target.value }))} style={{ width: '10.5rem' }} />
              </div>
              <div>
                <label htmlFor="lap-ring-sampai" className="form-label small mb-1">Sampai Tanggal</label>
                <CFormInput id="lap-ring-sampai" size="sm" type="date" value={isian.sampai} onChange={(e) => setIsian((s) => ({ ...s, sampai: e.target.value }))} style={{ width: '10.5rem' }} />
              </div>
              <div className="d-flex gap-2">
                <CButton size="sm" color="primary" disabled={q.isFetching} onClick={terapkan}>Terapkan</CButton>
                <CButton size="sm" color="secondary" variant="outline" disabled={q.isFetching} onClick={reset}>Reset</CButton>
              </div>
            </div>
            <AksiLaporan adaData={d !== undefined} onCsv={() => d && unduhCsv(`ringkasan-keuangan-${d.dari}-sd-${d.sampai}.csv`, barisCsvRingkasan(d))} />
          </div>
          {galatFilter && <CAlert color="warning" className="mt-2 mb-0 py-2 small">{galatFilter}</CAlert>}
          {d && <p className="small text-body-secondary mt-2 mb-0">Penerimaan periode {tanggalIndonesia(d.dari)} s.d. {tanggalIndonesia(d.sampai)} (WIB).</p>}
        </PanelCard>
      </div>

      {q.isLoading && <CSpinner size="sm" className="mb-3" />}
      {q.isError && <BlokGalat galat={q.error} onUlang={() => void q.refetch()} />}

      {d && (
        <>
          <KopLaporanCetak judul="LAPORAN RINGKASAN & TUNGGAKAN KEUANGAN" periode={`${tanggalIndonesia(d.dari)} s.d. ${tanggalIndonesia(d.sampai)} (WIB)`} />

          <CRow className="mb-1 d-print-none">
            <CCol sm={6} lg={4} xl className="mb-3">
              <StatCard label="Total Penerimaan" nilai={rupiahString(d.total_penerimaan)} warna="success" ikon={cilMoney} />
            </CCol>
            <CCol sm={6} lg={4} xl className="mb-3">
              <StatCard label="Jumlah Transaksi" nilai={angkaIndonesia(d.jumlah_transaksi)} satuan="Transaksi" warna="info" ikon={cilNotes} />
            </CCol>
            <CCol sm={6} lg={4} xl className="mb-3">
              <StatCard label="Total Tunggakan" nilai={rupiahString(d.total_tunggakan)} warna="danger" ikon={cilWallet} />
            </CCol>
            <CCol sm={6} lg={6} xl className="mb-3">
              <StatCard label="Siswa Menunggak" nilai={angkaIndonesia(d.jumlah_siswa_menunggak)} satuan="Siswa" warna="warning" ikon={cilPeople} />
            </CCol>
            <CCol sm={6} lg={6} xl className="mb-3">
              <StatCard label="Dispensasi Kartu Aktif" nilai={angkaIndonesia(d.jumlah_dispensasi_aktif)} satuan="Siswa" warna="info" ikon={cilCalendarCheck} />
            </CCol>
          </CRow>

          <div className="d-none d-print-block cetak-blok-utuh mb-3">
            <CTable small bordered className="mb-0">
              <thead>
                <tr className="table-light">
                  <th>Total Penerimaan</th>
                  <th className="text-end">Transaksi</th>
                  <th className="text-end">Total Tunggakan</th>
                  <th className="text-end">Siswa Menunggak</th>
                  <th className="text-end">Dispensasi Aktif</th>
                </tr>
              </thead>
              <tbody>
                <tr className="fw-semibold">
                  <td>{rupiahString(d.total_penerimaan)}</td>
                  <td className="text-end">{angkaIndonesia(d.jumlah_transaksi)}</td>
                  <td className="text-end">{rupiahString(d.total_tunggakan)}</td>
                  <td className="text-end">{angkaIndonesia(d.jumlah_siswa_menunggak)}</td>
                  <td className="text-end">{angkaIndonesia(d.jumlah_dispensasi_aktif)}</td>
                </tr>
              </tbody>
            </CTable>
          </div>

          <PanelCard judul="Penerimaan Per Jenis Tagihan">
            <TabelPerJenis data={d.per_jenis} kosong="Tidak ada penerimaan pada periode ini." />
          </PanelCard>

          <PanelCard judul="Siswa dengan Tunggakan Terbesar (maks. 20)">
            {d.tunggakan_terbesar.length === 0 ? (
              <p className="text-body-secondary mb-0">Tidak ada tunggakan jatuh tempo.</p>
            ) : (
              <div className="table-responsive">
                <CTable small bordered striped hover className="align-middle mb-0">
                  <thead>
                    <tr>
                      <th>Nama</th>
                      <th>NIS</th>
                      <th>Rombel</th>
                      <th className="text-end">Tagihan Belum Lunas</th>
                      <th className="text-end">Total Tunggakan</th>
                      <th>Jatuh Tempo Terlama</th>
                    </tr>
                  </thead>
                  <tbody>
                    {d.tunggakan_terbesar.map((t) => (
                      <tr key={t.id_siswa}>
                        <td className="fw-medium kolom-cetak-wrap">
                          <Link
                            to={`${pathTagihan}?id_siswa=${encodeURIComponent(t.id_siswa)}`}
                            className="d-print-none text-decoration-none"
                            title="Lihat rincian tagihan siswa ini"
                          >
                            {t.nama_siswa}
                          </Link>
                          <span className="d-none d-print-inline">{t.nama_siswa}</span>
                        </td>
                        <td>{t.nis ?? '-'}</td>
                        <td>{t.nama_rombel ?? '-'}</td>
                        <td className="text-end">{angkaIndonesia(t.jumlah_tagihan)}</td>
                        <td className="text-end text-nowrap">{rupiahString(t.total_tunggakan)}</td>
                        <td className="text-nowrap">{tanggalIndonesia(t.jatuh_tempo_terlama)}</td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot>
                    <tr className="table-light fw-semibold">
                      <td colSpan={3}>Total ({d.tunggakan_terbesar.length} Siswa Teratas)</td>
                      <td className="text-end">{angkaIndonesia(d.tunggakan_terbesar.reduce((a, t) => a + t.jumlah_tagihan, 0))}</td>
                      <td className="text-end text-nowrap">{rupiahString(jumlahNominalString(d.tunggakan_terbesar.map((t) => t.total_tunggakan)))}</td>
                      <td />
                    </tr>
                  </tfoot>
                </CTable>
              </div>
            )}
            <p className="small text-body-secondary mt-2 mb-0">
              Tunggakan dihitung dari seluruh tagihan berstatus belum bayar atau sebagian yang jatuh tempo sampai hari ini dan tidak dipengaruhi filter periode.
              Definisi ini mencakup semua kategori tagihan, sehingga bisa berbeda dari tunggakan SPP yang menentukan kartu ujian.
            </p>
          </PanelCard>

          <TandaTanganLaporanCetak />
        </>
      )}
    </>
  );
}
