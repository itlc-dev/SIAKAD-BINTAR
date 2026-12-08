import { cilMoney, cilNotes, cilPeople, cilWallet } from '@coreui/icons';
import { CAlert, CBadge, CButton, CCol, CFormInput, CRow, CSpinner, CTable } from '@coreui/react';
import { JENJANG_LIST, type Jenjang } from '@siakad/shared-types';
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { aksesSemuaJenjang, urlUnit } from '../../../app/portal';
import { KopLaporanCetak, TandaTanganLaporanCetak } from '../../../components/ui/KopLaporanCetak';
import { PanelCard } from '../../../components/ui/PanelCard';
import { StatCard } from '../../../components/ui/StatCard';
import { ApiError } from '../../../lib/api-client';
import { unduhCsv } from '../../../lib/download';
import { angkaIndonesia, tanggalIndonesia } from '../../../lib/format';
import { useSesi } from '../../auth/sesi';
import { presetRentangKeuanganWib, type PresetPeriodeKeuangan } from '../../keuangan/laporan';
import { laporanKeuanganYayasan } from '../api';
import {
  barisCsvKeuanganYayasan,
  CSS_CETAK_KEUANGAN_YAYASAN,
  formatTanggalPukulWib,
  keQueryKeuangan,
  LABEL_SINGKAT_JENJANG,
  labelBulanPendek,
  rupiahMatriks,
  rupiahString,
  tahunSekarangWib,
  validasiFilterKeuangan,
  type FilterKeuanganYayasan,
} from '../yayasan';

const pesanGalat = (err: unknown): string =>
  err instanceof ApiError ? err.message : 'Terjadi kesalahan pada server';

/**
 * YAY-05 · Laporan Keuangan Yayasan (`/yayasan/keuangan`, Portal Yayasan `admin.`, YAYASAN & SUPER_ADMIN).
 * Rekap pendapatan, tunggakan, siswa menunggak, dan tren bulanan lintas 6 jenjang (`GET /keuangan/laporan/yayasan`).
 */
