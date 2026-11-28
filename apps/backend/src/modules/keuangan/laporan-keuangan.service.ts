import { Injectable, UnprocessableEntityException } from '@nestjs/common';
import type {
  LaporanHarianResponse, LaporanHarianShiftItem, LaporanPerJenisItem, LaporanRingkasanKeuanganResponse, StatusShift, TunggakanSiswaItem,
} from '@siakad/shared-types';
import { ok } from '../../common/api-result';
import { TenantPrisma } from '../../prisma/tenant-prisma.service';
import type { LaporanHarianQueryDto, LaporanRingkasanQueryDto } from './keuangan.dto';

const ZONA_WIB_MS = 7 * 60 * 60 * 1000;
const SATU_HARI_MS = 24 * 60 * 60 * 1000;

/** Konversi nilai numerik/desimal ke satuan sen (`bigint`) agar penjumlahan uang bebas drift float. */
export function keSen(v: unknown): bigint {
  if (v === null || v === undefined) return 0n;
  const teks = String(v).trim();
  if (!teks) return 0n;
  const m = /^(-?)(\d+)(?:\.(\d+))?$/.exec(teks);
  if (m) {
    const tanda = m[1] === '-' ? -1n : 1n;
    const bulat = BigInt(m[2]!);
    const pecah = m[3] ?? '';
    const dua = BigInt((pecah + '00').slice(0, 2));
    const pembulatan = pecah.length > 2 && Number(pecah[2]) >= 5 ? 1n : 0n;
    return tanda * (bulat * 100n + dua + pembulatan);
  }
  const n = Number(teks);
  return Number.isFinite(n) ? BigInt(Math.round(n * 100)) : 0n;
}

/** Format satuan sen (`bigint`) menjadi string desimal 2 angka di belakang koma (mis. `"150000.00"`). */
export function senKeDesimal(sen: bigint): string {
  const negatif = sen < 0n;
  const abs = negatif ? -sen : sen;
  const bulat = abs / 100n;
  const sisa = abs % 100n;
  return `${negatif ? '-' : ''}${bulat.toString()}.${sisa.toString().padStart(2, '0')}`;
}

export const keDesimal = (v: unknown): string => senKeDesimal(keSen(v));

const formatTanggalIso = (d: Date): string => d.toISOString().slice(0, 10);

/** Tanggal hari ini (`YYYY-MM-DD`) menurut zona Asia/Jakarta (WIB, UTC+7). */
export function hariIniWib(sekarang = new Date()): string {
  return formatTanggalIso(new Date(sekarang.getTime() + ZONA_WIB_MS));
}

/** Awal dan akhir bulan berjalan (`YYYY-MM-DD`) menurut zona WIB. */
export function rentangBulanIniWib(sekarang = new Date()): { dari: string; sampai: string } {
  const wib = new Date(sekarang.getTime() + ZONA_WIB_MS);
  const tahun = wib.getUTCFullYear();
  const bulan = wib.getUTCMonth() + 1;
  const bln = String(bulan).padStart(2, '0');
  const akhirHari = new Date(Date.UTC(tahun, bulan, 0)).getUTCDate();
  return { dari: `${tahun}-${bln}-01`, sampai: `${tahun}-${bln}-${String(akhirHari).padStart(2, '0')}` };
}

/** Memastikan `YYYY-MM-DD` benar-benar tanggal kalender yang sah (menolak mis. `2026-02-30`). */
export function validasiTanggalKalender(nilai: string, field: string): string {
  const d = new Date(`${nilai}T00:00:00.000Z`);
  if (Number.isNaN(d.getTime()) || formatTanggalIso(d) !== nilai) {
    throw new UnprocessableEntityException([{ field, message: `Tanggal ${field} tidak valid` }]);
  }
  return nilai;
}

interface BarisShiftTutupSql {
  id_shift: string;
  nama_petugas: string;
  waktu_buka: Date;
  waktu_tutup: Date | null;
  saldo_awal: unknown;
  saldo_akhir: unknown;
  total_penerimaan: unknown;
  jumlah_transaksi: number;
  status_shift: string;
  catatan_penutupan: string | null;
  rincian_per_jenis: unknown;
}

interface BarisShiftBukaSql {
  id_shift: string;
  nama_petugas: string;
  waktu_buka: Date;
  waktu_tutup: Date | null;
  saldo_awal: unknown;
  saldo_akhir: unknown;
  total_penerimaan: unknown;
  jumlah_transaksi: number;
  status_shift: string;
  catatan_penutupan: string | null;
}

interface BarisPerJenisSql {
  jenis_tagihan: string;
  total: unknown;
  jumlah_transaksi: number;
}

interface BarisTunggakanSiswaSql {
  id_siswa: string;
  nama_siswa: string;
  nis: string | null;
  nama_rombel: string | null;
  jumlah_tagihan: number;
  total_tunggakan: unknown;
  jatuh_tempo_terlama: Date | string;
}

