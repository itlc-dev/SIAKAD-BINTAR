import { ConflictException, Injectable, InternalServerErrorException, NotFoundException, UnprocessableEntityException } from '@nestjs/common';
import {
  formatNamaRombel,
  type AnggotaRombel, type HasilPenempatan, type JenisKelamin, type Jenjang, type KandidatSekretaris, type Rombel,
  type StatusPenempatanSiswa,
} from '@siakad/shared-types';
import { ok, paged } from '../../common/api-result';
import { type AuthUser, hasRole } from '../../common/guards/access';
import { pastikanSemesterBelumLampau } from '../../common/semester-lampau';
import type { Prisma } from '../../generated/jenjang';
import { type Aktor, TenantPrisma } from '../../prisma/tenant-prisma.service';
import type { AnggotaRombelQueryDto, CreateRombelDto, ListRombelQueryDto, SetPenempatanDto, UpdateRombelDto } from './kelas.dto';

type Baris = Prisma.RombelGetPayload<{ include: { kelas: { select: { nama_kelas: true; tingkat: true } } } }>;
type Tx = Prisma.TransactionClient;
const sertakanKelas = { kelas: { select: { nama_kelas: true, tingkat: true } } } as const;

const keRombel = (r: Baris): Rombel => ({
  id: r.id,
  id_kelas: r.id_kelas,
  id_semester: r.id_semester,
  id_wali_kelas: r.id_wali_kelas,
  id_user_sekretaris: r.id_user_sekretaris ?? null,
  id_ruangan: r.id_ruangan,
  id_kurikulum: r.id_kurikulum,
  nama_rombel: r.nama_rombel,
  jumlah_siswa: r.jumlah_siswa,
  is_active: r.is_active,
  nama_kelas: r.kelas.nama_kelas,
  tingkat: r.kelas.tingkat,
  created_at: r.created_at.toISOString(),
  updated_at: r.updated_at.toISOString(),
});

@Injectable()
export class RombelService {
  constructor(private readonly tenant: TenantPrisma) {}

  /**
   * AJ, SUPER_ADMIN, dan peran pengawas (KS, WK, BK; baca saja, BUG-027) melihat semua rombel. GURU dan WALI_KELAS hanya rombel
   * yang mereka walikan atau ajar (`API_AND_DB_LOGIC.md` §1: "GM, WLK (GET)"). Pencocokan lewat `guru.id_user`.
   */
  private saringanAkses(user: AuthUser): Prisma.RombelWhereInput {
    if (hasRole(user, ['SUPER_ADMIN', 'ADMIN_JENJANG', 'KEPALA_SEKOLAH', 'WAKIL_KEPALA_SEKOLAH', 'GURU_BK', 'BENDAHARA', 'STAF_TU'], this.tenant.jenjang)) return {};
    return { OR: [{ wali_kelas: { id_user: user.sub } }, { pengampu_mapel: { some: { guru: { id_user: user.sub } } } }] };
  }

  async list(q: ListRombelQueryDto, user: AuthUser) {
    const page = q.page ?? 1;
    const limit = q.limit ?? 20;
    const where: Prisma.RombelWhereInput = {
      ...(q.id_semester ? { id_semester: q.id_semester } : {}),
      ...(q.id_kelas ? { id_kelas: q.id_kelas } : {}),
      ...(q.id_wali_kelas ? { id_wali_kelas: q.id_wali_kelas } : {}),
      ...this.saringanAkses(user),
    };
    const db = this.tenant.db;
    const [rows, total] = await Promise.all([
      db.rombel.findMany({ where, include: sertakanKelas, orderBy: [{ nama_rombel: 'asc' }, { id: 'asc' }], skip: (page - 1) * limit, take: limit }),
      db.rombel.count({ where }),
    ]);
    return paged(rows.map(keRombel), page, limit, total);
  }

  /** `GET /rombel/:id` (USL-025, BUG-011). Rombel di luar akses GURU/WALI_KELAS dijawab 404, tidak membocorkan keberadaannya. */
  async detail(id: string, user: AuthUser) {
    return ok(keRombel(await this.muatRombel(id, user)));
  }

