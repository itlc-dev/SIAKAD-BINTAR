import { BadRequestException, ConflictException, Injectable, NotFoundException, UnprocessableEntityException } from '@nestjs/common';
import type { PeriodeUjianBaris, PeriodeUjianHasil } from '@siakad/shared-types';
import { ok, paged } from '../../common/api-result';
import type { Prisma } from '../../generated/jenjang';
import { type Aktor, TenantPrisma } from '../../prisma/tenant-prisma.service';
import { kartuKosong, perluEvaluasiKartu, periodeTerkunci, periksaDalamSemester, periksaRentang, periksaUrutan, tanggalSah } from './periode';
import type { BuatPeriodeUjianDto, DaftarPeriodeUjianQueryDto, UbahPeriodeUjianDto } from './ujian.dto';

type Db = Prisma.TransactionClient;
const tanggal = (d: Date): string => d.toISOString().slice(0, 10);
/** Evaluasi kartu seluruh siswa aktif berjalan di satu transaksi; batas bawaan Prisma (5 detik) terlalu pendek untuk ribuan siswa. */
const BATAS_EVALUASI_MS = 60_000;

/**
 * ADM-37 Periode Ujian (`/ujian/periode`, AJ). Periode baru dibuat tidak aktif; mengaktifkannya menjalankan `sp_generate_hak_akses`
 * (status kartu seluruh siswa aktif dihitung dari tunggakan SPP sampai `tgl_mulai`). Mengubah `tgl_mulai` periode yang sedang aktif
 * mengevaluasi ulang, karena definisi tunggakan ikut bergeser. Kartu yang dispensasinya dibatasi akhir periode mengikuti `tgl_selesai`.
 */
@Injectable()
export class PeriodeUjianService {
  constructor(private readonly tenant: TenantPrisma) {}

  async daftar(q: DaftarPeriodeUjianQueryDto, aktor: Aktor) {
    const page = q.page ?? 1;
    const limit = q.limit ?? 20;
    const where: Prisma.PeriodeUjianWhereInput = q.id_semester ? { id_semester: q.id_semester } : {};
    // hak_akses_kartu_ujian dibaca lewat transaksi(aktor) seperti modul ujian lain; berurutan, satu transaksi = satu koneksi.
    const [baris, total] = await this.tenant.transaksi(aktor, async (tx) => {
      const rows = await tx.periodeUjian.findMany({ where, orderBy: [{ tgl_mulai: 'desc' }, { id: 'asc' }], skip: (page - 1) * limit, take: limit, select: { id: true } });
      return [await this.muat(tx, rows.map((r) => r.id)), await tx.periodeUjian.count({ where })] as const;
    });
    return paged(baris, page, limit, total);
  }

  async buat(dto: BuatPeriodeUjianDto, aktor: Aktor) {
    this.periksaTanggal(dto.tgl_mulai, dto.tgl_selesai);
    const hasil = await this.tenant.transaksi(aktor, async (tx) => {
      const sem = await tx.semester.findUnique({
        where: { id: dto.id_semester },
        select: { tgl_mulai: true, tgl_selesai: true, tahun_ajaran: { select: { is_active: true } } },
      });
      if (!sem) throw new UnprocessableEntityException([{ field: 'id_semester', message: 'Semester tidak ditemukan' }]);
      // BUG-064: periode hanya dibuat untuk semester pada tahun ajaran yang sedang aktif.
      if (!sem.tahun_ajaran.is_active) throw new UnprocessableEntityException([{ field: 'id_semester', message: 'Pilih semester pada tahun ajaran yang sedang aktif' }]);
      await this.periksaAturan(tx, dto.id_semester, dto.jenis_ujian, dto.tgl_mulai, dto.tgl_selesai, { tgl_mulai: tanggal(sem.tgl_mulai), tgl_selesai: tanggal(sem.tgl_selesai) }, null);
      const dibuat = await tx.periodeUjian.create({
        data: { id_semester: dto.id_semester, jenis_ujian: dto.jenis_ujian, tgl_mulai: tanggalSah(dto.tgl_mulai)!, tgl_selesai: tanggalSah(dto.tgl_selesai)!, is_active: false },
        select: { id: true },
      });
      return this.hasil(tx, dibuat.id, null);
    });
    return ok(hasil, 'Periode ujian dibuat. Aktifkan periode agar status kartu siswa dihitung');
  }

