import { CCol, CRow } from '@coreui/react';
import type { FormEvent, ReactNode } from 'react';

export interface KerangkaAutentikasiProps {
  subjudul: string;
  onSubmit: (e: FormEvent) => void;
  children: ReactNode;
}

/**
 * Kerangka bersama halaman autentikasi (PUB-01 Login dan aktivasi akun T2-08, BUG-091):
 * panel form 560 px abu muda dengan logo resmi + nama SIAKAD, sisi kanan latar warna jenjang (`--warna-sidebar`).
 */
export function KerangkaAutentikasi({ subjudul, onSubmit, children }: KerangkaAutentikasiProps) {
  return (
    <CRow className="g-0 min-vh-100">
      <CCol lg="auto" className="d-flex align-items-center justify-content-center p-4" style={{ background: 'var(--cui-tertiary-bg)', width: '100%', maxWidth: 560 }}>
        <form onSubmit={onSubmit} style={{ width: '100%', maxWidth: 400 }} noValidate>
          <div className="text-center mb-4">
            <img src={`${import.meta.env.BASE_URL}logo-bintar.png`} alt="Logo Yaspend Bina Taruna Jaya" width={86} height={107} className="mb-3" />
            <h4 className="mb-1">SIAKAD Bina Taruna</h4>
            <div className="text-body-secondary">{subjudul}</div>
          </div>
          {children}
        </form>
      </CCol>
      <CCol className="d-none d-lg-block" style={{ background: 'var(--warna-sidebar)' }} aria-hidden="true" />
    </CRow>
  );
}
