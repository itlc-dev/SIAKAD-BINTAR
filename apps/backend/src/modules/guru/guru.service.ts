import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { FASE_LIST, type DirektoriTendikItem, type Fase, type Guru, type Jenjang } from '@siakad/shared-types';
import { ok, paged } from '../../common/api-result';
import type { Prisma } from '../../generated/jenjang';
import { type Aktor, TenantPrisma } from '../../prisma/tenant-prisma.service';
import { AkunPegawaiService, PESAN_AKUN_BENTROK, ROLE_TURUNAN_GURU, bentrokUnik } from './akun-pegawai.service';
import type { CreateGuruDto, DirektoriTendikQueryDto, ListGuruQueryDto, ListPegawaiQueryDto, TautkanGuruDto, UpdateGuruDto } from './guru.dto';

type Baris = Prisma.GuruGetPayload<object>;

const tanggal = (d: Date | null): string | null => (d ? d.toISOString().slice(0, 10) : null);
/** Kolom DATE dikirim sebagai tengah malam UTC supaya tanggalnya tidak bergeser oleh zona waktu server. */
/** `null` = dikosongkan (BUG-036), `undefined` = tidak berubah. */
const keDate = (s: string | null | undefined): Date | null | undefined => (s === null ? null : s ? new Date(`${s}T00:00:00.000Z`) : undefined);

/** Saringan bersama guru dan staf (PRM-18): jabatan, status kepegawaian, dan ada tidaknya NIP. */
export function saringanPegawai(q: ListPegawaiQueryDto): { jabatan?: Prisma.StringNullableFilter; status_kepegawaian?: Prisma.StringNullableFilter; AND?: object[] } {
  return {
    ...(q.jabatan ? { jabatan: { contains: q.jabatan, mode: 'insensitive' as const } } : {}),
    ...(q.status_kepegawaian ? { status_kepegawaian: { equals: q.status_kepegawaian, mode: 'insensitive' as const } } : {}),
    // NIP kosong bisa NULL atau string kosong: keduanya dianggap "belum punya NIP".
    ...(q.ada_nip === true ? { AND: [{ nip: { not: null } }, { nip: { not: '' } }] } : {}),
    ...(q.ada_nip === false ? { AND: [{ OR: [{ nip: null }, { nip: '' }] }] } : {}),
  };
}

export const keGuru = (g: Baris, username: string | null, fase: Fase[] = []): Guru => ({
  id: g.id,
  id_user: g.id_user,
  username,
  nip: g.nip,
  nuptk: g.nuptk,
  nama_lengkap: g.nama_lengkap,
  tempat_lahir: g.tempat_lahir,
  tanggal_lahir: tanggal(g.tanggal_lahir),
  jenis_kelamin: g.jenis_kelamin as Guru['jenis_kelamin'],
  agama: g.agama,
  pendidikan_terakhir: g.pendidikan_terakhir,
  jabatan: g.jabatan,
  status_kepegawaian: g.status_kepegawaian,
  no_hp: g.no_hp,
  email: g.email,
  fase,
  is_active: g.is_active,
  created_at: g.created_at.toISOString(),
  updated_at: g.updated_at.toISOString(),
});

@Injectable()
export class GuruService {
  constructor(private readonly tenant: TenantPrisma, private readonly akun: AkunPegawaiService) {}

  /** Username ada di schema_yayasan: dibaca terpisah lewat id (CLAUDE.md §2.4, join data yayasan). */
  private async usernames(ids: string[]): Promise<Map<string, string>> {
    if (!ids.length) return new Map();
    const rows = await this.tenant.yayasan.user.findMany({ where: { id: { in: ids } }, select: { id: true, username: true } });
    return new Map(rows.map((r) => [r.id, r.username]));
  }

  /**
   * PRM-19: fase yang diajar tiap guru, turunan pengampu aktif di semester aktif -> rombel -> kelas -> fase. Tidak disimpan di tabel guru,
   * karena satu guru bisa mengajar beberapa fase. Hasil diurut A..F.
   */
  private async fasePerGuru(ids: string[]): Promise<Map<string, Fase[]>> {
    const hasil = new Map<string, Fase[]>();
    if (!ids.length) return hasil;
    const rows = await this.tenant.db.pengampuMapel.findMany({
      where: { id_guru: { in: ids }, is_active: true, semester: { is_active: true } },
      select: { id_guru: true, rombel: { select: { kelas: { select: { fase: true } } } } },
    });
    for (const r of rows) {
      const f = r.rombel.kelas.fase as Fase | null;
      if (!f) continue;
      const ada = hasil.get(r.id_guru) ?? [];
      if (!ada.includes(f)) hasil.set(r.id_guru, [...ada, f].sort((a, b) => FASE_LIST.indexOf(a) - FASE_LIST.indexOf(b)));
      else hasil.set(r.id_guru, ada);
    }
    return hasil;
  }

