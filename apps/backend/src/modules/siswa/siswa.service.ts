import { ConflictException, Injectable, NotFoundException, UnprocessableEntityException } from '@nestjs/common';
import { cocokKonfirmasiHapusSiswa, LABEL_STATUS_SISWA, validasiUsiaSiswa, type Jenjang, type Siswa, type SiswaDetail, type StatusSiswa } from '@siakad/shared-types';
import { ok, paged } from '../../common/api-result';
import { type AuthUser, hasRole } from '../../common/guards/access';
import type { Prisma } from '../../generated/jenjang';
import { type Aktor, TenantPrisma } from '../../prisma/tenant-prisma.service';
import { AkunSiswaService } from './akun-siswa.service';
import type { CreateSiswaDto, HapusSiswaDto, ListSiswaQueryDto, UbahStatusSiswaDto, UpdateSiswaDto } from './siswa.dto';
import { bentrokUnik, hariIniWib, keTanggal, parseTanggal } from './tanggal';
import { emailUbah } from './ubah-nilai';

type Baris = Prisma.SiswaGetPayload<object>;
type BarisDetail = Prisma.SiswaGetPayload<{ include: { siswa_ortu: { include: { orang_tua: { select: { nama_lengkap: true, hubungan: true } } } } } }>;

/** Peran yang melihat semua siswa di jenjangnya. GURU dan WALI_KELAS hanya siswa di rombel yang mereka walikan atau ajar. */
const PERAN_SEMUA = ['SUPER_ADMIN', 'ADMIN_JENJANG', 'STAF_TU', 'KEPALA_SEKOLAH', 'WAKIL_KEPALA_SEKOLAH', 'GURU_BK'] as const;
const MAKS_ATRIBUT_BYTE = 8 * 1024;

const keSiswa = (s: Baris): Siswa => ({
  id: s.id,
  id_user: s.id_user,
  nisn: s.nisn,
  nis: s.nis,
  nama_lengkap: s.nama_lengkap,
  nama_panggilan: s.nama_panggilan,
  tempat_lahir: s.tempat_lahir,
  tanggal_lahir: s.tanggal_lahir ? keTanggal(s.tanggal_lahir) : null,
  jenis_kelamin: s.jenis_kelamin as Siswa['jenis_kelamin'],
  agama: s.agama,
  alamat: s.alamat,
  kode_wilayah: s.kode_wilayah,
  no_hp: s.no_hp,
  email: s.email,
  status_siswa: s.status_siswa,
  tahun_masuk: s.tahun_masuk,
  atribut_spesifik: (s.atribut_spesifik ?? {}) as Record<string, unknown>,
  created_at: s.created_at.toISOString(),
  updated_at: s.updated_at.toISOString(),
});

const keDetail = (s: BarisDetail): SiswaDetail => ({
  ...keSiswa(s),
  orang_tua: s.siswa_ortu.map((o) => ({
    id_orang_tua: o.id_orang_tua,
    nama_lengkap: o.orang_tua.nama_lengkap,
    // Sumber kebenaran hubungan = orang_tua.hubungan (BUG-034); siswa_ortu.hubungan hanya salinan yang disinkronkan.
    hubungan: o.orang_tua.hubungan,
    is_wali_utama: o.is_wali_utama,
  })),
});

const sertakanOrtu = { siswa_ortu: { include: { orang_tua: { select: { nama_lengkap: true, hubungan: true } } }, orderBy: [{ is_wali_utama: 'desc' as const }, { created_at: 'asc' as const }] } };

function tanggalLahir(s: string, jenjang?: Jenjang, tahunMasuk?: string | null): Date {
  const d = parseTanggal(s);
  if (!d) throw new UnprocessableEntityException('tanggal_lahir tidak ada di kalender');
  if (d > new Date()) throw new UnprocessableEntityException('tanggal_lahir tidak boleh di masa depan');
  if (jenjang) {
    const galatUsia = validasiUsiaSiswa(s, jenjang, tahunMasuk);
    if (galatUsia) throw new UnprocessableEntityException(galatUsia);
  }
  return d;
}

function periksaAtribut(a: Record<string, unknown> | undefined) {
  if (a !== undefined && Buffer.byteLength(JSON.stringify(a)) > MAKS_ATRIBUT_BYTE) {
    throw new UnprocessableEntityException('atribut_spesifik melebihi 8 KB');
  }
}

