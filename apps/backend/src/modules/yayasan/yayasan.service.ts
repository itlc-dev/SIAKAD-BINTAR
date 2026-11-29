import { BadRequestException, Injectable } from '@nestjs/common';
import {
  JENJANG_LIST,
  type DashboardYayasanPerJenjang,
  type DashboardYayasanPpdbPerJenjang,
  type DashboardYayasanResponse,
  type Jenjang,
  type LaporanKeuanganYayasanPerJenjang,
  type LaporanKeuanganYayasanResponse,
  type LaporanKeuanganYayasanTrenBulanan,
} from '@siakad/shared-types';
import { ok } from '../../common/api-result';
import { SYSTEM_USER_ID } from '../../common/decorators/aktor.decorator';
import { PrismaManager } from '../../prisma/prisma-manager.service';
import type { LaporanKeuanganYayasanQueryDto } from './yayasan.dto';

const ZONA_WIB_MS = 7 * 60 * 60 * 1000;
const KUNCI_CACHE_DASHBOARD = 'dashboard:yayasan';
export const CACHE_DASHBOARD_TTL_MS = 300_000; // 5 menit (kontrak YAY-01)
const MAKS_BULAN_RENTANG = 36;

export const NAMA_JENJANG_BAWAAN: Record<Jenjang, string> = {
  SD: 'SD',
  SMP: 'SMP',
  MTS: 'MTs',
  SMA: 'SMA',
  SMKTR: 'SMK Teknik & Rekayasa',
  SMKBM: 'SMK Bisnis & Manajemen',
  DEMO: 'Sekolah Demo',
};

/** Konversi nilai numerik / Decimal / string ke satuan sen (BigInt) agar penjumlahan uang bebas galat floating-point. */
export function keSen(nilai: unknown): bigint {
  if (nilai === null || nilai === undefined) return 0n;
  if (typeof nilai === 'bigint') return nilai * 100n;
  const teks = typeof nilai === 'number'
    ? (Number.isFinite(nilai) ? nilai.toFixed(2) : '0')
    : String(nilai).trim();
  if (!teks) return 0n;
  const m = /^(-)?(\d+)(?:\.(\d+))?$/.exec(teks);
  if (!m) return 0n;
  const negatif = Boolean(m[1]);
  const bulat = BigInt(m[2] ?? '0');
  const desimal = (m[3] ?? '').slice(0, 2).padEnd(2, '0');
  const hasil = bulat * 100n + BigInt(desimal);
  return negatif ? -hasil : hasil;
}

/** Format satuan sen (BigInt) menjadi string desimal bersih: `"0"`, `"1500000"`, atau `"1500000.50"`. */
export function dariSen(sen: bigint): string {
  const negatif = sen < 0n;
  const abs = negatif ? -sen : sen;
  const bulat = abs / 100n;
  const frac = abs % 100n;
  const awalan = negatif ? '-' : '';
  return frac === 0n ? `${awalan}${bulat}` : `${awalan}${bulat}.${frac.toString().padStart(2, '0')}`;
}

/** Validasi tanggal kalender nyata (`YYYY-MM-DD`, menolak mis. `2026-02-31`). */
function validasiTanggalKalender(tgl: string, label: string): void {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(tgl);
  if (!m) throw new BadRequestException(`Tanggal ${label} tidak valid`);
  const y = Number(m[1]);
  const mo = Number(m[2]);
  const d = Number(m[3]);
  const dt = new Date(Date.UTC(y, mo - 1, d));
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() + 1 !== mo || dt.getUTCDate() !== d) {
    throw new BadRequestException(`Tanggal ${label} tidak valid`);
  }
}

/** Tambah 1 hari pada tanggal `YYYY-MM-DD`, mengembalikan `YYYY-MM-DD`. */
function tambahSatuHari(tgl: string): string {
  const [y, mo, d] = tgl.split('-').map(Number);
  const next = new Date(Date.UTC(y!, mo! - 1, d! + 1));
  return next.toISOString().slice(0, 10);
}