  async list(q: ListGuruQueryDto) {
    const page = q.page ?? 1;
    const limit = q.limit ?? 20;
    // PRM-18: guru per mapel dan per fase = punya pengampu aktif di semester aktif untuk mapel atau kelas berfase itu.
    const pengampuAktif: Prisma.PengampuMapelWhereInput = {
      is_active: true,
      semester: { is_active: true },
      ...(q.id_mata_pelajaran ? { id_mata_pelajaran: q.id_mata_pelajaran } : {}),
      ...(q.fase ? { rombel: { kelas: { fase: q.fase } } } : {}),
    };
    const saring = saringanPegawai(q);
    const where: Prisma.GuruWhereInput = {
      deleted_at: null,
      ...(q.is_active === undefined ? {} : { is_active: q.is_active }),
      ...saring,
      ...(q.id_mata_pelajaran || q.fase ? { pengampu_mapel: { some: pengampuAktif } } : {}),
      ...(q.q
        ? { OR: [
            { nama_lengkap: { contains: q.q, mode: 'insensitive' } },
            { nip: { contains: q.q, mode: 'insensitive' } },
            { nuptk: { contains: q.q, mode: 'insensitive' } },
          ] }
        : {}),
    };
    const db = this.tenant.db;
    const [rows, total] = await Promise.all([
      db.guru.findMany({ where, orderBy: [{ nama_lengkap: 'asc' }, { id: 'asc' }], skip: (page - 1) * limit, take: limit }),
      db.guru.count({ where }),
    ]);
    const [nama, fase] = await Promise.all([
      this.usernames(rows.map((r) => r.id_user)),
      this.fasePerGuru(rows.map((r) => r.id)),
    ]);
    return paged(rows.map((r) => keGuru(r, nama.get(r.id_user) ?? null, fase.get(r.id) ?? [])), page, limit, total);
  }

