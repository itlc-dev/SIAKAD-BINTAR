import { cilBook, cilPeople, cilSchool, cilWallet } from '@coreui/icons';
import { CCol, CContainer, CRow } from '@coreui/react';
import { PanelCard } from '../../../components/ui/PanelCard';
import { StatCard } from '../../../components/ui/StatCard';

/**
 * Halaman demo komponen, HANYA di dev (router memuatnya di balik `import.meta.env.DEV`). Cerita pemakaian singkat untuk
 * komponen dasar (PLAN frontend §8). Tidak ikut build produksi dan tidak memakai data nyata.
 */
export function DemoKomponenPage() {
  return (
    <CContainer fluid className="py-4 px-4">
      <h4 className="mb-3">Demo Komponen (dev)</h4>

      <PanelCard judul="StatCard (R5)">
        <CRow className="g-3 mb-3">
          <CCol sm={6} lg={3}><StatCard warna="info" ikon={cilPeople} label="Siswa Aktif" nilai="600" satuan="Siswa" tautan="/admin/siswa" /></CCol>
          <CCol sm={6} lg={3}><StatCard warna="success" ikon={cilBook} label="Guru & Staf" nilai="48" satuan="Orang" tautan="/admin/siswa" /></CCol>
          <CCol sm={6} lg={3}><StatCard warna="warning" ikon={cilSchool} label="Rombel" nilai="24" satuan="Rombel" /></CCol>
          <CCol sm={6} lg={3}><StatCard warna="danger" ikon={cilWallet} label="Total Tunggakan" nilai="Rp 12.500.000" tautan="/admin/siswa" /></CCol>
        </CRow>
        <div className="small text-body-secondary mb-2">Keadaan per kartu: memuat dan galat (satu kartu gagal tidak menggagalkan halaman)</div>
        <CRow className="g-3">
          <CCol sm={6} lg={3}><StatCard warna="info" ikon={cilPeople} label="Siswa Aktif" nilai="" memuat /></CCol>
          <CCol sm={6} lg={3}><StatCard warna="danger" ikon={cilWallet} label="Total Tunggakan" nilai="" galat="Gagal memuat" /></CCol>
        </CRow>
      </PanelCard>
    </CContainer>
  );
}
