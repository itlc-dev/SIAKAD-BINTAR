import { ConflictException, NotFoundException, UnprocessableEntityException } from '@nestjs/common';
import { formatNamaKelas, formatNamaRombel, type Jenjang } from '@siakad/shared-types';
import { TemplateKelasService } from './template-kelas.service';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Baris = Record<string, any>;
const aktor = { id: 'u-1', roles: ['ADMIN_JENJANG'] };
const tgl = new Date('2026-11-28T00:00:00.000Z');

function tenant(jenjang: Jenjang, tabel: Baris) {
  const tx = { $executeRaw: async () => 0, ...tabel };
  return { jenjang, db: tx, transaksi: async (_a: unknown, fn: (t: Baris) => Promise<unknown>) => fn(tx) };
}

/** Tabel `templateKelas` dalam memori untuk menguji urutan rapat 1..N, paling atas/bawah, dan tukar urutan. */
function buatMemoriTemplate(awal: { id: string; nama_template: string; urutan: number; is_active?: boolean }[]) {
  const rows: Baris[] = awal.map((x) => ({
    is_active: true,
    created_at: tgl,
    updated_at: tgl,
    ...x,
  }));
  let seq = 100;
  const urut = () => [...rows].sort((a, b) => a.urutan - b.urutan || a.nama_template.localeCompare(b.nama_template) || a.id.localeCompare(b.id));
  const templateKelas = {
    findMany: async (q: Baris = {}) => {
      const f = q.where?.is_active === undefined ? urut() : urut().filter((r) => r.is_active === q.where.is_active);
      return f.map((r) => ({ ...r }));
    },
    findUnique: async (q: Baris) => {
      const r = rows.find((x) => x.id === q.where.id);
      return r ? { ...r } : null;
    },
    findFirst: async (q: Baris) => {
      const target = q.where.nama_template?.equals?.toLowerCase();
      const kecuali = q.where.id?.not;
      const r = rows.find((x) => x.nama_template.toLowerCase() === target && (!kecuali || x.id !== kecuali));
      return r ? { id: r.id } : null;
    },
    create: async (a: Baris) => {
      const baru = { id: `t-${++seq}`, is_active: true, created_at: tgl, updated_at: tgl, ...a.data };
      rows.push(baru);
      return { ...baru };
    },
    update: async (a: Baris) => {
      const idx = rows.findIndex((x) => x.id === a.where.id);
      rows[idx] = { ...rows[idx], ...a.data };
      return { ...rows[idx] };
    },
    delete: async (a: Baris) => {
      const idx = rows.findIndex((x) => x.id === a.where.id);
      rows.splice(idx, 1);
    },
  };
  return {
    svc: new TemplateKelasService(tenant('SMP', { templateKelas }) as never),
    ringkas: () => urut().map((r) => [r.urutan, r.nama_template]),
  };
}

describe('formatNamaKelas & formatNamaRombel', () => {
  it('membentuk nama kelas dan nama rombel non-SMK serta SMK', () => {
    expect(formatNamaKelas('7', 'A')).toBe('Kelas 7 A');
    expect(formatNamaKelas('10', '1', 'tkr')).toBe('Kelas 10 TKR 1');
    expect(formatNamaRombel('7', 'A')).toBe('7-A');
    expect(formatNamaRombel('1', 'Unggulan', null)).toBe('1-Unggulan');
    expect(formatNamaRombel('10', '1', 'tkr')).toBe('10-TKR-1');
    expect(formatNamaRombel('11', 'A', 'AKL')).toBe('11-AKL-A');
    expect(formatNamaRombel('', 'A')).toBe('');
    expect(formatNamaRombel('7', '   ')).toBe('');
  });
});

