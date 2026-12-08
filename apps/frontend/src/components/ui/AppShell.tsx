import {
  CBadge, CBreadcrumb, CBreadcrumbItem, CContainer, CDropdown, CDropdownDivider, CDropdownItem, CDropdownMenu, CDropdownToggle,
  CFooter, CFormInput, CHeader, CHeaderNav, CHeaderToggler, CNavGroup, CNavLink, CNavTitle, CSidebar, CSidebarBrand, CSidebarHeader, CSidebarNav,
} from '@coreui/react';
import CIcon from '@coreui/icons-react';
import { cilAccountLogout, cilBuilding, cilMenu, cilUser } from '@coreui/icons';
import { namaSemester } from '@siakad/shared-types';
import { useQuery } from '@tanstack/react-query';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';
import { host, hostLokal } from '../../app/host';
import { halamanAwalPortal, ingatPortal, NAMA_PORTAL, portalTersedia, routeTerbuka, tujuanUnitTersedia, urlSsoBeranda, urlUnit } from '../../app/portal';
import { jejakRoute, kodeMenuAktif, type RouteDef } from '../../app/routes.config';
import { useSesi } from '../../features/auth/sesi';
import { semesterAktif } from '../../features/kelas/api';
import { hasRole, roleDiJenjang } from '../../lib/access';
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
  const [cariMenu, setCariMenu] = useState('');
  const [grupTerbuka, setGrupTerbuka] = useState<Record<string, boolean>>({});
  const sidebarRef = useRef<HTMLDivElement>(null);
  const cariRef = useRef<HTMLInputElement>(null);
  const navigate = useNavigate();
  const { me, keluar } = useSesi();
  const unit = host.jenjang ?? 'YAYASAN';

  // BUG-01 + AUD-01: badge tahun ajaran & semester aktif live dari backend (hanya pada portal jenjang).
  const semAktifQ = useQuery({
    queryKey: [unit, 'semester-aktif'],
    queryFn: semesterAktif,
    enabled: host.mode === 'jenjang' && Boolean(me),
    staleTime: 60_000,
    retry: false,
  });
  const semAktif = semAktifQ.data?.data ?? null;
  const bisaBukaTahunAjaran = me !== null && hasRole(me, ['SUPER_ADMIN', 'ADMIN_JENJANG'], host.jenjang);

  // Menu dibangun dari routes.config, jadi tidak mungkin berbeda dari route guard (PLAN §5.3).
  const menu = useMemo(
    () => (me ? routeTerbuka(me).filter((r) => r.menu && r.portal === def.portal) : []),
    [me, def.portal],
  );
  const tampilCari = menu.length > 10;
  const kataCari = cariMenu.trim().toLowerCase();
  const menuTersaring = useMemo(
    () => (kataCari
      ? menu.filter((r) => r.menu!.label.toLowerCase().includes(kataCari) || r.menu!.grup.toLowerCase().includes(kataCari))
      : menu),
    [menu, kataCari],
  );
  const grup = useMemo(() => [...new Set(menuTersaring.map((r) => r.menu!.grup))], [menuTersaring]);
  const portal = me ? portalTersedia(me) : [];
  const unitLain = me
    ? tujuanUnitTersedia(me).filter((u) => (u === 'admin' ? host.mode !== 'yayasan' : host.jenjang !== u))
    : [];
  const profil = menu.find((r) => r.kode === 'SO-11' || r.kode === 'ADM-55');
  // Hanya role yang berlaku di jenjang host ini: akun multi-jenjang tidak boleh tampil dengan peran jenjang lain.
  const peranDiHost = me ? roleDiJenjang(me.roles, host.jenjang)[0] : undefined;
  const peranTampil = peranDiHost ? NAMA_ROLE[peranDiHost.role] : '';
  const menuAktif = kodeMenuAktif(def);
  const grupAktif = menu.find((r) => r.kode === menuAktif)?.menu?.grup ?? '';
  const pakaiAccordion = !kataCari && tampilCari && grup.length > 2;

  const buka = (path: string) => (e: { preventDefault: () => void }) => {
    e.preventDefault();
    setCariMenu('');
    if (sidebarBerupaLapisan()) setSidebarTampil(false);
    void navigate(path);
  };

  // Auto-buka grup menu aktif saat rute berganti (UX-WF-A6).
  useEffect(() => {
    if (!grupAktif) return;
    setGrupTerbuka((prev) => (prev[grupAktif] ? prev : { ...prev, [grupAktif]: true }));
  }, [grupAktif]);

  // Menu admin panjang (puluhan item): gulir daftar sampai menu aktif terlihat, bukan tersembunyi di bawah layar.
  useEffect(() => {
    const nav = sidebarRef.current?.querySelector<HTMLElement>('.sidebar-nav');
    const aktif = nav?.querySelector<HTMLElement>('.nav-link.active');
    if (!nav || !aktif) return;
    const atas = aktif.offsetTop;
    const bawah = atas + aktif.offsetHeight;
    if (atas < nav.scrollTop || bawah > nav.scrollTop + nav.clientHeight) nav.scrollTop = Math.max(0, atas - nav.clientHeight / 2);
  }, [menuAktif, sidebarTampil, menu.length]);

  // UX-WF-A6: pintasan Ctrl+K / Cmd+K untuk pencarian menu cepat; Esc menutup pencarian atau sidebar geser.
  useEffect(() => {
    const tombol = (e: KeyboardEvent) => {
      if (tampilCari && (e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setSidebarTampil(true);
        setTimeout(() => cariRef.current?.focus(), 0);
        return;
      }
      if (e.key === 'Escape') {
        if (cariMenu) {
          setCariMenu('');
          cariRef.current?.blur();
        } else if (sidebarTampil && sidebarBerupaLapisan()) {
          setSidebarTampil(false);
        }
      }
    };
    document.addEventListener('keydown', tombol);
    return () => document.removeEventListener('keydown', tombol);
  }, [sidebarTampil, tampilCari, cariMenu]);

  const renderTautan = (r: RouteDef) => (
    <CNavLink key={r.kode} href={r.path} active={r.kode === menuAktif} onClick={buka(r.path)}>
      {r.menu!.ikon && <CIcon customClassName="nav-icon" icon={r.menu!.ikon} />}
      <span className="flex-grow-1 text-truncate">{r.menu!.label}</span>
      {r.dikunci && <CBadge color="secondary" className="ms-1">Segera</CBadge>}
    </CNavLink>
  );

  const labelBadgeSemester = semAktif
    ? `TA ${semAktif.kode_tahun_ajaran} · ${namaSemester(semAktif.semester_ke)}`
    : semAktifQ.isFetched
      ? 'Belum ada semester aktif'
      : 'Memuat periode…';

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
        {tampilCari && (
          <div className="px-3 py-2 border-bottom border-secondary border-opacity-25">
            <CFormInput
              ref={cariRef}
              size="sm"
              type="search"
              placeholder="Cari menu… (Ctrl+K)"
              aria-label="Cari menu navigasi"
              value={cariMenu}
              onChange={(e) => setCariMenu(e.target.value)}
            />
          </div>
        )}
        <CSidebarNav>
          {menuTersaring.length === 0 && kataCari ? (
            <div className="px-3 py-3 small text-body-secondary">Menu tidak ditemukan.</div>
          ) : (
            grup.map((g) => {
              const itemGrup = menuTersaring.filter((r) => r.menu!.grup === g);
              if (pakaiAccordion && itemGrup.length > 1) {
                const terbuka = grupTerbuka[g] ?? g === grupAktif;
                return (
                  <CNavGroup
                    key={g}
                    toggler={<span className="small fw-semibold text-uppercase">{g}</span>}
                    visible={terbuka}
                    onVisibleChange={(v) => setGrupTerbuka((prev) => ({ ...prev, [g]: v }))}
                  >
                    {itemGrup.map(renderTautan)}
                  </CNavGroup>
                );
              }
              return (
                <div key={g}>
                  <CNavTitle>{g}</CNavTitle>
                  {itemGrup.map(renderTautan)}
                </div>
              );
            })
          )}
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
            <CHeaderNav className="ms-auto align-items-center gap-2 gap-sm-3">
              {/* BUG-01 + AUD-01: badge TA & semester aktif live; disembunyikan di Yayasan/Perpustakaan. */}
              {host.mode === 'jenjang' && (
                bisaBukaTahunAjaran ? (
                  <button
                    type="button"
                    className="btn btn-sm p-0 border-0 bg-transparent d-none d-sm-inline-block"
                    title="Kelola Tahun Ajaran & Semester"
                    onClick={() => void navigate('/admin/tahun-ajaran')}
                  >
                    <CBadge color={semAktif ? 'light' : 'warning'} textColor="dark">{labelBadgeSemester}</CBadge>
                  </button>
                ) : (
                  <CBadge color={semAktif ? 'light' : 'warning'} textColor="dark" className="d-none d-sm-inline-block">
                    {labelBadgeSemester}
                  </CBadge>
                )
              )}
              {/* UX-WF-B13: unit switcher ringkas langsung di header bila user punya akses lebih dari 1 unit. */}
              {unitLain.length > 0 && (
                <CDropdown variant="nav-item" alignment="end" className="d-none d-md-block">
                  <CDropdownToggle className="text-white small d-flex align-items-center gap-1 py-1">
                    <CIcon icon={cilBuilding} size="sm" />
                    <span>{NAMA_UNIT[unit]}</span>
                  </CDropdownToggle>
                  <CDropdownMenu>
                    <div className="px-3 py-1 small text-body-secondary">Pindah Unit</div>
                    {unitLain.map((u) => (
                      <CDropdownItem key={u} href={urlUnit(u)}>
                        {u === 'admin' ? 'Portal Yayasan' : `SIAKAD ${NAMA_UNIT[u]}`}
                      </CDropdownItem>
                    ))}
                  </CDropdownMenu>
                </CDropdown>
              )}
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