/**
 * Laporan Keuangan Unit (KSR-07A):
 * 1. Laporan harian per tanggal & per shift (`laporan_keuangan_harian` + shift masih `BUKA` dipisahkan jelas).
 * 2. Ringkasan periode penerimaan, rincian per jenis tagihan, tunggakan unit, dispensasi aktif, dan siswa tunggakan terbesar.
 */
@Injectable()
export class LaporanKeuanganService {
  constructor(private readonly tenant: TenantPrisma) {}

  /**
   * `GET /keuangan/laporan/harian?tanggal=YYYY-MM-DD`.
   * Shift tertutup (`TUTUP`, tercatat di `laporan_keuangan_harian`) masuk ke `ringkasan` dan `per_jenis`.
   * Shift masih `BUKA` tetap ditampilkan di `per_shift` dengan `masuk_laporan: false` dan peringatan `catatan_shift_terbuka`.
   */
  async laporanHarian(q: LaporanHarianQueryDto, sekarang = new Date()) {
    const hariIni = hariIniWib(sekarang);
    const tanggal = q.tanggal ? validasiTanggalKalender(q.tanggal, 'tanggal') : hariIni;
    const db = this.tenant.db;

    const [shiftTutup, shiftBuka] = await Promise.all([
      db.$queryRaw<BarisShiftTutupSql[]>`
        SELECT l.id_shift_kasir AS id_shift,
               st.nama_lengkap AS nama_petugas,
               sk.waktu_buka,
               sk.waktu_tutup,
               sk.saldo_awal,
               sk.saldo_akhir,
               l.total_pembayaran AS total_penerimaan,
               l.jumlah_transaksi,
               sk.status_shift,
               sk.catatan_penutupan,
               l.rincian_per_jenis
        FROM laporan_keuangan_harian l
        JOIN shift_kasir sk ON sk.id = l.id_shift_kasir
        JOIN staf st ON st.id = sk.id_petugas
        WHERE l.tanggal = ${tanggal}::date
        ORDER BY sk.waktu_buka ASC, l.created_at ASC`,
      db.$queryRaw<BarisShiftBukaSql[]>`
        SELECT sk.id AS id_shift,
               st.nama_lengkap AS nama_petugas,
               sk.waktu_buka,
               sk.waktu_tutup,
               sk.saldo_awal,
               sk.saldo_akhir,
               sk.total_penerimaan,
               (SELECT count(*)::int FROM pembayaran p WHERE p.id_shift_kasir = sk.id) AS jumlah_transaksi,
               sk.status_shift,
               sk.catatan_penutupan
        FROM shift_kasir sk
        JOIN staf st ON st.id = sk.id_petugas
        WHERE sk.status_shift = 'BUKA'
          AND ((sk.waktu_buka AT TIME ZONE 'Asia/Jakarta')::date = ${tanggal}::date OR ${tanggal}::date = ${hariIni}::date)
        ORDER BY sk.waktu_buka ASC`,
    ]);

    const idShiftTutup = shiftTutup.map((s) => s.id_shift);
    const perJenisBayar = idShiftTutup.length > 0
      ? await db.$queryRaw<BarisPerJenisSql[]>`
          SELECT j.nama AS jenis_tagihan,
                 COALESCE(SUM(p.nominal_bayar), 0) AS total,
                 count(*)::int AS jumlah_transaksi
          FROM pembayaran p
          JOIN tagihan_spp t ON t.id = p.id_tagihan
          JOIN jenis_tagihan j ON j.id = t.id_jenis_tagihan
          WHERE p.id_shift_kasir = ANY(${idShiftTutup}::uuid[])
          GROUP BY j.nama`
      : [];

    // Sumber utama rincian per jenis untuk laporan harian adalah `laporan_keuangan_harian.rincian_per_jenis`,
    // diperkaya jumlah transaksi dari tabel `pembayaran` shift yang sudah ditutup.
    const petaJenis = new Map<string, { totalSen: bigint; jumlahTransaksi: number }>();
    const hitungTransaksiJenis = new Map<string, number>();
    for (const r of perJenisBayar) hitungTransaksiJenis.set(r.jenis_tagihan, Number(r.jumlah_transaksi ?? 0));

    let adaRincianJsonb = false;
    for (const s of shiftTutup) {
      if (s.rincian_per_jenis && typeof s.rincian_per_jenis === 'object' && !Array.isArray(s.rincian_per_jenis)) {
        const entri = Object.entries(s.rincian_per_jenis as Record<string, unknown>);
        if (entri.length > 0) adaRincianJsonb = true;
        for (const [jenis, nilai] of entri) {
          const cur = petaJenis.get(jenis) ?? { totalSen: 0n, jumlahTransaksi: hitungTransaksiJenis.get(jenis) ?? 0 };
          cur.totalSen += keSen(nilai);
          petaJenis.set(jenis, cur);
        }
      }
    }
    if (!adaRincianJsonb) {
      for (const r of perJenisBayar) {
        petaJenis.set(r.jenis_tagihan, { totalSen: keSen(r.total), jumlahTransaksi: Number(r.jumlah_transaksi ?? 0) });
      }
    }

    const perJenis: LaporanPerJenisItem[] = [...petaJenis.entries()]
      .sort((a, b) => (b[1].totalSen === a[1].totalSen ? a[0].localeCompare(b[0]) : b[1].totalSen > a[1].totalSen ? 1 : -1))
      .map(([jenis_tagihan, v]) => ({
        jenis_tagihan,
        total: senKeDesimal(v.totalSen),
        jumlah_transaksi: v.jumlahTransaksi,
      }));

    let totalPenerimaanSen = 0n;
    let totalTransaksi = 0;
    const itemTutup: LaporanHarianShiftItem[] = shiftTutup.map((s) => {
      const penerimaanSen = keSen(s.total_penerimaan);
      totalPenerimaanSen += penerimaanSen;
      totalTransaksi += Number(s.jumlah_transaksi ?? 0);
      return {
        id_shift: s.id_shift,
        nama_petugas: s.nama_petugas,
        waktu_buka: s.waktu_buka.toISOString(),
        waktu_tutup: s.waktu_tutup ? s.waktu_tutup.toISOString() : null,
        saldo_awal: keDesimal(s.saldo_awal),
        saldo_akhir: s.saldo_akhir === null || s.saldo_akhir === undefined ? null : keDesimal(s.saldo_akhir),
        total_penerimaan: senKeDesimal(penerimaanSen),
        jumlah_transaksi: Number(s.jumlah_transaksi ?? 0),
        status_shift: s.status_shift as StatusShift,
        catatan_penutupan: s.catatan_penutupan,
        masuk_laporan: true,
      };
    });

    const itemBuka: LaporanHarianShiftItem[] = shiftBuka.map((s) => ({
      id_shift: s.id_shift,
      nama_petugas: s.nama_petugas,
      waktu_buka: s.waktu_buka.toISOString(),
      waktu_tutup: null,
      saldo_awal: keDesimal(s.saldo_awal),
      saldo_akhir: null,
      total_penerimaan: keDesimal(s.total_penerimaan),
      jumlah_transaksi: Number(s.jumlah_transaksi ?? 0),
      status_shift: 'BUKA',
      catatan_penutupan: s.catatan_penutupan,
      masuk_laporan: false,
    }));

    const data: LaporanHarianResponse = {
      tanggal,
      ringkasan: {
        total_penerimaan: senKeDesimal(totalPenerimaanSen),
        jumlah_transaksi: totalTransaksi,
        jumlah_shift_tutup: itemTutup.length,
        jumlah_shift_buka: itemBuka.length,
      },
      per_shift: [...itemTutup, ...itemBuka],
      per_jenis: perJenis,
      catatan_shift_terbuka: itemBuka.length > 0
        ? `Terdapat ${itemBuka.length} shift kasir yang masih berjalan dan belum termasuk dalam total penerimaan laporan harian.`
        : null,
    };
    return ok(data);
  }