/** Daftar bulan `YYYY-MM` inklusif dari `dari` hingga `sampai`. */
export function daftarBulan(dari: string, sampai: string): string[] {
  const y1 = Number(dari.slice(0, 4));
  const m1 = Number(dari.slice(5, 7));
  const y2 = Number(sampai.slice(0, 4));
  const m2 = Number(sampai.slice(5, 7));
  const hasil: string[] = [];
  let y = y1;
  let m = m1;
  while (y < y2 || (y === y2 && m <= m2)) {
    hasil.push(`${String(y).padStart(4, '0')}-${String(m).padStart(2, '0')}`);
    m += 1;
    if (m > 12) {
      m = 1;
      y += 1;
    }
    if (hasil.length > MAKS_BULAN_RENTANG) {
      throw new BadRequestException(`Rentang laporan maksimal ${MAKS_BULAN_RENTANG} bulan`);
    }
  }
  return hasil;
}

/** Persentase hadir (0-100, 1 desimal); null bila belum ada catatan absensi (menghindari pembagian 0 / NaN). */
function hitungPersen(hadir: number, total: number): number | null {
  if (!Number.isFinite(total) || total <= 0) return null;
  return Math.round((hadir / total) * 1000) / 10;
}

interface BarisPpdbRaw {
  kode_jenjang: string;
  total_pendaftar: number | bigint | string;
  diterima: number | bigint | string;
  ditolak: number | bigint | string;
}

interface BarisPembayaranBulanRaw {
  bulan: string;
  pendapatan: string | null;
  jumlah_transaksi: number | bigint | string;
}

interface BarisTunggakanRaw {
  tunggakan: string | null;
  siswa_menunggak: number | bigint | string;
}

interface EntriCache {
  data: DashboardYayasanResponse;
  expiresAt: number;
}

/**
 * Agregasi lintas jenjang Portal Yayasan:
 * - YAY-01 `GET /dashboard/yayasan` (cache in-memory 5 menit)
 * - YAY-05 `GET /keuangan/laporan/yayasan`
 *
 * Membaca `schema_yayasan` dan seluruh 6 schema jenjang (`JENJANG_LIST`) melalui `PrismaManager`.
 */
@Injectable()
export class YayasanService {
  private readonly cache = new Map<string, EntriCache>();

  constructor(private readonly manager: PrismaManager) {}

  /** Hapus cache dasbor (berguna untuk pengujian). */
  bersihkanCache(): void {
    this.cache.clear();
  }