export function KeuanganYayasanPage() {
  const me = useSesi((s) => s.me);
  const bisaBukaUnit = (jenjang: Jenjang) => me !== null && (aksesSemuaJenjang(me) || me.jenjang.includes(jenjang));
  const tampilKolomUnit = me !== null && (aksesSemuaJenjang(me) || me.jenjang.length > 0);
  const tahunBawaan = String(tahunSekarangWib());
  const awalFilter: FilterKeuanganYayasan = { tahun: tahunBawaan, dari: '', sampai: '' };

  const [isian, setIsian] = useState<FilterKeuanganYayasan>(awalFilter);
  const [terapan, setTerapan] = useState<FilterKeuanganYayasan>(awalFilter);
  const [galatFilter, setGalatFilter] = useState<string | null>(null);

  const params = keQueryKeuangan(terapan);
  const q = useQuery({
    queryKey: ['YAYASAN', 'laporan-keuangan-yayasan', params],
    queryFn: () => laporanKeuanganYayasan(params),
  });

  const d = q.data?.data;

  function terapkanFilter() {
    const galat = validasiFilterKeuangan(isian);
    setGalatFilter(galat);
    if (!galat) setTerapan({ ...isian });
  }

  function resetFilter() {
    setGalatFilter(null);
    setIsian(awalFilter);
    setTerapan(awalFilter);
  }

  function pilihPreset(p: PresetPeriodeKeuangan) {
    if (p === 'tahun_ini') {
      resetFilter();
      return;
    }
    const r = presetRentangKeuanganWib(p);
    const baru: FilterKeuanganYayasan = { tahun: '', dari: r.dari, sampai: r.sampai };
    setGalatFilter(null);
    setIsian(baru);
    setTerapan(baru);
  }

  function eksporCsv() {
    if (!d) return;
    unduhCsv(`laporan-keuangan-yayasan-${d.dari}-sd-${d.sampai}.csv`, barisCsvKeuanganYayasan(d));
  }

  return (
    <div className="laporan-keuangan-cetak">
      <style>{CSS_CETAK_KEUANGAN_YAYASAN}</style>

      <div className="d-flex flex-wrap justify-content-between align-items-start gap-2 mb-3 d-print-none">
        <div>
          <h4 className="mb-1">Laporan Keuangan Yayasan</h4>
          <p className="text-body-secondary small mb-0">
            {d
              ? `Periode ${tanggalIndonesia(d.dari)} s.d. ${tanggalIndonesia(d.sampai)} · Diperbarui ${formatTanggalPukulWib(d.diperbarui_pada)}`
              : 'Rekap pendapatan, tunggakan, dan tren bulanan seluruh unit jenjang'}
          </p>
        </div>
        <div className="d-flex flex-wrap gap-2">
          <CButton size="sm" color="success" variant="outline" disabled={!d} onClick={eksporCsv}>
            Unduh CSV
          </CButton>
          <CButton size="sm" color="primary" variant="outline" disabled={!d} onClick={() => window.print()}>
            Cetak (A4 Landscape)
          </CButton>
        </div>
      </div>

      <div className="d-print-none">
        <PanelCard judul="Filter Periode" aksi={null}>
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
          <div className="d-flex flex-wrap align-items-end gap-3">
            <div>
              <label htmlFor="yay-keu-tahun" className="form-label small mb-1">
                Tahun
              </label>
              <CFormInput
                id="yay-keu-tahun"
                size="sm"
                inputMode="numeric"
                maxLength={4}
                placeholder={tahunBawaan}
                value={isian.tahun}
                onChange={(e) => setIsian((s) => ({ ...s, tahun: e.target.value.replace(/\D/g, '').slice(0, 4) }))}
                style={{ width: '6.5rem' }}
              />
            </div>
            <div>
              <label htmlFor="yay-keu-dari" className="form-label small mb-1">
                Dari Tanggal (opsional)
              </label>
              <CFormInput
                id="yay-keu-dari"
                size="sm"
                type="date"
                value={isian.dari}
                onChange={(e) => setIsian((s) => ({ ...s, dari: e.target.value }))}
                style={{ width: '10.5rem' }}
              />
            </div>
            <div>
              <label htmlFor="yay-keu-sampai" className="form-label small mb-1">
                Sampai Tanggal (opsional)
              </label>
              <CFormInput
                id="yay-keu-sampai"
                size="sm"
                type="date"
                value={isian.sampai}
                onChange={(e) => setIsian((s) => ({ ...s, sampai: e.target.value }))}
                style={{ width: '10.5rem' }}
              />
            </div>
            <div className="d-flex gap-2">
              <CButton size="sm" color="primary" disabled={q.isFetching} onClick={terapkanFilter}>
                Terapkan
              </CButton>
              <CButton size="sm" color="secondary" variant="outline" disabled={q.isFetching} onClick={resetFilter}>
                Reset
              </CButton>
            </div>
          </div>
          {galatFilter && <CAlert color="warning" className="mt-2 mb-0 py-2 small">{galatFilter}</CAlert>}
          <p className="small text-body-secondary mt-2 mb-0">
            Kosongkan tanggal untuk menampilkan satu tahun penuh. Rentang tanggal kustom maksimal 36 bulan.
          </p>
        </PanelCard>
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
          <KopLaporanCetak judul="LAPORAN KEUANGAN YAYASAN" periode={`${tanggalIndonesia(d.dari)} s.d. ${tanggalIndonesia(d.sampai)} (WIB)`} yayasan />

          <CRow className="mb-1 d-print-none">
            <CCol sm={6} lg={3} className="mb-3">
              <StatCard
                label="Total Pendapatan"
                nilai={rupiahString(d.ringkasan.total_pendapatan)}
                warna="success"
                ikon={cilMoney}
              />
            </CCol>
            <CCol sm={6} lg={3} className="mb-3">
              <StatCard
                label="Total Tunggakan"
                nilai={rupiahString(d.ringkasan.total_tunggakan)}
                warna="danger"
                ikon={cilWallet}
              />
            </CCol>
            <CCol sm={6} lg={3} className="mb-3">
              <StatCard
                label="Siswa Menunggak"
                nilai={angkaIndonesia(d.ringkasan.total_siswa_menunggak)}
                satuan="Siswa"
                warna="warning"
                ikon={cilPeople}
              />
            </CCol>
            <CCol sm={6} lg={3} className="mb-3">
              <StatCard
                label="Jumlah Transaksi"
                nilai={angkaIndonesia(d.ringkasan.jumlah_transaksi)}
                satuan="Transaksi"
                warna="info"
                ikon={cilNotes}
              />
            </CCol>
          </CRow>

          <div className="d-none d-print-block cetak-blok-utuh mb-3">
            <CTable small bordered className="mb-0">
              <thead>
                <tr className="table-light">
                  <th>Total Pendapatan</th>
                  <th className="text-end">Total Tunggakan</th>
                  <th className="text-end">Siswa Menunggak</th>
                  <th className="text-end">Jumlah Transaksi</th>
                </tr>
              </thead>
              <tbody>
                <tr className="fw-semibold">
                  <td>{rupiahString(d.ringkasan.total_pendapatan)}</td>
                  <td className="text-end">{rupiahString(d.ringkasan.total_tunggakan)}</td>
                  <td className="text-end">{angkaIndonesia(d.ringkasan.total_siswa_menunggak)}</td>
                  <td className="text-end">{angkaIndonesia(d.ringkasan.jumlah_transaksi)}</td>
                </tr>
              </tbody>
            </CTable>
          </div>

          <PanelCard judul="Rekap Keuangan Per Jenjang">
            <div className="table-responsive">
              <CTable small bordered striped hover className="align-middle mb-0">
                <thead>
                  <tr>
                    <th>Unit Jenjang</th>
                    <th className="text-end">Pendapatan</th>
                    <th className="text-end">Tunggakan (s.d. {tanggalIndonesia(d.sampai)})</th>
                    <th className="text-end">Siswa Menunggak</th>
                    <th className="text-end">Transaksi</th>
                    {tampilKolomUnit && <th className="text-center d-print-none" style={{ width: '8rem' }}>Detail Unit</th>}
                  </tr>
                </thead>
                <tbody>
                  {d.per_jenjang.map((row) => (
                    <tr key={row.jenjang}>
                      <td>
                        <CBadge color="secondary" className="me-2">{LABEL_SINGKAT_JENJANG[row.jenjang]}</CBadge>
                        <span className="fw-medium">{row.nama_jenjang}</span>
                      </td>
                      <td className="text-end">{rupiahString(row.pendapatan)}</td>
                      <td className="text-end">{rupiahString(row.tunggakan)}</td>
                      <td className="text-end">{angkaIndonesia(row.siswa_menunggak)}</td>
                      <td className="text-end">{angkaIndonesia(row.jumlah_transaksi)}</td>
                      {tampilKolomUnit && (
                        <td className="text-center d-print-none">
                          {bisaBukaUnit(row.jenjang) ? (
                            <a
                              href={urlUnit(row.jenjang, '/admin/keuangan/tagihan')}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="btn btn-sm btn-outline-primary"
                            >
                              Tagihan ↗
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
                    <td className="text-end">{rupiahString(d.ringkasan.total_pendapatan)}</td>
                    <td className="text-end">{rupiahString(d.ringkasan.total_tunggakan)}</td>
                    <td className="text-end">{angkaIndonesia(d.ringkasan.total_siswa_menunggak)}</td>
                    <td className="text-end">{angkaIndonesia(d.ringkasan.jumlah_transaksi)}</td>
                    {tampilKolomUnit && <td className="d-print-none" />}
                  </tr>
                </tfoot>
              </CTable>
            </div>
            <p className="small text-body-secondary mt-2 mb-0">
              Angka berasal dari transaksi kasir yang tercatat.
            </p>
          </PanelCard>

          <PanelCard judul="Tren Pendapatan Bulanan Per Jenjang">
            {d.tren_bulanan.length === 0 ? (
              <p className="text-body-secondary mb-0">Tidak ada data tren bulanan pada periode ini.</p>
            ) : (
              <div className="table-responsive">
                <CTable small bordered striped hover className="align-middle mb-0">
                  <thead>
                    <tr>
                      <th>Bulan</th>
                      {JENJANG_LIST.map((j) => (
                        <th key={j} className="text-end">{LABEL_SINGKAT_JENJANG[j]}</th>
                      ))}
                      <th className="text-end">Total Bulan</th>
                    </tr>
                  </thead>
                  <tbody>
                    {d.tren_bulanan.map((row) => (
                      <tr key={row.bulan}>
                        <td className="fw-medium text-nowrap">{labelBulanPendek(row.bulan)}</td>
                        {JENJANG_LIST.map((j) => (
                          <td key={j} className="text-end text-nowrap">{rupiahMatriks(row.per_jenjang[j])}</td>
                        ))}
                        <td className="text-end fw-semibold text-nowrap">{rupiahString(row.total)}</td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot>
                    <tr className="table-light fw-semibold">
                      <td>Total Periode</td>
                      {JENJANG_LIST.map((j) => {
                        const unit = d.per_jenjang.find((u) => u.jenjang === j);
                        return (
                          <td key={j} className="text-end text-nowrap">
                            {rupiahString(unit?.pendapatan ?? '0')}
                          </td>
                        );
                      })}
                      <td className="text-end text-nowrap">{rupiahString(d.ringkasan.total_pendapatan)}</td>
                    </tr>
                  </tfoot>
                </CTable>
              </div>
            )}
            <p className="small text-body-secondary mt-2 mb-0">
              Angka berasal dari transaksi kasir yang tercatat. Tanda <code>-</code> menandakan belum ada penerimaan pada bulan tersebut.
            </p>
          </PanelCard>

          <TandaTanganLaporanCetak jabatan="Bendahara Yayasan" />
        </>
      )}
    </div>
  );
}
