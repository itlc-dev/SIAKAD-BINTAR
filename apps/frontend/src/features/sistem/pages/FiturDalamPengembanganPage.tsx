import { CButton, CCard, CCardBody } from '@coreui/react';
import CIcon from '@coreui/icons-react';
import { cilSettings } from '@coreui/icons';
import { useLocation, useNavigate } from 'react-router-dom';
import { routeDikunci } from '../../../app/routes.config';

/**
 * F3-15: satu halaman reusable untuk SEMUA menu di luar MVP / fitur dikunci SCOPE.md §3. Dirender di dalam layout portal,
 * jadi menu dan breadcrumb tetap tampil. Pesannya sama dengan backend (`FITUR_DALAM_PENGEMBANGAN`, F3-14).
 */
export function FiturDalamPengembanganPage() {
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const def = routeDikunci(pathname);

  return (
    <CCard className="mx-auto mt-4" style={{ maxWidth: 560 }}>
      <CCardBody className="text-center p-4">
        <CIcon icon={cilSettings} className="text-body-secondary mb-3" style={{ width: 48, height: 48 }} aria-hidden="true" />
        <h4 className="mb-2">Fitur ini sedang dalam pengembangan</h4>
        {def?.menu && <div className="fw-semibold mb-2">{def.menu.label}</div>}
        <p className="text-body-secondary mb-4">
          {def?.dikunci?.keterangan ?? 'Halaman ini belum tersedia.'} Fitur akan dibuka pada pembaruan berikutnya.
        </p>
        <CButton color="primary" onClick={() => void navigate('/')}>Kembali ke Beranda</CButton>
      </CCardBody>
    </CCard>
  );
}
