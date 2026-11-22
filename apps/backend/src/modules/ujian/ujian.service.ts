import { ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import type { DesainKartu, JadwalUjianKartu, KartuUjian, PeriodeUjianRingkas, StatusAksesKartu, StatusKartu } from '@siakad/shared-types';
import { ok } from '../../common/api-result';
import type { AuthUser } from '../../common/guards/access';
import { siswaMilikUser } from '../../common/siswa-milik';
import type { Prisma } from '../../generated/jenjang';
import { type Aktor, TenantPrisma } from '../../prisma/tenant-prisma.service';
import type { KartuQueryDto } from './ujian.dto';

type Db = Prisma.TransactionClient;
const tanggal = (d: Date): string => d.toISOString().slice(0, 10);
const jam = (d: Date): string => d.toISOString().slice(11, 16);
export const rupiah = (n: number): string => `Rp ${n.toLocaleString('id-ID')}`;

/** Peran staf yang boleh melihat status kartu siswa mana pun di jenjangnya (kontrak §1.2). */
const STAF_STATUS = ['KASIR', 'BENDAHARA', 'ADMIN_JENJANG'] as const;
/** Peran staf yang boleh mencetak kartu (ADM-38: TU; admin jenjang ikut untuk layar admin). */
const STAF_CETAK = ['STAF_TU', 'ADMIN_JENJANG'] as const;

interface HakAksesDb {
  kali_pengajuan_override: number;
  status_akses: string;
  jenis_desain_kartu: string;
  batas_waktu_sementara: Date | null;
}

/**
 * Modul `ujian` bagian kartu (F4-07 MVP, sprint Putaran 5). Status kartu tidak pernah dibaca dari baris tersimpan: selalu dievaluasi
 * ulang lewat `fn_evaluasi_kartu` (SECURITY DEFINER, 10_kasir_kartu.sql), karena tunggakan dan batas dispensasi bisa berubah tanpa
 * ada yang menulis ulang barisnya (API_AND_DB_LOGIC.md §3.1).
 */
@Injectable()
export class UjianService {
  constructor(private readonly tenant: TenantPrisma) {}

  async status(q: KartuQueryDto, user: AuthUser, aktor: Aktor) {
    const idSiswa = await siswaMilikUser(this.tenant.db, q.id_siswa, user, this.tenant.jenjang, STAF_STATUS);
    const data = await this.tenant.transaksi(aktor, async (tx) => {
      const periode = await this.periode(tx, q.id_periode_ujian);
      const kartu = await this.evaluasi(tx, idSiswa, periode.id);
      const tunggakan = await this.tunggakan(tx, idSiswa, periode.id);
      const hasil: StatusKartu = {
        id_siswa: idSiswa,
        periode,
        status_akses: kartu.status_akses as StatusAksesKartu,
        jenis_desain_kartu: kartu.jenis_desain_kartu as DesainKartu,
        batas_waktu_sementara: kartu.batas_waktu_sementara?.toISOString() ?? null,
        tunggakan,
        kali_pengajuan_override: kartu.kali_pengajuan_override,
        maks_hari_dispensasi: await this.maksHariDispensasi(),
      };
      return hasil;
    });
    return ok(data);
  }

  /** Urutan kontrak: desain NONE = 403 lebih dulu (tunggakan), lalu penempatan belum DIUMUMKAN = 409. */
  async cetak(q: KartuQueryDto, user: AuthUser, aktor: Aktor) {
    const idSiswa = await siswaMilikUser(this.tenant.db, q.id_siswa, user, this.tenant.jenjang, STAF_CETAK);
    const data = await this.tenant.transaksi(aktor, async (tx) => {
      const periode = await this.periode(tx, q.id_periode_ujian);
      const kartu = await this.evaluasi(tx, idSiswa, periode.id);
      if (kartu.jenis_desain_kartu === 'NONE') {
        const tunggakan = await this.tunggakan(tx, idSiswa, periode.id);
        throw new ForbiddenException(tunggakan > 0
          ? `Kartu ujian belum bisa dicetak: masih ada tunggakan SPP ${rupiah(tunggakan)}. Selesaikan di kasir`
          : 'Kartu ujian belum bisa dicetak: dispensasi sudah berakhir');
      }
      if (periode.status_penempatan !== 'DIUMUMKAN') {
        throw new ConflictException('Nomor peserta dan ruang ujian belum diumumkan');
      }
      const siswa = await tx.siswa.findUnique({ where: { id: idSiswa }, select: { id: true, nama_lengkap: true, nis: true, nisn: true } });
      if (!siswa) throw new NotFoundException('Siswa tidak ditemukan');
      const [peserta] = await tx.$queryRaw<{
        no_peserta: string; no_kursi: number | null; kode_ruangan: string | null; nama_ruangan: string | null; lantai: string | null;
      }[]>`
        SELECT pu.no_peserta, pu.no_kursi, r.kode_ruangan, r.nama_ruangan, r.lantai
        FROM peserta_ujian pu
        LEFT JOIN ruang_ujian ru ON ru.id = pu.id_ruang_ujian
        LEFT JOIN ruangan r ON r.id = ru.id_ruangan
        WHERE pu.id_periode_ujian = ${periode.id}::uuid AND pu.id_siswa = ${idSiswa}::uuid`;
      if (!peserta) throw new ConflictException('Siswa belum punya nomor peserta pada periode ini');
      // Kelompok ujian = tingkat (dan peminatan di unit SMK) kelas rombel siswa di semester periode itu.
      const [kelompok] = await tx.$queryRaw<{ nama_rombel: string; tingkat: string; program_keahlian: string | null }[]>`
        SELECT r.nama_rombel, k.tingkat, k.program_keahlian
        FROM penempatan_siswa ps JOIN rombel r ON r.id = ps.id_rombel JOIN kelas k ON k.id = r.id_kelas
        JOIN periode_ujian p ON p.id = ${periode.id}::uuid AND p.id_semester = r.id_semester
        WHERE ps.id_siswa = ${idSiswa}::uuid
        ORDER BY (ps.status = 'AKTIF') DESC, ps.created_at DESC LIMIT 1`;
      const jadwal = kelompok
        ? await tx.$queryRaw<{ tanggal: Date; no_sesi: number; jam_mulai: Date; jam_selesai: Date; mata_pelajaran: string }[]>`
            SELECT j.tanggal, su.no_sesi, su.jam_mulai, su.jam_selesai, mp.nama_mapel AS mata_pelajaran
            FROM jadwal_ujian j JOIN sesi_ujian su ON su.id = j.id_sesi_ujian JOIN mata_pelajaran mp ON mp.id = j.id_mata_pelajaran
            WHERE j.id_periode_ujian = ${periode.id}::uuid AND j.tingkat = ${kelompok.tingkat}
              AND COALESCE(j.program_keahlian, '') = COALESCE(${kelompok.program_keahlian}::varchar, '')
            ORDER BY j.tanggal, su.no_sesi`
        : [];
      const hasil: KartuUjian = {
        kartu: {
          status_akses: kartu.status_akses as StatusAksesKartu,
          jenis_desain_kartu: kartu.jenis_desain_kartu as Exclude<DesainKartu, 'NONE'>,
          batas_waktu_sementara: kartu.batas_waktu_sementara?.toISOString() ?? null,
        },
        periode,
        siswa: { ...siswa, nama_rombel: kelompok?.nama_rombel ?? null },
        peserta: {
          no_peserta: peserta.no_peserta,
          ruang: peserta.kode_ruangan
            ? { kode_ruangan: peserta.kode_ruangan, nama_ruangan: peserta.nama_ruangan ?? peserta.kode_ruangan, lantai: peserta.lantai }
            : null,
          no_kursi: peserta.no_kursi,
        },
        jadwal: jadwal.map((j): JadwalUjianKartu => ({
          tanggal: tanggal(j.tanggal), no_sesi: j.no_sesi, jam_mulai: jam(j.jam_mulai), jam_selesai: jam(j.jam_selesai),
          mata_pelajaran: j.mata_pelajaran,
        })),
      };
      return hasil;
    });
    return ok(data);
  }

  private async periode(db: Db, id: string | undefined): Promise<PeriodeUjianRingkas> {
    const p = await db.periodeUjian.findFirst({
      where: id ? { id } : { is_active: true },
      orderBy: { tgl_mulai: 'desc' },
      select: { id: true, jenis_ujian: true, tgl_mulai: true, tgl_selesai: true, status_penempatan: true },
    });
    if (!p) throw new NotFoundException(id ? 'Periode ujian tidak ditemukan' : 'Belum ada periode ujian aktif');
    return { ...p, tgl_mulai: tanggal(p.tgl_mulai), tgl_selesai: tanggal(p.tgl_selesai) };
  }

  private async evaluasi(db: Db, idSiswa: string, idPeriode: string): Promise<HakAksesDb> {
    const [k] = await db.$queryRaw<HakAksesDb[]>`
      SELECT status_akses, jenis_desain_kartu, batas_waktu_sementara, kali_pengajuan_override FROM fn_evaluasi_kartu(${idSiswa}::uuid, ${idPeriode}::uuid)`;
    return k!;
  }

  /** `unit_jenjang.atribut_spesifik.maks_hari_dispensasi` jenjang aktif (GAP-04: kasir perlu tahu batasnya); null bila belum dikonfigurasi. */
  private async maksHariDispensasi(): Promise<number | null> {
    const u = await this.tenant.yayasan.unitJenjang.findUnique({ where: { kode_jenjang: this.tenant.jenjang }, select: { atribut_spesifik: true } });
    const n = Number((u?.atribut_spesifik as { maks_hari_dispensasi?: unknown } | null)?.maks_hari_dispensasi);
    return Number.isInteger(n) && n > 0 ? n : null;
  }

  private async tunggakan(db: Db, idSiswa: string, idPeriode: string): Promise<number> {
    const [t] = await db.$queryRaw<{ tunggakan: unknown }[]>`SELECT fn_tunggakan_spp(${idSiswa}::uuid, ${idPeriode}::uuid) AS tunggakan`;
    return Number(t?.tunggakan ?? 0);
  }
}
