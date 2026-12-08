import { CBadge, CCard, CCardBody } from '@coreui/react';
import type { AuthMe, PeriodeUjianBaris } from '@siakad/shared-types';
import { Fragment } from 'react';
import { Link } from 'react-router-dom';
import { host } from '../../../app/host';
import { bolehBuka } from '../../../lib/access';
import { useSesi } from '../../auth/sesi';
import { susunLangkahUjian, type TahapAlurUjian } from '../ujian';

const CSS_ALUR_UJIAN = `
.alur-ujian-grid {
  display: grid;
  grid-template-columns: 1fr;
  gap: 0.5rem;
  align-items: stretch;
}
.alur-ujian-panah {
  display: none;
}
@media (min-width: 576px) and (max-width: 1199.98px) {
  .alur-ujian-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}
@media (min-width: 1200px) {
  .alur-ujian-grid {
    grid-template-columns: minmax(0, 1fr) auto minmax(0, 1fr) auto minmax(0, 1fr) auto minmax(0, 1fr);
    gap: 0.5rem;
  }
  .alur-ujian-panah {
    display: flex;
    align-items: center;
    justify-content: center;
    color: var(--cui-secondary-color);
    font-size: 1rem;
    font-weight: 700;
    user-select: none;
    padding-inline: 0.125rem;
  }
}
.alur-ujian-btn {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.625rem;
  width: 100%;
  height: 100%;
  min-width: 0;
  padding: 0.65rem 0.75rem;
  border-radius: var(--cui-border-radius, 0.375rem);
  border: 1.5px solid color-mix(in srgb, var(--warna-aksen) 48%, var(--warna-garis));
  background-color: var(--cui-body-bg);
  color: var(--cui-body-color);
  text-decoration: none;
  text-align: left;
  transition: border-color 0.15s ease, background-color 0.15s ease, color 0.15s ease, box-shadow 0.15s ease, transform 0.12s ease;
}
a.alur-ujian-btn {
  cursor: pointer;
  box-shadow: 0 2px 0 color-mix(in srgb, var(--warna-aksen) 20%, transparent);
}
a.alur-ujian-btn:hover {
  border-color: var(--warna-aksen);
  background-color: var(--warna-aksen-muda);
  box-shadow: 0 3px 8px color-mix(in srgb, var(--warna-aksen) 18%, transparent);
  transform: translateY(-1px);
  color: var(--cui-body-color);
}
a.alur-ujian-btn:active {
  transform: translateY(1px);
  box-shadow: none;
}
a.alur-ujian-btn:focus-visible {
  outline: 2px solid var(--warna-aksen);
  outline-offset: 2px;
}
.alur-ujian-btn.is-aktif {
  border-color: var(--warna-aksen);
  background-color: var(--warna-aksen);
  color: #fff;
  box-shadow: 0 2px 6px color-mix(in srgb, var(--warna-aksen) 30%, transparent);
}
a.alur-ujian-btn.is-aktif:hover {
  border-color: var(--warna-aksen-gelap);
  background-color: var(--warna-aksen-gelap);
  color: #fff;
}
.alur-ujian-sub {
  color: var(--cui-secondary-color);
  font-size: 0.75rem;
}
.alur-ujian-btn.is-aktif .alur-ujian-sub {
  color: rgba(255, 255, 255, 0.88);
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
.alur-ujian-num-siap {
  background-color: var(--warna-aksen-muda);
  color: var(--warna-aksen);
  border: 1px solid color-mix(in srgb, var(--warna-aksen) 35%, transparent);
}
.alur-ujian-num-aktif {
  background-color: rgba(255, 255, 255, 0.22);
  color: #fff;
}
.alur-ujian-cta {
  flex: none;
  font-size: 0.72rem;
  font-weight: 600;
  padding: 0.2rem 0.45rem;
  border-radius: var(--cui-border-radius-sm, 0.25rem);
  border: 1px solid var(--warna-aksen);
  color: var(--warna-aksen);
  background-color: transparent;
  white-space: nowrap;
  transition: background-color 0.15s ease, color 0.15s ease, border-color 0.15s ease;
}
a.alur-ujian-btn:hover .alur-ujian-cta {
  background-color: var(--warna-aksen);
  border-color: var(--warna-aksen);
  color: #fff;
}
.alur-ujian-btn.is-selesai:not(.is-aktif) {
  border-color: var(--cui-success, #1b9e3e);
  box-shadow: 0 2px 0 color-mix(in srgb, var(--cui-success, #1b9e3e) 18%, transparent);
}
a.alur-ujian-btn.is-selesai:not(.is-aktif):hover {
  border-color: var(--cui-success, #1b9e3e);
  background-color: var(--cui-success-bg-subtle, rgba(46, 184, 92, 0.08));
}
.alur-ujian-btn.is-selesai:not(.is-aktif) .alur-ujian-cta {
  border-color: var(--cui-success, #1b9e3e);
  color: var(--cui-success, #1b9e3e);
}
a.alur-ujian-btn.is-selesai:not(.is-aktif):hover .alur-ujian-cta {
  background-color: var(--cui-success, #1b9e3e);
  border-color: var(--cui-success, #1b9e3e);
  color: #fff;
}
.alur-ujian-btn.is-terkunci {
  background-color: var(--cui-tertiary-bg);
  border-color: var(--warna-garis);
  border-style: dashed;
  opacity: 0.78;
  cursor: not-allowed;
  box-shadow: none;
}
`;