@Injectable()
export class SiswaService {
  constructor(private readonly tenant: TenantPrisma, private readonly akun: AkunSiswaService) {}

  /** Saringan hak baca: null = semua siswa. */
  private batasan(user: AuthUser): Prisma.SiswaWhereInput | null {
    if (hasRole(user, [...PERAN_SEMUA], this.tenant.jenjang)) return null;
    return {
      penempatan_siswa: {
        some: {
          status: 'AKTIF',
          rombel: { OR: [{ wali_kelas: { id_user: user.sub } }, { pengampu_mapel: { some: { guru: { id_user: user.sub } } } }] },
        },
      },
    };
  }

  async list(q: ListSiswaQueryDto, user: AuthUser) {
    const page = q.page ?? 1;
    const limit = q.limit ?? 20;
    const batas = this.batasan(user);
    const db = this.tenant.db;
    // Semester acuan penanda "belum berrombel" dan filter belum_berrombel (BUG-077): yang dipilih, atau semester aktif.
    const idSemester = q.id_semester ?? (await db.semester.findFirst({ where: { is_active: true }, select: { id: true } }))?.id;
    const dan: Prisma.SiswaWhereInput[] = [];
    if (batas) dan.push(batas);
    if (q.id_rombel) dan.push({ penempatan_siswa: { some: { id_rombel: q.id_rombel, status: 'AKTIF' } } });
    if (q.tingkat) dan.push({ penempatan_siswa: { some: { status: 'AKTIF', rombel: { kelas: { tingkat: q.tingkat } } } } });
    if (q.belum_berrombel) {
      dan.push({ status_siswa: 'AKTIF' });
      if (idSemester) dan.push({ NOT: { penempatan_siswa: { some: { status: 'AKTIF', rombel: { id_semester: idSemester } } } } });
    }
    const where: Prisma.SiswaWhereInput = {
      deleted_at: null,
      ...(q.status_siswa ? { status_siswa: q.status_siswa } : {}),
      ...(q.tahun_masuk ? { tahun_masuk: q.tahun_masuk } : {}),
      ...(q.jenis_kelamin ? { jenis_kelamin: q.jenis_kelamin } : {}),
      ...(q.agama ? { agama: { equals: q.agama, mode: 'insensitive' as const } } : {}),
      ...(q.q
        ? { OR: [{ nama_lengkap: { contains: q.q, mode: 'insensitive' } }, { nisn: { startsWith: q.q } }, { nis: { startsWith: q.q } }] }
        : {}),
      ...(dan.length ? { AND: dan } : {}),
    };
    const [rows, total] = await Promise.all([
      db.siswa.findMany({ where, orderBy: [{ nama_lengkap: 'asc' }, { id: 'asc' }], skip: (page - 1) * limit, take: limit }),
      db.siswa.count({ where }),
    ]);
    // Penanda di daftar: nama rombel pada semester acuan, null bila belum ditempatkan (hanya bermakna untuk siswa AKTIF).
    const rombelAktif = new Map<string, string>();
    if (idSemester && rows.length) {
      const pen = await db.penempatanSiswa.findMany({
        where: { id_siswa: { in: rows.map((r) => r.id) }, status: 'AKTIF', rombel: { id_semester: idSemester } },
        select: { id_siswa: true, rombel: { select: { nama_rombel: true } } },
      });
      for (const p of pen) rombelAktif.set(p.id_siswa, p.rombel.nama_rombel);
    }
    return paged(rows.map((r) => ({ ...keSiswa(r), rombel_aktif: rombelAktif.get(r.id) ?? null })), page, limit, total);
  }

  async detail(id: string, user: AuthUser) {
    const batas = this.batasan(user);
    const s = await this.tenant.db.siswa.findFirst({ where: { id, deleted_at: null, ...(batas ? { AND: [batas] } : {}) }, include: sertakanOrtu });
    if (!s) throw new NotFoundException('Siswa tidak ditemukan');
    return ok(keDetail(s));
  }

