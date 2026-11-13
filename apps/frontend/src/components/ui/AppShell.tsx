import {
  CBadge, CBreadcrumb, CBreadcrumbItem, CContainer, CDropdown, CDropdownDivider, CDropdownItem, CDropdownMenu, CDropdownToggle,
  CFooter, CFormSelect, CHeader, CHeaderNav, CHeaderToggler, CNavLink, CNavTitle, CSidebar, CSidebarBrand, CSidebarHeader, CSidebarNav,
} from '@coreui/react';
import CIcon from '@coreui/icons-react';
import { cilAccountLogout, cilMenu } from '@coreui/icons';
import { JENJANG_LIST, type Jenjang } from '@siakad/shared-types';
import { useState, type ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';
import { host, simpanJenjangDev } from '../../app/host';
import { halamanAwalPortal, ingatPortal, NAMA_PORTAL, portalTersedia, routeTerbuka } from '../../app/portal';
import { jejakRoute, kodeMenuAktif, type RouteDef } from '../../app/routes.config';
import { useSesi } from '../../features/auth/sesi';
import { roleDiJenjang } from '../../lib/access';
import { NAMA_ROLE, NAMA_UNIT } from '../../lib/enums';

export interface AppShellProps {
  /** Halaman yang sedang dibuka: menentukan portal, menu aktif, dan breadcrumb. */
  def: RouteDef;
  children: ReactNode;
  /** `longgar` untuk portal Siswa/Ortu (R19): padding konten lebih kecil di ponsel. Bawaan `normal` (R1: 30 px). */
  kepadatan?: 'normal' | 'longgar';
}

/** Di bawah 992 px sidebar menjadi lapisan geser (R2) dan tidak boleh langsung menutupi konten saat halaman dibuka. */
const sidebarAwalTampil = () => typeof window === 'undefined' || !window.matchMedia || window.matchMedia('(min-width: 992px)').matches;

const inisial = (nama: string) =>
  nama
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((k) => k[0]?.toUpperCase())
    .join('');

/** AppShell R1-R3: sidebar gelap 256 px, header solid aksen 56 px, breadcrumb putih, kanvas abu, footer satu baris. */
export function AppShell({ def, children, kepadatan = 'normal' }: AppShellProps) {
  const [sidebarTampil, setSidebarTampil] = useState(sidebarAwalTampil);
  const navigate = useNavigate();
  const { me, keluar } = useSesi();
  const unit = host.jenjang ?? 'YAYASAN';

  // Menu dibangun dari routes.config, jadi tidak mungkin berbeda dari route guard (PLAN §5.3).
  const menu = me ? routeTerbuka(me).filter((r) => r.menu && r.portal === def.portal) : [];
  const grup = [...new Set(menu.map((r) => r.menu!.grup))];
  const portal = me ? portalTersedia(me) : [];
  // Hanya role yang berlaku di jenjang host ini: akun multi-jenjang tidak boleh tampil dengan peran jenjang lain.
  const peranDiHost = me ? roleDiJenjang(me.roles, host.jenjang)[0] : undefined;
  const peranTampil = peranDiHost ? NAMA_ROLE[peranDiHost.role] : '';

  const buka = (path: string) => (e: { preventDefault: () => void }) => {
    e.preventDefault();
    void navigate(path);
  };

  return (
    <>
      <CSidebar colorScheme="dark" position="fixed" visible={sidebarTampil} onVisibleChange={setSidebarTampil}>
        <CSidebarHeader className="border-bottom" style={{ minHeight: 56 }}>
          <CSidebarBrand className="fw-semibold">SIAKAD {NAMA_UNIT[unit]}</CSidebarBrand>
        </CSidebarHeader>
        <CSidebarNav>
          {grup.map((g) => (
            <div key={g}>
              <CNavTitle>{g}</CNavTitle>
              {menu
                .filter((r) => r.menu!.grup === g)
                .map((r) => (
                  <CNavLink key={r.kode} href={r.path} active={r.kode === kodeMenuAktif(def)} onClick={buka(r.path)}>
                    {r.menu!.ikon && <CIcon customClassName="nav-icon" icon={r.menu!.ikon} />}
                    {r.menu!.label}
                  </CNavLink>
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
                // Pemilih jenjang hanya ada di dev (PLAN §4.1) dan tidak ikut build produksi.
                <CFormSelect
                  size="sm"
                  aria-label="Jenjang (dev)"
                  value={unit}
                  onChange={(e) => {
                    simpanJenjangDev(e.target.value as Jenjang | 'YAYASAN');
                    location.reload(); // host dibaca sekali saat boot
                  }}
                  style={{ width: 'auto' }}
                >
                  {[...JENJANG_LIST, 'YAYASAN'].map((j) => (
                    <option key={j} value={j}>{j}</option>
                  ))}
                </CFormSelect>
              )}
              {/* SEMENTARA: GAP-04. Tahun ajaran dan semester aktif belum punya endpoint; nilai ini placeholder. */}
              <CBadge color="light" textColor="dark">TA 2026/2027 · Ganjil</CBadge>
              <CDropdown variant="nav-item" alignment="end">
                <CDropdownToggle caret={false} className="text-white">
                  <span className="rounded-circle bg-white text-dark d-inline-flex justify-content-center align-items-center me-2" style={{ width: 28, height: 28 }}>
                    {inisial(me?.nama_lengkap ?? '')}
                  </span>
                  <span className="d-none d-md-inline">{me?.nama_lengkap}</span>
                </CDropdownToggle>
                <CDropdownMenu>
                  <div className="px-3 py-1 small text-body-secondary">{peranTampil}</div>
                  {portal.length > 1 &&
                    portal.map((p) => (
                      <CDropdownItem
                        key={p}
                        href="#"
                        active={p === def.portal}
                        onClick={(e) => {
                          e.preventDefault();
                          ingatPortal(p);
                          const tujuan = me && halamanAwalPortal(me, p);
                          if (tujuan) void navigate(tujuan);
                        }}
                      >
                        {NAMA_PORTAL[p]}
                      </CDropdownItem>
                    ))}
                  {portal.length > 1 && <CDropdownDivider />}
                  <CDropdownItem
                    href="#"
                    onClick={(e) => {
                      e.preventDefault();
                      void keluar().then(() => navigate('/login'));
                    }}
                  >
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
            {jejakRoute(def).map((b, i, semua) => (
              <CBreadcrumbItem key={`${b}-${i}`} active={i === semua.length - 1}>{b}</CBreadcrumbItem>
            ))}
          </CBreadcrumb>
        </div>

        <main
          className={kepadatan === 'longgar' ? 'flex-grow-1 py-3 px-3 px-md-4' : 'flex-grow-1 py-4'}
          style={kepadatan === 'longgar' ? undefined : { paddingInline: 30 }}
        >
          {children}
        </main>

        <CFooter className="px-4">
          <small>© Yayasan Pendidikan Bina Taruna · SIAKAD</small>
        </CFooter>
      </div>
    </>
  );
}