  async dashboard(sekarang: Date = new Date(), cacheTtlMs: number = CACHE_DASHBOARD_TTL_MS) {
    const kiniMs = sekarang.getTime();
    const tersimpan = this.cache.get(KUNCI_CACHE_DASHBOARD);
    if (tersimpan && tersimpan.expiresAt > kiniMs) {
      return ok(tersimpan.data);
    }

    const wib = new Date(kiniMs + ZONA_WIB_MS);
    const tahunWib = wib.getUTCFullYear();
    const bulanWib = wib.getUTCMonth() + 1;
    // Batas bulan berjalan WIB sebagai Date UTC (untuk kolom timestamptz pembayaran.created_at)
    const awalBulanTs = new Date(Date.UTC(tahunWib, bulanWib - 1, 1, -7, 0, 0, 0));
    const awalBulanDepanTs = new Date(Date.UTC(tahunWib, bulanWib, 1, -7, 0, 0, 0));
    // Batas bulan berjalan untuk kolom DATE (absensi_harian.tanggal)
    const awalBulanDate = new Date(Date.UTC(tahunWib, bulanWib - 1, 1));
    const awalBulanDepanDate = new Date(Date.UTC(tahunWib, bulanWib, 1));
    const batas24Jam = new Date(kiniMs - 24 * 60 * 60 * 1000);

    const dbYayasan = this.manager.yayasan;
    const [unitRows, totalUserAktif, auditLog24Jam, ppdbRows, hasilJenjang] = await Promise.all([
      dbYayasan.unitJenjang.findMany({ select: { kode_jenjang: true, nama_jenjang: true } }),
      dbYayasan.user.count({ where: { deleted_at: null, is_active: true, id: { not: SYSTEM_USER_ID } } }),
      dbYayasan.auditLog.count({ where: { created_at: { gte: batas24Jam } } }),
      dbYayasan.$queryRaw<BarisPpdbRaw[]>`
        SELECT u.kode_jenjang,
               COUNT(p.id)::int AS total_pendaftar,
               COUNT(p.id) FILTER (WHERE p.status_pendaftaran IN ('DITERIMA', 'DAFTAR_ULANG'))::int AS diterima,
               COUNT(p.id) FILTER (WHERE p.status_pendaftaran = 'DITOLAK')::int AS ditolak
        FROM ppdb_pendaftar p
        JOIN ppdb_periode pr ON pr.id = p.id_ppdb_periode
        JOIN unit_jenjang u ON u.id = pr.id_unit_jenjang
        GROUP BY u.kode_jenjang`,
      Promise.all(
        JENJANG_LIST.map((j) =>
          this.ringkasanDashboardJenjang(j, awalBulanTs, awalBulanDepanTs, awalBulanDate, awalBulanDepanDate),
        ),
      ),
    ]);

    const namaMap = new Map<string, string>(unitRows.map((u) => [u.kode_jenjang, u.nama_jenjang]));
    const ppdbMap = new Map<string, BarisPpdbRaw>(ppdbRows.map((r) => [r.kode_jenjang, r]));

    let totalSiswa = 0;
    let totalGuru = 0;
    let totalStaf = 0;
    let totalPendapatanSen = 0n;
    let totalTunggakanSen = 0n;
    let totalAbsensiTercatat = 0;
    let totalAbsensiHadir = 0;

    const perJenjang: DashboardYayasanPerJenjang[] = hasilJenjang.map((h) => {
      totalSiswa += h.siswa_aktif;
      totalGuru += h.guru_aktif;
      totalStaf += h.staf_aktif;
      totalPendapatanSen += h.pendapatanSen;
      totalTunggakanSen += h.tunggakanSen;
      totalAbsensiTercatat += h.absensiTotal;
      totalAbsensiHadir += h.absensiHadir;
      return {
        jenjang: h.jenjang,
        nama_jenjang: namaMap.get(h.jenjang) ?? NAMA_JENJANG_BAWAAN[h.jenjang],
        siswa_aktif: h.siswa_aktif,
        guru_aktif: h.guru_aktif,
        staf_aktif: h.staf_aktif,
        pendapatan_bulan_ini: dariSen(h.pendapatanSen),
        total_tunggakan: dariSen(h.tunggakanSen),
        kehadiran_persen: hitungPersen(h.absensiHadir, h.absensiTotal),
      };
    });

    let ppdbTotal = 0;
    let ppdbDiterima = 0;
    let ppdbDitolak = 0;
    const ppdbPerJenjang: DashboardYayasanPpdbPerJenjang[] = JENJANG_LIST.map((j) => {
      const r = ppdbMap.get(j);
      const total_pendaftar = Number(r?.total_pendaftar ?? 0);
      const diterima = Number(r?.diterima ?? 0);
      const ditolak = Number(r?.ditolak ?? 0);
      ppdbTotal += total_pendaftar;
      ppdbDiterima += diterima;
      ppdbDitolak += ditolak;
      return {
        jenjang: j,
        nama_jenjang: namaMap.get(j) ?? NAMA_JENJANG_BAWAAN[j],
        total_pendaftar,
        diterima,
        ditolak,
      };
    });

    const data: DashboardYayasanResponse = {
      diperbarui_pada: sekarang.toISOString(),
      ringkasan: {
        total_siswa_aktif: totalSiswa,
        total_guru: totalGuru,
        total_staf: totalStaf,
        pendapatan_bulan_ini: dariSen(totalPendapatanSen),
        total_tunggakan: dariSen(totalTunggakanSen),
        rata_kehadiran_persen: hitungPersen(totalAbsensiHadir, totalAbsensiTercatat),
      },
      per_jenjang: perJenjang,
      ppdb: {
        total_pendaftar: ppdbTotal,
        diterima: ppdbDiterima,
        ditolak: ppdbDitolak,
        per_jenjang: ppdbPerJenjang,
      },
      ringkasan_sistem: {
        total_user_aktif: totalUserAktif,
        audit_log_24_jam: auditLog24Jam,
      },
    };

    if (cacheTtlMs > 0) {
      this.cache.set(KUNCI_CACHE_DASHBOARD, { data, expiresAt: kiniMs + cacheTtlMs });
    }
    return ok(data);
  }