  /**
   * `GET /rombel/:id/siswa` (USL-025, BUG-004). Bawaan hanya penempatan `AKTIF`, yaitu daftar yang diganti `PUT /rombel/:id/siswa`,
   * jadi klien yang memakainya sebagai isi awal "Ubah anggota" tidak mengeluarkan siswa lama dan tidak menghidupkan penempatan lama.
   * Urut `nomor_urut` (kosong di akhir), lalu nama.
   */
  async anggota(id: string, q: AnggotaRombelQueryDto, user: AuthUser) {
    await this.muatRombel(id, user);
    const status: StatusPenempatanSiswa = q.status ?? 'AKTIF';
    const rows = await this.tenant.db.penempatanSiswa.findMany({
      where: { id_rombel: id, status, siswa: { deleted_at: null } },
      include: { siswa: { select: { nisn: true, nis: true, nama_lengkap: true, jenis_kelamin: true, status_siswa: true } } },
      orderBy: [{ nomor_urut: { sort: 'asc', nulls: 'last' } }, { siswa: { nama_lengkap: 'asc' } }, { id_siswa: 'asc' }],
    });
    return ok(rows.map((p): AnggotaRombel => ({
      id_penempatan: p.id,
      id_siswa: p.id_siswa,
      nisn: p.siswa.nisn,
      nis: p.siswa.nis,
      nama_lengkap: p.siswa.nama_lengkap,
      jenis_kelamin: p.siswa.jenis_kelamin as JenisKelamin,
      status_siswa: p.siswa.status_siswa,
      nomor_urut: p.nomor_urut,
      status_penempatan: p.status as StatusPenempatanSiswa,
    })));
  }

  /** `id_kurikulum` diisi trigger `trg_rombel_kurikulum_default` dari `kurikulum_berlaku`; bila belum diatur, database menjawab 422 (BT422). */
  async buat(dto: CreateRombelDto, aktor: Aktor) {
    const jenjang = this.tenant.jenjang;
    const row = await this.tenant.transaksi(aktor, async (tx) => {
      const kelas = await tx.kelas.findUnique({
        where: { id: dto.id_kelas },
        select: { is_active: true, tingkat: true, program_keahlian: true },
      });
      if (!kelas) throw new UnprocessableEntityException('Kelas tidak ditemukan');
      if (!kelas.is_active) throw new ConflictException('Kelas sudah nonaktif');
      if (!(await tx.semester.findUnique({ where: { id: dto.id_semester }, select: { id: true } }))) {
        throw new UnprocessableEntityException('Semester tidak ditemukan');
      }
      await pastikanSemesterBelumLampau(tx, dto.id_semester);
      await this.pastikanSesuaiTemplate(tx, dto.nama_rombel, kelas.tingkat, kelas.program_keahlian ?? null);
      const wali = dto.id_wali_kelas ? await this.pastikanGuru(tx, dto.id_wali_kelas) : null;
      if (dto.id_user_sekretaris) await this.pastikanAkunSekretaris(tx, dto.id_user_sekretaris, dto.id_semester, jenjang, null);
      if (dto.id_ruangan) await this.pastikanRuangan(tx, dto.id_ruangan);
      if (await tx.rombel.findFirst({ where: { id_kelas: dto.id_kelas, id_semester: dto.id_semester, nama_rombel: dto.nama_rombel }, select: { id: true } })) {
        throw new ConflictException('Rombel dengan nama itu sudah ada pada kelas dan semester ini');
      }
      const baru = await tx.rombel.create({
        data: {
          id_kelas: dto.id_kelas,
          id_semester: dto.id_semester,
          id_wali_kelas: dto.id_wali_kelas ?? null,
          id_user_sekretaris: dto.id_user_sekretaris ?? null,
          id_ruangan: dto.id_ruangan ?? null,
          nama_rombel: dto.nama_rombel,
        },
        include: sertakanKelas,
      });
      if (wali) await this.beriRoleWali(tx, wali.id_user, jenjang);
      if (dto.id_user_sekretaris) await this.beriRoleSekretaris(tx, dto.id_user_sekretaris, jenjang);
      return baru;
    });
    return ok(keRombel(row), 'Rombel dibuat');
  }

