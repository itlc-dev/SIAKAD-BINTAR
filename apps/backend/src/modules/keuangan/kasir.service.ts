import { createHash } from 'node:crypto';
import QRCode from 'qrcode';
import {
  BadRequestException, ConflictException, ForbiddenException, HttpException, Injectable, Logger, NotFoundException, OnModuleInit, Optional, UnprocessableEntityException,
} from '@nestjs/common';
import {
  IDEMPOTENCY_KEY_POLA, JENJANG_LIST, type BayarHasil, type KwitansiPembayaran, type PembayaranRingkas, type ShiftAktif, type ShiftKasir, type StatusShift,
  type StatusTagihan,
} from '@siakad/shared-types';
import { ApiResult, ok } from '../../common/api-result';
import type { AuthUser } from '../../common/guards/access';
import { siswaMilikUser } from '../../common/siswa-milik';
import type { Prisma } from '../../generated/jenjang';
import { PrismaManager } from '../../prisma/prisma-manager.service';
import { type Aktor, TenantPrisma } from '../../prisma/tenant-prisma.service';
import { buatTokenKwitansi, tautanHalamanVerifikasi } from '../../common/ttd.util';
import { QueueService } from '../queue/queue.service';
import type { BayarDto, BukaShiftDto, TutupShiftDto } from './keuangan.dto';

type Db = Prisma.TransactionClient;
const num = (v: unknown): number => Number(v ?? 0);

/** Galat bisnis yang ikut disimpan untuk replay (USL-023: hasil sukses dan galat 4xx dari BT4xx; 5xx tidak disimpan). */
const STATUS_DISIMPAN = new Set([404, 409, 422, 423]);

/** Hasil `bayar`: respons baru, atau replay respons tersimpan (controller menambah header `Idempotent-Replayed: true`). */
export interface HasilBayar {
  replay: boolean;
  status: number;
  hasil: ApiResult<BayarHasil>;
}

/** Badan permintaan dinormalkan (kunci objek urut, item urut id) sebelum di-hash: urutan item tidak mengubah arti permintaan. */
export function hashBadan(dto: BayarDto): string {
  const items = [...dto.items].map((i) => ({ id_tagihan: i.id_tagihan, nominal: Number(i.nominal) }))
    .sort((a, b) => a.id_tagihan.localeCompare(b.id_tagihan));
  const norm = {
    catatan: dto.catatan ?? null, id_shift_kasir: dto.id_shift_kasir, items, metode_pembayaran: dto.metode_pembayaran,
    no_referensi: dto.no_referensi ?? null,
  };
  return createHash('sha256').update(JSON.stringify(norm)).digest('hex');
}

/** Galat fungsi SQL (`BT4xx`) dan HttpException 4xx menjadi status + pesan; galat lain (5xx, koneksi) null. Sama dengan AllExceptionsFilter. */
export function galatBisnis(e: unknown): { status: number; pesan: string } | null {
  if (e instanceof HttpException) {
    const status = e.getStatus();
    return status < 500 ? { status, pesan: e.message } : null;
  }
  const x = e as { name?: string; message?: string; meta?: { code?: string; message?: string } } | null;
  if (!x?.name?.startsWith('PrismaClient')) return null;
  const kode = x.meta?.code ?? x.message?.match(/\bBT\d{3}\b/)?.[0];
  if (!kode?.startsWith('BT')) return null;
  const teks = x.meta?.message ?? x.message?.match(/message: "([^"]+)"/)?.[1] ?? 'Permintaan ditolak';
  return { status: Number(kode.slice(2)), pesan: teks.replace(/^ERROR: /, '') };
}

interface ShiftDb {
  id: string;
  waktu_buka: Date;
  waktu_tutup: Date | null;
  saldo_awal: unknown;
  saldo_akhir: unknown;
  total_penerimaan: unknown;
  status_shift: string;
  catatan_penutupan: string | null;
}

