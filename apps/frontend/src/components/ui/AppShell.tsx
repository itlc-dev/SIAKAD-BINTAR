import {
  CBadge, CBreadcrumb, CBreadcrumbItem, CContainer, CDropdown, CDropdownDivider, CDropdownItem, CDropdownMenu, CDropdownToggle,
  CFooter, CHeader, CHeaderNav, CHeaderToggler, CNavLink, CNavTitle, CSidebar, CSidebarBrand, CSidebarHeader, CSidebarNav,
} from '@coreui/react';
import CIcon from '@coreui/icons-react';
import { cilAccountLogout, cilMenu, cilUser } from '@coreui/icons';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';
import { host, hostLokal } from '../../app/host';
import { halamanAwalPortal, ingatPortal, NAMA_PORTAL, portalTersedia, routeTerbuka, tujuanUnitTersedia, urlSsoBeranda, urlUnit } from '../../app/portal';
import { jejakRoute, kodeMenuAktif, type RouteDef } from '../../app/routes.config';
import { useSesi } from '../../features/auth/sesi';
import { roleDiJenjang } from '../../lib/access';
import { NAMA_ROLE, NAMA_UNIT } from '../../lib/enums';
import { AvatarPengguna } from './AvatarPengguna';

export interface AppShellProps {
  /** Halaman yang sedang dibuka: menentukan portal, menu aktif, dan breadcrumb. */
  def: RouteDef;
  children: ReactNode;
  /** `longgar` untuk portal Siswa/Ortu (R19): padding konten lebih kecil di ponsel. Bawaan `normal` (R1: 30 px). */
  kepadatan?: 'normal' | 'longgar';
}

/** Di bawah 992 px sidebar menjadi lapisan geser (R2) dan tidak boleh langsung menutupi konten saat halaman dibuka. */
const sidebarAwalTampil = () => typeof window === 'undefined' || !window.matchMedia || window.matchMedia('(min-width: 992px)').matches;
/** Sidebar sedang berupa lapisan geser (layar sempit): menutup sendiri setelah menu dipilih supaya konten tidak tertutup. */
const sidebarBerupaLapisan = () => typeof window !== 'undefined' && !!window.matchMedia && !window.matchMedia('(min-width: 992px)').matches;

/** Logo resmi Yaspend Bina Taruna Jaya: `public/logo-bintar.png` (PNG transparan, rasio 4:5). */
const LOGO = `${import.meta.env.BASE_URL}logo-bintar.png`;

