import type { DashboardJenjang, DashboardSiswa } from '@siakad/shared-types';
import { ambil } from '../../lib/api-client';

/** ADM-01. Satu panggilan: seluruh angka dihitung database. X-Jenjang dipasang interceptor dari subdomain. */
export const dashboardJenjang = () => ambil<DashboardJenjang>('/dashboard/jenjang');

/** SO-01. Dasbor beranda siswa / orang tua (`GET /dashboard/siswa`). */
export const dashboardSiswa = (id_siswa?: string) =>
  ambil<DashboardSiswa>('/dashboard/siswa', { params: id_siswa ? { id_siswa } : {} });