  /** Data siswa yang sedang login (`GET /siswa/me`). */
  async saya(user: AuthUser) {
    const s = await this.tenant.db.siswa.findFirst({ where: { id_user: user.sub, deleted_at: null }, include: sertakanOrtu });
    if (!s) throw new NotFoundException('Data siswa untuk akun ini tidak ditemukan di jenjang ini');
    return ok(keDetail(s));
  }

  async buat(dto: CreateSiswaDto, aktor: Aktor) {
    const jenjang = this.tenant.jenjang;
    const lahir = tanggalLahir(dto.tanggal_lahir, jenjang, dto.tahun_masuk);
    periksaAtribut(dto.atribut_spesifik);
    try {
      const row = await this.tenant.transaksi(aktor, async (tx) => {
        if (await tx.siswa.findFirst({ where: { nisn: dto.nisn, deleted_at: null }, select: { id: true } })) throw new ConflictException('NISN sudah terdaftar');
        if (await tx.siswa.findFirst({ where: { nis: dto.nis, deleted_at: null }, select: { id: true } })) throw new ConflictException('NIS sudah dipakai');
        if (dto.kode_wilayah) await this.pastikanWilayah(tx, dto.kode_wilayah);
        const idUser = await this.akun.buat(tx, { jenjang, nisn: dto.nisn, nama_lengkap: dto.nama_lengkap, no_hp: dto.no_hp, email: dto.email });
        return tx.siswa.create({
          data: {
            id_user: idUser,
            nisn: dto.nisn,
            nis: dto.nis,
            nama_lengkap: dto.nama_lengkap,
            nama_panggilan: dto.nama_panggilan ?? null,
            tempat_lahir: dto.tempat_lahir ?? null,
            tanggal_lahir: lahir,
            jenis_kelamin: dto.jenis_kelamin,
            agama: dto.agama ?? null,
            alamat: dto.alamat ?? null,
            kode_wilayah: dto.kode_wilayah ?? null,
            no_hp: dto.no_hp ?? null,
            email: dto.email?.toLowerCase() ?? null,
            status_siswa: 'AKTIF',
            tahun_masuk: dto.tahun_masuk ?? null,
            atribut_spesifik: (dto.atribut_spesifik ?? {}) as Prisma.InputJsonValue,
          },
        });
      });
      return ok(keSiswa(row), 'Siswa dibuat');
    } catch (e) {
      if (bentrokUnik(e)) throw new ConflictException('NISN, NIS, atau akun siswa sudah dipakai');
      throw e;
    }
  }

  async ubah(id: string, dto: UpdateSiswaDto, aktor: Aktor) {
    const jenjang = this.tenant.jenjang;
    const lahir = dto.tanggal_lahir ? tanggalLahir(dto.tanggal_lahir) : undefined;
    periksaAtribut(dto.atribut_spesifik);
    try {
      const row = await this.tenant.transaksi(aktor, async (tx) => {
        const lama = await tx.siswa.findFirst({ where: { id, deleted_at: null } });
        if (!lama) throw new NotFoundException('Siswa tidak ditemukan');
        if (dto.tanggal_lahir !== undefined || dto.tahun_masuk !== undefined) {
          const lahirEfektif = dto.tanggal_lahir ?? (lama.tanggal_lahir ? keTanggal(lama.tanggal_lahir) : null);
          const tahunMasukEfektif = dto.tahun_masuk !== undefined ? dto.tahun_masuk : lama.tahun_masuk;
          if (lahirEfektif) {
            const galatUsia = validasiUsiaSiswa(lahirEfektif, jenjang, tahunMasukEfektif);
            if (galatUsia) throw new UnprocessableEntityException(galatUsia);
          }
        }
        if (dto.nis && dto.nis !== lama.nis && (await tx.siswa.findFirst({ where: { nis: dto.nis, deleted_at: null, id: { not: id } }, select: { id: true } }))) {
          throw new ConflictException('NIS sudah dipakai');
        }
        if (dto.kode_wilayah) await this.pastikanWilayah(tx, dto.kode_wilayah);
        await this.akun.ubahProfil(tx, lama.id_user, { nama_lengkap: dto.nama_lengkap, email: dto.email, no_hp: dto.no_hp });
        return tx.siswa.update({
          where: { id },
          data: {
            nis: dto.nis, nama_lengkap: dto.nama_lengkap, nama_panggilan: dto.nama_panggilan, tempat_lahir: dto.tempat_lahir,
            tanggal_lahir: lahir, jenis_kelamin: dto.jenis_kelamin, agama: dto.agama, alamat: dto.alamat, kode_wilayah: dto.kode_wilayah,
            no_hp: dto.no_hp, email: emailUbah(dto.email), tahun_masuk: dto.tahun_masuk,
            atribut_spesifik: dto.atribut_spesifik as Prisma.InputJsonValue | undefined,
          },
        });
      });
      return ok(keSiswa(row), 'Siswa diperbarui');
    } catch (e) {
      if (bentrokUnik(e)) throw new ConflictException('NIS atau email sudah dipakai');
      throw e;
    }
  }

