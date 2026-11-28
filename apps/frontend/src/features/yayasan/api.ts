import type {
  DashboardYayasanResponse,
  LaporanKeuanganYayasanQuery,
  LaporanKeuanganYayasanResponse,
} from '@siakad/shared-types';
import { ambil } from '../../lib/api-client';

/** Endpoint Portal Yayasan (tanpa header X-Jenjang, khusus SUPER_ADMIN). */
export const dashboardYayasan = () =>
  ambil<DashboardYayasanResponse>('/dashboard/yayasan', { jenjang: null });

export const laporanKeuanganYayasan = (q?: LaporanKeuanganYayasanQuery) =>
  ambil<LaporanKeuanganYayasanResponse>('/keuangan/laporan/yayasan', { jenjang: null, params: q });