  async ubah(id: string, dto: UpdateRombelDto, aktor: Aktor) {
    const jenjang = this.tenant.jenjang;
    const row = await this.tenant.transaksi(aktor, async (tx) => {
      const lama = await tx.rombel.findUnique({
        where: { id },
        include: { kelas: { select: { tingkat: true, program_keahlian: true } } },
      });
      if (!lama) throw new NotFoundException('Rombel tidak ditemukan');
      await pastikanSemesterBelumLampau(tx, lama.id_semester);
      const waliBaru = dto.id_wali_kelas ? await this.pastikanGuru(tx, dto.id_wali_kelas) : null;
      const sekBaru = dto.id_user_sekretaris; // undefined = tidak disentuh, null = lepas, uuid = tautkan
      if (sekBaru) await this.pastikanAkunSekretaris(tx, sekBaru, lama.id_semester, jenjang, id);
      if (dto.id_ruangan) await this.pastikanRuangan(tx, dto.id_ruangan);
      // Nama lama di luar template tetap boleh disimpan ulang; hanya nama yang BERUBAH wajib mengikuti template aktif.
      if (dto.nama_rombel && dto.nama_rombel !== lama.nama_rombel) {
        await this.pastikanSesuaiTemplate(tx, dto.nama_rombel, lama.kelas.tingkat, lama.kelas.program_keahlian ?? null);
      }
      if (dto.nama_rombel && dto.nama_rombel !== lama.nama_rombel
        && (await tx.rombel.findFirst({
          where: { id_kelas: lama.id_kelas, id_semester: lama.id_semester, nama_rombel: dto.nama_rombel, id: { not: id } },
          select: { id: true },
        }))) {
        throw new ConflictException('Rombel dengan nama itu sudah ada pada kelas dan semester ini');
      }
      const baru = await tx.rombel.update({
        where: { id },
        data: {
          nama_rombel: dto.nama_rombel, id_wali_kelas: dto.id_wali_kelas, id_user_sekretaris: sekBaru, id_ruangan: dto.id_ruangan,
          is_active: dto.is_active,
        },
        include: sertakanKelas,
      });
      const sekLama = lama.id_user_sekretaris ?? null;
      if (sekBaru) {
        await this.beriRoleSekretaris(tx, sekBaru, jenjang);
        if (sekLama && sekLama !== sekBaru) await this.cabutRoleSekretarisBilaTakDipakai(tx, sekLama, jenjang);
      } else if (sekBaru === null && sekLama) {
        await this.cabutRoleSekretarisBilaTakDipakai(tx, sekLama, jenjang);
      }
      if (waliBaru) {
        // Idempoten: mengirim ulang wali yang sama memulihkan role yang belum ada (rombel yang dibuat sebelum BUG-012 diperbaiki).
        await this.beriRoleWali(tx, waliBaru.id_user, jenjang);
        if (lama.id_wali_kelas && lama.id_wali_kelas !== dto.id_wali_kelas) {
          await this.cabutRoleWaliBilaTakMewalikan(tx, lama.id_wali_kelas, jenjang);
        }
      } else if (dto.id_wali_kelas === null && lama.id_wali_kelas) {
        // Wali dikosongkan (`null`): sebelumnya role WALI_KELAS wali lama tertinggal karena pencabutan hanya terjadi saat ada wali baru.
        await this.cabutRoleWaliBilaTakMewalikan(tx, lama.id_wali_kelas, jenjang);
      }
      return baru;
    });
    return ok(keRombel(row), 'Rombel diperbarui');
  }

