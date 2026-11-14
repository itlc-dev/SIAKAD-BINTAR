import { ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import type { HitungRaporHasil } from '@siakad/shared-types';
import { ok } from '../../common/api-result';
import { type AuthUser, hasRole } from '../../common/guards/access';
import { type Aktor, TenantPrisma } from '../../prisma/tenant-prisma.service';
import type { HitungRaporDto } from './rapor.dto';

/**
 * Modul `rapor` (sprint Putaran 3: hitung nilai rapor intrakurikuler; Putaran 4 melanjutkan).
 * Rumus ada di `sp_hitung_rapor_rombel` (20_rapor.sql, SECURITY DEFINER karena siakad_app tidak boleh menulis tabel rapor).
 * Fungsi itu tidak memeriksa kepemilikan, jadi service memeriksanya lebih dulu di transaksi yang sama.
 */
@Injectable()
export class RaporService {
  constructor(private readonly tenant: TenantPrisma) {}

  async hitung(dto: HitungRaporDto, user: AuthUser, aktor: Aktor) {
    const jenis = dto.jenis_rapor ?? 'SAS';
    const hasil = await this.tenant.transaksi(aktor, async (tx) => {
      const pm = await tx.pengampuMapel.findUnique({
        where: { id: dto.id_pengampu },
        select: { guru: { select: { id_user: true } }, rombel: { select: { wali_kelas: { select: { id_user: true } } } } },
      });
      if (!pm) throw new NotFoundException('Pengampu tidak ditemukan');
      const boleh = hasRole(user, ['SUPER_ADMIN', 'ADMIN_JENJANG'], this.tenant.jenjang)
        || pm.guru.id_user === user.sub || pm.rombel.wali_kelas?.id_user === user.sub;
      if (!boleh) throw new ForbiddenException('Anda bukan pengampu mapel ini atau wali kelas rombelnya');
      const [r] = await tx.$queryRaw<{ hasil: HitungRaporHasil }[]>`
        SELECT sp_hitung_rapor_rombel(${dto.id_pengampu}::uuid, ${jenis}::varchar) AS hasil`;
      return r!.hasil;
    });
    return ok(hasil, `Rapor ${jenis}: ${hasil.dihitung} siswa dihitung, ${hasil.belum_lengkap} belum lengkap, ${hasil.terkunci} terkunci`);
  }
}
