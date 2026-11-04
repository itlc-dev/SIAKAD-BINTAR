import { CCard, CCardBody, CCardHeader } from '@coreui/react';
import type { ReactNode } from 'react';

/** CCard dengan judul di kiri header dan tombol aksi di kanan (R4). */
export function PanelCard(p: { judul: string; aksi?: ReactNode; children: ReactNode }) {
  return (
    <CCard className="mb-4">
      <CCardHeader className="d-flex justify-content-between align-items-center">
        <strong>{p.judul}</strong>
        <div className="d-flex gap-2">{p.aksi}</div>
      </CCardHeader>
      <CCardBody>{p.children}</CCardBody>
    </CCard>
  );
}
