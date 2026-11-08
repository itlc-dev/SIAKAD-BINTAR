import { ConflictException, Injectable, NotFoundException, ServiceUnavailableException, UnprocessableEntityException } from '@nestjs/common';
import type {
  BerkasPpdb, FinalisasiPpdbHasil, LacakPpdb, PendaftaranDibuat, PendaftarPpdbDetail, PendaftarPpdbRingkas, SeleksiPpdb,
  StatusPendaftaran, StatusVerifikasiBerkas,
} from '@siakad/shared-types';
import { ok, paged } from '../../common/api-result';
import type { Prisma } from '../../generated/yayasan';
import { PrismaManager } from '../../prisma/prisma-manager.service';
import { type Aktor, TenantPrisma } from '../../prisma/tenant-prisma.service';
import { CaptchaService } from './captcha.service';
import type { DaftarDto, FinalisasiDto, LacakQueryDto, ListPendaftarQueryDto, SeleksiDto } from './ppdb.dto';
import { PpdbRateLimiter } from './ppdb-rate-limiter';
import { bacaPersyaratan, bentrokUnik, hariIniWib, keTanggal, kunciNik, parseTanggal, terlaluBanyak, transaksiYayasan } from './ppdb.shared';
import { STATUS_PAKAI_KUOTA } from './periode.service';

/** Status yang masih boleh diseleksi (atau diseleksi ulang). DAFTAR_ULANG sudah menjadi siswa; MUNDUR keluar dari proses. */
const BISA_DISELEKSI = ['DAFTAR', 'VERIFIKASI', 'DITERIMA', 'DITOLAK'];

/** Pesan sama untuk nomor salah dan tanggal salah: pelacak tidak boleh tahu bagian mana yang benar. */
const LACAK_TIDAK_COCOK = 'Nomor pendaftaran atau tanggal lahir tidak cocok';

const bulatan = (n: { toString(): string } | null): number | null => (n === null ? null : Number(n.toString()));

@Injectable()
export class PendaftarService {
  constructor(
    private readonly prisma: PrismaManager,
    private readonly tenant: TenantPrisma,
    private readonly captcha: CaptchaService,
    private readonly limiter: PpdbRateLimiter,
  ) {}

  // ─── Publik ───────────────────────────────────────────────────────────────────────────────────

