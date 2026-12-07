import { ConflictException, ForbiddenException, Injectable, Logger, NotFoundException, type OnModuleInit, UnprocessableEntityException } from '@nestjs/common';
import {
  JENJANG_LIST, type DispensasiHasil, type RingkasanPetugasDispensasi, type RiwayatDispensasi, type RiwayatDispensasiHasil, type StatusAksesKartu,
} from '@siakad/shared-types';
import { ok } from '../../common/api-result';
import type { AuthUser } from '../../common/guards/access';
import { PrismaManager } from '../../prisma/prisma-manager.service';
import { type Aktor, TenantPrisma } from '../../prisma/tenant-prisma.service';
import { QueueService } from '../queue/queue.service';
import { hitungBatasDispensasi } from './dispensasi';
import type { DispensasiDto, RiwayatDispensasiQueryDto } from './ujian.dto';

const LIMIT_RIWAYAT = 200;

/**
 * Dispensasi kartu ujian (KSR-03) dan riwayatnya (KSR-09). Satu-satunya jalan menulis dispensasi adalah `sp_override_kartu`
 * (SECURITY DEFINER; memeriksa aktor KASIR, shift BUKA milik petugas, alasan, batas `maks_hari_dispensasi`, dan batas akhir periode).
 * Service hanya menghitung batas dari pilihan 1-7 hari, mencari shift kasir yang sedang buka, dan memanggil fungsi itu.
 * Perpanjangan = dispensasi baru setelah yang lama habis (`EXPIRED_OVERRIDE`); `kali_pengajuan_override` menghitungnya.
 */
@Injectable()
export class DispensasiService implements OnModuleInit {
  private readonly log = new Logger(DispensasiService.name);

  constructor(
    private readonly tenant: TenantPrisma,
    private readonly manager: PrismaManager,
    private readonly queue: QueueService,
  ) {}

  /** Job berulang tiap 15 menit (BullMQ `upsertJobScheduler`): dispensasi yang lewat batas menjadi `EXPIRED_OVERRIDE`. Dinonaktifkan di uji. */
  onModuleInit() {
    if (process.env.NODE_ENV === 'test' || process.env.DISPENSASI_KADALUARSA === 'off') return;
    void this.queue
      .jadwalkan('kadaluarsa-dispensasi', 15 * 60 * 1000, () => this.kadaluarsakan())
      .catch((e: Error) => this.log.error(`Jadwal kadaluarsa dispensasi gagal dibuat: ${e.message}`));
  }

  /** Menjalankan `fn_expire_kartu_override` di kelima jenjang. Status kartu tetap dievaluasi ulang tiap dibaca; job ini hanya merapikan data. */
  async kadaluarsakan(): Promise<Record<string, number>> {
    const hasil: Record<string, number> = {};
    for (const j of JENJANG_LIST) {
      try {
        const [r] = await this.manager.jenjang(j).$queryRaw<{ n: number }[]>`SELECT fn_expire_kartu_override() AS n`;
        hasil[j] = r?.n ?? 0;
      } catch (e) {
        this.log.error(`Kadaluarsa dispensasi ${j} gagal: ${(e as Error).message}`);
      }
    }
    return hasil;
  }

  async beri(dto: DispensasiDto, user: AuthUser, aktor: Aktor) {
    const data = await this.tenant.transaksi(aktor, async (tx) => {
      const staf = await tx.staf.findFirst({ where: { id_user: user.sub, deleted_at: null, is_active: true }, select: { id: true } });
      if (!staf) throw new ForbiddenException('Akun Anda tidak terdaftar sebagai staf kasir yang aktif di jenjang ini');
      const shift = await tx.shiftKasir.findFirst({ where: { id_petugas: staf.id, status_shift: 'BUKA' }, orderBy: { waktu_buka: 'desc' }, select: { id: true } });
      if (!shift) throw new ConflictException('Buka shift kasir dulu: dispensasi dicatat ke shift yang sedang berjalan');

      const periode = await tx.periodeUjian.findFirst({
        where: dto.id_periode_ujian ? { id: dto.id_periode_ujian } : { is_active: true },
        orderBy: { tgl_mulai: 'desc' },
        select: { id: true, tgl_selesai: true },
      });
      if (!periode) throw new NotFoundException(dto.id_periode_ujian ? 'Periode ujian tidak ditemukan' : 'Belum ada periode ujian aktif');
      const siswa = await tx.siswa.findFirst({ where: { id: dto.id_siswa, deleted_at: null, status_siswa: 'AKTIF' }, select: { id: true } });
      if (!siswa) throw new NotFoundException('Siswa tidak ditemukan');

      const batas = hitungBatasDispensasi(dto.hari, new Date(), periode.tgl_selesai);
      if (!batas) throw new UnprocessableEntityException('Periode ujian sudah berakhir: dispensasi tidak bisa diberikan');

      await tx.$queryRaw`
        SELECT id FROM sp_override_kartu(${dto.id_siswa}::uuid, ${periode.id}::uuid, ${shift.id}::uuid, ${staf.id}::uuid,
                                         ${dto.alasan_dispensasi}::text, ${batas.berlakuSampai.toISOString()}::timestamptz)`;
      const [k] = await tx.$queryRaw<{ status_akses: string; kali_pengajuan_override: number; tunggakan: unknown }[]>`
        SELECT f.status_akses, f.kali_pengajuan_override, fn_tunggakan_spp(${dto.id_siswa}::uuid, ${periode.id}::uuid) AS tunggakan
        FROM fn_evaluasi_kartu(${dto.id_siswa}::uuid, ${periode.id}::uuid) f`;
      const hasil: DispensasiHasil = {
        id_siswa: dto.id_siswa,
        id_periode_ujian: periode.id,
        status_akses: (k?.status_akses ?? 'TEMPORARY_OVERRIDE') as StatusAksesKartu,
        berlaku_sampai: batas.berlakuSampai.toISOString(),
        dipotong_periode: batas.dipotongPeriode,
        kali_pengajuan_override: k?.kali_pengajuan_override ?? 1,
        tunggakan: Number(k?.tunggakan ?? 0),
      };
      return hasil;
    });
    return ok(data, data.kali_pengajuan_override > 1 ? `Dispensasi diperpanjang (dispensasi ke-${data.kali_pengajuan_override})` : 'Dispensasi diberikan');
  }

