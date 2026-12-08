import { CBadge, CCard, CCardBody, CCol, CRow } from '@coreui/react';
import type { PeriodeUjianBaris } from '@siakad/shared-types';
import { Link } from 'react-router-dom';
import { host } from '../../../app/host';
import { bolehBuka } from '../../../lib/access';
import { useSesi } from '../../auth/sesi';
import { susunLangkahUjian, type TahapAlurUjian } from '../ujian';

const CSS_ALUR_UJIAN = `
.alur-ujian-btn {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.625rem;
  width: 100%;
  height: 100%;
  padding: 0.625rem 0.75rem;
  border-radius: var(--cui-border-radius, 0.375rem);
  border: 1.5px solid var(--cui-border-color);
  background-color: var(--cui-body-bg);
  color: var(--cui-body-color);
  text-decoration: none;
  text-align: left;
  transition: border-color 0.15s ease, background-color 0.15s ease, box-shadow 0.15s ease, transform 0.12s ease;
}
a.alur-ujian-btn {
  cursor: pointer;
  box-shadow: 0 1px 2px rgba(0, 0, 0, 0.05);
}
a.alur-ujian-btn:hover {
  border-color: var(--cui-primary);
  background-color: var(--cui-tertiary-bg);
  box-shadow: 0 3px 8px rgba(0, 0, 0, 0.08);
  transform: translateY(-1px);
  color: var(--cui-body-color);
}
a.alur-ujian-btn:active {
  transform: translateY(0);
}
a.alur-ujian-btn:focus-visible {
  outline: 2px solid var(--cui-primary);
  outline-offset: 2px;
}
.alur-ujian-btn.is-aktif {
  border-color: var(--cui-primary);
  border-width: 2px;
  background-color: var(--cui-primary-bg-subtle, rgba(50, 31, 219, 0.08));
  box-shadow: 0 0 0 1px var(--cui-primary);
}
.alur-ujian-btn.is-selesai:not(.is-aktif) {
  border-color: var(--cui-success-border-subtle, rgba(46, 184, 92, 0.45));
}
a.alur-ujian-btn.is-selesai:not(.is-aktif):hover {
  border-color: var(--cui-success);
  background-color: var(--cui-success-bg-subtle, rgba(46, 184, 92, 0.08));
}
.alur-ujian-btn.is-terkunci {
  background-color: var(--cui-tertiary-bg);
  border-style: dashed;
  opacity: 0.72;
  cursor: not-allowed;
  box-shadow: none;
}
.alur-ujian-num {
  flex: none;
  width: 1.75rem;
  height: 1.75rem;
  border-radius: 50%;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  font-size: 0.8rem;
  font-weight: 700;
}
.alur-ujian-chevron {
  flex: none;
  font-size: 1.2rem;
  line-height: 1;
  opacity: 0.65;
  transition: transform 0.15s ease, opacity 0.15s ease;
}
a.alur-ujian-btn:hover .alur-ujian-chevron {
  opacity: 1;
  transform: translateX(2px);
}
`;

/**
 * Stepper 4 tahap kesiapan ujian (`UX-WF-B17`) berbentuk 4 kartu tombol interaktif sama lebar:
 * 1. Periode Ujian -> 2. Sesi, Ruang & Jadwal -> 3. Umumkan Penempatan -> 4. Cetak Kartu Ujian.
 * Langkah di luar wewenang peran pengguna ditampilkan sebagai kartu non-klik agar tidak menabrak 403.
 */
export function AlurKesiapanUjian(p: {
  periode: PeriodeUjianBaris | null;
  tahapAktif: TahapAlurUjian;
  jumlahSesi?: number;
  jumlahRuang?: number;
}) {
  const me = useSesi((s) => s.me);
  const langkah = susunLangkahUjian(p.periode, { jumlahSesi: p.jumlahSesi, jumlahRuang: p.jumlahRuang });

  return (
    <CCard className="mb-3 d-print-none">
      <style>{CSS_ALUR_UJIAN}</style>
      <CCardBody className="py-3 px-3">
        <div className="d-flex flex-wrap justify-content-between align-items-center gap-2 mb-2">
          <span className="small fw-semibold text-body-secondary text-uppercase" style={{ letterSpacing: '0.03em', fontSize: '0.72rem' }}>
            Alur Persiapan Ujian
          </span>
          <span className="small text-body-secondary">Klik tahap untuk berpindah halaman</span>
        </div>
        <CRow className="g-2 align-items-stretch" role="navigation" aria-label="Alur persiapan ujian">
          {langkah.map((item) => {
            const aktif = item.kode === p.tahapAktif;
            const bisaAkses = me === null || bolehBuka(me, item.roles, host.jenjang);
            const kelas = `alur-ujian-btn${aktif ? ' is-aktif' : ''}${item.selesai ? ' is-selesai' : ''}${!bisaAkses ? ' is-terkunci' : ''}`;
            const kelasNomor = aktif
              ? 'bg-primary text-white'
              : item.selesai
                ? 'bg-success text-white'
                : 'bg-body-secondary text-body border';

            const isi = (
              <>
                <span className={`alur-ujian-num ${kelasNomor}`} aria-hidden="true">
                  {item.selesai ? '✓' : item.nomor}
                </span>
                <div className="min-w-0 flex-grow-1">
                  <div className="d-flex align-items-center gap-1">
                    <span className="small fw-semibold lh-sm text-truncate">{item.judul}</span>
                    {aktif && (
                      <CBadge color="primary" className="ms-auto flex-shrink-0" style={{ fontSize: '0.65rem' }}>
                        Dibuka
                      </CBadge>
                    )}
                  </div>
                  <div className="text-body-secondary text-truncate" style={{ fontSize: '0.75rem' }}>
                    {item.ringkas}
                  </div>
                </div>
                {bisaAkses && !aktif && (
                  <span className="alur-ujian-chevron text-primary" aria-hidden="true">›</span>
                )}
              </>
            );

            return (
              <CCol key={item.kode} xs={12} sm={6} xl={3}>
                {bisaAkses ? (
                  <Link
                    to={item.to}
                    className={kelas}
                    aria-current={aktif ? 'step' : undefined}
                  >
                    {isi}
                  </Link>
                ) : (
                  <div
                    className={kelas}
                    aria-disabled="true"
                    title={item.keteranganAkses}
                  >
                    {isi}
                  </div>
                )}
              </CCol>
            );
          })}
        </CRow>
      </CCardBody>
    </CCard>
  );
}
