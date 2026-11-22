import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException, UnprocessableEntityException } from '@nestjs/common';
import { HARI_NAMA, type Hari, type JadwalPelajaran, type JadwalSaya, type JenisSlot, type SalinJadwalHasil, type SlotJam } from '@siakad/shared-types';
import { ok } from '../../common/api-result';
import { type AuthUser, hasRole } from '../../common/guards/access';
import type { Prisma } from '../../generated/jenjang';
import { type Aktor, TenantPrisma } from '../../prisma/tenant-prisma.service';
import type {
  CreateJadwalPelajaranDto, CreateSlotJamDto, JadwalSayaQueryDto, ListJadwalPelajaranQueryDto, ListSlotJamQueryDto, SalinJadwalDto,
  UpdateJadwalPelajaranDto, UpdateSlotJamDto,
} from './jadwal.dto';

type Db = Prisma.TransactionClient;

/** Kolom `TIME` dibaca Prisma sebagai Date 1970-01-01 UTC. JSON memakai `HH:mm` (GAP-31). */
export const keJam = (d: Date): string => d.toISOString().slice(11, 16);
export const dariJam = (jam: string): Date => new Date(`1970-01-01T${jam}:00.000Z`);

const sertakanJadwal = {
  slot_jam: true,
  pengampu: { select: { mata_pelajaran: { select: { kode_mapel: true, nama_mapel: true } } } },
  guru: { select: { nama_lengkap: true } },
  rombel: { select: { nama_rombel: true } },
  ruangan: { select: { nama_ruangan: true } },
} as const;
type BarisJadwal = Prisma.JadwalPelajaranGetPayload<{ include: typeof sertakanJadwal }>;
type BarisSlot = Prisma.SlotJamGetPayload<{ include: { _count: { select: { jadwal_pelajaran: true } } } }>;

export const keSlot = (s: BarisSlot): SlotJam => ({
  id: s.id, hari: s.hari as Hari, jam_ke: s.jam_ke, jam_mulai: keJam(s.jam_mulai), jam_selesai: keJam(s.jam_selesai),
  jenis: s.jenis as JenisSlot, dipakai: s._count.jadwal_pelajaran,
});

export const keJadwal = (j: BarisJadwal): JadwalPelajaran => ({
  id: j.id, id_semester: j.id_semester, id_pengampu: j.id_pengampu, id_guru: j.id_guru, id_rombel: j.id_rombel,
  id_slot_jam: j.id_slot_jam, id_ruangan: j.id_ruangan, hari: j.slot_jam.hari as Hari, jam_ke: j.slot_jam.jam_ke,
  jam_mulai: keJam(j.slot_jam.jam_mulai), jam_selesai: keJam(j.slot_jam.jam_selesai),
  kode_mapel: j.pengampu.mata_pelajaran.kode_mapel, nama_mapel: j.pengampu.mata_pelajaran.nama_mapel,
  nama_guru: j.guru.nama_lengkap, nama_rombel: j.rombel.nama_rombel, nama_ruangan: j.ruangan?.nama_ruangan ?? null,
});

const urutJadwal = [{ slot_jam: { hari: 'asc' } }, { slot_jam: { jam_ke: 'asc' } }] as const;

/** Role penyusun jadwal (API_AND_DB_LOGIC.md §1.2: AJ, WK). */
export const ROLE_PENYUSUN = ['ADMIN_JENJANG', 'WAKIL_KEPALA_SEKOLAH'] as const;

/**
 * Modul `jadwal` (F4-08 MVP). Slot jam dan jadwal pelajaran. Penulisan jadwal hanya lewat `sp_simpan_jadwal` (15_jadwal.sql):
 * fungsi itu yang menjaga bentrok guru/rombel/ruang (unique index) dan kapasitas ruang. Service hanya menambah pemeriksaan
 * awal supaya pesan 409 menyebut pelajaran yang sudah menempati jam itu; database tetap penentu akhir.
 */
@Injectable()
export class JadwalService {
  constructor(private readonly tenant: TenantPrisma) {}