/**
 * Stepper 4 tahap kesiapan ujian (`UX-WF-B17`) berbentuk 4 kartu tombol interaktif sama lebar
 * mengikuti aksen jenjang SIAKAD (`--warna-aksen`):
 * 1. Periode Ujian -> 2. Sesi, Ruang & Jadwal -> 3. Umumkan Penempatan -> 4. Cetak Kartu Ujian.
 * Langkah di luar wewenang peran pengguna ditampilkan sebagai kartu non-klik agar tidak menabrak 403.
 */
export function AlurKesiapanUjian(p: {
  periode: PeriodeUjianBaris | null;
  tahapAktif: TahapAlurUjian;
  jumlahSesi?: number;
  jumlahRuang?: number;
  pengguna?: AuthMe;
}) {
  const meSesi = useSesi((s) => s.me);
  const me = p.pengguna ?? meSesi;
  const langkah = susunLangkahUjian(p.periode, { jumlahSesi: p.jumlahSesi, jumlahRuang: p.jumlahRuang });

  return (
    <CCard className="mb-3 d-print-none">
      <style>{CSS_ALUR_UJIAN}</style>
      <CCardBody className="py-3 px-3">
        <div className="d-flex flex-wrap justify-content-between align-items-center gap-2 mb-2">
          <span className="small fw-semibold text-body-secondary text-uppercase" style={{ letterSpacing: '0.03em', fontSize: '0.72rem' }}>
            Alur Persiapan Ujian
          </span>
          <span className="small text-body-secondary">Pilih tahap di bawah untuk berpindah halaman</span>
        </div>
        <div className="alur-ujian-grid" role="navigation" aria-label="Alur persiapan ujian">
          {langkah.map((item, idx) => {
            const aktif = item.kode === p.tahapAktif;
            const bisaAkses = me === null || bolehBuka(me, item.roles, host.jenjang);
            const kelas = `alur-ujian-btn${aktif ? ' is-aktif' : ''}${item.selesai ? ' is-selesai' : ''}${!bisaAkses ? ' is-terkunci' : ''}`;
            const kelasNomor = aktif
              ? 'alur-ujian-num-aktif'
              : !bisaAkses
                ? 'bg-body-secondary text-body-secondary border'
                : item.selesai
                  ? 'bg-success text-white'
                  : 'alur-ujian-num-siap';

            const isi = (
              <>
                <span className={`alur-ujian-num ${kelasNomor}`} aria-hidden="true">
                  {item.selesai ? '✓' : item.nomor}
                </span>
                <div className="min-w-0 flex-grow-1">
                  <div className="d-flex align-items-center gap-1">
                    <span className="small fw-semibold lh-sm text-truncate">{item.judul}</span>
                    {aktif && (
                      <CBadge
                        className="ms-auto flex-shrink-0"
                        style={{ fontSize: '0.65rem', backgroundColor: 'rgba(255, 255, 255, 0.22)', color: '#fff' }}
                      >
                        Sedang dibuka
                      </CBadge>
                    )}
                  </div>
                  <div className="alur-ujian-sub text-truncate">
                    {item.ringkas}
                  </div>
                </div>
                {bisaAkses && !aktif && (
                  <span className="alur-ujian-cta" aria-hidden="true">Buka →</span>
                )}
                {!bisaAkses && (
                  <CBadge color="secondary" className="flex-shrink-0 fw-normal" style={{ fontSize: '0.65rem' }}>
                    {item.labelAksesTerkunci}
                  </CBadge>
                )}
              </>
            );

            return (
              <Fragment key={item.kode}>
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
                {idx < langkah.length - 1 && (
                  <span className="alur-ujian-panah" aria-hidden="true">→</span>
                )}
              </Fragment>
            );
          })}
        </div>
      </CCardBody>
    </CCard>
  );
}
