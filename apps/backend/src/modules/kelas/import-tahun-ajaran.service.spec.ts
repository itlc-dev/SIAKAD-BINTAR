import { UnprocessableEntityException } from '@nestjs/common';
import type { Jenjang } from '@siakad/shared-types';
import { ImportTahunAjaranService } from './import-tahun-ajaran.service';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Baris = Record<string, any>;
const aktor = { id: 'u-1', roles: ['ADMIN_JENJANG'] };

function buatMockDb() {
  const taAsal = { id: 'ta-1', kode: '2026/2027', tgl_mulai: new Date('2026-07-13'), tgl_selesai: new Date('2027-06-19'), is_active: true };
  const taTujuan = { id: 'ta-2', kode: '2027/2028', tgl_mulai: new Date('2027-07-12'), tgl_selesai: new Date('2028-06-17'), is_active: false };

  const state = {
    sem: [
      { id: 's-1', id_tahun_ajaran: 'ta-1', semester_ke: 1, nama: 'Semester Ganjil', tgl_mulai: new Date('2026-07-13'), tgl_selesai: new Date('2026-12-19'), is_active: true },
      { id: 's-2', id_tahun_ajaran: 'ta-2', semester_ke: 1, nama: 'Semester Ganjil', tgl_mulai: new Date('2027-07-12'), tgl_selesai: new Date('2027-12-18'), is_active: false },
    ],
    kur: [{ id: 'kb-1', id_tahun_ajaran: 'ta-1', tingkat: '7', program_keahlian: null, id_kurikulum: 'k-merdeka' }] as Baris[],
    interval: [
      { id: 'iv-1', id_semester: 's-1', tingkat: null, id_mata_pelajaran: null, predikat: 'A', nilai_min: 90, nilai_maks: 100, keterangan: 'Sangat Baik' },
      { id: 'iv-2', id_semester: 's-1', tingkat: null, id_mata_pelajaran: null, predikat: 'B', nilai_min: 80, nilai_maks: 89.99, keterangan: 'Baik' },
    ] as Baris[],
    bobot: [
      { id: 'b-1', id_semester: 's-1', id_mata_pelajaran: null, tingkat: '7', fase: null, program_keahlian: null, bobot_sumatif_lm: 60, bobot_sumatif_akhir: 40, kkm: 75, bobot_tambahan: {}, metode_nilai_akhir: 'RATA_LM_SAS', sumber_deskripsi: 'SUMATIF_TP', pembulatan: 0 },
    ] as Baris[],
    rombel: [
      {
        id: 'r-1', id_kelas: 'k-7a', id_semester: 's-1', id_wali_kelas: 'g-1', id_user_sekretaris: 'u-sek', id_ruangan: 'ru-1',
        nama_rombel: '7-A', is_active: true,
        kelas: { tingkat: '7', program_keahlian: null, is_active: true },
        wali_kelas: { id: 'g-1', id_user: 'u-g1', is_active: true, deleted_at: null },
      },
    ] as Baris[],
    pengampu: [
      { id: 'pm-1', id_guru: 'g-1', id_mata_pelajaran: 'm-1', id_rombel: 'r-1', id_semester: 's-1', is_active: true },
    ] as Baris[],
    slot: [{ id: 'sl-1', id_semester: 's-1', hari: 1, jam_ke: 1, jam_mulai: '07:00', jam_selesai: '07:40', jenis: 'PELAJARAN' }] as Baris[],
    rawSql: [] as string[],
    rombelCreated: [] as Baris[],
  };

  let seq = 100;
  const nextId = (p: string) => `${p}-${++seq}`;

  const tx: Baris = {
    $executeRaw: async (s: TemplateStringsArray) => { state.rawSql.push(s.join('?')); return 1; },
    $queryRaw: async (s: TemplateStringsArray) => {
      const q = s.join('?');
      state.rawSql.push(q);
      if (q.includes('fn_semester_lampau')) return [{ lampau: false }];
      if (q.includes('sp_salin_slot_semester')) return [{ n: 1 }];
      if (q.includes('sp_salin_jadwal_semester')) return [{ hasil: { rombel: 1, jadwal: 5 } }];
      return [];
    },
    tahunAjaran: {
      findUnique: async ({ where }: Baris) => (where.id === 'ta-1' ? taAsal : where.id === 'ta-2' ? taTujuan : null),
    },
    semester: {
      findMany: async ({ where }: Baris) => state.sem.filter((x) => x.id_tahun_ajaran === where.id_tahun_ajaran),
      create: async ({ data }: Baris) => { const r = { id: nextId('s'), ...data, is_active: false }; state.sem.push(r); return r; },
    },
    kurikulumBerlaku: {
      findMany: async ({ where }: Baris) => state.kur.filter((x) => x.id_tahun_ajaran === where.id_tahun_ajaran),
      create: async ({ data }: Baris) => { const r = { id: nextId('kb'), ...data }; state.kur.push(r); return r; },
    },
    intervalPredikat: {
      findMany: async ({ where }: Baris) => state.interval.filter((x) => x.id_semester === where.id_semester),
      create: async ({ data }: Baris) => { const r = { id: nextId('iv'), ...data }; state.interval.push(r); return r; },
    },
    konfigurasiBobotNilai: {
      findMany: async ({ where }: Baris) => state.bobot.filter((x) => x.id_semester === where.id_semester),
      create: async ({ data }: Baris) => { const r = { id: nextId('b'), ...data }; state.bobot.push(r); return r; },
    },
    slotJam: {
      findMany: async ({ where }: Baris) => state.slot.filter((x) => x.id_semester === where.id_semester),
    },
    rombel: {
      findMany: async ({ where }: Baris) => state.rombel.filter((x) => x.id_semester === where.id_semester),
      create: async ({ data }: Baris) => {
        const r = { id: nextId('r'), ...data, kelas: { tingkat: '7', program_keahlian: null, is_active: true }, wali_kelas: null };
        state.rombel.push(r);
        state.rombelCreated.push(data);
        return r;
      },
    },
    pengampuMapel: {
      findMany: async ({ where }: Baris) => state.pengampu.filter((x) => x.id_semester === where.id_semester),
      create: async ({ data }: Baris) => { const r = { id: nextId('pm'), ...data }; state.pengampu.push(r); return r; },
    },
    jadwalPelajaran: {
      count: async ({ where }: Baris) => (where.id_semester === 's-1' ? 5 : 0),
    },
  };

  const tenant = {
    jenjang: 'SMP' as Jenjang,
    db: tx,
    transaksi: async (_a: unknown, fn: (t: Baris) => Promise<unknown>) => fn(tx),
  };
  return { state, tenant };
}

