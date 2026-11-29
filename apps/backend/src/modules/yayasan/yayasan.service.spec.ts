import { BadRequestException } from '@nestjs/common';
import { JENJANG_LIST, type Jenjang } from '@siakad/shared-types';
import { CACHE_DASHBOARD_TTL_MS, YayasanService, daftarBulan, dariSen, keSen } from './yayasan.service';

interface MockJenjangData {
  siswa?: number;
  guru?: number;
  staf?: number;
  pendapatan?: string | null;
  tunggakan?: string | null;
  absensiTotal?: number;
  absensiHadir?: number;
  bulanan?: { bulan: string; pendapatan: string; jumlah_transaksi: number }[];
  keuTunggakan?: { tunggakan: string; siswa_menunggak: number }[];
}

function buatManager(opsi: {
  units?: { kode_jenjang: string; nama_jenjang: string }[];
  userAktif?: number;
  audit24Jam?: number;
  ppdb?: { kode_jenjang: string; total_pendaftar: number; diterima: number; ditolak: number }[];
  jenjang?: Partial<Record<Jenjang, MockJenjangData>>;
} = {}) {
  let panggilanYayasan = 0;
  let panggilanJenjang = 0;

  const yayasan = {
    unitJenjang: {
      findMany: async () => {
        panggilanYayasan += 1;
        return opsi.units ?? [
          { kode_jenjang: 'SD', nama_jenjang: 'SD Bina Taruna' },
          { kode_jenjang: 'SMP', nama_jenjang: 'SMP Bina Taruna' },
          { kode_jenjang: 'MTS', nama_jenjang: 'MTs Bina Taruna' },
          { kode_jenjang: 'SMA', nama_jenjang: 'SMA Bina Taruna' },
          { kode_jenjang: 'SMKTR', nama_jenjang: 'SMK Teknik & Rekayasa' },
          { kode_jenjang: 'SMKBM', nama_jenjang: 'SMK Bisnis & Manajemen' },
        ];
      },
    },
    user: { count: async () => opsi.userAktif ?? 0 },
    auditLog: { count: async () => opsi.audit24Jam ?? 0 },
    $queryRaw: async () => opsi.ppdb ?? [],
  };

  const clientPerJenjang = new Map<Jenjang, unknown>();
  for (const j of JENJANG_LIST) {
    const d = opsi.jenjang?.[j] ?? {};
    let absensiCall = 0;
    clientPerJenjang.set(j, {
      siswa: {
        count: async () => {
          panggilanJenjang += 1;
          return d.siswa ?? 0;
        },
      },
      guru: { count: async () => d.guru ?? 0 },
      staf: { count: async () => d.staf ?? 0 },
      pembayaran: { aggregate: async () => ({ _sum: { nominal_bayar: d.pendapatan ?? null } }) },
      tagihanSpp: { aggregate: async () => ({ _sum: { sisa_tagihan: d.tunggakan ?? null } }) },
      absensiHarian: {
        count: async (arg?: { where?: { status_kehadiran?: string } }) => {
          absensiCall += 1;
          if (arg?.where?.status_kehadiran === 'HADIR' || absensiCall % 2 === 0) return d.absensiHadir ?? 0;
          return d.absensiTotal ?? 0;
        },
      },
      $queryRaw: async (strings: TemplateStringsArray) => {
        const sql = strings.join('?');
        if (sql.includes('FROM pembayaran')) return d.bulanan ?? [];
        if (sql.includes('FROM tagihan_spp')) return d.keuTunggakan ?? [{ tunggakan: '0', siswa_menunggak: 0 }];
        return [];
      },
    });
  }

  return {
    manager: {
      yayasan,
      jenjang: (j: Jenjang) => clientPerJenjang.get(j),
    },
    hitungPanggilan: () => ({ panggilanYayasan, panggilanJenjang }),
  };
}

describe('utilitas nominal dan bulan YayasanService', () => {
  it('keSen dan dariSen menjumlahkan uang tanpa galat floating-point', () => {
    expect(keSen(null)).toBe(0n);
    expect(keSen(undefined)).toBe(0n);
    expect(keSen('0')).toBe(0n);
    expect(keSen('1500000.00')).toBe(150_000_000n);
    expect(keSen('100.25')).toBe(10_025n);
    expect(dariSen(keSen('100.10') + keSen('200.20'))).toBe('300.30');
    expect(dariSen(keSen('1500000.00') + keSen('2500000.00'))).toBe('4000000');
  });

  it('daftarBulan membangun urutan bulan inklusif dan menolak rentang terlalu panjang', () => {
    expect(daftarBulan('2026-01-01', '2026-03-31')).toEqual(['2026-01', '2026-02', '2026-03']);
    expect(daftarBulan('2025-11-10', '2026-02-05')).toEqual(['2025-11', '2025-12', '2026-01', '2026-02']);
    expect(() => daftarBulan('2020-01-01', '2026-12-31')).toThrow(BadRequestException);
  });
});