  // ─── Slot jam ─────────────────────────────────────────────────────────────────────────────────

  async listSlot(q: ListSlotJamQueryDto) {
    const rows = await this.tenant.db.slotJam.findMany({
      where: q.hari ? { hari: q.hari } : {},
      include: { _count: { select: { jadwal_pelajaran: true } } },
      orderBy: [{ hari: 'asc' }, { jam_ke: 'asc' }],
    });
    return rows.map(keSlot);
  }

  async buatSlot(dto: CreateSlotJamDto, aktor: Aktor) {
    periksaRentang(dto.jam_mulai, dto.jam_selesai);
    const row = await this.tenant.transaksi(aktor, async (tx) => {
      await this.periksaJamKe(tx, dto.hari, dto.jam_ke);
      // Rentang bertumpuk ditolak trigger trg_slot_tumpang_tindih (BT409).
      return tx.slotJam.create({
        data: { hari: dto.hari, jam_ke: dto.jam_ke, jam_mulai: dariJam(dto.jam_mulai), jam_selesai: dariJam(dto.jam_selesai), jenis: dto.jenis },
        include: { _count: { select: { jadwal_pelajaran: true } } },
      });
    });
    return ok(keSlot(row), 'Jam pelajaran ditambahkan');
  }

  async ubahSlot(id: string, dto: UpdateSlotJamDto, aktor: Aktor) {
    const row = await this.tenant.transaksi(aktor, async (tx) => {
      const lama = await tx.slotJam.findUnique({ where: { id }, include: { _count: { select: { jadwal_pelajaran: true } } } });
      if (!lama) throw new NotFoundException('Jam pelajaran tidak ditemukan');
      periksaRentang(dto.jam_mulai ?? keJam(lama.jam_mulai), dto.jam_selesai ?? keJam(lama.jam_selesai));
      if (dto.jam_ke !== undefined && dto.jam_ke !== lama.jam_ke) await this.periksaJamKe(tx, lama.hari, dto.jam_ke);
      if (dto.jenis === 'ISTIRAHAT' && lama._count.jadwal_pelajaran > 0) {
        throw new ConflictException(`Slot ini dipakai ${lama._count.jadwal_pelajaran} jadwal pelajaran, kosongkan dulu sebelum dijadikan istirahat`);
      }
      return tx.slotJam.update({
        where: { id },
        data: {
          ...(dto.jam_ke !== undefined ? { jam_ke: dto.jam_ke } : {}),
          ...(dto.jam_mulai ? { jam_mulai: dariJam(dto.jam_mulai) } : {}),
          ...(dto.jam_selesai ? { jam_selesai: dariJam(dto.jam_selesai) } : {}),
          ...(dto.jenis ? { jenis: dto.jenis } : {}),
        },
        include: { _count: { select: { jadwal_pelajaran: true } } },
      });
    });
    return ok(keSlot(row), 'Jam pelajaran diperbarui');
  }

  async hapusSlot(id: string, aktor: Aktor) {
    await this.tenant.transaksi(aktor, async (tx) => {
      const slot = await tx.slotJam.findUnique({ where: { id }, include: { _count: { select: { jadwal_pelajaran: true } } } });
      if (!slot) throw new NotFoundException('Jam pelajaran tidak ditemukan');
      // Trigger trg_hapus_slot_jam tetap menjaga bila dua admin bekerja bersamaan.
      if (slot._count.jadwal_pelajaran > 0) {
        throw new ConflictException(`Slot jam masih dipakai ${slot._count.jadwal_pelajaran} jadwal pelajaran. Kosongkan jadwalnya di menu Jadwal Pelajaran`);
      }
      await tx.slotJam.delete({ where: { id } });
    });
    return ok(null, 'Jam pelajaran dihapus');
  }

  private async periksaJamKe(tx: Db, hari: number, jamKe: number) {
    if (await tx.slotJam.findFirst({ where: { hari, jam_ke: jamKe }, select: { id: true } })) {
      throw new ConflictException(`Jam ke-${jamKe} hari ${HARI_NAMA[hari as Hari]} sudah ada`);
    }
  }

