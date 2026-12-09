import { CBadge } from '@coreui/react';
import type { StatusKonten } from '@bintar-cms/types';
import { LABEL_STATUS_KONTEN } from '../../lib/access';

export function StatusBadge({ status }: { status: StatusKonten }) {
  const cfg = LABEL_STATUS_KONTEN[status] ?? { label: status, warna: 'secondary' };
  return <CBadge color={cfg.warna}>{cfg.label}</CBadge>;
}