describe('ImportTahunAjaranService (FITUR-01 / AUD-06)', () => {
  it('menolak jika TA asal dan tujuan sama (422)', async () => {
    const { tenant } = buatMockDb();
    const svc = new ImportTahunAjaranService(tenant as never);
    await expect(svc.importDariTahunAjaran('ta-1', { id_tahun_ajaran_asal: 'ta-1', entitas: ['kurikulum_berlaku'] }, aktor))
      .rejects.toBeInstanceOf(UnprocessableEntityException);
  });

  it('dry_run menghitung estimasi tanpa menulis ke database', async () => {
    const { state, tenant } = buatMockDb();
    const svc = new ImportTahunAjaranService(tenant as never);
    const res = await svc.importDariTahunAjaran('ta-2', {
      id_tahun_ajaran_asal: 'ta-1',
      entitas: ['kurikulum_berlaku', 'interval_predikat', 'bobot_nilai', 'rombel', 'pengampu'],
      dry_run: true,
    }, aktor);

    expect(res.data.dry_run).toBe(true);
    expect(res.data.total_tersalin).toBeGreaterThan(0);
    expect(state.rombelCreated).toHaveLength(0);
    expect(state.kur.filter((k) => k.id_tahun_ajaran === 'ta-2')).toHaveLength(0);
  });

  it('import nyata menyalin semua entitas, memaksa id_user_sekretaris = null, dan idempoten saat dijalankan 2x', async () => {
    const { state, tenant } = buatMockDb();
    const svc = new ImportTahunAjaranService(tenant as never);
    const payload = {
      id_tahun_ajaran_asal: 'ta-1',
      entitas: ['kurikulum_berlaku', 'interval_predikat', 'bobot_nilai', 'rombel', 'pengampu'] as const,
      dry_run: false,
    };

    const run1 = await svc.importDariTahunAjaran('ta-2', { ...payload, entitas: [...payload.entitas] }, aktor);
    expect(run1.data.dry_run).toBe(false);
    expect(state.rawSql.some((s) => s.includes('pg_advisory_xact_lock'))).toBe(true);
    expect(state.rombelCreated).toHaveLength(1);
    expect(state.rombelCreated[0]?.id_user_sekretaris).toBeNull();
    expect(state.rawSql.some((s) => s.includes('user_roles'))).toBe(true);

    // Putaran kedua harus idempoten (tersalin = 0, tidak memicu 23P01 / 23505)
    const run2 = await svc.importDariTahunAjaran('ta-2', { ...payload, entitas: [...payload.entitas] }, aktor);
    expect(run2.data.total_tersalin).toBe(0);
    expect(run2.data.total_dilewati).toBeGreaterThan(0);
  });
});