  /**
   * Menggantikan seluruh siswa AKTIF di rombel: yang tidak ada di daftar dikeluarkan dari rombel ini (status KELUAR, baris riwayat tidak
   * dihapus; BUG-078), yang baru ditambah, nomor urut yang berubah diperbarui. Rombel semester yang sudah berakhir dikunci, dan siswa yang
   * sudah punya rapor DISETUJUI di rombel ini tidak bisa dikeluarkan (buka persetujuannya dulu). Satu transaksi dengan rombel dikunci (`FOR UPDATE`), jadi dua operator tidak saling menimpa.
   * Tolak bila melebihi `kelas.kapasitas`, bila siswa tidak aktif atau tidak ada, atau sudah AKTIF di rombel lain pada semester yang sama.
   * Baris siswa juga dikunci (urut `id`, BUG-015), jadi dua operator yang menempatkan siswa yang sama ke dua rombel berbeda
   * bersamaan tidak sama-sama lolos: yang kedua menunggu, lalu cek bentrok melihat penempatan yang pertama.
   */
  async setSiswa(id: string, dto: SetPenempatanDto, aktor: Aktor) {
    const daftar = dto.siswa;
    const ids = daftar.map((s) => s.id_siswa);
    if (new Set(ids).size !== ids.length) throw new UnprocessableEntityException('Ada siswa yang muncul lebih dari sekali');
    const urut = daftar.map((s) => s.nomor_urut).filter((n): n is number => n !== undefined);
    if (new Set(urut).size !== urut.length) throw new UnprocessableEntityException('Nomor urut ganda');

    const hasil = await this.tenant.transaksi(aktor, async (tx): Promise<HasilPenempatan> => {
      const [r] = await tx.$queryRaw<{ id_kelas: string; id_semester: string }[]>`
        SELECT id_kelas, id_semester FROM rombel WHERE id = ${id}::uuid FOR UPDATE`;
      if (!r) throw new NotFoundException('Rombel tidak ditemukan');
      // Rombel semester lampau adalah riwayat: anggotanya tidak diubah lagi (BUG-078, BUG-114). Semester mendatang boleh disiapkan.
      await pastikanSemesterBelumLampau(tx, r.id_semester);
      const semester = await tx.semester.findUnique({ where: { id: r.id_semester }, select: { tgl_selesai: true } });
      if (semester && semester.tgl_selesai.getTime() < Date.now() - 24 * 3600 * 1000) {
        throw new ConflictException('Semester rombel ini sudah berakhir; daftar anggotanya adalah riwayat dan tidak dapat diubah');
      }
      const kelas = await tx.kelas.findUniqueOrThrow({ where: { id: r.id_kelas }, select: { kapasitas: true } });
      if (kelas.kapasitas !== null && daftar.length > kelas.kapasitas) {
        throw new ConflictException(`Jumlah siswa (${daftar.length}) melebihi kapasitas kelas (${kelas.kapasitas})`);
      }

      if (ids.length) {
        const siswa = await tx.$queryRaw<{ id: string; status_siswa: string }[]>`
          SELECT id, status_siswa FROM siswa WHERE id = ANY(${ids}::uuid[]) AND deleted_at IS NULL ORDER BY id FOR UPDATE`;
        const ketemu = new Map(siswa.map((s) => [s.id, s.status_siswa]));
        const hilang = ids.filter((i) => !ketemu.has(i));
        if (hilang.length) throw new UnprocessableEntityException(`${hilang.length} siswa tidak ditemukan`);
        const takAktif = ids.filter((i) => ketemu.get(i) !== 'AKTIF');
        if (takAktif.length) throw new UnprocessableEntityException(`${takAktif.length} siswa berstatus tidak aktif`);
        const bentrok = await tx.penempatanSiswa.count({
          where: { id_siswa: { in: ids }, status: 'AKTIF', id_rombel: { not: id }, rombel: { id_semester: r.id_semester } },
        });
        if (bentrok) throw new ConflictException(`${bentrok} siswa sudah ditempatkan di rombel lain pada semester ini`);
      }

      const ada = await tx.penempatanSiswa.findMany({ where: { id_rombel: id } });
      const dikenal = new Map(ada.map((p) => [p.id_siswa, p]));
      const keluar = ada.filter((p) => p.status === 'AKTIF' && !ids.includes(p.id_siswa));
      if (keluar.length) {
        const disetujui = await tx.raporCatatan.count({ where: { id_rombel: id, id_siswa: { in: keluar.map((p) => p.id_siswa) }, status_rapor: 'DISETUJUI' } });
        if (disetujui) throw new ConflictException(`${disetujui} siswa yang dikeluarkan sudah punya rapor DISETUJUI di rombel ini; buka persetujuan rapornya dulu`);
        // Status KELUAR, bukan dihapus: absensi, nilai, dan riwayat penempatan siswa tetap terbaca, dan siswa yang masuk lagi memakai baris yang sama.
        await tx.penempatanSiswa.updateMany({ where: { id: { in: keluar.map((p) => p.id) } }, data: { status: 'KELUAR' } });
      }

      const baru = daftar.filter((s) => !dikenal.has(s.id_siswa));
      if (baru.length) {
        await tx.penempatanSiswa.createMany({
          data: baru.map((s) => ({ id_siswa: s.id_siswa, id_rombel: id, nomor_urut: s.nomor_urut ?? null, status: 'AKTIF' })),
        });
      }
      let diubah = 0;
      for (const s of daftar) {
        const p = dikenal.get(s.id_siswa);
        if (!p) continue;
        const urutBaru = s.nomor_urut ?? p.nomor_urut;
        if (p.status !== 'AKTIF' || p.nomor_urut !== urutBaru) {
          await tx.penempatanSiswa.update({ where: { id: p.id }, data: { status: 'AKTIF', nomor_urut: urutBaru } });
          diubah++;
        }
      }

      // BUG-015: siswa lama yang nomor urutnya tidak dikirim mempertahankan nomor lama, jadi keunikan diperiksa di seluruh
      // anggota AKTIF setelah daftar diterapkan. Melempar di sini membatalkan seluruh transaksi.
      const ganda = await tx.$queryRaw<{ nomor_urut: number }[]>`
        SELECT nomor_urut FROM penempatan_siswa
        WHERE id_rombel = ${id}::uuid AND status = 'AKTIF' AND nomor_urut IS NOT NULL
        GROUP BY nomor_urut HAVING count(*) > 1 ORDER BY nomor_urut`;
      if (ganda.length) {
        throw new UnprocessableEntityException(`Nomor urut ganda di rombel ini: ${ganda.map((g) => g.nomor_urut).join(', ')}`);
      }

      const jumlah = await tx.penempatanSiswa.count({ where: { id_rombel: id, status: 'AKTIF' } });
      await tx.rombel.update({ where: { id }, data: { jumlah_siswa: jumlah } });
      return { id_rombel: id, jumlah_siswa: jumlah, ditambah: baru.length, diubah, dikeluarkan: keluar.length };
    });
    return ok(hasil, 'Daftar siswa rombel diperbarui');
  }