  /**
   * `GET /keuangan/laporan/ringkasan?dari=YYYY-MM-DD&sampai=YYYY-MM-DD`.
   * Rekap penerimaan unit pada rentang tanggal WIB, rincian per jenis tagihan, total tunggakan jatuh tempo saat ini,
   * jumlah siswa menunggak, dispensasi kartu ujian aktif, dan 20 siswa dengan tunggakan terbesar.
   */
  async laporanRingkasan(q: LaporanRingkasanQueryDto, sekarang = new Date()) {
    const bulanIni = rentangBulanIniWib(sekarang);
    const dari = q.dari ? validasiTanggalKalender(q.dari, 'dari') : bulanIni.dari;
    const sampai = q.sampai ? validasiTanggalKalender(q.sampai, 'sampai') : bulanIni.sampai;
    if (sampai < dari) {
      throw new UnprocessableEntityException([{ field: 'sampai', message: 'Tanggal sampai tidak boleh sebelum tanggal dari' }]);
    }

    const mulaiIso = new Date(`${dari}T00:00:00.000+07:00`).toISOString();
    const akhirIso = new Date(new Date(`${sampai}T00:00:00.000+07:00`).getTime() + SATU_HARI_MS).toISOString();
    const hariIni = hariIniWib(sekarang);
    const db = this.tenant.db;

    const [perJenisRows, [ringkasTunggakan], [dispensasi], tunggakanRows] = await Promise.all([
      db.$queryRaw<BarisPerJenisSql[]>`
        SELECT j.nama AS jenis_tagihan,
               COALESCE(SUM(p.nominal_bayar), 0) AS total,
               count(*)::int AS jumlah_transaksi
        FROM pembayaran p
        JOIN tagihan_spp t ON t.id = p.id_tagihan
        JOIN jenis_tagihan j ON j.id = t.id_jenis_tagihan
        WHERE p.created_at >= ${mulaiIso}::timestamptz
          AND p.created_at < ${akhirIso}::timestamptz
        GROUP BY j.nama
        ORDER BY SUM(p.nominal_bayar) DESC, j.nama ASC`,
      db.$queryRaw<{ total_tunggakan: unknown; jumlah_siswa_menunggak: number }[]>`
        SELECT COALESCE(SUM(t.sisa_tagihan), 0) AS total_tunggakan,
               count(DISTINCT t.id_siswa)::int AS jumlah_siswa_menunggak
        FROM tagihan_spp t
        JOIN siswa s ON s.id = t.id_siswa AND s.deleted_at IS NULL
        WHERE t.status_tagihan IN ('BELUM_BAYAR', 'SEBAGIAN')
          AND t.tgl_jatuh_tempo <= ${hariIni}::date`,
      db.$queryRaw<{ jumlah: number }[]>`
        SELECT count(*)::int AS jumlah
        FROM hak_akses_kartu_ujian h
        JOIN periode_ujian pu ON pu.id = h.id_periode_ujian AND pu.is_active
        JOIN siswa s ON s.id = h.id_siswa AND s.deleted_at IS NULL
        WHERE h.status_akses = 'TEMPORARY_OVERRIDE'
          AND h.batas_waktu_sementara > now()`,
      db.$queryRaw<BarisTunggakanSiswaSql[]>`
        SELECT s.id AS id_siswa,
               s.nama_lengkap AS nama_siswa,
               s.nis,
               (SELECT r.nama_rombel
                FROM penempatan_siswa ps
                JOIN rombel r ON r.id = ps.id_rombel
                JOIN semester sm ON sm.id = r.id_semester AND sm.is_active
                WHERE ps.id_siswa = s.id AND ps.status = 'AKTIF'
                LIMIT 1) AS nama_rombel,
               count(*)::int AS jumlah_tagihan,
               COALESCE(SUM(t.sisa_tagihan), 0) AS total_tunggakan,
               MIN(t.tgl_jatuh_tempo) AS jatuh_tempo_terlama
        FROM tagihan_spp t
        JOIN siswa s ON s.id = t.id_siswa AND s.deleted_at IS NULL
        WHERE t.status_tagihan IN ('BELUM_BAYAR', 'SEBAGIAN')
          AND t.tgl_jatuh_tempo <= ${hariIni}::date
        GROUP BY s.id, s.nama_lengkap, s.nis
        ORDER BY SUM(t.sisa_tagihan) DESC, MIN(t.tgl_jatuh_tempo) ASC, s.nama_lengkap ASC
        LIMIT 20`,
    ]);

    let totalPenerimaanSen = 0n;
    let totalTransaksi = 0;
    const perJenis: LaporanPerJenisItem[] = perJenisRows.map((r) => {
      const sen = keSen(r.total);
      const n = Number(r.jumlah_transaksi ?? 0);
      totalPenerimaanSen += sen;
      totalTransaksi += n;
      return { jenis_tagihan: r.jenis_tagihan, total: senKeDesimal(sen), jumlah_transaksi: n };
    });

    const tunggakanTerbesar: TunggakanSiswaItem[] = tunggakanRows.map((r) => ({
      id_siswa: r.id_siswa,
      nama_siswa: r.nama_siswa,
      nis: r.nis,
      nama_rombel: r.nama_rombel,
      jumlah_tagihan: Number(r.jumlah_tagihan ?? 0),
      total_tunggakan: keDesimal(r.total_tunggakan),
      jatuh_tempo_terlama: r.jatuh_tempo_terlama instanceof Date
        ? formatTanggalIso(r.jatuh_tempo_terlama)
        : String(r.jatuh_tempo_terlama).slice(0, 10),
    }));

    const data: LaporanRingkasanKeuanganResponse = {
      dari,
      sampai,
      total_penerimaan: senKeDesimal(totalPenerimaanSen),
      jumlah_transaksi: totalTransaksi,
      total_tunggakan: keDesimal(ringkasTunggakan?.total_tunggakan ?? 0),
      jumlah_siswa_menunggak: Number(ringkasTunggakan?.jumlah_siswa_menunggak ?? 0),
      jumlah_dispensasi_aktif: Number(dispensasi?.jumlah ?? 0),
      per_jenis: perJenis,
      tunggakan_terbesar: tunggakanTerbesar,
    };
    return ok(data);
  }
}
