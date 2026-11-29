import { NotFoundException } from '@nestjs/common';
import type { AuthUser } from '../../common/guards/access';
import type { Aktor, TenantPrisma } from '../../prisma/tenant-prisma.service';
import { PrestasiService } from './prestasi.service';

const AKTOR: Aktor = { id: 'u-1', roles: ['ADMIN_JENJANG'], ip: '127.0.0.1' };
const USER_SISWA: AuthUser = { sub: 'u-siswa', roles: [{ role: 'SISWA', jenjang: 'SMP' }], jenjang: ['SMP'] };

const BARIS = {
  id: 'p-1',
  id_siswa: 's-1',
  id_semester: 'sem-1',
  jenis: 'AKADEMIK',
  nama: 'Juara 1 Olimpiade Matematika',
  tingkat: 'PROVINSI',
  keterangan: 'Tingkat Provinsi Sumatera Utara',
  created_at: new Date('2026-11-29T01:00:00Z'),
  updated_at: new Date('2026-11-29T01:00:00Z'),
  siswa: { nama_lengkap: 'Budi Santoso', nis: '2026001', nisn: '0012345678' },
  semester: { semester_ke: 1, tahun_ajaran: { kode: '2026/2027', nama: '2026/2027' } },
};

function buatService(opts?: {
  prestasi?: typeof BARIS | null;
  siswa?: { id: string } | null;
  semester?: { id: string } | null;
}) {
  const panggilan: string[] = [];
  const db = {
    prestasiSiswa: {
      findMany: async () => [BARIS],
      count: async () => 1,
      findUnique: async () => (opts && 'prestasi' in opts ? opts.prestasi : BARIS),
      create: async () => {
        panggilan.push('create');
        return BARIS;
      },
      update: async () => {
        panggilan.push('update');
        return BARIS;
      },
      delete: async () => {
        panggilan.push('delete');
        return BARIS;
      },
    },
    siswa: {
      findUnique: async () => (opts && 'siswa' in opts ? opts.siswa : { id: 's-1' }),
      findFirst: async () => (opts && 'siswa' in opts ? opts.siswa : { id: 's-1' }),
    },
    semester: {
      findUnique: async () => (opts && 'semester' in opts ? opts.semester : { id: 'sem-1' }),
    },
  };
  const tenant = {
    db,
    transaksi: async (_aktor: Aktor, fn: (tx: typeof db) => Promise<unknown>) => fn(db),
  } as unknown as TenantPrisma;
  return { service: new PrestasiService(tenant), panggilan };
}

describe('PrestasiService (N12)', () => {
  it('list mengembalikan daftar prestasi berpaginasi beserta siswa dan semester', async () => {
    const { service } = buatService();
    const res = await service.list({ q: 'Matematika', jenis: 'AKADEMIK', tingkat: 'PROVINSI', page: 1, limit: 10 });
    expect(res.data).toHaveLength(1);
    expect(res.data[0].nama_siswa).toBe('Budi Santoso');
    expect(res.data[0].nama_semester).toBe('Semester Ganjil');
    expect(res.meta?.total).toBe(1);
  });

  it('saya mengembalikan kosong jika user siswa tidak terdaftar di jenjang', async () => {
    const { service } = buatService({ siswa: null });
    const res = await service.saya(USER_SISWA, {});
    expect(res.data).toEqual([]);
    expect(res.meta?.total).toBe(0);
  });

  it('detail melempar NotFoundException jika prestasi tidak ditemukan', async () => {
    const { service } = buatService({ prestasi: null });
    await expect(service.detail('tidak-ada')).rejects.toThrow(NotFoundException);
  });

  it('buat memvalidasi siswa & semester lalu mencatat prestasi dalam transaksi aktor', async () => {
    const { service, panggilan } = buatService();
    const res = await service.buat(
      {
        id_siswa: 's-1',
        id_semester: 'sem-1',
        jenis: 'AKADEMIK',
        nama: 'Juara 1 Olimpiade Matematika',
        tingkat: 'PROVINSI',
        keterangan: 'Tingkat Provinsi Sumatera Utara',
      },
      AKTOR,
    );
    expect(res.data.nama).toBe('Juara 1 Olimpiade Matematika');
    expect(panggilan).toEqual(['create']);
  });

  it('buat melempar NotFoundException bila siswa tidak ditemukan', async () => {
    const { service } = buatService({ siswa: null });
    await expect(
      service.buat({ id_siswa: 's-404', id_semester: 'sem-1', jenis: 'AKADEMIK', nama: 'Juara', tingkat: 'SEKOLAH' }, AKTOR),
    ).rejects.toThrow(NotFoundException);
  });

  it('ubah memperbarui prestasi yang ada', async () => {
    const { service, panggilan } = buatService();
    const res = await service.ubah('p-1', { nama: 'Juara 1 OSN', tingkat: 'NASIONAL' }, AKTOR);
    expect(res.data.id).toBe('p-1');
    expect(panggilan).toEqual(['update']);
  });

  it('hapus menghapus prestasi dalam transaksi aktor', async () => {
    const { service, panggilan } = buatService();
    const res = await service.hapus('p-1', AKTOR);
    expect(res.data).toBeNull();
    expect(panggilan).toEqual(['delete']);
  });
});