  private async muatRombel(id: string, user: AuthUser): Promise<Baris> {
    const r = await this.tenant.db.rombel.findFirst({ where: { id, ...this.saringanAkses(user) }, include: sertakanKelas });
    if (!r) throw new NotFoundException('Rombel tidak ditemukan');
    return r;
  }

  private async pastikanGuru(tx: Tx, id: string): Promise<{ id_user: string }> {
    const g = await tx.guru.findFirst({ where: { id, deleted_at: null }, select: { is_active: true, id_user: true } });
    if (!g) throw new UnprocessableEntityException('Guru tidak ditemukan');
    if (!g.is_active) throw new ConflictException('Guru sudah nonaktif');
    return g;
  }

  /**
   * BUG-012 (USL-009 butir 1): `WALI_KELAS` datang dari penugasan rombel. Ditulis ke `schema_yayasan.user_roles` dari transaksi
   * jenjang yang sama (`CLAUDE.md` §2.4). Modul `kelas` tidak boleh memakai `AkunPegawaiService` (`CLAUDE.md` §7.1), jadi
   * raw SQL di sini. Sesi tidak dicabut: `POST /auth/refresh` membaca ulang role dari database, jadi role baru ikut di token berikutnya.
   */
  private async beriRoleWali(tx: Tx, idUser: string, jenjang: Jenjang): Promise<void> {
    const n = await tx.$executeRaw`
      INSERT INTO schema_yayasan.user_roles (id_user, id_role, id_unit_jenjang)
      SELECT ${idUser}::uuid, r.id, un.id
      FROM schema_yayasan.roles r JOIN schema_yayasan.unit_jenjang un ON un.kode_jenjang = ${jenjang}
      WHERE r.nama_role = 'WALI_KELAS'
      ON CONFLICT (id_user, id_role, id_unit_jenjang) DO NOTHING`;
    if (n > 0) return;
    // 0 baris = sudah dimiliki (wajar) ATAU role/unit referensi tidak ada (kesalahan data referensi).
    const [ada] = await tx.$queryRaw<{ n: number }[]>`
      SELECT count(*)::int AS n FROM schema_yayasan.user_roles ur
      JOIN schema_yayasan.roles r ON r.id = ur.id_role
      JOIN schema_yayasan.unit_jenjang un ON un.id = ur.id_unit_jenjang
      WHERE ur.id_user = ${idUser}::uuid AND r.nama_role = 'WALI_KELAS' AND un.kode_jenjang = ${jenjang}`;
    if (!ada || ada.n === 0) throw new InternalServerErrorException(`Role WALI_KELAS atau unit ${jenjang} belum ada di schema_yayasan`);
  }