describe('TemplateKelasService', () => {
  it('list mengurutkan urutan lalu nama_template dan mendukung filter is_active', async () => {
    const kueri: Baris[] = [];
    const templateKelas = {
      findMany: async (q: Baris) => {
        kueri.push(q);
        return [{ id: 't-1', nama_template: 'A', urutan: 1, is_active: true, created_at: tgl, updated_at: tgl }];
      },
    };
    const svc = new TemplateKelasService(tenant('SMP', { templateKelas }) as never);
    const r = await svc.list({ is_active: true });
    expect(kueri[0]).toEqual({ where: { is_active: true }, orderBy: [{ urutan: 'asc' }, { nama_template: 'asc' }, { id: 'asc' }] });
    expect(r.data).toEqual([{ id: 't-1', nama_template: 'A', urutan: 1, is_active: true, created_at: tgl.toISOString(), updated_at: tgl.toISOString() }]);
  });

  it('buat otomatis mengisi urutan rapat (tanpa loncat/ganda), mendukung ATAS, BAWAH, TUKAR, dan menolak duplikat 409', async () => {
    // Data awal sengaja memiliki celah (urutan 2 lalu 5) - harus otomatis dirapatkan menjadi 1..N!
    const { svc, ringkas } = buatMemoriTemplate([
      { id: 't-1', nama_template: 'A', urutan: 2 },
      { id: 't-2', nama_template: 'B', urutan: 5 },
    ]);

    const rBawah = await svc.buat({ nama_template: 'C', posisi: 'BAWAH' }, aktor);
    expect(rBawah.data).toMatchObject({ nama_template: 'C', urutan: 3 });
    expect(rBawah.message).toBe('Template rombel dibuat');
    expect(ringkas()).toEqual([[1, 'A'], [2, 'B'], [3, 'C']]);

    const rAtas = await svc.buat({ nama_template: 'Unggulan', posisi: 'ATAS' }, aktor);
    expect(rAtas.data).toMatchObject({ nama_template: 'Unggulan', urutan: 1 });
    expect(ringkas()).toEqual([[1, 'Unggulan'], [2, 'A'], [3, 'B'], [4, 'C']]);

    // Tukar template baru dengan posisi B (urutan 3): baru masuk 3, B pindah ke posisi akhir (5)
    const rTukar = await svc.buat({ nama_template: 'D', posisi: 'TUKAR', tukar_dengan_id: 't-2' }, aktor);
    expect(rTukar.data).toMatchObject({ nama_template: 'D', urutan: 3 });
    expect(ringkas()).toEqual([[1, 'Unggulan'], [2, 'A'], [3, 'D'], [4, 'C'], [5, 'B']]);

    await expect(svc.buat({ nama_template: 'unggulan' }, aktor)).rejects.toBeInstanceOf(ConflictException);
    await expect(svc.buat({ nama_template: 'E', posisi: 'TUKAR' }, aktor)).rejects.toBeInstanceOf(UnprocessableEntityException);
    await expect(svc.buat({ nama_template: 'E', posisi: 'TUKAR', tukar_dengan_id: 'tidak-ada' }, aktor)).rejects.toBeInstanceOf(UnprocessableEntityException);
  });

  it('ubah mendukung ATAS, BAWAH, TUKAR, rename, toggle aktif, serta menolak 404/409/422', async () => {
    const { svc, ringkas } = buatMemoriTemplate([
      { id: 't-1', nama_template: 'A', urutan: 1 },
      { id: 't-2', nama_template: 'B', urutan: 2 },
      { id: 't-3', nama_template: 'C', urutan: 3 },
      { id: 't-4', nama_template: 'D', urutan: 4 },
    ]);

    await expect(svc.ubah('t-x', { posisi: 'ATAS' }, aktor)).rejects.toBeInstanceOf(NotFoundException);
    await expect(svc.ubah('t-1', { nama_template: 'B' }, aktor)).rejects.toBeInstanceOf(ConflictException);
    await expect(svc.ubah('t-1', { posisi: 'TUKAR', tukar_dengan_id: 't-x' }, aktor)).rejects.toBeInstanceOf(UnprocessableEntityException);

    // Tukar B (2) dengan D (4)
    const rTukar = await svc.ubah('t-2', { posisi: 'TUKAR', tukar_dengan_id: 't-4' }, aktor);
    expect(rTukar.data.urutan).toBe(4);
    expect(ringkas()).toEqual([[1, 'A'], [2, 'D'], [3, 'C'], [4, 'B']]);

    // Pindah C (3) ke paling atas (1)
    const rAtas = await svc.ubah('t-3', { posisi: 'ATAS' }, aktor);
    expect(rAtas.data.urutan).toBe(1);
    expect(ringkas()).toEqual([[1, 'C'], [2, 'A'], [3, 'D'], [4, 'B']]);

    // Pindah A (2) ke paling bawah (4) sekaligus rename & nonaktifkan
    const rBawah = await svc.ubah('t-1', { nama_template: 'A1', posisi: 'BAWAH', is_active: false }, aktor);
    expect(rBawah.data).toMatchObject({ nama_template: 'A1', urutan: 4, is_active: false });
    expect(ringkas()).toEqual([[1, 'C'], [2, 'D'], [3, 'B'], [4, 'A1']]);
  });

  it('hapus menolak 404 bila tidak ada dan otomatis merapatkan urutan sisa tanpa loncat', async () => {
    const { svc, ringkas } = buatMemoriTemplate([
      { id: 't-1', nama_template: 'A', urutan: 1 },
      { id: 't-2', nama_template: 'B', urutan: 2 },
      { id: 't-3', nama_template: 'C', urutan: 3 },
    ]);

    await expect(svc.hapus('t-x', aktor)).rejects.toBeInstanceOf(NotFoundException);
    const res = await svc.hapus('t-2', aktor);
    expect(res.message).toBe('Template rombel dihapus');
    expect(ringkas()).toEqual([[1, 'A'], [2, 'C']]);
  });
});
