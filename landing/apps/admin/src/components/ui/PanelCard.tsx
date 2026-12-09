import { CCard, CCardBody, CCardHeader } from '@coreui/react';
import type { ReactNode } from 'react';

export function PanelCard({ judul, aksi, children }: { judul: string; aksi?: ReactNode; children: ReactNode }) {
  return (
    <CCard className="mb-4">
      <CCardHeader className="d-flex flex-wrap justify-content-between align-items-center gap-2">
        <strong>{judul}</strong>
        {aksi && <div className="d-flex flex-wrap gap-2">{aksi}</div>}
      </CCardHeader>
      <CCardBody>{children}</CCardBody>
    </CCard>
  );
}
