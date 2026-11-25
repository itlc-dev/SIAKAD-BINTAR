import {
  CBadge,
  CBreadcrumb,
  CBreadcrumbItem,
  CContainer,
  CDropdown,
  CDropdownDivider,
  CDropdownItem,
  CDropdownMenu,
  CDropdownToggle,
  CFooter,
  CHeader,
  CHeaderNav,
  CHeaderToggler,
  CNavLink,
  CNavTitle,
  CSidebar,
  CSidebarBrand,
  CSidebarHeader,
  CSidebarNav,
} from '@coreui/react';
import CIcon from '@coreui/icons-react';
import { cilAccountLogout, cilExternalLink, cilLockLocked, cilMenu } from '@coreui/icons';
import { useQuery } from '@tanstack/react-query';
import type { RingkasanPublikasi } from '@bintar-cms/types';
import { useEffect, useState, type ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';
import { ROUTES, type RouteDef } from '../../app/routes.config';
import { useSesi } from '../../features/auth/sesi';
import { bolehBuka, KODE_JENJANG, NAMA_ROLE } from '../../lib/access';
import { ambil } from '../../lib/api-client';

const sidebarAwalTampil = () =>
  typeof window === 'undefined' || !window.matchMedia || window.matchMedia('(min-width: 992px)').matches;
const sidebarBerupaLapisan = () =>
  typeof window !== 'undefined' && !!window.matchMedia && !window.matchMedia('(min-width: 992px)').matches;

export function AppShell({ def, children }: { def: RouteDef; children: ReactNode }) {
  const [sidebarTampil, setSidebarTampil] = useState(sidebarAwalTampil);
  const navigate = useNavigate();
  const { user, keluar } = useSesi();

  const { data: pubStatus } = useQuery({
    queryKey: ['cms', 'publikasi-status'],
    queryFn: () => ambil<RingkasanPublikasi>('/publikasi/status').then((r) => r.data),
    enabled: Boolean(user),
    staleTime: 30_000,
  });

  const menu = ROUTES.filter((r) => r.menu && bolehBuka(user, r.roles));
  const grup = [...new Set(menu.map((r) => r.menu!.grup))];
  const previewUrl = import.meta.env.DEV ? import.meta.env.VITE_CMS_SITE_PREVIEW_URL || '/index.html' : '/';

  useEffect(() => {
    if (!sidebarTampil) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && sidebarBerupaLapisan()) setSidebarTampil(false);
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [sidebarTampil]);

  const buka = (path: string) => (e: { preventDefault: () => void }) => {
    e.preventDefault();
    if (sidebarBerupaLapisan()) setSidebarTampil(false);
    void navigate(path);
  };

  const labelUnit =
    user?.role === 'OPERATOR_JENJANG' && user.jenjang_slug
      ? KODE_JENJANG[user.jenjang_slug]
      : 'YAYASAN';

  return (
    <>
      <CSidebar colorScheme="dark" position="fixed" visible={sidebarTampil} onVisibleChange={setSidebarTampil}>
        <CSidebarHeader className="border-bottom" style={{ minHeight: 56 }}>
          <CSidebarBrand className="sidebar-brand-bintar">
            <img src="/admin/logo-bintar.png" alt="Logo Bina Taruna" className="sidebar-logo" width={32} height={40} />
            <span className="d-flex flex-column lh-sm text-start">
              <span className="fw-semibold">CMS {labelUnit}</span>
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
                  <CNavLink key={r.kode} href={`/admin${r.path}`} active={r.kode === def.kode} onClick={buka(r.path)}>
                    <CIcon customClassName="nav-icon" icon={r.menu!.ikon} />
                    {r.menu!.label}
                  </CNavLink>
                ))}
            </div>
          ))}
        </CSidebarNav>
      </CSidebar>

      <div className="wrapper d-flex flex-column min-vh-100">
        <CHeader position="sticky" className="header-cms p-0">
          <CContainer fluid className="px-3 px-lg-4 d-flex align-items-center" style={{ minHeight: 56 }}>
            <CHeaderToggler
              className="header-toggler"
              onClick={() => setSidebarTampil(!sidebarTampil)}
              aria-label="Buka atau tutup menu"
            >
              <CIcon icon={cilMenu} size="lg" />
            </CHeaderToggler>
            <span className="d-flex d-lg-none align-items-center gap-2 ms-2 fw-semibold">
              <img src="/admin/logo-bintar.png" alt="" width={24} height={30} />
              CMS Bina Taruna
            </span>
            <CHeaderNav className="ms-auto align-items-center gap-3">
              {pubStatus?.perlu_publikasi ? (
                <CBadge
                  color="warning"
                  textColor="dark"
                  className="d-none d-sm-inline-block"
                  style={{ cursor: 'pointer' }}
                  onClick={() => void navigate('/publikasi')}
                >
                  Perlu Publikasi
                </CBadge>
              ) : (
                <CBadge color="light" textColor="dark" className="d-none d-sm-inline-block">
                  Situs Sinkron
                </CBadge>
              )}
              <a
                href={previewUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="text-decoration-none small fw-semibold d-none d-md-inline-flex align-items-center gap-1"
                style={{ color: 'inherit' }}
              >
                <CIcon icon={cilExternalLink} size="sm" />
                Pratinjau Situs
              </a>
              <CDropdown variant="nav-item" alignment="end">
                <CDropdownToggle caret={false} className="d-flex align-items-center" style={{ color: 'inherit' }}>
                  <span className="fw-medium">{user?.nama_lengkap}</span>
                </CDropdownToggle>
                <CDropdownMenu>
                  <div className="px-3 py-1 small text-body-secondary">
                    {user ? NAMA_ROLE[user.role] : ''}
                    {user?.jenjang_slug ? ` · ${KODE_JENJANG[user.jenjang_slug]}` : ''}
                  </div>
                  <CDropdownItem href="/admin/akun" onClick={buka('/akun')}>
                    <CIcon icon={cilLockLocked} className="me-2" />
                    Ganti Sandi
                  </CDropdownItem>
                  <CDropdownDivider />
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

        <div className="bg-white border-bottom px-3 px-lg-4 pt-3">
          <CBreadcrumb>
            <CBreadcrumbItem>CMS Bina Taruna</CBreadcrumbItem>
            <CBreadcrumbItem active>{def.judul}</CBreadcrumbItem>
          </CBreadcrumb>
        </div>

        <main className="flex-grow-1 py-4" style={{ paddingInline: 30 }}>
          <h4 className="mb-3">{def.judul}</h4>
          {children}
        </main>

        <CFooter className="px-4">
          <small>© Yayasan Pendidikan Bina Taruna · CMS Landing Page (Terisolasi dari SIAKAD)</small>
        </CFooter>
      </div>
    </>
  );
}
