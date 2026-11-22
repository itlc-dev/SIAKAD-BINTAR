import { Injectable } from '@nestjs/common';
import type { DashboardJenjang } from '@siakad/shared-types';
import { ok } from '../../common/api-result';
import { type AuthUser, hasRole } from '../../common/guards/access';
import { type Aktor, TenantPrisma } from '../../prisma/tenant-prisma.service';

/** Bentuk hasil `fn_dashboard_jenjang`: sama dengan `DashboardJenjang` kecuali `jenjang`, yang ditambahkan di sini. */
type HasilSql = Omit<DashboardJenjang, 'jenjang'>;

@Injectable()
export class DashboardService {
  constructor(private readonly tenant: TenantPrisma) {}

  /**
   * ADM-01. Admin Jenjang melihat ringkasan data master dan kehadiran; Kepala Sekolah (dan Super Admin) juga angka eksekutif
   * (rata-rata nilai, tunggakan, tren, rapor menunggu). Pembedaan itu diputuskan di sini dari role token, bukan dari parameter klien,
   * jadi AJ tidak bisa meminta angka KS. User yang memegang kedua role mendapat gabungan (ADM-01 Aturan).
   *
   * Seluruh angka dihitung `fn_dashboard_jenjang` (60_dashboard.sql) dalam satu transaksi: tabel nilai dan rapor ber-RLS, jadi bacaan
   * wajib lewat `transaksi(aktor)` (CLAUDE.md §2.4). Hanya membaca, tidak ada penulisan.
   */
  async jenjang(user: AuthUser, aktor: Aktor) {
    const jenjang = this.tenant.jenjang;
    const eksekutif = hasRole(user, ['SUPER_ADMIN', 'KEPALA_SEKOLAH'], jenjang);
    const [baris] = await this.tenant.transaksi(aktor, (tx) =>
      tx.$queryRaw<{ hasil: HasilSql }[]>`SELECT fn_dashboard_jenjang(NULL::date, ${eksekutif}::boolean) AS hasil`);
    const data: DashboardJenjang = { jenjang, ...baris!.hasil };
    return ok(data);
  }
}