  /**
   * Pendaftaran publik. Urutan penjagaan: pembatas laju, captcha, periode terbuka, baru tulis. NIK dienkripsi
   * (`pgp_sym_encrypt`) dan di-hash (HMAC-SHA256) DI DATABASE: kunci dikirim sebagai parameter terikat, NIK polos tidak pernah
   * ditulis ke log, audit, atau respons. Kuota tidak dicek di sini, melainkan saat seleksi (PUB-03).
   */
  async daftar(dto: DaftarDto, ip: string | undefined) {
    if (!this.limiter.izinkan(`daftar:${ip ?? '-'}`)) throw terlaluBanyak();
    const lahir = parseTanggal(dto.tanggal_lahir);
    if (!lahir) throw new UnprocessableEntityException('tanggal_lahir tidak ada di kalender');
    if (lahir > hariIniWib()) throw new UnprocessableEntityException('tanggal_lahir tidak boleh di masa depan');
    const kunci = kunciNik();
    await this.captcha.verifikasi(dto.captcha_token, ip);

    const periode = await this.prisma.yayasan.ppdbPeriode.findUnique({
      where: { id: dto.id_ppdb_periode },
      include: { unit_jenjang: { select: { kode_jenjang: true } } },
    });
    const hari = hariIniWib();
    if (!periode || periode.status !== 'DIBUKA') throw new ConflictException('Pendaftaran PPDB untuk periode ini tidak sedang dibuka');
    if (hari < periode.tgl_buka) throw new ConflictException(`Pendaftaran baru dibuka pada ${keTanggal(periode.tgl_buka)}`);
    if (hari > periode.tgl_tutup) throw new ConflictException('Pendaftaran sudah ditutup');

    const ta = periode.tahun_ajaran.split('/').map((t) => t.slice(2)).join('');
    const awalan = `PPDB-${ta}-${periode.unit_jenjang.kode_jenjang}-`;
    try {
      const [baris] = await this.prisma.yayasan.$queryRaw<{ id: string; no_pendaftaran: string }[]>`
        INSERT INTO schema_yayasan.ppdb_pendaftar
          (id_ppdb_periode, no_pendaftaran, nama_lengkap, nisn, nik_enc, nik_hash, tempat_lahir, tanggal_lahir, jenis_kelamin, agama,
           alamat, no_hp_ortu, nama_ayah, nama_ibu, pekerjaan_ayah, pekerjaan_ibu, asal_sekolah, status_pendaftaran, updated_at)
        VALUES (${periode.id}::uuid,
                ${awalan}::text || lpad(nextval('schema_yayasan.seq_ppdb_pendaftaran')::text, 5, '0'),
                ${dto.nama_lengkap}, ${dto.nisn ?? null},
                ext.pgp_sym_encrypt(${dto.nik}::text, ${kunci.enkripsi}::text),
                encode(ext.hmac(${dto.nik}::text, ${kunci.hmac}::text, 'sha256'), 'hex'),
                ${dto.tempat_lahir}, ${dto.tanggal_lahir}::date, ${dto.jenis_kelamin}, ${dto.agama},
                ${dto.alamat}, ${dto.no_hp_ortu}, ${dto.nama_ayah ?? null}, ${dto.nama_ibu ?? null},
                ${dto.pekerjaan_ayah ?? null}, ${dto.pekerjaan_ibu ?? null}, ${dto.asal_sekolah ?? null}, 'DAFTAR', now())
        RETURNING id, no_pendaftaran`;
      const data: PendaftaranDibuat = {
        id: baris!.id,
        no_pendaftaran: baris!.no_pendaftaran,
        status_pendaftaran: 'DAFTAR',
        persyaratan: bacaPersyaratan(periode.persyaratan),
      };
      return ok(data, 'Pendaftaran diterima. Simpan nomor pendaftaran dan tanggal lahir untuk melacak status');
    } catch (e) {
      if (bentrokUnik(e)) throw new ConflictException('NIK ini sudah terdaftar pada periode PPDB ini');
      throw e;
    }
  }

  /** Lacak status tanpa login: hanya status, tanpa biodata (kontrak). */
  async lacak(q: LacakQueryDto, ip: string | undefined) {
    if (!this.limiter.izinkan(`lacak:${ip ?? '-'}`)) throw terlaluBanyak();
    const lahir = parseTanggal(q.tanggal_lahir);
    if (!lahir) throw new NotFoundException(LACAK_TIDAK_COCOK);
    const p = await this.prisma.yayasan.ppdbPendaftar.findFirst({
      where: { no_pendaftaran: q.no_pendaftaran, tanggal_lahir: lahir },
      select: { status_pendaftaran: true },
    });
    if (!p) throw new NotFoundException(LACAK_TIDAK_COCOK);
    const data: LacakPpdb = { status_pendaftaran: p.status_pendaftaran as StatusPendaftaran };
    return ok(data);
  }

  // ─── Admin jenjang ────────────────────────────────────────────────────────────────────────────