/** AppShell R1-R3: sidebar gelap 256 px, header solid aksen 56 px, breadcrumb putih, kanvas abu, footer satu baris. */
export function AppShell({ def, children, kepadatan = 'normal' }: AppShellProps) {
  const [sidebarTampil, setSidebarTampil] = useState(sidebarAwalTampil);
  const sidebarRef = useRef<HTMLDivElement>(null);
  const navigate = useNavigate();
  const { me, keluar } = useSesi();
  const unit = host.jenjang ?? 'YAYASAN';

  // Menu dibangun dari routes.config, jadi tidak mungkin berbeda dari route guard (PLAN §5.3).
  const menu = me ? routeTerbuka(me).filter((r) => r.menu && r.portal === def.portal) : [];
  const grup = [...new Set(menu.map((r) => r.menu!.grup))];
  const portal = me ? portalTersedia(me) : [];
  const unitLain = me
    ? tujuanUnitTersedia(me).filter((u) => (u === 'admin' ? host.mode !== 'yayasan' : host.jenjang !== u))
    : [];
  const profil = menu.find((r) => r.kode === 'SO-11' || r.kode === 'ADM-55');
  // Hanya role yang berlaku di jenjang host ini: akun multi-jenjang tidak boleh tampil dengan peran jenjang lain.
  const peranDiHost = me ? roleDiJenjang(me.roles, host.jenjang)[0] : undefined;
  const peranTampil = peranDiHost ? NAMA_ROLE[peranDiHost.role] : '';
  const menuAktif = kodeMenuAktif(def);

  const buka = (path: string) => (e: { preventDefault: () => void }) => {
    e.preventDefault();
    if (sidebarBerupaLapisan()) setSidebarTampil(false);
    void navigate(path);
  };

  // Menu admin panjang (puluhan item): gulir daftar sampai menu aktif terlihat, bukan tersembunyi di bawah layar.
  useEffect(() => {
    const nav = sidebarRef.current?.querySelector<HTMLElement>('.sidebar-nav');
    const aktif = nav?.querySelector<HTMLElement>('.nav-link.active');
    if (!nav || !aktif) return;
    const atas = aktif.offsetTop;
    const bawah = atas + aktif.offsetHeight;
    if (atas < nav.scrollTop || bawah > nav.scrollTop + nav.clientHeight) nav.scrollTop = Math.max(0, atas - nav.clientHeight / 2);
  }, [menuAktif, sidebarTampil, menu.length]);

  // Esc menutup sidebar yang berupa lapisan geser.
  useEffect(() => {
    if (!sidebarTampil) return;
    const tutup = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && sidebarBerupaLapisan()) setSidebarTampil(false);
    };
    document.addEventListener('keydown', tutup);
    return () => document.removeEventListener('keydown', tutup);
  }, [sidebarTampil]);

  return (
    <>
      <CSidebar ref={sidebarRef} colorScheme="dark" position="fixed" visible={sidebarTampil} onVisibleChange={setSidebarTampil}>
        <CSidebarHeader className="border-bottom" style={{ minHeight: 56 }}>
          <CSidebarBrand className="sidebar-brand-bintar">
            <img src={LOGO} alt="Logo Bina Taruna" className="sidebar-logo" width={32} height={40} />
            <span className="d-flex flex-column lh-sm text-start">
              <span className="fw-semibold">SIAKAD {NAMA_UNIT[unit]}</span>
              <small className="sidebar-brand-sub">Bina Taruna</small>
            </span>
          </CSidebarBrand>
        </CSidebarHeader>
        <CSidebarNav>
          {grup.map((g) => (
            <div key={g}>
              <CNavTitle>{g}</CNavTitle>
              {menu
                .filter((r) => r.menu!.grup === g)
                .map((r) => (
                  <CNavLink key={r.kode} href={r.path} active={r.kode === menuAktif} onClick={buka(r.path)}>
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
          <CContainer fluid className="px-3 px-lg-4 d-flex align-items-center" style={{ minHeight: 56 }}>
            <CHeaderToggler className="header-toggler" onClick={() => setSidebarTampil(!sidebarTampil)} aria-label="Buka atau tutup menu" aria-expanded={sidebarTampil}>
              <CIcon icon={cilMenu} size="lg" />
            </CHeaderToggler>
            {/* Layar sempit: sidebar tertutup, jadi merek tampil di header (layout ponsel Figma SO-01). */}
            <span className="d-flex d-lg-none align-items-center gap-2 ms-2 fw-semibold text-white">
              <img src={LOGO} alt="" width={24} height={30} />
              SIAKAD {NAMA_UNIT[unit]}
            </span>
            <CHeaderNav className="ms-auto align-items-center gap-3">
              {/* SEMENTARA: GAP-04. Tahun ajaran dan semester aktif belum punya endpoint; nilai ini placeholder. */}
              <CBadge color="light" textColor="dark" className="d-none d-sm-inline-block">TA 2026/2027 · Semester Ganjil</CBadge>
              <CDropdown variant="nav-item" alignment="end">
                <CDropdownToggle caret={false} className="text-white d-flex align-items-center">
                  <AvatarPengguna nama={me?.nama_lengkap ?? ''} avatarUrl={me?.avatar_url} ukuran={32} className="me-2" />
                  <span className="d-none d-md-inline">{me?.nama_lengkap}</span>
                </CDropdownToggle>
                <CDropdownMenu>
                  <div className="px-3 py-1 small text-body-secondary">{peranTampil}</div>
                  {profil && (
                    <CDropdownItem href={profil.path} onClick={buka(profil.path)}>
                      <CIcon icon={cilUser} className="me-2" />
                      Profil Saya
                    </CDropdownItem>
                  )}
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
                  {unitLain.length > 0 && (
                    <>
                      <CDropdownDivider />
                      <div className="px-3 py-1 small text-body-secondary">Pindah Unit</div>
                      {unitLain.map((u) => (
                        <CDropdownItem key={u} href={urlUnit(u)}>
                          {u === 'admin' ? 'Portal Yayasan' : `SIAKAD ${NAMA_UNIT[u]}`}
                        </CDropdownItem>
                      ))}
                    </>
                  )}
                  <CDropdownDivider />
                  <CDropdownItem href={urlSsoBeranda()}>
                    Layanan SSO
                  </CDropdownItem>
                  <CDropdownItem
                    href="#"
                    onClick={(e) => {
                      e.preventDefault();
                      void keluar().then(() => {
                        if (import.meta.env.DEV || hostLokal(location.hostname)) {
                          void navigate('/login');
                        }
                      });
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

        <div className="bg-white border-bottom px-3 px-lg-4 pt-3">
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