  // ─── Jadwal pelajaran ─────────────────────────────────────────────────────────────────────────

  async listPelajaran(q: ListJadwalPelajaranQueryDto, user: AuthUser) {
    const filter = [q.id_rombel && 'id_rombel', q.id_guru && 'id_guru', q.id_ruangan && 'id_ruangan'].filter(Boolean);
    if (filter.length !== 1) throw new BadRequestException('Isi tepat satu filter: id_rombel, id_guru, atau id_ruangan');
    const db = this.tenant.db;
    // BUG-081: wali kelas (yang bukan pengelola) hanya boleh membaca jadwal rombel yang ia walikan.
    if (!hasRole(user, ['SUPER_ADMIN', 'ADMIN_JENJANG', 'WAKIL_KEPALA_SEKOLAH', 'KEPALA_SEKOLAH', 'STAF_TU'], this.tenant.jenjang)) {
      if (!q.id_rombel) throw new ForbiddenException('Wali kelas hanya dapat melihat jadwal rombel yang diwalikannya');
      const wali = await db.rombel.findFirst({ where: { id: q.id_rombel, wali_kelas: { id_user: user.sub } }, select: { id: true } });
      if (!wali) throw new ForbiddenException('Wali kelas hanya dapat melihat jadwal rombel yang diwalikannya');
    }
    const idSemester = q.id_semester ?? (await this.semesterAktif(db)).id;
    const rows = await db.jadwalPelajaran.findMany({
      where: {
        id_semester: idSemester,
        ...(q.id_rombel ? { id_rombel: q.id_rombel } : {}),
        ...(q.id_guru ? { id_guru: q.id_guru } : {}),
        ...(q.id_ruangan ? { id_ruangan: q.id_ruangan } : {}),
      },
      include: sertakanJadwal,
      orderBy: [...urutJadwal],
    });
    return rows.map(keJadwal);
  }

  /** BUG-082: menyalin jadwal semester asal ke semester tujuan (rombel padanan menurut kelas dan nama). Aman diulang. */
  async salinJadwal(dto: SalinJadwalDto, aktor: Aktor) {
    const hasil = await this.tenant.transaksi(aktor, async (tx) => {
      const [r] = await tx.$queryRaw<{ hasil: SalinJadwalHasil }[]>`
        SELECT sp_salin_jadwal_semester(${dto.id_semester_asal}::uuid, ${dto.id_semester_tujuan}::uuid) AS hasil`;
      return r!.hasil;
    });
    return ok(hasil, hasil.jadwal > 0 ? `${hasil.jadwal} jadwal tersalin untuk ${hasil.rombel} rombel` : 'Tidak ada jadwal baru yang perlu disalin');
  }

  async buatPelajaran(dto: CreateJadwalPelajaranDto, aktor: Aktor) {
    const row = await this.tenant.transaksi(aktor, async (tx) => {
      await this.periksaBentrok(tx, { id_pengampu: dto.id_pengampu, id_slot_jam: dto.id_slot_jam, id_ruangan: dto.id_ruangan });
      const [baru] = await tx.$queryRaw<{ id: string }[]>`
        SELECT id FROM sp_simpan_jadwal(NULL::uuid, ${dto.id_pengampu}::uuid, ${dto.id_slot_jam}::uuid, ${dto.id_ruangan ?? null}::uuid)`;
      return tx.jadwalPelajaran.findUniqueOrThrow({ where: { id: baru!.id }, include: sertakanJadwal });
    });
    return ok(keJadwal(row), 'Jadwal disimpan');
  }

