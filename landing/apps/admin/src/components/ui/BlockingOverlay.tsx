import { CSpinner } from '@coreui/react';

export function BlockingOverlay({ tampil, pesan = 'Mohon tunggu…' }: { tampil: boolean; pesan?: string }) {
  if (!tampil) return null;
  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 2000,
        background: 'rgba(0, 0, 0, 0.45)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
      }}
      role="status"
      aria-live="polite"
    >
      <div className="bg-white border rounded px-4 py-3 d-flex align-items-center gap-3">
        <CSpinner color="primary" size="sm" />
        <span className="fw-medium">{pesan}</span>
      </div>
    </div>
  );
}