  /**
   * Ubah status siswa (`AKTIF`, `LULUS`, `PINDAH`, `KELUAR`, `DIKELUARKAN`) alih-alih menghapus data akademik.
   * Bila menjadi non-aktif, penempatan rombel AKTIF otomatis disesuaikan (`SELESAI`/`PINDAH`/`KELUAR`) dan `jumlah_siswa`
   * dihitung ulang. Perubahan ke/dari status keluar (`PINDAH`, `KELUAR`, `DIKELUARKAN`) otomatis disinkronkan ke `mutasi_siswa`
   * (`KELUAR` saat meninggalkan sekolah, `MASUK` saat diaktifkan kembali), serta dicatat di `schema_yayasan.audit_log`.
   */
  async ubahStatus(id: string, dto: UbahStatusSiswaDto, aktor: Aktor) {
    const statusPenempatan = (s: StatusSiswa): 'SELESAI' | 'PINDAH' | 'KELUAR' =>
      s === 'LULUS' ? 'SELESAI' : s === 'PINDAH' ? 'PINDAH' : 'KELUAR';
    const statusMutasiKeluar = new Set<string>(['PINDAH', 'KELUAR', 'DIKELUARKAN']);

    const row = await this.tenant.transaksi(aktor, async (tx) => {
      const lama = await tx.siswa.findFirst({ where: { id, deleted_at: null } });
      if (!lama) throw new NotFoundException('Siswa tidak ditemukan');
      if (lama.status_siswa === dto.status_siswa) return lama;

      if (dto.alasan) {
        await tx.$executeRaw`SELECT set_config('app.alasan_aksi', ${dto.alasan}, true)`;
      }
      const baru = await tx.siswa.update({ where: { id }, data: { status_siswa: dto.status_siswa } });

      if (dto.status_siswa !== 'AKTIF') {
        const aktif = await tx.penempatanSiswa.findMany({ where: { id_siswa: id, status: 'AKTIF' }, select: { id_rombel: true } });
        if (aktif.length) {
          await tx.penempatanSiswa.updateMany({ where: { id_siswa: id, status: 'AKTIF' }, data: { status: statusPenempatan(dto.status_siswa) } });
          for (const idRombel of new Set(aktif.map((p) => p.id_rombel))) {
            const jumlah = await tx.penempatanSiswa.count({ where: { id_rombel: idRombel, status: 'AKTIF' } });
            await tx.rombel.update({ where: { id: idRombel }, data: { jumlah_siswa: jumlah } });
          }
        }
      }

      // Sinkronkan riwayat mutasi_siswa saat status diubah manual dari halaman Siswa.
      const lamaKeluar = statusMutasiKeluar.has(lama.status_siswa);
      const baruKeluar = statusMutasiKeluar.has(dto.status_siswa);
      if (baruKeluar || (dto.status_siswa === 'AKTIF' && lamaKeluar)) {
        const semAktif = await tx.semester.findFirst({ where: { is_active: true }, select: { id: true } });
        const idSemester = semAktif?.id ?? null;
        if (baruKeluar) {
          const catatan = dto.alasan ?? `Perubahan status siswa menjadi ${LABEL_STATUS_SISWA[dto.status_siswa]}`;
          const terakhir = lamaKeluar
            ? await tx.mutasiSiswa.findFirst({
                where: { id_siswa: id },
                orderBy: [{ tanggal: 'desc' }, { created_at: 'desc' }, { id: 'desc' }],
                select: { id: true, jenis: true },
              })
            : null;
          if (terakhir?.jenis === 'KELUAR') {
            await tx.mutasiSiswa.update({ where: { id: terakhir.id }, data: { alasan: catatan } });
          } else {
            await tx.mutasiSiswa.create({
              data: {
                id_siswa: id,
                id_semester: idSemester,
                jenis: 'KELUAR',
                tanggal: hariIniWib(),
                sekolah_asal_tujuan: null,
                alasan: catatan,
                no_surat: null,
              },
            });
          }
        } else {
          const labelLama = LABEL_STATUS_SISWA[lama.status_siswa as StatusSiswa] ?? lama.status_siswa;
          const catatan = dto.alasan ?? `Diaktifkan kembali dari status ${labelLama}`;
          await tx.mutasiSiswa.create({
            data: {
              id_siswa: id,
              id_semester: idSemester,
              jenis: 'MASUK',
              tanggal: hariIniWib(),
              sekolah_asal_tujuan: null,
              alasan: catatan,
              no_surat: null,
            },
          });
        }
      }

      return baru;
    });
    return ok(keSiswa(row), `Status siswa diubah menjadi ${LABEL_STATUS_SISWA[dto.status_siswa]}`);
  }