  async ubahPelajaran(id: string, dto: UpdateJadwalPelajaranDto, aktor: Aktor) {
    const row = await this.tenant.transaksi(aktor, async (tx) => {
      const lama = await tx.jadwalPelajaran.findUnique({ where: { id }, select: { id_pengampu: true, id_slot_jam: true, id_ruangan: true } });
      if (!lama) throw new NotFoundException('Jadwal tidak ditemukan');
      const idSlot = dto.id_slot_jam ?? lama.id_slot_jam;
      await this.periksaBentrok(tx, { id_pengampu: lama.id_pengampu, id_slot_jam: idSlot, id_ruangan: dto.id_ruangan ?? lama.id_ruangan ?? undefined, kecuali: id });
      await tx.$queryRaw`
        SELECT id FROM sp_simpan_jadwal(${id}::uuid, ${lama.id_pengampu}::uuid, ${idSlot}::uuid, ${dto.id_ruangan ?? null}::uuid)`;
      return tx.jadwalPelajaran.findUniqueOrThrow({ where: { id }, include: sertakanJadwal });
    });
    return ok(keJadwal(row), 'Jadwal dipindahkan');
  }

  async hapusPelajaran(id: string, aktor: Aktor) {
    await this.tenant.transaksi(aktor, async (tx) => {
      if (!(await tx.jadwalPelajaran.findUnique({ where: { id }, select: { id: true } }))) throw new NotFoundException('Jadwal tidak ditemukan');
      await tx.jadwalPelajaran.delete({ where: { id } });
    });
    return ok(null, 'Jadwal dihapus');
  }

  /**
   * Pemeriksaan awal bentrok supaya pesan 409 menyebut siapa yang menempati jam itu. Data yang tidak ditemukan dibiarkan
   * lolos: `sp_simpan_jadwal` yang menolaknya dengan kode yang tepat (404/409/422).
   */
  private async periksaBentrok(tx: Db, p: { id_pengampu: string; id_slot_jam: string; id_ruangan?: string; kecuali?: string }) {
    const pm = await tx.pengampuMapel.findUnique({
      where: { id: p.id_pengampu },
      select: { id_guru: true, id_rombel: true, id_semester: true, rombel: { select: { id_ruangan: true } } },
    });
    if (!pm) return;
    const idRuangan = p.id_ruangan ?? pm.rombel.id_ruangan;
    const lain = await tx.jadwalPelajaran.findMany({
      where: {
        id_semester: pm.id_semester, id_slot_jam: p.id_slot_jam,
        ...(p.kecuali ? { id: { not: p.kecuali } } : {}),
        OR: [{ id_guru: pm.id_guru }, { id_rombel: pm.id_rombel }, ...(idRuangan ? [{ id_ruangan: idRuangan }] : [])],
      },
      include: sertakanJadwal,
    });
    const isi = (j: BarisJadwal) =>
      `${j.pengampu.mata_pelajaran.nama_mapel} · ${j.rombel.nama_rombel} · ${j.guru.nama_lengkap} (${HARI_NAMA[j.slot_jam.hari as Hari]} jam ke-${j.slot_jam.jam_ke})`;
    const guru = lain.find((j) => j.id_guru === pm.id_guru);
    if (guru) throw new ConflictException(`Guru sudah mengajar pada jam ini: ${isi(guru)}`);
    const rombel = lain.find((j) => j.id_rombel === pm.id_rombel);
    if (rombel) throw new ConflictException(`Rombel sudah punya pelajaran pada jam ini: ${isi(rombel)}`);
    const ruang = lain.find((j) => idRuangan && j.id_ruangan === idRuangan);
    if (ruang) throw new ConflictException(`Ruangan ${ruang.ruangan?.nama_ruangan ?? ''} sudah dipakai pada jam ini: ${isi(ruang)}`);
  }

  // ─── Jadwal saya ──────────────────────────────────────────────────────────────────────────────

