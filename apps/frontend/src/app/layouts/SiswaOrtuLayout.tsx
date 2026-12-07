import CIcon from '@coreui/icons-react';
import { cilCalendar, cilCalendarCheck, cilHome, cilMoney, cilSpreadsheet } from '@coreui/icons';
import { NavLink } from 'react-router-dom';
import { AppShell } from '../../components/ui/AppShell';
import { AnakOrtuProvider, PemilihAnakBar } from '../../features/orang-tua/AnakOrtuContext';
import type { LayoutProps } from './types';

const NAV_BAWAH = [
  { to: '/beranda', label: 'Beranda', ikon: cilHome },
  { to: '/jadwal', label: 'Jadwal', ikon: cilCalendar },
  { to: '/presensi', label: 'Presensi', ikon: cilCalendarCheck },
  { to: '/transkrip-nilai', label: 'Nilai', ikon: cilSpreadsheet },
  { to: '/tagihan', label: 'Tagihan', ikon: cilMoney },
] as const;

/**
 * Portal Siswa/Ortu (`/`): mobile-first (PLAN frontend §4.2, R19). Membungkus halaman dalam `AnakOrtuProvider` untuk pemilih
 * anak orang tua dan menampilkan bilah navigasi bawah cepat di layar kecil (`< 992px`).
 */
export function SiswaOrtuLayout({ def, children }: LayoutProps) {
  return (
    <AppShell def={def} kepadatan="longgar">
      <AnakOrtuProvider>
        <PemilihAnakBar />
        <div className="pb-5 pb-lg-0 mb-3 mb-lg-0">{children}</div>
        <nav
          aria-label="Navigasi cepat portal"
          className="d-flex d-lg-none fixed-bottom bg-body border-top d-print-none justify-content-around py-1 shadow-sm"
        >
          {NAV_BAWAH.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              className={({ isActive }) =>
                `d-flex flex-column align-items-center text-decoration-none px-2 py-1 small ${isActive ? 'text-primary fw-semibold' : 'text-body-secondary'}`
              }
            >
              <CIcon icon={item.ikon} height={18} />
              <span style={{ fontSize: '0.7rem' }}>{item.label}</span>
            </NavLink>
          ))}
        </nav>
      </AnakOrtuProvider>
    </AppShell>
  );
}
