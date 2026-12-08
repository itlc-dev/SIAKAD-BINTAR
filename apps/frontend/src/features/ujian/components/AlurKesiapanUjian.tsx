import { CBadge, CCard, CCardBody } from '@coreui/react';
import type { PeriodeUjianBaris } from '@siakad/shared-types';
import { Link } from 'react-router-dom';

/**
 * Stepper horizontal 4 tahap persiapan ujian (`UX-WF-B17`):
 * 1. Periode Ujian → 2. Sesi, Ruang & Jadwal → 3. Umumkan Penempatan → 4. Cetak Kartu Ujian.
 */
export function AlurKesiapanUjian(p: {
  periode: PeriodeUjianBaris | null;
  tahapAktif: 'periode' | 'persiapan' | 'penempatan' | 'cetak';
  jumlahSesi?: number;
  jumlahRuang?: number;
}) {
  const per = p.periode;
  const idPeriode = per?.id ?? '';
  const query = idPeriode ? `?id_periode=${encodeURIComponent(idPeriode)}` : '';

  const langkah = [
    {
      kode: 'periode' as const,
      nomor: 1,
      judul: 'Periode Ujian',
      selesai: Boolean(per && per.is_active),
      ringkas: per ? `${per.jenis_ujian} (${per.is_active ? 'Aktif' : 'Belum aktif'})` : 'Belum dibuat',
      to: '/admin/ujian/periode',
    },
    {
      kode: 'persiapan' as const,
      nomor: 2,
      judul: 'Sesi, Ruang & Jadwal',
      selesai: Boolean(per && per.jumlah_jadwal > 0 && (p.jumlahRuang === undefined || p.jumlahRuang > 0)),
      ringkas: per
        ? `${p.jumlahSesi !== undefined ? `${p.jumlahSesi} sesi · ` : ''}${p.jumlahRuang !== undefined ? `${p.jumlahRuang} ruang · ` : ''}${per.jumlah_jadwal} jadwal`
        : 'Menunggu periode',
      to: `/admin/ujian/penempatan${query}`,
    },
    {
      kode: 'penempatan' as const,
      nomor: 3,
      judul: 'Umumkan Penempatan',
      selesai: per?.status_penempatan === 'DIUMUMKAN',
      ringkas: per ? `Status: ${per.status_penempatan}` : 'Menunggu jadwal',
      to: `/admin/ujian/penempatan${query}`,
    },
    {
      kode: 'cetak' as const,
      nomor: 4,
      judul: 'Cetak Kartu Ujian',
      selesai: false,
      ringkas: per?.status_penempatan === 'DIUMUMKAN' ? 'Siap cetak massal' : 'Menunggu pengumuman',
      to: `/admin/ujian/cetak-kartu${query}`,
    },
  ];

  return (
    <CCard className="mb-3 d-print-none">
      <CCardBody className="py-2">
        <div className="d-flex flex-wrap align-items-center justify-content-between gap-2">
          {langkah.map((item, idx) => {
            const aktif = item.kode === p.tahapAktif;
            const warna = item.selesai ? 'success' : aktif ? 'primary' : 'secondary';
            return (
              <div key={item.kode} className="d-flex align-items-center gap-2">
                <Link
                  to={item.to}
                  className={`text-decoration-none d-flex align-items-center gap-2 px-2 py-1 rounded ${aktif ? 'bg-body-tertiary border' : ''}`}
                >
                  <CBadge color={warna} shape="rounded-pill">{item.selesai ? '✓' : item.nomor}</CBadge>
                  <div>
                    <div className="small fw-semibold text-body">{item.judul}</div>
                    <div className="text-body-secondary" style={{ fontSize: '0.75rem' }}>{item.ringkas}</div>
                  </div>
                </Link>
                {idx < langkah.length - 1 && <span className="text-body-secondary d-none d-md-inline">→</span>}
              </div>
            );
          })}
        </div>
      </CCardBody>
    </CCard>
  );
}