describe('YayasanService.dashboard (YAY-01)', () => {
  it('mengagregasi semua jenjang, PPDB, dan ringkasan sistem secara akurat', async () => {
    const { manager } = buatManager({
      userAktif: 420,
      audit24Jam: 87,
      ppdb: [
        { kode_jenjang: 'SD', total_pendaftar: 30, diterima: 25, ditolak: 2 },
        { kode_jenjang: 'SMKTR', total_pendaftar: 50, diterima: 40, ditolak: 5 },
      ],
      jenjang: {
        SD: { siswa: 120, guru: 12, staf: 4, pendapatan: '12000000.00', tunggakan: '1500000.00', absensiTotal: 100, absensiHadir: 95 },
        SMP: { siswa: 200, guru: 18, staf: 5, pendapatan: '25000000.50', tunggakan: '3000000.00', absensiTotal: 200, absensiHadir: 185 },
        SMKTR: { siswa: 180, guru: 20, staf: 6, pendapatan: '30000000.00', tunggakan: '2500000.00', absensiTotal: 0, absensiHadir: 0 },
      },
    });
    const svc = new YayasanService(manager as never);
    const waktu = new Date('2026-11-28T03:25:00.000Z'); // 10.25 WIB

    const res = await svc.dashboard(waktu);
    const d = res.data;

    expect(d.diperbarui_pada).toBe('2026-11-28T03:25:00.000Z');
    expect(d.per_jenjang).toHaveLength(JENJANG_LIST.length);
    expect(d.per_jenjang.map((x) => x.jenjang)).toEqual([...JENJANG_LIST]);

    expect(d.ringkasan).toEqual({
      total_siswa_aktif: 500,
      total_guru: 50,
      total_staf: 15,
      pendapatan_bulan_ini: '67000000.50',
      total_tunggakan: '7000000',
      // (95 + 185) / (100 + 200) = 280 / 300 = 93.333... -> 93.3
      rata_kehadiran_persen: 93.3,
    });

    expect(d.per_jenjang[0]).toMatchObject({
      jenjang: 'SD',
      nama_jenjang: 'SD Bina Taruna',
      siswa_aktif: 120,
      guru_aktif: 12,
      staf_aktif: 4,
      pendapatan_bulan_ini: '12000000',
      total_tunggakan: '1500000',
      kehadiran_persen: 95,
    });
    // Jenjang tanpa absensi -> null, bukan NaN atau 0
    expect(d.per_jenjang.find((x) => x.jenjang === 'SMKTR')?.kehadiran_persen).toBeNull();

    expect(d.ppdb).toMatchObject({
      total_pendaftar: 80,
      diterima: 65,
      ditolak: 7,
    });
    expect(d.ppdb.per_jenjang).toHaveLength(JENJANG_LIST.length);
    expect(d.ringkasan_sistem).toEqual({ total_user_aktif: 420, audit_log_24_jam: 87 });
  });

  it('aman saat semua tabel kosong (0 baris, tanpa NaN atau pembagian nol)', async () => {
    const { manager } = buatManager({ units: [] });
    const svc = new YayasanService(manager as never);
    const res = await svc.dashboard(new Date('2026-11-28T03:25:00.000Z'));

    expect(res.data.ringkasan).toEqual({
      total_siswa_aktif: 0,
      total_guru: 0,
      total_staf: 0,
      pendapatan_bulan_ini: '0',
      total_tunggakan: '0',
      rata_kehadiran_persen: null,
    });
    expect(res.data.per_jenjang).toHaveLength(JENJANG_LIST.length);
    expect(res.data.per_jenjang[0]?.nama_jenjang).toBe('SD');
    expect(res.data.per_jenjang.every((j) => j.kehadiran_persen === null)).toBe(true);
    expect(res.data.ppdb).toMatchObject({ total_pendaftar: 0, diterima: 0, ditolak: 0 });
  });

  it('menggunakan cache 5 menit dan memperbarui setelah TTL habis', async () => {
    const { manager, hitungPanggilan } = buatManager({ userAktif: 10 });
    const svc = new YayasanService(manager as never);
    const t0 = new Date('2026-11-28T03:00:00.000Z');
    const tDalamCache = new Date(t0.getTime() + CACHE_DASHBOARD_TTL_MS - 1000);
    const tLewatCache = new Date(t0.getTime() + CACHE_DASHBOARD_TTL_MS + 1000);

    const r1 = await svc.dashboard(t0);
    expect(hitungPanggilan()).toEqual({ panggilanYayasan: 1, panggilanJenjang: JENJANG_LIST.length });

    // Dalam 5 menit: mengembalikan data tersimpan tanpa query ulang
    const r2 = await svc.dashboard(tDalamCache);
    expect(r2.data.diperbarui_pada).toBe(r1.data.diperbarui_pada);
    expect(hitungPanggilan()).toEqual({ panggilanYayasan: 1, panggilanJenjang: JENJANG_LIST.length });

    // Lewat 5 menit: query ulang
    const r3 = await svc.dashboard(tLewatCache);
    expect(r3.data.diperbarui_pada).toBe(tLewatCache.toISOString());
    expect(hitungPanggilan()).toEqual({ panggilanYayasan: 2, panggilanJenjang: JENJANG_LIST.length * 2 });
  });
});