  async list(q: ListPendaftarQueryDto) {
    const page = q.page ?? 1;
    const limit = q.limit ?? 20;
    const where: Prisma.PpdbPendaftarWhereInput = {
      periode: { unit_jenjang: { kode_jenjang: this.tenant.jenjang } },
      ...(q.id_ppdb_periode ? { id_ppdb_periode: q.id_ppdb_periode } : {}),
      ...(q.status ? { status_pendaftaran: q.status } : {}),
      ...(q.q
        ? { OR: [{ nama_lengkap: { contains: q.q, mode: 'insensitive' } }, { no_pendaftaran: { startsWith: q.q.toUpperCase() } }] }
        : {}),
    };
    const [rows, total] = await Promise.all([
      this.prisma.yayasan.ppdbPendaftar.findMany({
        where,
        select: {
          id: true, no_pendaftaran: true, nama_lengkap: true, asal_sekolah: true, status_pendaftaran: true, created_at: true,
          periode: { select: { persyaratan: true } },
          berkas: { select: { status_verifikasi: true } },
        },
        orderBy: [{ created_at: 'desc' }, { id: 'asc' }],
        skip: (page - 1) * limit,
        take: limit,
      }),
      this.prisma.yayasan.ppdbPendaftar.count({ where }),
    ]);
    const data: PendaftarPpdbRingkas[] = rows.map((r) => ({
      id: r.id,
      no_pendaftaran: r.no_pendaftaran,
      nama_lengkap: r.nama_lengkap,
      asal_sekolah: r.asal_sekolah,
      status_pendaftaran: r.status_pendaftaran as StatusPendaftaran,
      berkas_terunggah: r.berkas.length,
      berkas_valid: r.berkas.filter((b) => b.status_verifikasi === 'VALID').length,
      berkas_diminta: bacaPersyaratan(r.periode.persyaratan).length,
      created_at: r.created_at.toISOString(),
    }));
    return paged(data, page, limit, total);
  }

  /** Pendaftar jenjang aktif atau 404 (pendaftar jenjang lain tidak dibedakan dari yang tidak ada). */
  private async cari(id: string) {
    const p = await this.prisma.yayasan.ppdbPendaftar.findFirst({
      where: { id, periode: { unit_jenjang: { kode_jenjang: this.tenant.jenjang } } },
      include: {
        periode: { select: { persyaratan: true } },
        berkas: { include: { storage_object: { select: { original_filename: true, mime_type: true } } }, orderBy: [{ jenis_berkas: 'asc' }] },
        seleksi: { orderBy: [{ created_at: 'desc' }] },
      },
    });
    if (!p) throw new NotFoundException('Pendaftar tidak ditemukan');
    return p;
  }

  /** NIK tersamar (`1271********0001`) dihitung di database: NIK polos tidak pernah masuk memori aplikasi untuk tampilan biasa. */
  private async tersamar(id: string): Promise<string | null> {
    let kunci: { enkripsi: string };
    try {
      kunci = kunciNik();
    } catch {
      return null; // Tanpa kunci, detail tetap tampil; NIK saja yang tidak bisa dibuka.
    }
    const [r] = await this.prisma.yayasan.$queryRaw<{ nik: string | null }[]>`
      SELECT CASE WHEN n IS NULL THEN NULL ELSE left(n, 4) || repeat('*', greatest(length(n) - 8, 0)) || right(n, 4) END AS nik
      FROM (SELECT ext.pgp_sym_decrypt(nik_enc, ${kunci.enkripsi}::text) AS n FROM schema_yayasan.ppdb_pendaftar WHERE id = ${id}::uuid) t`;
    return r?.nik ?? null;
  }