  /**
   * Wali lama kehilangan `WALI_KELAS` di jenjang ini hanya bila tidak lagi mewalikan rombel mana pun di jenjang ini (semester
   * mana pun), supaya wali semester lalu yang masih menyelesaikan rapornya tidak terkunci. Role `GURU` dan akses jenjang tidak disentuh.
   */
  private async cabutRoleWaliBilaTakMewalikan(tx: Tx, idGuru: string, jenjang: Jenjang): Promise<void> {
    if (await tx.rombel.count({ where: { id_wali_kelas: idGuru } })) return;
    const g = await tx.guru.findUnique({ where: { id: idGuru }, select: { id_user: true } });
    if (!g) return;
    await tx.$executeRaw`
      DELETE FROM schema_yayasan.user_roles ur
      USING schema_yayasan.roles r, schema_yayasan.unit_jenjang un
      WHERE ur.id_user = ${g.id_user}::uuid AND r.id = ur.id_role AND r.nama_role = 'WALI_KELAS'
        AND un.id = ur.id_unit_jenjang AND un.kode_jenjang = ${jenjang}`;
  }

  // ─── Akun sekretaris kelas (KEP-25) ────────────────────────────────────────────────────────────

  /**
   * `GET /rombel/kandidat-sekretaris`: akun aktif ber-akses jenjang ini yang boleh ditautkan sebagai sekretaris, yaitu akun khusus
   * tanpa role selain SEKRETARIS_KELAS. Admin jenjang membuatnya dulu di halaman User (`POST /users` memberi akses jenjang), lalu
   * memilihnya di form rombel. Akun guru, staf, siswa, dan orang tua tidak pernah muncul.
   */
  async kandidatSekretaris() {
    const jenjang = this.tenant.jenjang;
    const db = this.tenant.db;
    const akun = await this.tenant.yayasan.$queryRaw<{ id: string; username: string; nama_lengkap: string }[]>`
      SELECT u.id, u.username, u.nama_lengkap
      FROM schema_yayasan.users u
      WHERE u.deleted_at IS NULL AND u.is_active
        AND (EXISTS (SELECT 1 FROM schema_yayasan.user_jenjang_access a JOIN schema_yayasan.unit_jenjang un ON un.id = a.id_unit_jenjang
                     WHERE a.id_user = u.id AND un.kode_jenjang = ${jenjang})
          OR EXISTS (SELECT 1 FROM schema_yayasan.user_roles ur JOIN schema_yayasan.unit_jenjang un ON un.id = ur.id_unit_jenjang
                     WHERE ur.id_user = u.id AND un.kode_jenjang = ${jenjang}))
        AND NOT EXISTS (SELECT 1 FROM schema_yayasan.user_roles ur JOIN schema_yayasan.roles r ON r.id = ur.id_role
                        WHERE ur.id_user = u.id AND r.nama_role <> 'SEKRETARIS_KELAS')
      ORDER BY u.nama_lengkap, u.username`;
    const ids = akun.map((a) => a.id);
    const dipakai = ids.length
      ? await db.rombel.findMany({ where: { id_user_sekretaris: { in: ids }, semester: { is_active: true } }, select: { id: true, id_user_sekretaris: true } })
      : [];
    const rombelPer = new Map(dipakai.map((r) => [r.id_user_sekretaris, r.id]));
    return ok(akun.map((a): KandidatSekretaris => ({ ...a, id_rombel_aktif: rombelPer.get(a.id) ?? null })));
  }

  /**
   * Akun sekretaris harus akun khusus di jenjang ini: aktif, tidak dihapus, ber-akses jenjang, tanpa role lain selain SEKRETARIS_KELAS,
   * dan belum menyekretarisi rombel lain pada semester yang sama (juga dijaga indeks unik `ux_rombel_sekretaris`).
   */
  private async pastikanAkunSekretaris(tx: Tx, idUser: string, idSemester: string, jenjang: Jenjang, idRombel: string | null) {
    const [u] = await tx.$queryRaw<{ is_active: boolean; akses: boolean; role_lain: boolean }[]>`
      SELECT u.is_active,
             (EXISTS (SELECT 1 FROM schema_yayasan.user_jenjang_access a JOIN schema_yayasan.unit_jenjang un ON un.id = a.id_unit_jenjang
                      WHERE a.id_user = u.id AND un.kode_jenjang = ${jenjang})
              OR EXISTS (SELECT 1 FROM schema_yayasan.user_roles ur JOIN schema_yayasan.unit_jenjang un ON un.id = ur.id_unit_jenjang
                         WHERE ur.id_user = u.id AND un.kode_jenjang = ${jenjang})) AS akses,
             EXISTS (SELECT 1 FROM schema_yayasan.user_roles ur JOIN schema_yayasan.roles r ON r.id = ur.id_role
                     WHERE ur.id_user = u.id AND r.nama_role <> 'SEKRETARIS_KELAS') AS role_lain
      FROM schema_yayasan.users u WHERE u.id = ${idUser}::uuid AND u.deleted_at IS NULL`;
    if (!u?.akses) throw new UnprocessableEntityException('Akun sekretaris tidak ditemukan di jenjang ini');
    if (!u.is_active) throw new ConflictException('Akun sekretaris sudah nonaktif');
    if (u.role_lain) {
      throw new UnprocessableEntityException('Akun sekretaris harus akun khusus: akun ini sudah punya peran lain (guru, staf, siswa, atau orang tua)');
    }
    const lain = await tx.rombel.findFirst({
      where: { id_semester: idSemester, id_user_sekretaris: idUser, ...(idRombel ? { id: { not: idRombel } } : {}) },
      select: { nama_rombel: true },
    });
    if (lain) throw new ConflictException(`Akun ini sudah menjadi sekretaris rombel ${lain.nama_rombel} pada semester yang sama`);
  }