  /**
   * Direktori tendik (R8 / F3-13 / N11): data umum guru & staf aktif (nama, jabatan, bagian, mapel aktif, jenjang).
   * Hanya memilih kolom non-sensitif dari DB agar NIP, NUPTK, tanggal lahir, no HP, email, dan akun tidak pernah bocor.
   */
  async direktori(q: DirektoriTendikQueryDto) {
    const page = q.page ?? 1;
    const limit = q.limit ?? 20;
    const jenjang = this.tenant.jenjang;
    const db = this.tenant.db;
    const ambilGuru = q.jenis !== 'STAF';
    const ambilStaf = q.jenis !== 'GURU' && !q.id_mata_pelajaran;

    const guruWhere: Prisma.GuruWhereInput = {
      deleted_at: null,
      is_active: true,
      ...(q.jabatan ? { jabatan: { contains: q.jabatan, mode: 'insensitive' } } : {}),
      ...(q.id_mata_pelajaran
        ? { pengampu_mapel: { some: { is_active: true, semester: { is_active: true }, id_mata_pelajaran: q.id_mata_pelajaran } } }
        : {}),
      ...(q.q
        ? {
            OR: [
              { nama_lengkap: { contains: q.q, mode: 'insensitive' } },
              { jabatan: { contains: q.q, mode: 'insensitive' } },
              {
                pengampu_mapel: {
                  some: {
                    is_active: true,
                    semester: { is_active: true },
                    mata_pelajaran: { nama_mapel: { contains: q.q, mode: 'insensitive' } },
                  },
                },
              },
            ],
          }
        : {}),
    };

    const stafWhere: Prisma.StafWhereInput = {
      deleted_at: null,
      is_active: true,
      ...(q.jabatan ? { jabatan: { contains: q.jabatan, mode: 'insensitive' } } : {}),
      ...(q.q
        ? {
            OR: [
              { nama_lengkap: { contains: q.q, mode: 'insensitive' } },
              { jabatan: { contains: q.q, mode: 'insensitive' } },
              { bagian: { contains: q.q, mode: 'insensitive' } },
            ],
          }
        : {}),
    };

    const [guruRows, stafRows] = await Promise.all([
      ambilGuru
        ? db.guru.findMany({ where: guruWhere, select: { id: true, nama_lengkap: true, jabatan: true }, orderBy: [{ nama_lengkap: 'asc' }, { id: 'asc' }] })
        : Promise.resolve([]),
      ambilStaf
        ? db.staf.findMany({ where: stafWhere, select: { id: true, nama_lengkap: true, jabatan: true, bagian: true }, orderBy: [{ nama_lengkap: 'asc' }, { id: 'asc' }] })
        : Promise.resolve([]),
    ]);

    const mapelPerGuru = new Map<string, string[]>();
    if (guruRows.length) {
      const pengampu = await db.pengampuMapel.findMany({
        where: { id_guru: { in: guruRows.map((g) => g.id) }, is_active: true, semester: { is_active: true } },
        select: { id_guru: true, mata_pelajaran: { select: { nama_mapel: true } } },
      });
      for (const p of pengampu) {
        const namaMapel = p.mata_pelajaran.nama_mapel;
        const daftar = mapelPerGuru.get(p.id_guru) ?? [];
        if (!daftar.includes(namaMapel)) {
          daftar.push(namaMapel);
          mapelPerGuru.set(p.id_guru, daftar);
        }
      }
      for (const daftar of mapelPerGuru.values()) daftar.sort((a, b) => a.localeCompare(b, 'id'));
    }

    const semua: DirektoriTendikItem[] = [
      ...guruRows.map((g): DirektoriTendikItem => ({
        id: g.id,
        jenis: 'GURU',
        nama_lengkap: g.nama_lengkap,
        jabatan: g.jabatan,
        bagian: null,
        mata_pelajaran: mapelPerGuru.get(g.id) ?? [],
        jenjang,
      })),
      ...stafRows.map((s): DirektoriTendikItem => ({
        id: s.id,
        jenis: 'STAF',
        nama_lengkap: s.nama_lengkap,
        jabatan: s.jabatan,
        bagian: s.bagian,
        mata_pelajaran: [],
        jenjang,
      })),
    ].sort((a, b) => a.nama_lengkap.localeCompare(b.nama_lengkap, 'id') || a.id.localeCompare(b.id));

    const mulai = (page - 1) * limit;
    return paged(semua.slice(mulai, mulai + limit), page, limit, semua.length);
  }

  /** Baris guru milik akun yang login (Profil Saya). Kepemilikan = `id_user` dari token, bukan id dari klien. */
  async saya(idUser: string) {
    const g = await this.tenant.db.guru.findFirst({ where: { id_user: idUser, deleted_at: null } });
    if (!g) throw new NotFoundException('Data guru untuk akun ini tidak ditemukan di jenjang ini');
    const [nama, fase] = await Promise.all([this.usernames([g.id_user]), this.fasePerGuru([g.id])]);
    return ok(keGuru(g, nama.get(g.id_user) ?? null, fase.get(g.id) ?? []));
  }

  async get(id: string) {
    const g = await this.tenant.db.guru.findFirst({ where: { id, deleted_at: null } });
    if (!g) throw new NotFoundException('Guru tidak ditemukan');
    const [nama, fase] = await Promise.all([this.usernames([g.id_user]), this.fasePerGuru([g.id])]);
    return ok(keGuru(g, nama.get(g.id_user) ?? null, fase.get(g.id) ?? []));
  }

  async create(dto: CreateGuruDto, aktor: Aktor) {
    const jenjang = this.tenant.jenjang;
    const password_hash = await this.akun.hash(dto.password);
    try {
      const { g, username } = await this.tenant.transaksi(aktor, async (tx) => {
        if (dto.nip && (await tx.guru.findFirst({ where: { nip: dto.nip, deleted_at: null }, select: { id: true } }))) {
          throw new ConflictException('NIP sudah dipakai');
        }
        const akun = await this.akun.buat(tx, {
          jenjang, role: 'GURU', username: dto.username, email: dto.email, password_hash,
          nama_lengkap: dto.nama_lengkap, no_hp: dto.no_hp,
        });
        const baru = await tx.guru.create({
          data: {
            id_user: akun.id_user,
            nip: dto.nip ?? null,
            nuptk: dto.nuptk ?? null,
            nama_lengkap: dto.nama_lengkap,
            tempat_lahir: dto.tempat_lahir ?? null,
            tanggal_lahir: keDate(dto.tanggal_lahir) ?? null,
            jenis_kelamin: dto.jenis_kelamin ?? null,
            agama: dto.agama ?? null,
            pendidikan_terakhir: dto.pendidikan_terakhir ?? null,
            jabatan: dto.jabatan ?? null,
            status_kepegawaian: dto.status_kepegawaian ?? null,
            no_hp: dto.no_hp ?? null,
            email: dto.email?.toLowerCase() ?? null,
          },
        });
        return { g: baru, username: akun.username };
      });
      return ok(keGuru(g, username), 'Guru dibuat');
    } catch (e) {
      if (bentrokUnik(e)) throw new ConflictException(PESAN_AKUN_BENTROK);
      throw e;
    }
  }