  async ubah(id: string, dto: UbahPeriodeUjianDto, aktor: Aktor) {
    if (dto.jenis_ujian === undefined && dto.tgl_mulai === undefined && dto.tgl_selesai === undefined && dto.is_active === undefined) {
      throw new BadRequestException('Tidak ada yang diubah');
    }
    const hasil = await this.tenant.transaksi(aktor, async (tx) => {
      // FOR UPDATE: dua admin yang mengubah periode yang sama tidak saling menimpa tanggal atau status aktif.
      const [lama] = await tx.$queryRaw<{ id_semester: string; jenis_ujian: string; status_penempatan: string; tgl_mulai: Date; tgl_selesai: Date; is_active: boolean }[]>`
        SELECT id_semester, jenis_ujian, status_penempatan, tgl_mulai, tgl_selesai, is_active FROM periode_ujian WHERE id = ${id}::uuid FOR UPDATE`;
      if (!lama) throw new NotFoundException('Periode ujian tidak ditemukan');
      const sebelum = { is_active: lama.is_active, tgl_mulai: tanggal(lama.tgl_mulai) };
      const sesudah = { is_active: dto.is_active ?? lama.is_active, tgl_mulai: dto.tgl_mulai ?? sebelum.tgl_mulai };
      const mulai = dto.tgl_mulai ?? sebelum.tgl_mulai;
      const selesai = dto.tgl_selesai ?? tanggal(lama.tgl_selesai);
      this.periksaTanggal(mulai, selesai);

      const jenis = dto.jenis_ujian ?? lama.jenis_ujian;
      const sem = await tx.semester.findUniqueOrThrow({ where: { id: lama.id_semester }, select: { tgl_mulai: true, tgl_selesai: true, is_active: true } });
      const jumlahJadwal = await tx.jadwalUjian.count({ where: { id_periode_ujian: id } });
      // BUG-067: jenis tidak berubah setelah penempatan atau jadwal ujian ada (nomor peserta memuat jenisnya).
      if (dto.jenis_ujian !== undefined && dto.jenis_ujian !== lama.jenis_ujian && periodeTerkunci(lama.status_penempatan, jumlahJadwal)) {
        throw new ConflictException('Jenis ujian tidak bisa diubah setelah penempatan peserta atau jadwal ujian dibuat. Hapus jadwal dan penempatannya dulu');
      }
      if (dto.jenis_ujian !== undefined || dto.tgl_mulai !== undefined || dto.tgl_selesai !== undefined) {
        await this.periksaAturan(tx, lama.id_semester, jenis, mulai, selesai, { tgl_mulai: tanggal(sem.tgl_mulai), tgl_selesai: tanggal(sem.tgl_selesai) }, id);
      }
      // BUG-063: hanya periode pada semester aktif yang diaktifkan; periode aktif lain dinonaktifkan (paling banyak satu yang aktif).
      if (dto.is_active === true && !lama.is_active) {
        if (!sem.is_active) throw new ConflictException('Periode hanya bisa diaktifkan pada semester yang sedang aktif');
        await tx.periodeUjian.updateMany({ where: { is_active: true, id: { not: id } }, data: { is_active: false } });
      }

      // Jadwal ujian yang sudah dibuat tidak boleh jatuh di luar rentang baru (ADM-37 §Aturan).
      if (dto.tgl_mulai !== undefined || dto.tgl_selesai !== undefined) {
        const keluar = await tx.jadwalUjian.count({
          where: { id_periode_ujian: id, OR: [{ tanggal: { lt: tanggalSah(mulai)! } }, { tanggal: { gt: tanggalSah(selesai)! } }] },
        });
        if (keluar > 0) {
          throw new UnprocessableEntityException(`${keluar} jadwal ujian jatuh di luar rentang tanggal baru. Ubah atau hapus jadwalnya dulu`);
        }
      }

      await tx.periodeUjian.update({
        where: { id },
        data: {
          ...(dto.jenis_ujian !== undefined && { jenis_ujian: dto.jenis_ujian }),
          ...(dto.tgl_mulai !== undefined && { tgl_mulai: tanggalSah(dto.tgl_mulai)! }),
          ...(dto.tgl_selesai !== undefined && { tgl_selesai: tanggalSah(dto.tgl_selesai)! }),
          ...(dto.is_active !== undefined && { is_active: dto.is_active }),
        },
      });
      let diproses: number | null = null;
      if (perluEvaluasiKartu(sebelum, sesudah)) {
        const [r] = await tx.$queryRaw<{ n: number }[]>`SELECT sp_generate_hak_akses(${id}::uuid) AS n`;
        diproses = r?.n ?? 0;
      }
      return this.hasil(tx, id, diproses);
    }, { timeout: BATAS_EVALUASI_MS });
    const pesan = hasil.siswa_diproses === null ? 'Periode ujian diperbarui' : `Periode ujian diperbarui. Status kartu ${hasil.siswa_diproses} siswa dievaluasi`;
    return ok(hasil, pesan);
  }

