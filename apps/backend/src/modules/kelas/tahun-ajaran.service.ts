import { BadRequestException, ConflictException, Injectable, NotFoundException, Optional, UnprocessableEntityException } from '@nestjs/common';
import {
  formatNamaTahunAjaran, labelSemester, namaSemester, validasiKodeTahunAjaran,
  type ArahAktivasiAkademik, type HasilNaikSemester, type KesiapanNaikSemester,
  type PratinjauAktivasiTahunAjaran, type Semester, type SemesterAktifRingkas, type TahunAjaran,
} from '@siakad/shared-types';
import { ok, paged } from '../../common/api-result';
import type { AuthUser } from '../../common/guards/access';
import type { Prisma } from '../../generated/jenjang';
import { type Aktor, TenantPrisma } from '../../prisma/tenant-prisma.service';
import { PasswordService } from '../auth/password.service';
import type {
  AktifkanSemesterDto, AktifkanTahunAjaranDto, CreateSemesterDto, CreateTahunAjaranDto,
  ListSemesterQueryDto, ListTahunAjaranQueryDto, NaikSemesterDto, UpdateSemesterDto, UpdateTahunAjaranDto,
} from './kelas.dto';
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

  private async verifikasiSandi(user: AuthUser | undefined, kataSandi: string | undefined) {
    if (!kataSandi) {
      throw new UnprocessableEntityException([{ field: 'kata_sandi', message: 'Kata sandi konfirmasi wajib diisi' }]);
    }
    const akun = user
      ? await this.tenant.yayasan.user.findUnique({
          where: { id: user.sub },
          select: { password_hash: true, is_active: true, deleted_at: true },
        })
      : null;
    const sandiCocok = akun?.is_active && !akun.deleted_at && akun.password_hash && this.password
      ? await this.password.verify(kataSandi, akun.password_hash)
      : false;
    if (!sandiCocok) {
      throw new UnprocessableEntityException([{ field: 'kata_sandi', message: 'Kata sandi konfirmasi salah' }]);
    }
  }

  private validasiAlasan(alasan?: string): string {
    const bersih = (alasan ?? '').trim();
    if (bersih.length < 10 || bersih.length > 500) {
      throw new UnprocessableEntityException([{ field: 'alasan', message: 'Alasan pergantian wajib diisi (10-500 karakter)' }]);
    }
    return bersih;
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
   * Edit tahun ajaran (BUG-01 / AUD-02): `nama` selalu boleh diubah; `tgl_mulai`/`tgl_selesai` hanya untuk TA mendatang
   * yang belum aktif, tidak lampau, dan tidak memiliki data transaksional (`periode_ujian`, `absensi_harian`, `rapor_catatan`).
   */
  async ubahTahunAjaran(id: string, dto: UpdateTahunAjaranDto, aktor: Aktor) {
    if (dto.nama === undefined && dto.tgl_mulai === undefined && dto.tgl_selesai === undefined) {
      throw new BadRequestException('Tidak ada perubahan yang dikirim');
    }
    const row = await this.tenant.transaksi(aktor, async (tx) => {
      const lama = await tx.tahunAjaran.findUnique({
        where: { id },
        include: { semester: { select: { id: true, tgl_mulai: true, tgl_selesai: true, is_active: true } } },
      });
      if (!lama) throw new NotFoundException('Tahun ajaran tidak ditemukan');

      const tglMulaiStr = dto.tgl_mulai ?? keTanggal(lama.tgl_mulai);
      const tglSelesaiStr = dto.tgl_selesai ?? keTanggal(lama.tgl_selesai);
      const tanggalBerubah = tglMulaiStr !== keTanggal(lama.tgl_mulai) || tglSelesaiStr !== keTanggal(lama.tgl_selesai);
      let mulai = lama.tgl_mulai;
      let selesai = lama.tgl_selesai;

      if (tanggalBerubah) {
        const p = periode(tglMulaiStr, tglSelesaiStr, 'tahun ajaran');
        mulai = p.mulai;
        selesai = p.selesai;

        const aktif = await tx.tahunAjaran.findFirst({ where: { is_active: true }, select: { id: true, tgl_mulai: true } });
        if (lama.is_active || (aktif && lama.tgl_mulai <= aktif.tgl_mulai)) {
          throw new ConflictException('Tanggal tahun ajaran aktif atau lampau tidak dapat diubah; hanya nama yang dapat diperbarui');
        }
        const semIds = lama.semester.map((s) => s.id);
        if (semIds.length > 0) {
          const [jmlUjian, jmlRapor, jmlAbsensi] = await this.hitungTransaksiSemester(tx, semIds, lama.tgl_mulai, lama.tgl_selesai);
          if (jmlUjian + jmlRapor + jmlAbsensi > 0) {
            throw new ConflictException('Tanggal tahun ajaran tidak dapat diubah karena sudah memiliki data ujian, absensi, atau rapor');
          }
          const semDiLuar = lama.semester.find((s) => s.tgl_mulai < mulai || s.tgl_selesai > selesai);
          if (semDiLuar) {
            throw new UnprocessableEntityException('Rentang tanggal baru tidak mencakup semester yang sudah ada pada tahun ajaran ini');
          }
        }
        const lain = await tx.tahunAjaran.findMany({
          where: { id: { not: id } },
          select: { kode: true, tgl_mulai: true, tgl_selesai: true },
        });
        const tumpang = lain.find((t) => beririsan({ mulai, selesai }, { mulai: t.tgl_mulai, selesai: t.tgl_selesai }));
        if (tumpang) {
          throw new ConflictException(`Rentang tanggal bertumpang tindih dengan tahun ajaran ${tumpang.kode}`);
        }
      }

      return tx.tahunAjaran.update({
        where: { id },
        data: {
          ...(dto.nama !== undefined ? { nama: dto.nama.trim() } : {}),
          ...(tanggalBerubah ? { tgl_mulai: mulai, tgl_selesai: selesai } : {}),
        },
      });
    });
    return ok(keTahunAjaran(row), 'Tahun ajaran diperbarui');
  }

  /** Pratinjau dampak aktivasi / pergantian tahun ajaran sebelum konfirmasi (BUG-01 / AUD-02). */
  async pratinjauAktifkanTahunAjaran(id: string, idSemester?: string) {
    const db = this.tenant.db;
    const taTarget = await db.tahunAjaran.findUnique({
      where: { id },
      include: { semester: { orderBy: { semester_ke: 'asc' } } },
    });
    if (!taTarget) throw new NotFoundException('Tahun ajaran tidak ditemukan');

    const taAktif = await db.tahunAjaran.findFirst({ where: { is_active: true } });
    const semAktif = await db.semester.findFirst({ where: { is_active: true }, include: DENGAN_TA });

    let semTarget = idSemester
      ? taTarget.semester.find((s) => s.id === idSemester) ?? null
      : (taAktif?.id === taTarget.id && semAktif && semAktif.id_tahun_ajaran === taTarget.id
        ? taTarget.semester.find((s) => s.id === semAktif.id) ?? null
        : (taTarget.semester.find((s) => s.semester_ke === 1) ?? taTarget.semester[0] ?? null));
    if (idSemester && !semTarget) {
      throw new NotFoundException('Semester tujuan tidak ditemukan pada tahun ajaran ini');
    }
    if (!semTarget && taTarget.semester.length > 0) semTarget = taTarget.semester[0]!;

    return ok(await this.bangunPratinjauAktivasi(taAktif, semAktif, taTarget, semTarget));
  }

  /** Pratinjau dampak aktivasi / pergantian semester sebelum konfirmasi (BUG-01 / AUD-02). */
  async pratinjauAktifkanSemester(id: string) {
    const db = this.tenant.db;
    const semTarget = await db.semester.findUnique({ where: { id }, include: { tahun_ajaran: true } });
    if (!semTarget) throw new NotFoundException('Semester tidak ditemukan');
    const taAktif = await db.tahunAjaran.findFirst({ where: { is_active: true } });
    const semAktif = await db.semester.findFirst({ where: { is_active: true }, include: DENGAN_TA });
    return ok(await this.bangunPratinjauAktivasi(taAktif, semAktif, semTarget.tahun_ajaran, semTarget));
  }

  /**
   * Aktivasi / pergantian tahun ajaran dua arah terkontrol (BUG-01 / AUD-02).
   * - Aktivasi perdana (belum ada TA aktif) atau idempoten: langsung lewat `sp_aktifkan_tahun_ajaran`.
   * - Pergantian dari TA/semester aktif lain: wajib verifikasi `kata_sandi` + `alasan` (10-500 char) lalu memanggil `sp_aktifkan_tahun_ajaran`.
   */
  async aktifkanTahunAjaran(id: string, dto: AktifkanTahunAjaranDto | undefined, user: AuthUser | undefined, aktor: Aktor) {
    const db = this.tenant.db;
    const ta = await db.tahunAjaran.findUnique({
      where: { id },
      select: { id: true, tgl_mulai: true, is_active: true, semester: { select: { id: true, semester_ke: true, is_active: true } } },
    });
    if (!ta) throw new NotFoundException('Tahun ajaran tidak ditemukan');
    if (dto?.id_semester && !ta.semester.some((s) => s.id === dto.id_semester)) {
      throw new NotFoundException('Semester tujuan tidak ditemukan pada tahun ajaran yang dipilih');
    }
    if (ta.semester.length === 0) {
      throw new UnprocessableEntityException('Tahun ajaran tujuan belum memiliki semester; buat semester terlebih dahulu');
    }

    const taAktif = await db.tahunAjaran.findFirst({ where: { is_active: true }, select: { id: true } });
    const semAktif = await db.semester.findFirst({ where: { is_active: true }, select: { id: true, id_tahun_ajaran: true } });
    const sudahSama = taAktif?.id === id && (!dto?.id_semester || semAktif?.id === dto.id_semester) && semAktif?.id_tahun_ajaran === id;
    const butuhKonfirmasi = Boolean((taAktif || semAktif) && !sudahSama);

    let alasan: string | null = null;
    if (butuhKonfirmasi) {
      alasan = this.validasiAlasan(dto?.alasan);
      await this.verifikasiSandi(user, dto?.kata_sandi);
    }

    const row = await this.tenant.transaksi(aktor, async (tx) => {
      await tx.$queryRaw<{ hasil: unknown }[]>`
        SELECT sp_aktifkan_tahun_ajaran(${id}::uuid, ${dto?.id_semester ?? null}::uuid, ${alasan}::text) AS hasil`;
      return tx.tahunAjaran.findUniqueOrThrow({ where: { id } });
    });
    return ok(keTahunAjaran(row), sudahSama ? 'Tahun ajaran sudah aktif' : 'Tahun ajaran diaktifkan');
  }

  // ─── Semester ───────────────────────────────────────────────────────────────

  /** Ringkasan semester aktif tanpa PII untuk badge header AppShell (`GET /semester/aktif`, AUD-01). */
  async semesterAktif() {
    const s = await this.tenant.db.semester.findFirst({ where: { is_active: true }, include: DENGAN_TA });
    const data: SemesterAktifRingkas | null = s
      ? {
          id: s.id,
          id_tahun_ajaran: s.id_tahun_ajaran,
          kode_tahun_ajaran: s.tahun_ajaran.kode,
          semester_ke: s.semester_ke as 1 | 2,
          nama: s.nama,
          tgl_mulai: keTanggal(s.tgl_mulai),
          tgl_selesai: keTanggal(s.tgl_selesai),
        }
      : null;
    return ok(data);
  }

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

  /** Edit semester (BUG-01 / AUD-02): `nama` selalu boleh diubah; tanggal hanya untuk semester mendatang tanpa data transaksional. */
  async ubahSemester(id: string, dto: UpdateSemesterDto, aktor: Aktor) {
    if (dto.nama === undefined && dto.tgl_mulai === undefined && dto.tgl_selesai === undefined) {
      throw new BadRequestException('Tidak ada perubahan yang dikirim');
    }
    const row = await this.tenant.transaksi(aktor, async (tx) => {
      const lama = await tx.semester.findUnique({ where: { id }, include: { tahun_ajaran: true } });
      if (!lama) throw new NotFoundException('Semester tidak ditemukan');

      const tglMulaiStr = dto.tgl_mulai ?? keTanggal(lama.tgl_mulai);
      const tglSelesaiStr = dto.tgl_selesai ?? keTanggal(lama.tgl_selesai);
      const tanggalBerubah = tglMulaiStr !== keTanggal(lama.tgl_mulai) || tglSelesaiStr !== keTanggal(lama.tgl_selesai);
      let mulai = lama.tgl_mulai;
      let selesai = lama.tgl_selesai;

      if (tanggalBerubah) {
        const p = periode(tglMulaiStr, tglSelesaiStr, 'semester');
        mulai = p.mulai;
        selesai = p.selesai;

        const semAktif = await tx.semester.findFirst({ where: { is_active: true }, select: { id: true, tgl_mulai: true } });
        if (lama.is_active || (semAktif && lama.tgl_mulai <= semAktif.tgl_mulai)) {
          throw new ConflictException('Tanggal semester aktif atau lampau tidak dapat diubah; hanya nama yang dapat diperbarui');
        }
        const [jmlUjian, jmlRapor, jmlAbsensi] = await this.hitungTransaksiSemester(tx, [id], lama.tgl_mulai, lama.tgl_selesai);
        if (jmlUjian + jmlRapor + jmlAbsensi > 0) {
          throw new ConflictException('Tanggal semester tidak dapat diubah karena sudah memiliki data ujian, absensi, atau rapor');
        }
        if (mulai < lama.tahun_ajaran.tgl_mulai || selesai > lama.tahun_ajaran.tgl_selesai) {
          throw new UnprocessableEntityException('Periode semester harus berada di dalam periode tahun ajaran');
        }
        const lain = await tx.semester.findMany({
          where: { id: { not: id } },
          select: { id_tahun_ajaran: true, semester_ke: true, tgl_mulai: true, tgl_selesai: true, tahun_ajaran: { select: { kode: true } } },
        });
        const tumpang = lain.find((x) => beririsan({ mulai, selesai }, { mulai: x.tgl_mulai, selesai: x.tgl_selesai }));
        if (tumpang) {
          throw new ConflictException(`Rentang tanggal bertumpang tindih dengan semester ${tumpang.semester_ke === 1 ? 'Ganjil' : 'Genap'} ${tumpang.tahun_ajaran.kode}`);
        }
        const saudara = lain.find((x) => x.id_tahun_ajaran === lama.id_tahun_ajaran && x.semester_ke !== lama.semester_ke);
        if (saudara && lama.semester_ke === 2 && mulai <= saudara.tgl_selesai) {
          throw new UnprocessableEntityException('Semester Genap harus mulai setelah semester Ganjil selesai');
        }
        if (saudara && lama.semester_ke === 1 && selesai >= saudara.tgl_mulai) {
          throw new UnprocessableEntityException('Semester Ganjil harus selesai sebelum semester Genap mulai');
        }
      }

      return tx.semester.update({
        where: { id },
        data: {
          ...(dto.nama !== undefined ? { nama: dto.nama.trim() } : {}),
          ...(tanggalBerubah ? { tgl_mulai: mulai, tgl_selesai: selesai } : {}),
        },
        include: DENGAN_TA,
      });
    });
    return ok(keSemester(row), 'Semester diperbarui');
  }

  /**
   * Aktivasi / pergantian semester dua arah terkontrol (BUG-01 / AUD-02).
   * Bila sudah ada semester/TA aktif lain, mewajibkan `kata_sandi` + `alasan` (10-500 char) lalu memanggil `sp_aktifkan_semester`.
   */
  async aktifkanSemester(id: string, dto: AktifkanSemesterDto | undefined, user: AuthUser | undefined, aktor: Aktor) {
    const db = this.tenant.db;
    const sem = await db.semester.findUnique({ where: { id }, select: { id: true, id_tahun_ajaran: true, is_active: true } });
    if (!sem) throw new NotFoundException('Semester tidak ditemukan');

    const semAktif = await db.semester.findFirst({ where: { is_active: true }, select: { id: true } });
    const taAktif = await db.tahunAjaran.findFirst({ where: { is_active: true }, select: { id: true } });
    const sudahSama = semAktif?.id === id && taAktif?.id === sem.id_tahun_ajaran;
    const butuhKonfirmasi = Boolean((semAktif || taAktif) && !sudahSama);

    let alasan: string | null = null;
    if (butuhKonfirmasi) {
      alasan = this.validasiAlasan(dto?.alasan);
      await this.verifikasiSandi(user, dto?.kata_sandi);
    }

    const row = await this.tenant.transaksi(aktor, async (tx) => {
      await tx.$queryRaw<{ hasil: unknown }[]>`SELECT sp_aktifkan_semester(${id}::uuid, ${alasan}::text) AS hasil`;
      return tx.semester.findUniqueOrThrow({ where: { id }, include: DENGAN_TA });
    });
    return ok(keSemester(row), sudahSama ? 'Semester sudah aktif' : 'Semester diaktifkan');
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
    await this.verifikasiSandi(user, dto.kata_sandi);

    const tujuan = await this.tenant.db.semester.findUnique({ where: { id: dto.id_semester_tujuan }, include: DENGAN_TA });
    if (!tujuan) throw new NotFoundException('Semester tujuan tidak ditemukan');
    const diharapkan = labelSemester({ kode_tahun_ajaran: tujuan.tahun_ajaran.kode, semester_ke: tujuan.semester_ke });
    if (dto.konfirmasi_nama.trim().toLowerCase() !== diharapkan.toLowerCase()) {
      throw new UnprocessableEntityException([{ field: 'konfirmasi_nama', message: `Ketik persis "${diharapkan}" untuk konfirmasi` }]);
    }

    const hasil = await this.tenant.transaksi(aktor, async (tx): Promise<HasilNaikSemester> => {
      const [row] = await tx.$queryRaw<{ hasil: { id_semester_lama: string | null; id_semester_baru: string; kenaikan: Record<string, number> } }[]>`
        SELECT sp_naik_semester(${dto.id_semester_tujuan}::uuid) AS hasil`;
      const semBaru = await tx.semester.findUniqueOrThrow({ where: { id: dto.id_semester_tujuan }, include: DENGAN_TA });
      return { ...row!.hasil, semester: keSemester(semBaru) };
    });
    return ok(hasil, `Berhasil naik ke ${diharapkan}`);
  }

  // ─── Helper internal ────────────────────────────────────────────────────────

  private async hitungTransaksiSemester(
    tx: Prisma.TransactionClient,
    semIds: string[],
    tglMulai: Date,
    tglSelesai: Date,
  ): Promise<[number, number, number]> {
    const jmlUjian = await tx.periodeUjian.count({ where: { id_semester: { in: semIds } } });
    const jmlRapor = await tx.raporCatatan.count({ where: { id_semester: { in: semIds } } });
    const jmlAbsensi = await tx.absensiHarian.count({
      where: { tanggal: { gte: tglMulai, lte: tglSelesai } },
    });
    return [jmlUjian, jmlRapor, jmlAbsensi];
  }

  private async bangunPratinjauAktivasi(
    taAktif: BarisTa | null,
    semAktif: BarisSem | null,
    taTarget: BarisTa,
    semTarget: { id: string; semester_ke: number; nama: string; tgl_mulai: Date } | null,
  ): Promise<PratinjauAktivasiTahunAjaran> {
    const db = this.tenant.db;
    let arah: ArahAktivasiAkademik;
    if (taAktif?.id === taTarget.id && (!semTarget || semAktif?.id === semTarget.id)) {
      arah = 'TETAP';
    } else if (!taAktif && !semAktif) {
      arah = 'AWAL';
    } else if (taAktif && taTarget.id !== taAktif.id) {
      arah = taTarget.tgl_mulai < taAktif.tgl_mulai ? 'MUNDUR' : 'MAJU';
    } else if (semAktif && semTarget) {
      arah = semTarget.tgl_mulai < semAktif.tgl_mulai ? 'MUNDUR' : 'MAJU';
    } else {
      arah = 'MAJU';
    }

    let siswaAktifDiSemLama = 0;
    let raporBelumDisetujui = 0;
    let periodeUjianAkanNonaktif = 0;
    if (semAktif && semAktif.id !== semTarget?.id) {
      const [ringkas] = await db.$queryRaw<{ total: number; belum: number }[]>`
        SELECT count(*)::int AS total,
               count(*) FILTER (
                 WHERE rc.status_rapor IS DISTINCT FROM 'DISETUJUI'
                    OR (${semAktif.semester_ke}::smallint = 2 AND rc.keputusan IS NULL)
               )::int AS belum
        FROM penempatan_siswa ps
        JOIN rombel r ON r.id = ps.id_rombel AND r.id_semester = ${semAktif.id}::uuid
        JOIN siswa s ON s.id = ps.id_siswa AND s.deleted_at IS NULL AND s.status_siswa = 'AKTIF'
        LEFT JOIN rapor_catatan rc ON rc.id_siswa = ps.id_siswa AND rc.id_semester = ${semAktif.id}::uuid
        WHERE ps.status = 'AKTIF'`;
      siswaAktifDiSemLama = Number(ringkas?.total ?? 0);
      raporBelumDisetujui = Number(ringkas?.belum ?? 0);
      periodeUjianAkanNonaktif = await db.periodeUjian.count({ where: { id_semester: semAktif.id, is_active: true } });
    }

    const siswaDiSemTarget = semTarget
      ? await db.penempatanSiswa.count({
          where: { status: 'AKTIF', rombel: { id_semester: semTarget.id }, siswa: { deleted_at: null } },
        })
      : 0;
    const kurikulumTargetSiap = (await db.kurikulumBerlaku.count({ where: { id_tahun_ajaran: taTarget.id } })) > 0;

    return {
      arah,
      butuh_konfirmasi: arah === 'MAJU' || arah === 'MUNDUR',
      ta_aktif: taAktif ? { id: taAktif.id, kode: taAktif.kode, nama: taAktif.nama } : null,
      ta_target: { id: taTarget.id, kode: taTarget.kode, nama: taTarget.nama },
      sem_aktif: semAktif
        ? { id: semAktif.id, semester_ke: semAktif.semester_ke as 1 | 2, nama: semAktif.nama, kode_tahun_ajaran: semAktif.tahun_ajaran.kode }
        : null,
      sem_target: semTarget
        ? { id: semTarget.id, semester_ke: semTarget.semester_ke as 1 | 2, nama: semTarget.nama, kode_tahun_ajaran: taTarget.kode }
        : null,
      rapor_belum_disetujui: raporBelumDisetujui,
      siswa_aktif_di_sem_lama: siswaAktifDiSemLama,
      siswa_di_sem_target: siswaDiSemTarget,
      periode_ujian_akan_nonaktif: periodeUjianAkanNonaktif,
      kurikulum_target_siap: kurikulumTargetSiap,
    };
  }
}
