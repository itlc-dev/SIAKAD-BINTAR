import { CCard, CCardBody, CCardFooter } from '@coreui/react';
import CIcon from '@coreui/icons-react';
import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';

export type WarnaStatCard = 'info' | 'success' | 'warning' | 'danger';

export interface StatCardProps {
  label: string;
  nilai: string | number;
  satuan?: string;
  warna: WarnaStatCard;
  ikon: string | string[];
  tautan?: string;
  memuat?: boolean;
}

export function StatCard({ label, nilai, satuan, warna, ikon, tautan, memuat }: StatCardProps) {
  const isi: ReactNode = memuat ? (
    <span className="text-body-secondary">…</span>
  ) : (
    <>
      {nilai}
      {satuan && <small className="fs-6 fw-normal ms-1">{satuan}</small>}
    </>
  );

  return (
    <CCard className="h-100 overflow-hidden">
      <CCardBody className="d-flex p-0 flex-grow-1">
        <div
          className={`d-flex align-items-center justify-content-center text-white bg-${warna}`}
          style={{ width: 72, flexShrink: 0 }}
        >
          <CIcon icon={ikon} height={24} />
        </div>
        <div className="px-3 py-2">
          <div className="small text-body-secondary">{label}</div>
          <div className="fs-4 fw-semibold">{isi}</div>
        </div>
      </CCardBody>
      {tautan && (
        <CCardFooter className="py-1">
          <Link to={tautan} className="text-decoration-none small text-body-secondary">
            › Lihat semua data
          </Link>
        </CCardFooter>
      )}
    </CCard>
  );
}