  /** BUG-059/060/062: tanpa kembar (semester, jenis), di dalam semester, dan PTS selesai sebelum PAS mulai. Database menjaga hal yang sama (trigger + unique). */
  private async periksaAturan(
    tx: Db, idSemester: string, jenis: string, mulai: string, selesai: string, semester: { tgl_mulai: string; tgl_selesai: string }, kecuali: string | null,
  ): Promise<void> {
    const bukanIni = kecuali ? { id: { not: kecuali } } : {};
    const kembar = await tx.periodeUjian.count({ where: { id_semester: idSemester, jenis_ujian: jenis, ...bukanIni } });
    if (kembar > 0) throw new ConflictException(`Semester ini sudah punya periode ${jenis}. Ubah periode yang ada, atau hapus bila salah input`);
    const galat = periksaDalamSemester(mulai, selesai, semester);
    if (galat.length) throw new UnprocessableEntityException(galat);
    const lain = await tx.periodeUjian.findFirst({
      where: { id_semester: idSemester, jenis_ujian: jenis === 'PTS' ? 'PAS' : 'PTS', ...bukanIni },
      select: { tgl_mulai: true, tgl_selesai: true },
    });
    const urutan = periksaUrutan(jenis as 'PTS' | 'PAS', mulai, selesai, lain && { tgl_mulai: tanggal(lain.tgl_mulai), tgl_selesai: tanggal(lain.tgl_selesai) });
    if (urutan.length) throw new UnprocessableEntityException(urutan);
  }

  /** BUG-066: hapus periode salah input. Syaratnya (nonaktif, tanpa sesi, ruang, jadwal, peserta, dan dispensasi) dijaga `sp_hapus_periode_ujian`. */
  async hapus(id: string, aktor: Aktor) {
    await this.tenant.transaksi(aktor, async (tx) => {
      await tx.$executeRaw`SELECT sp_hapus_periode_ujian(${id}::uuid)`;
    });
    return ok(null, 'Periode ujian dihapus');
  }

  private periksaTanggal(mulai: string, selesai: string): void {
    const galat = periksaRentang(mulai, selesai);
    if (galat.length) throw new UnprocessableEntityException(galat);
  }

  private async hasil(tx: Db, id: string, siswaDiproses: number | null): Promise<PeriodeUjianHasil> {
    const [periode] = await this.muat(tx, [id]);
    const lain = await tx.periodeUjian.count({ where: { is_active: true, id: { not: id } } });
    return { periode: periode!, siswa_diproses: siswaDiproses, aktif_bersamaan: periode!.is_active ? lain : 0 };
  }

  /** Baris tampilan untuk `ids` (urutan `ids` dipertahankan): nama semester, jumlah jadwal, dan jumlah siswa per status kartu. */
  private async muat(tx: Db, ids: string[]): Promise<PeriodeUjianBaris[]> {
    if (!ids.length) return [];
    const rows = await tx.periodeUjian.findMany({
      where: { id: { in: ids } },
      include: { semester: { select: { nama: true, semester_ke: true, tahun_ajaran: { select: { kode: true } } } }, _count: { select: { jadwal_ujian: true } } },
    });
    const hitung = await tx.hakAksesKartuUjian.groupBy({ by: ['id_periode_ujian', 'status_akses'], where: { id_periode_ujian: { in: ids } }, _count: { _all: true } });
    const kartu = new Map<string, ReturnType<typeof kartuKosong>>();
    for (const h of hitung) {
      const k = kartu.get(h.id_periode_ujian) ?? kartuKosong();
      if (h.status_akses in k) k[h.status_akses as keyof typeof k] = h._count._all;
      kartu.set(h.id_periode_ujian, k);
    }
    const urut = new Map(ids.map((id, i) => [id, i]));
    return rows
      .map((r) => ({
        id: r.id,
        id_semester: r.id_semester,
        nama_semester: r.semester.nama,
        kode_tahun_ajaran: r.semester.tahun_ajaran.kode,
        semester_ke: r.semester.semester_ke as 1 | 2,
        jenis_ujian: r.jenis_ujian as PeriodeUjianBaris['jenis_ujian'],
        tgl_mulai: tanggal(r.tgl_mulai),
        tgl_selesai: tanggal(r.tgl_selesai),
        is_active: r.is_active,
        status_penempatan: r.status_penempatan as PeriodeUjianBaris['status_penempatan'],
        terkunci: periodeTerkunci(r.status_penempatan, r._count.jadwal_ujian),
        jumlah_jadwal: r._count.jadwal_ujian,
        kartu: kartu.get(r.id) ?? kartuKosong(),
      }))
      .sort((a, b) => (urut.get(a.id) ?? 0) - (urut.get(b.id) ?? 0));
  }
}