  private async ringkasanDashboardJenjang(
    jenjang: Jenjang,
    awalBulanTs: Date,
    awalBulanDepanTs: Date,
    awalBulanDate: Date,
    awalBulanDepanDate: Date,
  ) {
    const db = this.manager.jenjang(jenjang);
    const [siswaAktif, guruAktif, stafAktif, bayarAgg, tunggakanAgg, absensiTotal, absensiHadir] = await Promise.all([
      db.siswa.count({ where: { deleted_at: null, status_siswa: 'AKTIF' } }),
      db.guru.count({ where: { deleted_at: null, is_active: true } }),
      db.staf.count({ where: { deleted_at: null, is_active: true } }),
      db.pembayaran.aggregate({
        _sum: { nominal_bayar: true },
        where: { created_at: { gte: awalBulanTs, lt: awalBulanDepanTs } },
      }),
      db.tagihanSpp.aggregate({
        _sum: { sisa_tagihan: true },
        where: {
          status_tagihan: { in: ['BELUM_BAYAR', 'SEBAGIAN'] },
          siswa: { deleted_at: null },
        },
      }),
      db.absensiHarian.count({
        where: { tanggal: { gte: awalBulanDate, lt: awalBulanDepanDate }, siswa: { deleted_at: null } },
      }),
      db.absensiHarian.count({
        where: {
          tanggal: { gte: awalBulanDate, lt: awalBulanDepanDate },
          status_kehadiran: 'HADIR',
          siswa: { deleted_at: null },
        },
      }),
    ]);

    return {
      jenjang,
      siswa_aktif: siswaAktif,
      guru_aktif: guruAktif,
      staf_aktif: stafAktif,
      pendapatanSen: keSen(bayarAgg._sum.nominal_bayar),
      tunggakanSen: keSen(tunggakanAgg._sum.sisa_tagihan),
      absensiTotal,
      absensiHadir,
    };
  }