  /**
   * BUG-094: menautkan akun guru yang sudah ada di jenjang lain sebagai guru jenjang ini (tanpa akun kedua). Dengan satu `id_user` untuk
   * orang yang sama, jadwal mengajar di dua jenjang bisa diperiksa bentroknya (JadwalService.periksaLintasJenjang).
   */
  async tautkan(dto: TautkanGuruDto, aktor: Aktor) {
    const jenjang = this.tenant.jenjang;
    try {
      const { g, username } = await this.tenant.transaksi(aktor, async (tx) => {
        if (dto.nip && (await tx.guru.findFirst({ where: { nip: dto.nip, deleted_at: null }, select: { id: true } }))) {
          throw new ConflictException('NIP sudah dipakai');
        }
        const akun = await this.akun.tautkan(tx, { jenjang, role: 'GURU', username: dto.username, email: dto.email });
        if (await tx.guru.findFirst({ where: { id_user: akun.id_user, deleted_at: null }, select: { id: true } })) {
          throw new ConflictException('Akun ini sudah menjadi guru di jenjang ini');
        }
        const baru = await tx.guru.create({
          data: {
            id_user: akun.id_user,
            nip: dto.nip ?? null,
            nuptk: dto.nuptk ?? null,
            nama_lengkap: akun.nama_lengkap,
            jabatan: dto.jabatan ?? null,
            status_kepegawaian: dto.status_kepegawaian ?? null,
            no_hp: dto.no_hp ?? akun.no_hp,
            email: akun.email,
          },
        });
        return { g: baru, username: akun.username };
      });
      return ok(keGuru(g, username), 'Akun guru ditautkan ke jenjang ini');
    } catch (e) {
      if (bentrokUnik(e)) throw new ConflictException('Akun ini sudah menjadi guru di jenjang ini');
      throw e;
    }
  }

  /**
   * BUG-101: `is_active` true menjadi false mencabut role dan sesi login guru di jenjang ini (akun tetap ada), dan false menjadi true
   * memulihkannya. Penonaktifan tidak ditolak karena masih bertugas (beda dengan hapus): admin diperingatkan lewat pesan, supaya guru
   * yang berhenti mendadak tidak tertahan di aplikasi.
   */
  async update(id: string, dto: UpdateGuruDto, aktor: Aktor) {
    const jenjang: Jenjang = this.tenant.jenjang;
    try {
      const { g, username, pesan } = await this.tenant.transaksi(aktor, async (tx) => {
        const lama = await tx.guru.findFirst({ where: { id, deleted_at: null } });
        if (!lama) throw new NotFoundException('Guru tidak ditemukan');
        if (dto.nip && dto.nip !== lama.nip
          && (await tx.guru.findFirst({ where: { nip: dto.nip, deleted_at: null, id: { not: id } }, select: { id: true } }))) {
          throw new ConflictException('NIP sudah dipakai');
        }
        await this.akun.ubahProfil(tx, lama.id_user, { nama_lengkap: dto.nama_lengkap, email: dto.email, no_hp: dto.no_hp });
        const baru = await tx.guru.update({
          where: { id },
          data: {
            nip: dto.nip, nuptk: dto.nuptk, nama_lengkap: dto.nama_lengkap, tempat_lahir: dto.tempat_lahir,
            tanggal_lahir: keDate(dto.tanggal_lahir), jenis_kelamin: dto.jenis_kelamin, agama: dto.agama,
            pendidikan_terakhir: dto.pendidikan_terakhir, jabatan: dto.jabatan, status_kepegawaian: dto.status_kepegawaian,
            // `null` mengosongkan email guru (BUG-036); `?.toLowerCase()` saja mengubah null menjadi undefined (tidak berubah).
            no_hp: dto.no_hp, email: dto.email === null ? null : dto.email?.toLowerCase(), is_active: dto.is_active,
          },
        });
        let pesan = 'Guru diperbarui';
        if (lama.is_active && dto.is_active === false) {
          await this.akun.hentikan(tx, { aktorId: aktor.id, tabel: 'guru', idProfil: id, idUser: lama.id_user, roles: ROLE_TURUNAN_GURU, jenjang });
          pesan = `Guru dinonaktifkan: role dan sesi login di jenjang ini dicabut.${await this.peringatanPenugasan(tx, id)}`;
        } else if (!lama.is_active && dto.is_active === true) {
          const jejak = await this.akun.jejakNonaktif(tx, 'guru', id, ROLE_TURUNAN_GURU);
          // Tanpa jejak (dinonaktifkan sebelum perbaikan ini) guru kembali sebagai GURU; WALI_KELAS diturunkan dari penugasan.
          await this.akun.pulihkan(tx, lama.id_user, jejak.roles.length ? jejak.roles : ['GURU'], jenjang, jejak.akunDinonaktifkan);
          pesan = 'Guru diaktifkan kembali: role di jenjang ini dipulihkan';
        }
        const [u] = await tx.$queryRaw<{ username: string }[]>`SELECT username FROM schema_yayasan.users WHERE id = ${lama.id_user}::uuid`;
        return { g: baru, username: u?.username ?? null, pesan };
      });
      return ok(keGuru(g, username), pesan);
    } catch (e) {
      if (bentrokUnik(e)) throw new ConflictException(PESAN_AKUN_BENTROK);
      throw e;
    }
  }

