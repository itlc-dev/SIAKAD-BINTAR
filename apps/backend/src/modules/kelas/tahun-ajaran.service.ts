import { ConflictException, Injectable, NotFoundException, Optional, UnprocessableEntityException } from '@nestjs/common';
import {
  formatNamaTahunAjaran, labelSemester, namaSemester, validasiKodeTahunAjaran,
  type HasilNaikSemester, type KesiapanNaikSemester, type Semester, type TahunAjaran,
} from '@siakad/shared-types';
import { ok, paged } from '../../common/api-result';
import type { AuthUser } from '../../common/guards/access';
import type { Prisma } from '../../generated/jenjang';
import { type Aktor, TenantPrisma } from '../../prisma/tenant-prisma.service';
import { PasswordService } from '../auth/password.service';
import type { CreateSemesterDto, CreateTahunAjaranDto, ListSemesterQueryDto, ListTahunAjaranQueryDto, NaikSemesterDto } from './kelas.dto';
import { beririsan, bentrokUnik, keTanggal, parseTanggal } from './tanggal';

type BarisTa = Prisma.TahunAjaranGetPayload<object>;
type BarisSem = Prisma.SemesterGetPayload<{ include: { tahun_ajaran: { select: { kode: true } } } }>;
const DENGAN_TA = { tahun_ajaran: { select: { kode: true } } } as const;

const keTahunAjaran = (t: BarisTa): TahunAjaran => ({
  id: t.id,
  kode: t.kode,
  nama: t.nama,
  tgl_mulai: keTanggal(t.tgl_mulai),
  tgl_selesai: keTanggal(t.tgl_selesai),
  is_active: t.is_active,
  created_at: t.created_at.toISOString(),
});

const keSemester = (s: BarisSem): Semester => ({
  id: s.id,
  id_tahun_ajaran: s.id_tahun_ajaran,
  kode_tahun_ajaran: s.tahun_ajaran.kode,
  semester_ke: s.semester_ke as 1 | 2,
  nama: s.nama,
  tgl_mulai: keTanggal(s.tgl_mulai),
  tgl_selesai: keTanggal(s.tgl_selesai),
  is_active: s.is_active,
  created_at: s.created_at.toISOString(),
});

/** Tanggal harus ada di kalender dan selesai tidak mendahului mulai (CHECK ck_*_tanggal juga menjaganya di database). */
function periode(mulai: string, selesai: string, nama: string): { mulai: Date; selesai: Date } {
  const m = parseTanggal(mulai);
  const s = parseTanggal(selesai);
  if (!m || !s) throw new UnprocessableEntityException(`Tanggal ${nama} tidak ada di kalender`);
  if (s < m) throw new UnprocessableEntityException(`Tanggal selesai ${nama} tidak boleh sebelum tanggal mulai`);
  return { mulai: m, selesai: s };
}

@Injectable()
export class TahunAjaranService {
  constructor(
    private readonly tenant: TenantPrisma,
    @Optional() private readonly password?: PasswordService,
  ) {}