describe('YayasanService.laporanKeuangan (YAY-05)', () => {
  it('menyusun ringkasan, tabel semua jenjang, dan tren bulanan lengkap', async () => {
    const { manager } = buatManager({
      jenjang: {
        SD: {
          bulanan: [
            { bulan: '2026-01', pendapatan: '5000000.00', jumlah_transaksi: 20 },
            { bulan: '2026-02', pendapatan: '6000000.00', jumlah_transaksi: 24 },
          ],
          keuTunggakan: [{ tunggakan: '750000.00', siswa_menunggak: 3 }],
        },
        SMKBM: {
          bulanan: [
            { bulan: '2026-01', pendapatan: '12500000.00', jumlah_transaksi: 40 },
          ],
          keuTunggakan: [{ tunggakan: '4250000.00', siswa_menunggak: 11 }],
        },
      },
    });
    const svc = new YayasanService(manager as never);
    const res = await svc.laporanKeuangan({ tahun: 2026, dari: '2026-01-01', sampai: '2026-03-31' }, new Date('2026-04-01T02:00:00.000Z'));
    const d = res.data;

    expect(d.tahun).toBe(2026);
    expect(d.dari).toBe('2026-01-01');
    expect(d.sampai).toBe('2026-03-31');
    expect(d.ringkasan).toEqual({
      total_pendapatan: '23500000',
      total_tunggakan: '5000000',
      total_siswa_menunggak: 14,
      jumlah_transaksi: 84,
    });
    expect(d.per_jenjang).toHaveLength(JENJANG_LIST.length);
    expect(d.per_jenjang.find((x) => x.jenjang === 'SD')).toMatchObject({
      pendapatan: '11000000',
      tunggakan: '750000',
      siswa_menunggak: 3,
      jumlah_transaksi: 44,
    });
    expect(d.tren_bulanan).toHaveLength(3);
    expect(d.tren_bulanan[0]).toEqual({
      bulan: '2026-01',
      total: '17500000',
      per_jenjang: { SD: '5000000', SMP: '0', MTS: '0', SMA: '0', SMKTR: '0', SMKBM: '12500000', DEMO: '0' },
    });
    expect(d.tren_bulanan[2]).toEqual({
      bulan: '2026-03',
      total: '0',
      per_jenjang: { SD: '0', SMP: '0', MTS: '0', SMA: '0', SMKTR: '0', SMKBM: '0', DEMO: '0' },
    });
  });

  it('memakai tahun berjalan WIB (12 bulan penuh) bila tanpa filter dan aman saat tabel kosong', async () => {
    const { manager } = buatManager();
    const svc = new YayasanService(manager as never);
    const res = await svc.laporanKeuangan({}, new Date('2026-11-28T03:00:00.000Z'));

    expect(res.data.tahun).toBe(2026);
    expect(res.data.dari).toBe('2026-01-01');
    expect(res.data.sampai).toBe('2026-12-31');
    expect(res.data.tren_bulanan).toHaveLength(12);
    expect(res.data.ringkasan).toEqual({
      total_pendapatan: '0',
      total_tunggakan: '0',
      total_siswa_menunggak: 0,
      jumlah_transaksi: 0,
    });
  });

  it('menolak rentang tanggal terbalik atau tanggal kalender tidak sah', async () => {
    const { manager } = buatManager();
    const svc = new YayasanService(manager as never);

    await expect(svc.laporanKeuangan({ dari: '2026-06-01', sampai: '2026-05-01' })).rejects.toThrow(BadRequestException);
    await expect(svc.laporanKeuangan({ dari: '2026-02-31', sampai: '2026-03-01' })).rejects.toThrow(BadRequestException);
  });
});
