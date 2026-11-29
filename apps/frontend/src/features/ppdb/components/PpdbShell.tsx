import { CContainer } from '@coreui/react';
import type { ReactNode } from 'react';
import { NavLink } from 'react-router-dom';

/** Kerangka halaman portal pendaftar `ppdb.` (PUB-02 s.d. PUB-04): judul, dua tautan, dan isi dibatasi lebarnya agar nyaman di ponsel. */
export function PpdbShell({ judul, children }: { judul: string; children: ReactNode }) {
  const kelas = ({ isActive }: { isActive: boolean }) => `nav-link px-3 ${isActive ? 'active fw-semibold' : ''}`;
  return (
    <>
      <header className="border-bottom bg-body">
        <CContainer className="py-3" style={{ maxWidth: '56rem' }}>
          <div className="d-flex flex-wrap align-items-center justify-content-between gap-2">
            <div>
              <div className="text-body-secondary small">Yayasan Pendidikan Bina Taruna</div>
              <h1 className="h5 mb-0">Penerimaan Peserta Didik Baru</h1>
            </div>
            <nav className="nav nav-pills" aria-label="Menu PPDB">
              <NavLink to="/" end className={kelas}>
                Pendaftaran
              </NavLink>
              <NavLink to="/lacak" className={kelas}>
                Lacak Pendaftaran
              </NavLink>
            </nav>
          </div>
        </CContainer>
      </header>
      <CContainer className="py-4" style={{ maxWidth: '56rem' }}>
        <h2 className="h4 mb-3">{judul}</h2>
        {children}
      </CContainer>
    </>
  );
}
