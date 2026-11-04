import {
  CBadge, CBreadcrumb, CBreadcrumbItem, CContainer, CDropdown, CDropdownItem, CDropdownMenu, CDropdownToggle, CFooter,
  CFormSelect, CHeader, CHeaderNav, CHeaderToggler, CNavItem, CNavTitle, CSidebar, CSidebarBrand, CSidebarHeader, CSidebarNav,
} from '@coreui/react';
import CIcon from '@coreui/icons-react';
import { cilAccountLogout, cilBook, cilHome, cilMenu, cilPeople, cilSchool, cilUser, cilWallet } from '@coreui/icons';
import { JENJANG_LIST, type Jenjang } from '@siakad/shared-types';
import { host, simpanJenjangDev } from '../../app/host';
import { useState, type ReactNode } from 'react';

export interface AppShellProps {
  breadcrumb: string[];
  children: ReactNode;
}

const MENU = [
  { grup: 'Data Master', item: [{ label: 'Dashboard', ikon: cilHome }, { label: 'Siswa', ikon: cilPeople, aktif: true }, { label: 'Guru & Staf', ikon: cilUser }] },
  { grup: 'Akademik', item: [{ label: 'Rombel', ikon: cilSchool }, { label: 'Mata Pelajaran', ikon: cilBook }] },
  { grup: 'Keuangan', item: [{ label: 'Tagihan', ikon: cilWallet }] },
];

/** AppShell R1-R3: sidebar gelap 256 px, header solid aksen 56 px, breadcrumb putih, kanvas abu, footer satu baris. */
export function AppShell({ breadcrumb, children }: AppShellProps) {
  const jenjang = host.jenjang ?? 'YAYASAN';
  const [sidebarTampil, setSidebarTampil] = useState(true);

  return (
    <>
      <CSidebar colorScheme="dark" position="fixed" visible={sidebarTampil} onVisibleChange={setSidebarTampil}>
        <CSidebarHeader className="border-bottom" style={{ minHeight: 56 }}>
          <CSidebarBrand className="fw-semibold">SIAKAD {jenjang}</CSidebarBrand>
        </CSidebarHeader>
        <CSidebarNav>
          {MENU.map((g) => (
            <div key={g.grup}>
              <CNavTitle>{g.grup}</CNavTitle>
              {g.item.map((m) => (
                <CNavItem key={m.label} href="#" active={m.aktif}>
                  <CIcon customClassName="nav-icon" icon={m.ikon} />
                  {m.label}
                </CNavItem>
              ))}
            </div>
          ))}
        </CSidebarNav>
      </CSidebar>

      <div className="wrapper d-flex flex-column min-vh-100">
        <CHeader position="sticky" className="header-jenjang p-0">
          <CContainer fluid className="px-4 d-flex align-items-center" style={{ minHeight: 56 }}>
            <CHeaderToggler className="header-toggler" onClick={() => setSidebarTampil(!sidebarTampil)} aria-label="Buka atau tutup menu">
              <CIcon icon={cilMenu} size="lg" />
            </CHeaderToggler>
            <CHeaderNav className="ms-auto align-items-center gap-3">
              {import.meta.env.DEV && (
                <CFormSelect
                  size="sm"
                  aria-label="Jenjang (dev)"
                  value={jenjang}
                  onChange={(e) => {
                    simpanJenjangDev(e.target.value as Jenjang | 'YAYASAN');
                    location.reload(); // host dibaca sekali saat boot (PLAN §4.1)
                  }}
                  style={{ width: 'auto' }}
                >
                  {[...JENJANG_LIST, 'YAYASAN'].map((j) => (
                    <option key={j} value={j}>{j}</option>
                  ))}
                </CFormSelect>
              )}
              <CBadge color="light" textColor="dark">TA 2026/2027 · Ganjil</CBadge>
              <CDropdown variant="nav-item" alignment="end">
                <CDropdownToggle caret={false} className="text-white">
                  <span className="rounded-circle bg-white text-dark d-inline-flex justify-content-center align-items-center me-2" style={{ width: 28, height: 28 }}>AD</span>
                  Admin Dummy
                </CDropdownToggle>
                <CDropdownMenu>
                  <CDropdownItem href="#">Akun Saya</CDropdownItem>
                  <CDropdownItem href="#">
                    <CIcon icon={cilAccountLogout} className="me-2" />
                    Keluar
                  </CDropdownItem>
                </CDropdownMenu>
              </CDropdown>
            </CHeaderNav>
          </CContainer>
        </CHeader>

        <div className="bg-white border-bottom px-4 pt-3">
          <CBreadcrumb>
            {breadcrumb.map((b, i) => (
              <CBreadcrumbItem key={b} active={i === breadcrumb.length - 1}>{b}</CBreadcrumbItem>
            ))}
          </CBreadcrumb>
        </div>

        <main className="flex-grow-1 py-4" style={{ paddingInline: 30 }}>{children}</main>

        <CFooter className="px-4">
          <small>© Yayasan Pendidikan Bina Taruna · SIAKAD</small>
        </CFooter>
      </div>
    </>
  );
}