const keShift = (s: ShiftDb): ShiftKasir => ({
  id: s.id,
  waktu_buka: s.waktu_buka.toISOString(),
  waktu_tutup: s.waktu_tutup?.toISOString() ?? null,
  saldo_awal: num(s.saldo_awal),
  saldo_akhir: s.saldo_akhir === null ? null : num(s.saldo_akhir),
  total_penerimaan: num(s.total_penerimaan),
  status_shift: s.status_shift as StatusShift,
  catatan_penutupan: s.catatan_penutupan,
});

/**
 * Kasir (F4-05 MVP, sprint Putaran 5): shift dan pembayaran SPP. Pembayaran hanya lewat `sp_bayar_tagihan` (SECURITY DEFINER,
 * 10_kasir_kartu.sql): `siakad_app` tidak boleh menulis `tagihan_spp`/`pembayaran`. Fungsi SQL memeriksa ulang peran KASIR, shift BUKA
 * milik petugas, dan nominal (BT403/BT409/BT422); pemeriksaan di service memberi pesan lebih awal.
 */
@Injectable()
export class KasirService implements OnModuleInit {
  private readonly log = new Logger(KasirService.name);

  constructor(
    private readonly tenant: TenantPrisma,
    @Optional() private readonly manager?: PrismaManager,
    @Optional() private readonly queue?: QueueService,
  ) {}

  async onModuleInit(): Promise<void> {
    if (!this.queue || !this.manager) return;
    try {
      await this.queue.jadwalkan('kasir-bersihkan-idempotency', 6 * 60 * 60 * 1000, async () => {
        for (const j of JENJANG_LIST) {
          try {
            await this.manager!.jenjang(j).$executeRaw`DELETE FROM idempotency_key WHERE created_at < now() - interval '24 hours'`;
          } catch (e) {
            this.log.warn(`Bersihkan idempotency_key ${j} gagal: ${(e as Error).message}`);
          }
        }
      });
    } catch (e) {
      this.log.warn(`Gagal menjadwalkan kasir-bersihkan-idempotency: ${(e as Error).message}`);
    }
  }

  // ─── Shift ───────────────────────────────────────────────────────────────────────────────────────────────

  async shiftAktif(user: AuthUser) {
    const db = this.tenant.db;
    const staf = await this.stafDari(db, user);
    const shift = await db.shiftKasir.findFirst({ where: { id_petugas: staf, status_shift: 'BUKA' }, orderBy: { waktu_buka: 'desc' } });
    if (!shift) return ok(null, 'Belum ada shift yang dibuka');
    const [jumlah, terbaru] = await Promise.all([
      db.pembayaran.count({ where: { id_shift_kasir: shift.id } }),
      this.pembayaranShift(db, shift.id, 10),
    ]);
    const data: ShiftAktif = { ...keShift(shift), jumlah_transaksi: jumlah, pembayaran_terbaru: terbaru };
    return ok(data);
  }