  /** KSR-09: jejak dispensasi satu periode (bawaan aktif), terbaru dulu, maksimal 200 baris, plus jumlah per petugas. */
  async riwayat(q: RiwayatDispensasiQueryDto) {
    const db = this.tenant.db;
    const periode = await db.periodeUjian.findFirst({
      where: q.id_periode_ujian ? { id: q.id_periode_ujian } : { is_active: true },
      orderBy: { tgl_mulai: 'desc' },
      select: { id: true },
    });
    if (!periode) throw new NotFoundException(q.id_periode_ujian ? 'Periode ujian tidak ditemukan' : 'Belum ada periode ujian aktif');
    const [rows, perPetugas] = await Promise.all([
      db.$queryRaw<(Omit<RiwayatDispensasi, 'created_at' | 'berlaku_mulai' | 'berlaku_sampai' | 'nominal_tunggakan_saat_itu'> & {
        created_at: Date; berlaku_mulai: Date; berlaku_sampai: Date; nominal_tunggakan_saat_itu: unknown;
      })[]>`
        SELECT r.id, r.created_at, h.id_siswa, s.nama_lengkap AS nama_siswa, s.nis, st.nama_lengkap AS nama_petugas, r.alasan_dispensasi,
               r.nominal_tunggakan_saat_itu, r.berlaku_mulai, r.berlaku_sampai,
               (h.status_akses = 'TEMPORARY_OVERRIDE' AND r.berlaku_sampai > now()
                AND NOT EXISTS (SELECT 1 FROM riwayat_override_kasir x WHERE x.id_hak_akses = h.id AND x.created_at > r.created_at)) AS aktif
        FROM riwayat_override_kasir r
        JOIN hak_akses_kartu_ujian h ON h.id = r.id_hak_akses
        JOIN siswa s ON s.id = h.id_siswa
        LEFT JOIN staf st ON st.id = r.id_petugas_kasir
        WHERE h.id_periode_ujian = ${periode.id}::uuid
        ORDER BY r.created_at DESC
        LIMIT ${LIMIT_RIWAYAT}`,
      db.$queryRaw<{ nama_petugas: string | null; jumlah: number }[]>`
        SELECT st.nama_lengkap AS nama_petugas, count(*)::int AS jumlah
        FROM riwayat_override_kasir r
        JOIN hak_akses_kartu_ujian h ON h.id = r.id_hak_akses
        LEFT JOIN staf st ON st.id = r.id_petugas_kasir
        WHERE h.id_periode_ujian = ${periode.id}::uuid
        GROUP BY st.nama_lengkap ORDER BY count(*) DESC, st.nama_lengkap`,
    ]);
    const data: RiwayatDispensasiHasil = {
      baris: rows.map((r): RiwayatDispensasi => ({
        ...r,
        created_at: r.created_at.toISOString(),
        berlaku_mulai: r.berlaku_mulai.toISOString(),
        berlaku_sampai: r.berlaku_sampai.toISOString(),
        nominal_tunggakan_saat_itu: Number(r.nominal_tunggakan_saat_itu),
      })),
      per_petugas: perPetugas.map((p): RingkasanPetugasDispensasi => ({ nama_petugas: p.nama_petugas ?? '(petugas dihapus)', jumlah: p.jumlah })),
    };
    return ok(data);
  }
}