  /** Kalimat peringatan bila guru yang dinonaktifkan masih wali kelas atau pengampu aktif pada semester aktif; kosong bila tidak. */
  private async peringatanPenugasan(tx: Prisma.TransactionClient, id: string): Promise<string> {
    const wali = await tx.rombel.findMany({
      where: { id_wali_kelas: id, semester: { is_active: true } }, select: { nama_rombel: true }, orderBy: { nama_rombel: 'asc' },
    });
    const ampu = await tx.pengampuMapel.count({ where: { id_guru: id, is_active: true, semester: { is_active: true } } });
    const bagian: string[] = [];
    if (wali.length) bagian.push(`masih wali kelas ${wali.map((r) => r.nama_rombel).join(', ')}`);
    if (ampu) bagian.push(`masih mengampu ${ampu} mata pelajaran`);
    return bagian.length ? ` Peringatan: ${bagian.join(' dan ')} pada semester aktif. Ganti penugasannya.` : '';
  }

  /**
   * Soft delete. Hak akun di jenjang ini dicabut; akun ikut di-soft-delete bila tidak punya hak lain.
   * USL-009 (b), BUG-013: ditolak 409 bila guru masih wali kelas atau pengampu aktif pada semester aktif. Guru dikunci
   * `FOR UPDATE` dulu, jadi penugasan yang dibuat bersamaan tidak lolos di antara pemeriksaan dan penghapusan.
   */
  async remove(id: string, aktor: Aktor) {
    const jenjang: Jenjang = this.tenant.jenjang;
    await this.tenant.transaksi(aktor, async (tx) => {
      const [kunci] = await tx.$queryRaw<{ id: string }[]>`SELECT id FROM guru WHERE id = ${id}::uuid AND deleted_at IS NULL FOR UPDATE`;
      const g = kunci ? await tx.guru.findFirst({ where: { id, deleted_at: null } }) : null;
      if (!g) throw new NotFoundException('Guru tidak ditemukan');
      const wali = await tx.rombel.findMany({
        where: { id_wali_kelas: id, semester: { is_active: true } }, select: { nama_rombel: true }, orderBy: { nama_rombel: 'asc' },
      });
      if (wali.length) {
        throw new ConflictException(`Guru masih wali kelas ${wali.map((r) => r.nama_rombel).join(', ')} pada semester aktif. Ganti wali kelasnya dulu`);
      }
      const ampu = await tx.pengampuMapel.count({ where: { id_guru: id, is_active: true, semester: { is_active: true } } });
      if (ampu) throw new ConflictException(`Guru masih mengampu ${ampu} mata pelajaran pada semester aktif. Ganti pengampunya dulu`);
      await tx.guru.update({ where: { id }, data: { deleted_at: new Date(), is_active: false } });
      await this.akun.cabut(tx, g.id_user, ROLE_TURUNAN_GURU, jenjang);
    });
    return ok(null, 'Guru dihapus');
  }
}