  async laporanKeuangan(q: LaporanKeuanganYayasanQueryDto, sekarang: Date = new Date()) {
    const wib = new Date(sekarang.getTime() + ZONA_WIB_MS);
    const tahunBawaan = wib.getUTCFullYear();

    if (q.dari) validasiTanggalKalender(q.dari, 'dari');
    if (q.sampai) validasiTanggalKalender(q.sampai, 'sampai');

    const tahun = q.tahun ?? (q.dari ? Number(q.dari.slice(0, 4)) : q.sampai ? Number(q.sampai.slice(0, 4)) : tahunBawaan);
    const dari = q.dari ?? (q.sampai ? `${q.sampai.slice(0, 4)}-01-01` : `${tahun}-01-01`);
    const sampai = q.sampai ?? (q.dari && q.dari > `${tahun}-12-31` ? `${q.dari.slice(0, 4)}-12-31` : `${tahun}-12-31`);

    if (dari > sampai) {
      throw new BadRequestException('Tanggal dari tidak boleh melebihi tanggal sampai');
    }

    const bulanList = daftarBulan(dari, sampai);
    const mulaiTs = new Date(`${dari}T00:00:00+07:00`);
    const akhirEksklusifTs = new Date(`${tambahSatuHari(sampai)}T00:00:00+07:00`);
    const sampaiDate = new Date(`${sampai}T00:00:00.000Z`);

    const [unitRows, hasilJenjang] = await Promise.all([
      this.manager.yayasan.unitJenjang.findMany({ select: { kode_jenjang: true, nama_jenjang: true } }),
      Promise.all(
        JENJANG_LIST.map((j) => this.keuanganJenjang(j, mulaiTs, akhirEksklusifTs, sampaiDate)),
      ),
    ]);

    const namaMap = new Map<string, string>(unitRows.map((u) => [u.kode_jenjang, u.nama_jenjang]));

    let totalPendapatanSen = 0n;
    let totalTunggakanSen = 0n;
    let totalSiswaMenunggak = 0;
    let totalTransaksi = 0;

    const perJenjang: LaporanKeuanganYayasanPerJenjang[] = hasilJenjang.map((h) => {
      totalPendapatanSen += h.pendapatanSen;
      totalTunggakanSen += h.tunggakanSen;
      totalSiswaMenunggak += h.siswaMenunggak;
      totalTransaksi += h.jumlahTransaksi;
      return {
        jenjang: h.jenjang,
        nama_jenjang: namaMap.get(h.jenjang) ?? NAMA_JENJANG_BAWAAN[h.jenjang],
        pendapatan: dariSen(h.pendapatanSen),
        tunggakan: dariSen(h.tunggakanSen),
        siswa_menunggak: h.siswaMenunggak,
        jumlah_transaksi: h.jumlahTransaksi,
      };
    });

    const trenBulanan: LaporanKeuanganYayasanTrenBulanan[] = bulanList.map((bulan) => {
      let totalBulanSen = 0n;
      const nilaiPerJenjang = {} as Record<Jenjang, string>;
      for (const h of hasilJenjang) {
        const sen = h.perBulanSen.get(bulan) ?? 0n;
        totalBulanSen += sen;
        nilaiPerJenjang[h.jenjang] = dariSen(sen);
      }
      return {
        bulan,
        total: dariSen(totalBulanSen),
        per_jenjang: nilaiPerJenjang,
      };
    });

    const data: LaporanKeuanganYayasanResponse = {
      tahun,
      dari,
      sampai,
      diperbarui_pada: sekarang.toISOString(),
      ringkasan: {
        total_pendapatan: dariSen(totalPendapatanSen),
        total_tunggakan: dariSen(totalTunggakanSen),
        total_siswa_menunggak: totalSiswaMenunggak,
        jumlah_transaksi: totalTransaksi,
      },
      per_jenjang: perJenjang,
      tren_bulanan: trenBulanan,
    };

    return ok(data);
  }

  private async keuanganJenjang(jenjang: Jenjang, mulaiTs: Date, akhirEksklusifTs: Date, sampaiDate: Date) {
    const db = this.manager.jenjang(jenjang);
    const [bulananRows, tunggakanRows] = await Promise.all([
      db.$queryRaw<BarisPembayaranBulanRaw[]>`
        SELECT to_char(created_at AT TIME ZONE 'Asia/Jakarta', 'YYYY-MM') AS bulan,
               COALESCE(SUM(nominal_bayar), 0)::text AS pendapatan,
               COUNT(*)::int AS jumlah_transaksi
        FROM pembayaran
        WHERE created_at >= ${mulaiTs}::timestamptz
          AND created_at < ${akhirEksklusifTs}::timestamptz
        GROUP BY 1
        ORDER BY 1`,
      db.$queryRaw<BarisTunggakanRaw[]>`
        SELECT COALESCE(SUM(t.sisa_tagihan), 0)::text AS tunggakan,
               COUNT(DISTINCT t.id_siswa)::int AS siswa_menunggak
        FROM tagihan_spp t
        JOIN siswa s ON s.id = t.id_siswa AND s.deleted_at IS NULL
        WHERE t.status_tagihan IN ('BELUM_BAYAR', 'SEBAGIAN')
          AND t.tgl_jatuh_tempo <= ${sampaiDate}::date`,
    ]);

    const perBulanSen = new Map<string, bigint>();
    let pendapatanSen = 0n;
    let jumlahTransaksi = 0;
    for (const r of bulananRows) {
      const sen = keSen(r.pendapatan);
      perBulanSen.set(r.bulan, (perBulanSen.get(r.bulan) ?? 0n) + sen);
      pendapatanSen += sen;
      jumlahTransaksi += Number(r.jumlah_transaksi ?? 0);
    }

    const barisTunggakan = tunggakanRows[0];
    return {
      jenjang,
      pendapatanSen,
      tunggakanSen: keSen(barisTunggakan?.tunggakan),
      siswaMenunggak: Number(barisTunggakan?.siswa_menunggak ?? 0),
      jumlahTransaksi,
      perBulanSen,
    };
  }
}