  async detail(id: string) {
    const p = await this.cari(id);
    const berkas: BerkasPpdb[] = p.berkas.map((b) => ({
      id: b.id,
      jenis_berkas: b.jenis_berkas,
      nama_file: b.storage_object.original_filename,
      mime_type: b.storage_object.mime_type,
      status_verifikasi: b.status_verifikasi as StatusVerifikasiBerkas,
      catatan_verifikasi: b.catatan_verifikasi,
      id_verifikator: b.id_verifikator,
      verified_at: b.verified_at?.toISOString() ?? null,
    }));
    const seleksi: SeleksiPpdb[] = p.seleksi.map((s) => ({
      id: s.id,
      nilai_seleksi: bulatan(s.nilai_seleksi),
      hasil: s.hasil as SeleksiPpdb['hasil'],
      catatan: s.catatan,
      id_penilai: s.id_penilai,
      created_at: s.created_at.toISOString(),
    }));
    const data: PendaftarPpdbDetail = {
      id: p.id,
      id_ppdb_periode: p.id_ppdb_periode,
      no_pendaftaran: p.no_pendaftaran,
      nama_lengkap: p.nama_lengkap,
      nisn: p.nisn,
      nik_tersamar: await this.tersamar(p.id),
      tempat_lahir: p.tempat_lahir,
      tanggal_lahir: p.tanggal_lahir ? keTanggal(p.tanggal_lahir) : null,
      jenis_kelamin: p.jenis_kelamin,
      agama: p.agama,
      alamat: p.alamat,
      no_hp_ortu: p.no_hp_ortu,
      nama_ayah: p.nama_ayah,
      nama_ibu: p.nama_ibu,
      pekerjaan_ayah: p.pekerjaan_ayah,
      pekerjaan_ibu: p.pekerjaan_ibu,
      asal_sekolah: p.asal_sekolah,
      status_pendaftaran: p.status_pendaftaran as StatusPendaftaran,
      persyaratan: bacaPersyaratan(p.periode.persyaratan),
      berkas,
      seleksi,
      created_at: p.created_at.toISOString(),
      updated_at: p.updated_at.toISOString(),
    };
    return ok(data);
  }

  /**
   * NIK utuh, untuk tombol "tampilkan" (ADM-36). Pembacaan dan catatan audit `BACA_NIK` ada di SATU transaksi: bila audit gagal
   * ditulis, NIK tidak dikembalikan (gagal tertutup). NIK sendiri tidak masuk ke audit.
   */
  async bacaNik(id: string, aktor: Aktor) {
    await this.cari(id);
    const kunci = kunciNik();
    const nik = await transaksiYayasan(this.prisma, aktor, async (tx) => {
      const [r] = await tx.$queryRaw<{ nik: string | null }[]>`
        SELECT ext.pgp_sym_decrypt(nik_enc, ${kunci.enkripsi}::text) AS nik FROM schema_yayasan.ppdb_pendaftar WHERE id = ${id}::uuid`;
      if (!r?.nik) throw new NotFoundException('NIK pendaftar ini tidak tersimpan');
      await tx.$executeRaw`
        INSERT INTO schema_yayasan.audit_log (id_user, aksi, modul, tabel_target, id_record_target, ip_address)
        VALUES (${aktor.id}::uuid, 'BACA_NIK', 'ppdb', 'ppdb_pendaftar', ${id}::uuid, ${aktor.ip ?? null})`;
      return r.nik;
    });
    return ok({ nik }, 'NIK dibuka dan dicatat di audit');
  }