  /**
   * Soft delete — HANYA diizinkan untuk data salah input yang belum memiliki riwayat transaksi apa pun (dijaga juga di DB oleh
   * `trg_guard_hapus_siswa`). Wajib konfirmasi ganda (ketik ulang NISN atau nama lengkap siswa). Penempatan AKTIF menjadi KELUAR,
   * `jumlah_siswa` rombel dihitung ulang, akun dicabut, dan dicatat di `schema_yayasan.audit_log` (`HAPUS_SISWA`).
   */
  async hapus(id: string, dto: HapusSiswaDto, aktor: Aktor) {
    const jenjang = this.tenant.jenjang;
    await this.tenant.transaksi(aktor, async (tx) => {
      const s = await tx.siswa.findFirst({ where: { id, deleted_at: null } });
      if (!s) throw new NotFoundException('Siswa tidak ditemukan');
      if (!cocokKonfirmasiHapusSiswa(dto.konfirmasi, s)) {
        throw new UnprocessableEntityException('Konfirmasi tidak cocok. Ketik ulang NISN atau nama lengkap siswa persis seperti data tercatat.');
      }
      const [cek] = await tx.$queryRaw<{ riwayat: string | null }[]>`SELECT fn_siswa_punya_riwayat(${id}::uuid) AS riwayat`;
      if (cek?.riwayat) {
        throw new ConflictException(
          `Siswa sudah memiliki riwayat ${cek.riwayat} sehingga tidak dapat dihapus. Ubah status siswa menjadi Lulus, Pindah, Keluar, atau Dikeluarkan.`,
        );
      }
      if (dto.alasan) {
        await tx.$executeRaw`SELECT set_config('app.alasan_aksi', ${dto.alasan}, true)`;
      }
      const aktif = await tx.penempatanSiswa.findMany({ where: { id_siswa: id, status: 'AKTIF' }, select: { id_rombel: true } });
      await tx.siswa.update({ where: { id }, data: { deleted_at: new Date() } });
      if (aktif.length) {
        await tx.penempatanSiswa.updateMany({ where: { id_siswa: id, status: 'AKTIF' }, data: { status: 'KELUAR' } });
        for (const idRombel of new Set(aktif.map((p) => p.id_rombel))) {
          const jumlah = await tx.penempatanSiswa.count({ where: { id_rombel: idRombel, status: 'AKTIF' } });
          await tx.rombel.update({ where: { id: idRombel }, data: { jumlah_siswa: jumlah } });
        }
      }
      await this.akun.cabut(tx, s.id_user, jenjang);
    });
    return ok(null, 'Siswa dihapus');
  }

  /** `kode_wilayah` harus desa atau kelurahan (tingkat 4) yang ada di data wilayah publik. */
  private async pastikanWilayah(tx: Prisma.TransactionClient, kode: string) {
    const ada = await tx.$queryRaw<{ kode: string }[]>`SELECT kode FROM schema_yayasan.wilayah WHERE kode = ${kode} AND tingkat = 4 LIMIT 1`;
    if (!ada.length) throw new UnprocessableEntityException('kode_wilayah tidak ditemukan (harus desa atau kelurahan)');
  }
}
