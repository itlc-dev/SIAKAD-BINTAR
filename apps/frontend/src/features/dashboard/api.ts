import type { DashboardJenjang } from '@siakad/shared-types';
import { ambil } from '../../lib/api-client';

/** ADM-01. Satu panggilan: seluruh angka dihitung database. X-Jenjang dipasang interceptor dari subdomain. */
export const dashboardJenjang = () => ambil<DashboardJenjang>('/dashboard/jenjang');