  /**
   * Seleksi. Baris pendaftar lalu baris periode dikunci `FOR UPDATE`: dua seleksi DITERIMA bersamaan pada periode yang sama
   * antre di kunci periode, jadi kuota tidak bisa terlampaui. DITERIMA mensyaratkan semua berkas WAJIB berstatus VALID.
   * CADANGAN tidak mengubah status pendaftar (tetap VERIFIKASI); DITERIMA dan DITOLAK mengubahnya.
   */
  async seleksi(id: string, dto: SeleksiDto, aktor: Aktor) {
    const hasil = await transaksiYayasan(this.prisma, aktor, async (tx) => {
      const [p] = await tx.$queryRaw<{ id: string; status_pendaftaran: string; id_ppdb_periode: string }[]>`
        SELECT pd.id, pd.status_pendaftaran, pd.id_ppdb_periode
        FROM schema_yayasan.ppdb_pendaftar pd
        JOIN schema_yayasan.ppdb_periode per ON per.id = pd.id_ppdb_periode
        JOIN schema_yayasan.unit_jenjang un ON un.id = per.id_unit_jenjang
        WHERE pd.id = ${id}::uuid AND un.kode_jenjang = ${this.tenant.jenjang} FOR UPDATE OF pd`;
      if (!p) throw new NotFoundException('Pendaftar tidak ditemukan');
      const [per] = await tx.$queryRaw<{ status: string; kuota: number; persyaratan: unknown }[]>`
        SELECT status, kuota, persyaratan FROM schema_yayasan.ppdb_periode WHERE id = ${p.id_ppdb_periode}::uuid FOR UPDATE`;
      if (!per) throw new NotFoundException('Periode tidak ditemukan');

      if (!BISA_DISELEKSI.includes(p.status_pendaftaran)) {
        throw new ConflictException(`Pendaftar berstatus ${p.status_pendaftaran} tidak dapat diseleksi`);
      }
      if (per.status !== 'DIBUKA' && per.status !== 'DITUTUP') throw new ConflictException(`Periode berstatus ${per.status}: seleksi tidak dapat dilakukan`);

      if (dto.hasil === 'DITERIMA') {
        const wajib = bacaPersyaratan(per.persyaratan).filter((s) => s.wajib).map((s) => s.jenis_berkas);
        if (wajib.length) {
          const valid = await tx.ppdbBerkas.findMany({
            where: { id_ppdb_pendaftar: id, status_verifikasi: 'VALID', jenis_berkas: { in: wajib } },
            select: { jenis_berkas: true },
          });
          const ada = new Set(valid.map((b) => b.jenis_berkas));
          const kurang = wajib.filter((j) => !ada.has(j));
          if (kurang.length) throw new ConflictException(`Berkas wajib belum VALID: ${kurang.join(', ')}`);
        }
        const dipakai = await tx.ppdbPendaftar.count({
          where: { id_ppdb_periode: p.id_ppdb_periode, status_pendaftaran: { in: STATUS_PAKAI_KUOTA }, NOT: { id } },
        });
        if (dipakai >= per.kuota) throw new ConflictException(`Kuota penuh (${dipakai}/${per.kuota})`);
      }

      const baru = dto.hasil === 'DITERIMA' ? 'DITERIMA' : dto.hasil === 'DITOLAK' ? 'DITOLAK' : 'VERIFIKASI';
      const s = await tx.ppdbSeleksi.create({
        data: { id_ppdb_pendaftar: id, nilai_seleksi: dto.nilai_seleksi ?? null, hasil: dto.hasil, catatan: dto.catatan ?? null, id_penilai: aktor.id },
      });
      await tx.ppdbPendaftar.update({ where: { id }, data: { status_pendaftaran: baru } });
      return { id_seleksi: s.id, hasil: dto.hasil, status_pendaftaran: baru };
    });
    return ok(hasil, 'Hasil seleksi disimpan');
  }

  /**
   * Finalisasi: pendaftar DITERIMA menjadi akun + siswa + orang tua dalam satu transaksi, seluruhnya di `sp_finalisasi_ppdb`
   * (dua client Prisma tidak bisa berbagi transaksi, CLAUDE.md §2.4). Penolakan (status salah, sudah difinalisasi, NISN/NIS bentrok,
   * bukan jenjang ini, bukan admin) datang dari fungsi itu sebagai BT403/404/409/422 dan dipetakan filter global.
   */
  async finalisasi(id: string, dto: FinalisasiDto, aktor: Aktor) {
    const [r] = await this.tenant.transaksi(aktor, (tx) =>
      tx.$queryRaw<{ id_siswa: string; id_user: string; nis: string; nisn: string; jumlah_orang_tua: number }[]>`
        SELECT * FROM sp_finalisasi_ppdb(${id}::uuid, ${dto.nis}::text, ${dto.nisn ?? null}::text)`);
    if (!r) throw new ServiceUnavailableException('Finalisasi tidak mengembalikan hasil');
    const data: FinalisasiPpdbHasil = {
      id_siswa: r.id_siswa,
      id_user: r.id_user,
      nis: r.nis,
      nisn: r.nisn,
      jumlah_orang_tua: Number(r.jumlah_orang_tua),
    };
    return ok(data, 'Pendaftar dijadikan siswa');
  }
}