  async bukaShift(dto: BukaShiftDto, user: AuthUser, aktor: Aktor) {
    const shift = await this.tenant.transaksi(aktor, async (tx) => {
      const staf = await this.stafDari(tx, user);
      // Kunci per petugas: dua klik "Buka shift" bersamaan tidak membuat dua shift BUKA.
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`shift:${staf}`}))`;
      const ada = await tx.shiftKasir.findFirst({ where: { id_petugas: staf, status_shift: 'BUKA' }, select: { id: true } });
      if (ada) throw new ConflictException('Anda masih punya shift yang belum ditutup');
      return tx.shiftKasir.create({ data: { id_petugas: staf, saldo_awal: dto.saldo_awal ?? 0, status_shift: 'BUKA' } });
    });
    return ok(keShift(shift), 'Shift dibuka');
  }

  /** Tutup shift milik sendiri. Selisih kas (saldo awal + penerimaan - saldo akhir) bukan nol: catatan wajib. Mengisi laporan_keuangan_harian. */
  async tutupShift(id: string, dto: TutupShiftDto, user: AuthUser, aktor: Aktor) {
    const shift = await this.tenant.transaksi(aktor, async (tx) => {
      const staf = await this.stafDari(tx, user);
      const [s] = await tx.$queryRaw<ShiftDb[]>`SELECT * FROM shift_kasir WHERE id = ${id}::uuid AND id_petugas = ${staf}::uuid FOR UPDATE`;
      if (!s) throw new NotFoundException('Shift tidak ditemukan');
      if (s.status_shift !== 'BUKA') throw new ConflictException('Shift sudah ditutup');
      const selisih = num(s.saldo_awal) + num(s.total_penerimaan) - dto.saldo_akhir;
      if (Math.abs(selisih) >= 0.005 && !dto.catatan_penutupan?.trim()) {
        throw new UnprocessableEntityException([{ field: 'catatan_penutupan', message: `Ada selisih kas ${selisih}, catatan wajib diisi` }]);
      }
      const rincian = await tx.$queryRaw<{ jenis: string; total: unknown; n: number }[]>`
        SELECT j.nama AS jenis, SUM(p.nominal_bayar) AS total, count(*)::int AS n
        FROM pembayaran p JOIN tagihan_spp t ON t.id = p.id_tagihan JOIN jenis_tagihan j ON j.id = t.id_jenis_tagihan
        WHERE p.id_shift_kasir = ${id}::uuid GROUP BY j.nama`;
      await tx.laporanKeuanganHarian.create({
        data: {
          id_shift_kasir: id,
          tanggal: new Date(new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Jakarta' })),
          total_pembayaran: num(s.total_penerimaan),
          jumlah_transaksi: rincian.reduce((a, r) => a + r.n, 0),
          rincian_per_jenis: Object.fromEntries(rincian.map((r) => [r.jenis, num(r.total)])),
        },
      });
      return tx.shiftKasir.update({
        where: { id },
        data: { status_shift: 'TUTUP', waktu_tutup: new Date(), saldo_akhir: dto.saldo_akhir, catatan_penutupan: dto.catatan_penutupan?.trim() || null },
      });
    });
    return ok(keShift(shift), 'Shift ditutup');
  }

  // ─── Pembayaran ──────────────────────────────────────────────────────────────────────────────────────────

  /**
   * `POST /kasir/pembayaran` dengan `Idempotency-Key` (USL-023 opsi A). Advisory lock per (petugas, kunci) menyerialkan permintaan
   * berkunci sama; permintaan kedua menunggu lalu membaca respons tersimpan. Kunci disimpan dalam transaksi yang sama dengan
   * pembayaran, sehingga keduanya commit atau batal bersama. Galat bisnis 4xx disimpan di transaksi terpisah setelah rollback.
   */
  async bayar(dto: BayarDto, kunci: string | undefined, user: AuthUser, aktor: Aktor): Promise<HasilBayar> {
    if (!kunci) throw new BadRequestException('Header Idempotency-Key wajib dikirim');
    if (!IDEMPOTENCY_KEY_POLA.test(kunci)) {
      throw new BadRequestException('Idempotency-Key harus 16-64 karakter huruf, angka, garis bawah, atau tanda hubung');
    }
    const ids = dto.items.map((i) => i.id_tagihan);
    if (new Set(ids).size !== ids.length) {
      throw new UnprocessableEntityException([{ field: 'items', message: 'Tagihan yang sama tidak boleh muncul dua kali' }]);
    }
    const hash = hashBadan(dto);
    try {
      return await this.tenant.transaksi(aktor, async (tx) => {
        const lama = await this.kunciTersimpan(tx, user.sub, kunci);
        if (lama) return this.replay(lama, hash);
        const staf = await this.stafDari(tx, user);
        const urut = [...dto.items].sort((a, b) => a.id_tagihan.localeCompare(b.id_tagihan)); // urutan lock §3.1
        const idBayar: string[] = [];
        for (const i of urut) {
          const [p] = await tx.$queryRaw<{ id: string }[]>`
            SELECT id FROM sp_bayar_tagihan(${i.id_tagihan}::uuid, ${dto.id_shift_kasir}::uuid, ${staf}::uuid, ${i.nominal}::numeric,
                                            ${dto.metode_pembayaran}::varchar, ${dto.no_referensi ?? null}::varchar, ${dto.catatan ?? null}::text)`;
          idBayar.push(p!.id);
        }
        const pembayaran = await this.pembayaranDenganId(tx, idBayar);
        const data: BayarHasil = { total: pembayaran.reduce((a, p) => a + p.nominal_bayar, 0), pembayaran };
        const pesan = `Pembayaran ${pembayaran.length} tagihan tercatat`;
        await tx.idempotencyKey.create({
          data: { id_petugas: user.sub, kunci, hash_body: hash, status_http: 201, respons: { message: pesan, data } as unknown as Prisma.InputJsonValue },
        });
        return { replay: false, status: 201, hasil: new ApiResult(data, pesan) };
      });
    } catch (e) {
      const g = galatBisnis(e);
      if (g && STATUS_DISIMPAN.has(g.status)) await this.simpanGalat(user, kunci, hash, aktor, g);
      throw e;
    }
  }

  /**
   * `GET /kasir/pembayaran/:id/kwitansi` (BUG-073). Mengembalikan data lengkap kwitansi untuk cetak 1 halaman dan cetak ulang.
   * Peran staf (KASIR, BENDAHARA, ADMIN_JENJANG, SUPER_ADMIN) boleh membaca semua pembayaran jenjang ini; SISWA hanya miliknya;
   * ORANG_TUA hanya anaknya (403 bila bukan).
   */
  async kwitansi(id: string, user: AuthUser) {
    const db = this.tenant.db;
    const [row] = await db.$queryRaw<{
      id: string; no_kwitansi: string; created_at: Date; nominal_bayar: unknown; metode_pembayaran: string;
      no_referensi: string | null; catatan: string | null;
      id_siswa: string; nama_siswa: string; nis: string | null; nisn: string | null; nama_rombel: string | null;
      id_tagihan: string; jenis_tagihan: string; bulan: string | null; nama_semester: string;
      nominal_tagihan: unknown; nominal_diskon: unknown; total_tagihan: unknown; total_dibayar: unknown; sisa_tagihan: unknown;
      status_tagihan: StatusTagihan; nama_petugas: string;
    }[]>`
      SELECT p.id, p.no_kwitansi, p.created_at, p.nominal_bayar, p.metode_pembayaran, p.no_referensi, p.catatan,
             s.id AS id_siswa, s.nama_lengkap AS nama_siswa, s.nis, s.nisn,
             (SELECT r.nama_rombel FROM penempatan_siswa ps JOIN rombel r ON r.id = ps.id_rombel
              WHERE ps.id_siswa = s.id AND r.id_semester = t.id_semester
              ORDER BY (ps.status = 'AKTIF') DESC, ps.created_at DESC LIMIT 1) AS nama_rombel,
             t.id AS id_tagihan, j.nama AS jenis_tagihan, t.bulan, sm.nama AS nama_semester,
             t.nominal_tagihan, t.nominal_diskon, t.total_tagihan, t.total_dibayar, t.sisa_tagihan, t.status_tagihan,
             st.nama_lengkap AS nama_petugas
      FROM pembayaran p
      JOIN tagihan_spp t ON t.id = p.id_tagihan
      JOIN jenis_tagihan j ON j.id = t.id_jenis_tagihan
      JOIN semester sm ON sm.id = t.id_semester
      JOIN siswa s ON s.id = t.id_siswa
      JOIN shift_kasir sk ON sk.id = p.id_shift_kasir
      JOIN staf st ON st.id = sk.id_petugas
      WHERE p.id = ${id}::uuid`;
    if (!row) throw new NotFoundException('Pembayaran tidak ditemukan');
    await siswaMilikUser(db, row.id_siswa, user, this.tenant.jenjang, ['KASIR', 'BENDAHARA', 'ADMIN_JENJANG']);
    const [yayasan, unit] = await Promise.all([
      this.tenant.yayasan.masterYayasan.findFirst({ select: { nama_yayasan: true, alamat: true } }),
      this.tenant.yayasan.unitJenjang.findUnique({ where: { kode_jenjang: this.tenant.jenjang }, select: { nama_jenjang: true, alamat: true } }),
    ]);
    const verifikasi = await this.buatQrVerifikasi(row.id);
    const data: KwitansiPembayaran = {
      id: row.id,
      no_kwitansi: row.no_kwitansi,
      created_at: row.created_at.toISOString(),
      nominal_bayar: num(row.nominal_bayar),
      metode_pembayaran: row.metode_pembayaran,
      no_referensi: row.no_referensi,
      catatan: row.catatan,
      siswa: { id: row.id_siswa, nama_lengkap: row.nama_siswa, nis: row.nis, nisn: row.nisn, nama_rombel: row.nama_rombel },
      tagihan: {
        id: row.id_tagihan,
        jenis_tagihan: row.jenis_tagihan,
        bulan: row.bulan,
        nama_semester: row.nama_semester,
        nominal_tagihan: num(row.nominal_tagihan),
        nominal_diskon: num(row.nominal_diskon),
        total_tagihan: num(row.total_tagihan),
        total_dibayar: num(row.total_dibayar),
        sisa_tagihan: num(row.sisa_tagihan),
        status_tagihan: row.status_tagihan,
      },
      petugas: { nama_lengkap: row.nama_petugas },
      sekolah: {
        jenjang: this.tenant.jenjang,
        nama_yayasan: yayasan?.nama_yayasan ?? 'Yayasan Pendidikan Bina Taruna Jaya',
        nama_unit: unit?.nama_jenjang ?? `${this.tenant.jenjang} Swasta Bina Taruna Medan`,
        alamat: unit?.alamat?.trim() || yayasan?.alamat?.trim() || null,
      },
      verifikasi,
    };
    return ok(data);
  }

  /** QR verifikasi bertanda HMAC menuju PUB-05 `/verifikasi/:token` (PRM-04). Null bila `HMAC_SIGNATURE_SECRET` belum diatur. */
  private async buatQrVerifikasi(idPembayaran: string): Promise<KwitansiPembayaran['verifikasi']> {
    const rahasia = process.env.HMAC_SIGNATURE_SECRET?.trim();
    if (!rahasia) return null;
    const token = buatTokenKwitansi(this.tenant.jenjang, idPembayaran, rahasia);
    const baseWeb = process.env.PUBLIC_WEB_URL?.trim() || process.env.PUBLIC_API_URL?.trim() || 'https://ypbinatarunajaya.sch.id';
    const url = tautanHalamanVerifikasi(baseWeb, token);
    const qr_data_url = await QRCode.toDataURL(url, { errorCorrectionLevel: 'M', margin: 1, width: 160 });
    return { token, url, qr_data_url };
  }

  // ─── Pembantu ────────────────────────────────────────────────────────────────────────────────────────────

  /** Mengunci (petugas, kunci) sampai akhir transaksi, membuang kunci lewat TTL 24 jam, lalu membaca kunci yang masih berlaku. */
  private async kunciTersimpan(tx: Db, idPetugas: string, kunci: string) {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`idem:${idPetugas}:${kunci}`}))`;
    const lama = await tx.idempotencyKey.findUnique({ where: { id_petugas_kunci: { id_petugas: idPetugas, kunci } } });
    if (lama && lama.created_at instanceof Date && lama.created_at.getTime() < Date.now() - 24 * 3_600_000) {
      await tx.$executeRaw`DELETE FROM idempotency_key WHERE id_petugas = ${idPetugas}::uuid AND kunci = ${kunci}`;
      return null;
    }
    return lama;
  }

  private replay(lama: { hash_body: string; status_http: number; respons: unknown }, hash: string): HasilBayar {
    if (lama.hash_body !== hash) {
      throw new UnprocessableEntityException('Idempotency-Key ini sudah dipakai untuk permintaan berbeda; buat kunci baru');
    }
    const r = lama.respons as { message: string; data?: BayarHasil };
    if (lama.status_http >= 400) {
      throw Object.assign(new HttpException(r.message, lama.status_http), { replay: true });
    }
    return { replay: true, status: lama.status_http, hasil: new ApiResult(r.data as BayarHasil, r.message) };
  }

  /** Menyimpan galat bisnis untuk replay. Gagal menyimpan tidak mengubah galat yang dikembalikan ke kasir. */
  private async simpanGalat(user: AuthUser, kunci: string, hash: string, aktor: Aktor, g: { status: number; pesan: string }) {
    try {
      await this.tenant.transaksi(aktor, async (tx) => {
        const lama = await this.kunciTersimpan(tx, user.sub, kunci);
        if (lama) return;
        await tx.idempotencyKey.create({
          data: { id_petugas: user.sub, kunci, hash_body: hash, status_http: g.status, respons: { message: g.pesan } },
        });
      });
    } catch {
      // Sengaja diabaikan: kasir tetap menerima galat aslinya; percobaan ulang akan diproses ulang.
    }
  }

  private async stafDari(db: Pick<Db, 'staf'>, user: AuthUser): Promise<string> {
    // is_active: staf yang dinonaktifkan tidak boleh menerima uang walau token dan role-nya belum kedaluwarsa (BUG-101).
    const staf = await db.staf.findFirst({ where: { id_user: user.sub, deleted_at: null, is_active: true }, select: { id: true } });
    if (!staf) throw new ForbiddenException('Akun Anda tidak terdaftar sebagai staf kasir yang aktif di jenjang ini');
    return staf.id;
  }

  private async pembayaranShift(db: Db | TenantPrisma['db'], idShift: string, limit: number) {
    const rows = await db.$queryRaw<(Omit<PembayaranRingkas, 'nominal_bayar' | 'created_at'> & { nominal_bayar: unknown; created_at: Date })[]>`
      SELECT p.id, p.no_kwitansi, p.id_tagihan, s.nama_lengkap AS nama_siswa, t.bulan, p.nominal_bayar, p.metode_pembayaran, p.created_at
      FROM pembayaran p JOIN tagihan_spp t ON t.id = p.id_tagihan JOIN siswa s ON s.id = t.id_siswa
      WHERE p.id_shift_kasir = ${idShift}::uuid ORDER BY p.created_at DESC, p.no_kwitansi DESC LIMIT ${limit}`;
    return rows.map(keRingkas);
  }

  private async pembayaranDenganId(db: Db, ids: string[]) {
    const rows = await db.$queryRaw<(Omit<PembayaranRingkas, 'nominal_bayar' | 'created_at'> & { nominal_bayar: unknown; created_at: Date })[]>`
      SELECT p.id, p.no_kwitansi, p.id_tagihan, s.nama_lengkap AS nama_siswa, t.bulan, p.nominal_bayar, p.metode_pembayaran, p.created_at
      FROM pembayaran p JOIN tagihan_spp t ON t.id = p.id_tagihan JOIN siswa s ON s.id = t.id_siswa
      WHERE p.id = ANY(${ids}::uuid[]) ORDER BY p.no_kwitansi`;
    return rows.map(keRingkas);
  }
}

function keRingkas(r: Omit<PembayaranRingkas, 'nominal_bayar' | 'created_at'> & { nominal_bayar: unknown; created_at: Date }): PembayaranRingkas {
  return { ...r, nominal_bayar: num(r.nominal_bayar), created_at: r.created_at.toISOString() };
}