  /** Sama dengan `beriRoleWali`, untuk SEKRETARIS_KELAS (role datang dari penautan rombel, bukan dari `PUT /users/:id/roles`). */
  private async beriRoleSekretaris(tx: Tx, idUser: string, jenjang: Jenjang): Promise<void> {
    const n = await tx.$executeRaw`
      INSERT INTO schema_yayasan.user_roles (id_user, id_role, id_unit_jenjang)
      SELECT ${idUser}::uuid, r.id, un.id
      FROM schema_yayasan.roles r JOIN schema_yayasan.unit_jenjang un ON un.kode_jenjang = ${jenjang}
      WHERE r.nama_role = 'SEKRETARIS_KELAS'
      ON CONFLICT (id_user, id_role, id_unit_jenjang) DO NOTHING`;
    if (n > 0) return;
    const [ada] = await tx.$queryRaw<{ n: number }[]>`
      SELECT count(*)::int AS n FROM schema_yayasan.user_roles ur
      JOIN schema_yayasan.roles r ON r.id = ur.id_role
      JOIN schema_yayasan.unit_jenjang un ON un.id = ur.id_unit_jenjang
      WHERE ur.id_user = ${idUser}::uuid AND r.nama_role = 'SEKRETARIS_KELAS' AND un.kode_jenjang = ${jenjang}`;
    if (!ada || ada.n === 0) throw new InternalServerErrorException(`Role SEKRETARIS_KELAS atau unit ${jenjang} belum ada di schema_yayasan`);
  }

  /** Dicabut hanya bila akun tidak lagi tertaut ke rombel mana pun di jenjang ini (sama dengan aturan wali kelas). */
  private async cabutRoleSekretarisBilaTakDipakai(tx: Tx, idUser: string, jenjang: Jenjang): Promise<void> {
    if (await tx.rombel.count({ where: { id_user_sekretaris: idUser } })) return;
    await tx.$executeRaw`
      DELETE FROM schema_yayasan.user_roles ur
      USING schema_yayasan.roles r, schema_yayasan.unit_jenjang un
      WHERE ur.id_user = ${idUser}::uuid AND r.id = ur.id_role AND r.nama_role = 'SEKRETARIS_KELAS'
        AND un.id = ur.id_unit_jenjang AND un.kode_jenjang = ${jenjang}`;
  }

  /** ADM-12: nama rombel wajib hasil `formatNamaRombel` dari salah satu template AKTIF jenjang ini (dropdown di UI hanya menawarkan ini). */
  private async pastikanSesuaiTemplate(tx: Tx, nama: string, tingkat: string, program: string | null) {
    const templates = await tx.templateKelas.findMany({ where: { is_active: true }, select: { nama_template: true } });
    const sah = templates.map((t) => formatNamaRombel(tingkat, t.nama_template, program));
    if (!sah.includes(nama)) {
      throw new UnprocessableEntityException([{
        field: 'nama_rombel',
        message: sah.length === 0
          ? 'Belum ada template rombel aktif; tambahkan template rombel terlebih dahulu'
          : `Nama rombel harus dipilih dari template rombel aktif (mis. ${sah[0]})`,
      }]);
    }
  }

  private async pastikanRuangan(tx: Tx, id: string) {
    if (!(await tx.ruangan.findUnique({ where: { id }, select: { id: true } }))) {
      throw new UnprocessableEntityException('Ruangan tidak ditemukan');
    }
  }
}