  /** Satu aktif per jenjang tidak dijaga indeks unik di database, jadi pengaktifan diserialkan lewat advisory lock per schema. */
  private async kunciAktivasi(tx: Prisma.TransactionClient) {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended('aktivasi-akademik:' || current_schema(), 0))`;
  }

  // ─── Tahun ajaran ───────────────────────────────────────────────────────────

  async listTahunAjaran(q: ListTahunAjaranQueryDto) {
    const page = q.page ?? 1;
    const limit = q.limit ?? 20;
    const db = this.tenant.db;
    const [rows, total] = await Promise.all([
      db.tahunAjaran.findMany({ orderBy: [{ tgl_mulai: 'desc' }], skip: (page - 1) * limit, take: limit }),
      db.tahunAjaran.count(),
    ]);
    return paged(rows.map(keTahunAjaran), page, limit, total);
  }

  async buatTahunAjaran(dto: CreateTahunAjaranDto, aktor: Aktor) {
    const kode = dto.kode.trim();
    const galatKode = validasiKodeTahunAjaran(kode);
    if (galatKode) throw new UnprocessableEntityException([{ field: 'kode', message: galatKode }]);
    const { mulai, selesai } = periode(dto.tgl_mulai, dto.tgl_selesai, 'tahun ajaran');
    const nama = formatNamaTahunAjaran(kode, dto.tgl_mulai, dto.tgl_selesai);
    try {
      const row = await this.tenant.transaksi(aktor, async (tx) => {
        // BUG-069: rentang tahun ajaran tidak boleh beririsan dengan tahun ajaran lain (trigger database menjaga hal yang sama).
        const lain = await tx.tahunAjaran.findMany({ select: { kode: true, tgl_mulai: true, tgl_selesai: true } });
        const tumpang = lain.find((t) => beririsan({ mulai, selesai }, { mulai: t.tgl_mulai, selesai: t.tgl_selesai }));
        if (tumpang) throw new ConflictException(`Rentang tanggal bertumpang tindih dengan tahun ajaran ${tumpang.kode} (${keTanggal(tumpang.tgl_mulai)} s.d. ${keTanggal(tumpang.tgl_selesai)})`);
        return tx.tahunAjaran.create({ data: { kode, nama, tgl_mulai: mulai, tgl_selesai: selesai } });
      });
      return ok(keTahunAjaran(row), 'Tahun ajaran dibuat');
    } catch (e) {
      if (bentrokUnik(e)) throw new ConflictException('Kode tahun ajaran sudah dipakai');
      throw e;
    }
  }

  /**
   * Aktivasi tahun ajaran perdana (ketika belum ada tahun ajaran aktif).
   * K-14 (BUG-112): begitu sudah ada tahun ajaran aktif, perpindahan ke tahun ajaran lain tidak boleh dilakukan lewat endpoint ini:
   * mundur ke tahun ajaran lampau ditolak 409, dan naik ke tahun ajaran baru harus melalui `POST /semester/naik` (satu arah, setelah
   * seluruh rapor disetujui). Mengaktifkan ulang tahun ajaran yang sudah aktif tetap idempoten (BUG-113).
   */
  async aktifkanTahunAjaran(id: string, aktor: Aktor) {
    const row = await this.tenant.transaksi(aktor, async (tx) => {
      await this.kunciAktivasi(tx);
      const ta = await tx.tahunAjaran.findUnique({
        where: { id },
        select: { id: true, tgl_mulai: true, is_active: true, semester: { select: { id: true, semester_ke: true, is_active: true } } },
      });
      if (!ta) throw new NotFoundException('Tahun ajaran tidak ditemukan');
      const aktifLain = tx.tahunAjaran.findFirst
        ? await tx.tahunAjaran.findFirst({ where: { is_active: true, id: { not: id } }, select: { id: true, tgl_mulai: true } })
        : null;
      if (aktifLain) {
        if (ta.tgl_mulai && aktifLain.tgl_mulai && ta.tgl_mulai < aktifLain.tgl_mulai) {
          throw new ConflictException('Tidak dapat mundur ke tahun ajaran sebelumnya; perpindahan semester bersifat satu arah');
        }
        throw new ConflictException('Gunakan alur Naik Semester untuk berpindah ke tahun ajaran dan semester berikutnya setelah seluruh rapor selesai');
      }
      const ganjil = ta.semester.find((s) => s.semester_ke === 1);
      if (!ganjil) throw new ConflictException('Tahun ajaran belum punya semester Ganjil; buat semester terlebih dahulu agar ada semester aktif');
      await tx.tahunAjaran.updateMany({ where: { is_active: true, id: { not: id } }, data: { is_active: false } });
      await tx.semester.updateMany({ where: { is_active: true, id_tahun_ajaran: { not: id } }, data: { is_active: false } });
      if (!ta.semester.some((s) => s.is_active)) await tx.semester.update({ where: { id: ganjil.id }, data: { is_active: true } });
      return tx.tahunAjaran.update({ where: { id }, data: { is_active: true } });
    });
    return ok(keTahunAjaran(row), 'Tahun ajaran diaktifkan');
  }

  // ─── Semester ───────────────────────────────────────────────────────────────

  async listSemester(q: ListSemesterQueryDto) {
    const page = q.page ?? 1;
    const limit = q.limit ?? 20;
    const where: Prisma.SemesterWhereInput = q.id_tahun_ajaran ? { id_tahun_ajaran: q.id_tahun_ajaran } : {};
    const db = this.tenant.db;
    const [rows, total] = await Promise.all([
      db.semester.findMany({ where, include: DENGAN_TA, orderBy: [{ tgl_mulai: 'desc' }, { semester_ke: 'asc' }], skip: (page - 1) * limit, take: limit }),
      db.semester.count({ where }),
    ]);
    return paged(rows.map(keSemester), page, limit, total);
  }

  async buatSemester(dto: CreateSemesterDto, aktor: Aktor) {
    const { mulai, selesai } = periode(dto.tgl_mulai, dto.tgl_selesai, 'semester');
    try {
      const row = await this.tenant.transaksi(aktor, async (tx) => {
        const ta = await tx.tahunAjaran.findUnique({ where: { id: dto.id_tahun_ajaran } });
        if (!ta) throw new NotFoundException('Tahun ajaran tidak ditemukan');
        if (mulai < ta.tgl_mulai || selesai > ta.tgl_selesai) {
          throw new UnprocessableEntityException('Periode semester harus berada di dalam periode tahun ajaran');
        }
        // BUG-069: tidak beririsan dengan semester lain, dan Genap mulai setelah Ganjil selesai (trigger database menjaga hal yang sama).
        const lain = await tx.semester.findMany({ select: { id_tahun_ajaran: true, semester_ke: true, tgl_mulai: true, tgl_selesai: true, tahun_ajaran: { select: { kode: true } } } });
        const tumpang = lain.find((x) => beririsan({ mulai, selesai }, { mulai: x.tgl_mulai, selesai: x.tgl_selesai }));
        if (tumpang) throw new ConflictException(`Rentang tanggal bertumpang tindih dengan semester ${tumpang.semester_ke === 1 ? 'Ganjil' : 'Genap'} ${tumpang.tahun_ajaran.kode}`);
        const saudara = lain.find((x) => x.id_tahun_ajaran === dto.id_tahun_ajaran && x.semester_ke !== dto.semester_ke);
        if (saudara && dto.semester_ke === 2 && mulai <= saudara.tgl_selesai) throw new UnprocessableEntityException('Semester Genap harus mulai setelah semester Ganjil selesai');
        if (saudara && dto.semester_ke === 1 && selesai >= saudara.tgl_mulai) throw new UnprocessableEntityException('Semester Ganjil harus selesai sebelum semester Genap mulai');
        const nama = dto.nama?.trim() || namaSemester(dto.semester_ke);
        return tx.semester.create({
          data: { id_tahun_ajaran: dto.id_tahun_ajaran, semester_ke: dto.semester_ke, nama, tgl_mulai: mulai, tgl_selesai: selesai },
          include: DENGAN_TA,
        });
      });
      return ok(keSemester(row), 'Semester dibuat');
    } catch (e) {
      if (bentrokUnik(e)) throw new ConflictException('Semester ini sudah ada pada tahun ajaran tersebut');
      throw e;
    }
  }

  /**
   * Aktivasi semester perdana (ketika belum ada semester aktif).
   * K-14 (BUG-112): bila sudah ada semester aktif, mundur ditolak 409 dan naik semester wajib lewat `POST /semester/naik`.
   */
  async aktifkanSemester(id: string, aktor: Aktor) {
    const row = await this.tenant.transaksi(aktor, async (tx) => {
      await this.kunciAktivasi(tx);
      const sem = await tx.semester.findUnique({ where: { id }, include: { tahun_ajaran: { select: { is_active: true } } } });
      if (!sem) throw new NotFoundException('Semester tidak ditemukan');
      const aktifLain = tx.semester.findFirst
        ? await tx.semester.findFirst({ where: { is_active: true, id: { not: id } }, select: { id: true, tgl_mulai: true } })
        : null;
      if (aktifLain) {
        if (sem.tgl_mulai && aktifLain.tgl_mulai && sem.tgl_mulai < aktifLain.tgl_mulai) {
          throw new ConflictException('Tidak dapat mundur ke semester sebelumnya; perpindahan semester bersifat satu arah');
        }
        throw new ConflictException('Gunakan alur Naik Semester untuk berpindah ke semester tepat berikutnya setelah seluruh rapor selesai');
      }
      if (!sem.tahun_ajaran.is_active) throw new ConflictException('Aktifkan tahun ajaran semester ini terlebih dahulu');
      await tx.semester.updateMany({ where: { is_active: true, id: { not: id } }, data: { is_active: false } });
      return tx.semester.update({ where: { id }, data: { is_active: true }, include: DENGAN_TA });
    });
    return ok(keSemester(row), 'Semester diaktifkan');
  }

  /** Daftar periksa kesiapan Naik Semester untuk layar ADM-10 (K-14: BUG-053, BUG-112, PRM-16). */
  async kesiapanNaikSemester() {
    type RawKesiapan = Omit<KesiapanNaikSemester, 'alasan_belum_siap'>;
    const [baris] = await this.tenant.db.$queryRaw<{ hasil: RawKesiapan }[]>`SELECT fn_kesiapan_naik_semester() AS hasil`;
    const r = baris!.hasil;
    const alasan: string[] = [];
    if (!r.semester_aktif) alasan.push('Belum ada semester aktif');
    else if (!r.semester_berikutnya) alasan.push('Semester berikutnya belum dibuat');
    if (r.rapor_belum_selesai > 0) {
      alasan.push(`Masih ada ${r.rapor_belum_selesai} dari ${r.siswa_aktif_berrombel} siswa aktif yang rapornya belum disetujui`);
    }
    const data: KesiapanNaikSemester = { ...r, alasan_belum_siap: alasan };
    return ok(data);
  }

  /**
   * Naik Semester satu arah dengan konfirmasi tingkat tinggi (K-14: BUG-053, BUG-112, BUG-114, PRM-16).
   * Memverifikasi kata sandi aktor dan ketikan nama semester tujuan, lalu menjalankan `sp_naik_semester` dalam satu transaksi:
   * memindahkan seluruh siswa serentak, mengalihkan semester/tahun ajaran aktif, mengunci semester lama baca saja, dan mencatat audit.
   */
  async naikSemester(dto: NaikSemesterDto, user: AuthUser, aktor: Aktor) {
    // 1. Verifikasi kata sandi aktor (422 agar tidak memicu interceptor logout 401 di frontend).
    const akun = await this.tenant.yayasan.user.findUnique({
      where: { id: user.sub },
      select: { password_hash: true, is_active: true, deleted_at: true },
    });
    const sandiCocok = akun?.is_active && !akun.deleted_at && akun.password_hash && this.password
      ? await this.password.verify(dto.kata_sandi, akun.password_hash)
      : false;
    if (!sandiCocok) {
      throw new UnprocessableEntityException([{ field: 'kata_sandi', message: 'Kata sandi konfirmasi salah' }]);
    }

    // 2. Verifikasi ketikan label semester tujuan (mis. "2026/2027 · Semester Genap").
    const tujuan = await this.tenant.db.semester.findUnique({ where: { id: dto.id_semester_tujuan }, include: DENGAN_TA });
    if (!tujuan) throw new NotFoundException('Semester tujuan tidak ditemukan');
    const diharapkan = labelSemester({ kode_tahun_ajaran: tujuan.tahun_ajaran.kode, semester_ke: tujuan.semester_ke });
    if (dto.konfirmasi_nama.trim().toLowerCase() !== diharapkan.toLowerCase()) {
      throw new UnprocessableEntityException([{ field: 'konfirmasi_nama', message: `Ketik persis "${diharapkan}" untuk konfirmasi` }]);
    }

    // 3. Jalankan perpindahan satu arah & kenaikan siswa serentak di database.
    const hasil = await this.tenant.transaksi(aktor, async (tx): Promise<HasilNaikSemester> => {
      const [row] = await tx.$queryRaw<{ hasil: { id_semester_lama: string | null; id_semester_baru: string; kenaikan: Record<string, number> } }[]>`
        SELECT sp_naik_semester(${dto.id_semester_tujuan}::uuid) AS hasil`;
      const semBaru = await tx.semester.findUniqueOrThrow({ where: { id: dto.id_semester_tujuan }, include: DENGAN_TA });
      return { ...row!.hasil, semester: keSemester(semBaru) };
    });
    return ok(hasil, `Berhasil naik ke ${diharapkan}`);
  }
}