  /**
   * GM/WLK: jadwal mengajarnya (guru.id_user). SIS: rombel penempatannya pada semester itu. ORT: anak (`id_siswa` wajib,
   * diperiksa lewat `siswa_ortu`). Klien tidak pernah menentukan id_guru (ADM-44).
   */
  async saya(q: JadwalSayaQueryDto, user: AuthUser) {
    const db = this.tenant.db;
    const jenjang = this.tenant.jenjang;
    const semester = q.id_semester
      ? await db.semester.findUnique({ where: { id: q.id_semester }, select: { id: true, nama: true } })
      : await this.semesterAktif(db);
    if (!semester) throw new NotFoundException('Semester tidak ditemukan');

    let where: Prisma.JadwalPelajaranWhereInput | null;
    let rombel: JadwalSaya['rombel'] = null;
    let idGuru: string | null = null;
    let rombelWali: JadwalSaya['rombel_wali'] = [];
    if (hasRole(user, ['GURU', 'WALI_KELAS'], jenjang)) {
      const guru = await db.guru.findFirst({ where: { id_user: user.sub, deleted_at: null }, select: { id: true } });
      if (!guru) throw new ForbiddenException('Akun ini belum terhubung ke data guru');
      idGuru = guru.id;
      rombelWali = await db.rombel.findMany({
        where: { id_semester: semester.id, id_wali_kelas: guru.id }, select: { id: true, nama_rombel: true }, orderBy: { nama_rombel: 'asc' },
      });
      where = { id_semester: semester.id, id_guru: guru.id };
    } else {
      const idSiswa = await this.siswaMilik(db, q.id_siswa, user);
      const ps = await db.penempatanSiswa.findFirst({
        where: { id_siswa: idSiswa, rombel: { id_semester: semester.id } },
        orderBy: { status: 'asc' }, // AKTIF lebih dulu daripada SELESAI/KELUAR
        select: { rombel: { select: { id: true, nama_rombel: true } } },
      });
      rombel = ps?.rombel ?? null;
      // Belum berrombel pada semester itu: jadwal kosong, bukan galat (SO-10 "Jadwal belum disusun").
      where = rombel ? { id_semester: semester.id, id_rombel: rombel.id } : null;
    }
    if (where && q.hari) where = { ...where, slot_jam: { hari: q.hari } };

    const slot = await db.slotJam.findMany({
      where: q.hari ? { hari: q.hari } : {},
      include: { _count: { select: { jadwal_pelajaran: true } } },
      orderBy: [{ hari: 'asc' }, { jam_ke: 'asc' }],
    });
    const jadwal = where ? await db.jadwalPelajaran.findMany({ where, include: sertakanJadwal, orderBy: [...urutJadwal] }) : [];
    const hasil: JadwalSaya = {
      id_semester: semester.id, nama_semester: semester.nama, rombel, id_guru: idGuru, rombel_wali: rombelWali,
      slot: slot.map(keSlot), jadwal: jadwal.map(keJadwal), info_ujian: null,
    };
    return hasil;
  }

  /** SISWA: dirinya sendiri (id_siswa dari klien diabaikan). ORANG_TUA: id_siswa wajib dan harus anaknya. */
  private async siswaMilik(db: Db, idSiswa: string | undefined, user: AuthUser): Promise<string> {
    const jenjang = this.tenant.jenjang;
    if (hasRole(user, ['SISWA'], jenjang)) {
      const siswa = await db.siswa.findFirst({ where: { id_user: user.sub, deleted_at: null }, select: { id: true } });
      if (!siswa) throw new ForbiddenException('Akun ini belum terhubung ke data siswa');
      return siswa.id;
    }
    if (hasRole(user, ['ORANG_TUA'], jenjang)) {
      if (!idSiswa) throw new BadRequestException('id_siswa wajib untuk orang tua');
      const anak = await db.siswaOrtu.findFirst({ where: { id_siswa: idSiswa, orang_tua: { id_user: user.sub } }, select: { id: true } });
      if (!anak) throw new ForbiddenException('Siswa ini bukan anak Anda');
      return idSiswa;
    }
    throw new ForbiddenException('Role Anda tidak punya jadwal pribadi');
  }

  private async semesterAktif(db: Db) {
    const s = await db.semester.findFirst({ where: { is_active: true }, select: { id: true, nama: true } });
    if (!s) throw new UnprocessableEntityException('Belum ada semester aktif');
    return s;
  }
}

function periksaRentang(mulai: string, selesai: string) {
  if (selesai <= mulai) throw new UnprocessableEntityException('jam_selesai harus setelah jam_mulai');
}
