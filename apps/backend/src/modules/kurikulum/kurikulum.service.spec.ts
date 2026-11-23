import { ConflictException, NotFoundException, UnprocessableEntityException } from '@nestjs/common';
import type { Jenjang } from '@siakad/shared-types';
import { KurikulumService } from './kurikulum.service';

// Tabel palsu di test: bentuknya sengaja longgar.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Baris = Record<string, any>;
const aktor = { id: 'u-1', roles: ['ADMIN_JENJANG'] };
const tgl = new Date('2026-11-23T00:00:00.000Z');

/** TenantPrisma palsu: `transaksi` meneruskan `tx` yang sama dengan `db`. `kunci` menghitung SELECT ... FOR UPDATE. */
function tenant(jenjang: Jenjang, tabel: Baris) {
  const kunci = { n: 0 };
  const tx = { $executeRaw: async () => 0, $queryRaw: async () => { kunci.n += 1; return []; }, ...tabel };
  return { kunci, tenant: { jenjang, db: tx, transaksi: async (_a: unknown, fn: (t: Baris) => Promise<unknown>) => fn(tx) } };
}
const layanan = (jenjang: Jenjang, tabel: Baris) => {
  const t = tenant(jenjang, tabel);
  return { svc: new KurikulumService(t.tenant as never), kunci: t.kunci };
};

const barisMapel = (a: Baris = {}) => ({
  id: 'm-1', id_induk: null, kode_mapel: 'MTK', nama_mapel: 'Matematika', nama_rapor: null, kelompok_mapel: 'UMUM', tingkat: null, fase: null,
  jam_per_minggu: null, program_keahlian: null, urutan_rapor: 0, is_muatan_lokal: false, is_active: true, created_at: tgl, updated_at: tgl, ...a,
});

describe('KurikulumService.listMapel (BUG-109)', () => {
  function tangkap() {
    let where: Baris = {};
    const mataPelajaran = { findMany: async (a: Baris) => { where = a.where; return []; }, count: async () => 0 };
    return { mataPelajaran, ambil: () => where };
  }

  it('filter tingkat tetap menampilkan mapel yang berlaku di semua tingkat (tingkat kosong)', async () => {
    const t = tangkap();
    await layanan('SD', { mataPelajaran: t.mataPelajaran }).svc.listMapel({ tingkat: '6' });
    expect(t.ambil().AND).toContainEqual({ OR: [{ tingkat: '6' }, { tingkat: null }] });
  });

  it('filter tingkat dan pencarian teks saling melengkapi, tidak saling menimpa', async () => {
    const t = tangkap();
    await layanan('SD', { mataPelajaran: t.mataPelajaran }).svc.listMapel({ tingkat: '6', q: 'mat' });
    expect(t.ambil().AND).toHaveLength(2);
    expect(t.ambil().AND).toContainEqual({ OR: [{ tingkat: '6' }, { tingkat: null }] });
  });

  it('tanpa filter tingkat tidak ada syarat tingkat', async () => {
    const t = tangkap();
    await layanan('SD', { mataPelajaran: t.mataPelajaran }).svc.listMapel({ kelompok_mapel: 'UMUM' });
    expect(JSON.stringify(t.ambil())).not.toContain('tingkat');
  });
});

describe('KurikulumService.buatMapel (BUG-107, BUG-108)', () => {
  const mapel = (tangkap: { data?: Baris }) => ({
    findFirst: async () => null,
    create: async (a: Baris) => { tangkap.data = a.data; return barisMapel(a.data); },
  });
  const dasar = { kode_mapel: 'X1', nama_mapel: 'Mapel X', kelompok_mapel: 'UMUM' as const, urutan_rapor: 1, is_muatan_lokal: false, is_active: true };

  it('tingkat di luar jenjang ditolak 422 (SD tidak punya tingkat 99 atau 7)', async () => {
    const { svc } = layanan('SD', { mataPelajaran: mapel({}) });
    await expect(svc.buatMapel({ ...dasar, tingkat: '99' }, aktor)).rejects.toBeInstanceOf(UnprocessableEntityException);
    await expect(svc.buatMapel({ ...dasar, tingkat: '7' }, aktor)).rejects.toThrow(/tidak berlaku untuk SD/);
  });

  it('fase diturunkan dari tingkat, walau klien mengirim fase yang bertentangan', async () => {
    const tangkap: { data?: Baris } = {};
    const { svc } = layanan('SD', { mataPelajaran: mapel(tangkap) });
    const r = await svc.buatMapel({ ...dasar, tingkat: '6', fase: 'A' }, aktor);
    expect(tangkap.data).toMatchObject({ tingkat: '6', fase: 'C' });
    expect(r.data).toMatchObject({ fase: 'C' });
  });

  it('tingkat kosong = berlaku semua tingkat, fase kosong (mengikuti kelas) walau klien mengirim fase', async () => {
    const tangkap: { data?: Baris } = {};
    const { svc } = layanan('SD', { mataPelajaran: mapel(tangkap) });
    await svc.buatMapel({ ...dasar, fase: 'A' }, aktor);
    expect(tangkap.data).toMatchObject({ fase: null });
    await svc.buatMapel({ ...dasar, tingkat: '', fase: 'A' }, aktor);
    expect(tangkap.data).toMatchObject({ tingkat: null, fase: null });
  });
});

describe('KurikulumService.ubahMapel (BUG-107, BUG-108)', () => {
  function mapelUbah(lama: Baris, tangkap: { data?: Baris }) {
    return {
      findUnique: async () => lama,
      update: async (a: Baris) => { tangkap.data = a.data; return barisMapel({ ...lama, ...a.data }); },
    };
  }

  it('menyimpan ulang tanpa menyentuh tingkat memperbaiki fase lama yang tidak cocok', async () => {
    const tangkap: { data?: Baris } = {};
    const { svc } = layanan('SD', { mataPelajaran: mapelUbah({ tingkat: '6', program_keahlian: null }, tangkap), pengampuMapel: { count: async () => 0 } });
    await svc.ubahMapel('m-1', { nama_mapel: 'Baru' }, aktor);
    expect(tangkap.data).toMatchObject({ fase: 'C' });
  });

  it('tingkat dikosongkan: tingkat null dan fase null; tingkat diganti: fase mengikuti tingkat baru', async () => {
    const tangkap: { data?: Baris } = {};
    const tabel = { mataPelajaran: mapelUbah({ tingkat: '6', program_keahlian: null }, tangkap), pengampuMapel: { count: async () => 0 } };
    const { svc } = layanan('SD', tabel);
    await svc.ubahMapel('m-1', { tingkat: null as never, fase: 'A' }, aktor);
    expect(tangkap.data).toMatchObject({ tingkat: null, fase: null });
    await svc.ubahMapel('m-1', { tingkat: '2' }, aktor);
    expect(tangkap.data).toMatchObject({ tingkat: '2', fase: 'A' });
  });

  it('tingkat di luar jenjang ditolak 422', async () => {
    const { svc } = layanan('SD', { mataPelajaran: mapelUbah({ tingkat: null, program_keahlian: null }, {}), pengampuMapel: { count: async () => 0 } });
    await expect(svc.ubahMapel('m-1', { tingkat: '10' }, aktor)).rejects.toBeInstanceOf(UnprocessableEntityException);
  });

  it('tingkat tidak bisa diganti bila sudah dipasang di rombel tingkat lain: 409', async () => {
    let where: Baris = {};
    const pengampuMapel = { count: async (a: Baris) => { where = a.where; return 3; } };
    const { svc } = layanan('SD', { mataPelajaran: mapelUbah({ tingkat: null, program_keahlian: null }, {}), pengampuMapel });
    await expect(svc.ubahMapel('m-1', { tingkat: '6' }, aktor)).rejects.toBeInstanceOf(ConflictException);
    expect(where).toMatchObject({ id_mata_pelajaran: 'm-1', is_active: true, rombel: { kelas: { OR: [{ tingkat: { not: '6' } }] } } });
  });

  it('mengubah kolom lain tidak memeriksa pengampu', async () => {
    const pengampuMapel = { count: async () => { throw new Error('tidak boleh dipanggil'); } };
    const tangkap: { data?: Baris } = {};
    const { svc } = layanan('SD', { mataPelajaran: mapelUbah({ tingkat: null, program_keahlian: null }, tangkap), pengampuMapel });
    await expect(svc.ubahMapel('m-1', { nama_mapel: 'Baru' }, aktor)).resolves.toBeDefined();
  });
});

describe('KurikulumService.buatPengampu (BUG-080, BUG-107)', () => {
  const dto = { id_guru: 'g-1', id_mata_pelajaran: 'm-1', id_rombel: 'r-1', id_semester: 's-1' };

  /** Tabel dasar yang lolos semua pemeriksaan; tiap tes menimpa bagian yang diuji. */
  function tabel(a: { mapel?: Baris; kelas?: Baris; pengampu?: Baris } = {}) {
    const dibuat: Baris[] = [];
    return {
      dibuat,
      t: {
        guru: { findFirst: async () => ({ is_active: true }) },
        mataPelajaran: { findUnique: async () => ({ is_active: true, tingkat: null, program_keahlian: null, ...a.mapel }) },
        rombel: { findUnique: async () => ({ id_semester: 's-1', kelas: { tingkat: '1', program_keahlian: null, ...a.kelas } }) },
        pengampuMapel: {
          findFirst: async () => null,
          create: async (x: Baris) => {
            dibuat.push(x.data);
            return { id: 'p-1', ...x.data, is_active: true, created_at: tgl, guru: { nama_lengkap: 'Bu Guru' }, mata_pelajaran: { kode_mapel: 'MTK', nama_mapel: 'Matematika' }, rombel: { nama_rombel: '1-A' } };
          },
          ...a.pengampu,
        },
      },
    };
  }

  it('mapel tingkat 6 tidak boleh dipasang ke rombel kelas 1: 422', async () => {
    const { svc } = layanan('SD', tabel({ mapel: { tingkat: '6' } }).t);
    await expect(svc.buatPengampu(dto, aktor)).rejects.toBeInstanceOf(UnprocessableEntityException);
    await expect(svc.buatPengampu(dto, aktor)).rejects.toThrow(/tingkat 6.*tingkat 1/);
  });

  it('mapel tingkat sama dengan kelas rombel diterima, dan mapel semua tingkat (kosong) diterima di tingkat mana pun', async () => {
    const sama = tabel({ mapel: { tingkat: '1' } });
    await expect(layanan('SD', sama.t).svc.buatPengampu(dto, aktor)).resolves.toBeDefined();
    const semua = tabel({ mapel: { tingkat: null } });
    await expect(layanan('SD', semua.t).svc.buatPengampu(dto, aktor)).resolves.toBeDefined();
    expect(semua.dibuat).toHaveLength(1);
  });

  it('mapel peminatan TKR tidak boleh dipasang ke rombel peminatan TSM: 422; mapel umum boleh', async () => {
    const { svc } = layanan('SMKTR', tabel({ mapel: { program_keahlian: 'TKR' }, kelas: { tingkat: '10', program_keahlian: 'TSM' } }).t);
    await expect(svc.buatPengampu(dto, aktor)).rejects.toThrow(/peminatan TKR.*peminatan TSM/);
    const umum = tabel({ mapel: { program_keahlian: null }, kelas: { tingkat: '10', program_keahlian: 'TSM' } });
    await expect(layanan('SMKTR', umum.t).svc.buatPengampu(dto, aktor)).resolves.toBeDefined();
  });

  it('guru lain sudah mengampu mapel, rombel, dan semester yang sama: 409 menyebut nama guru (nilai rapor tidak boleh dikosongkan)', async () => {
    const t = tabel({
      pengampu: {
        findFirst: async (a: Baris) => (a.where.id_guru ? null : { guru: { nama_lengkap: 'Pak Lama' } }),
      },
    });
    const { svc } = layanan('SD', t.t);
    await expect(svc.buatPengampu(dto, aktor)).rejects.toBeInstanceOf(ConflictException);
    await expect(svc.buatPengampu(dto, aktor)).rejects.toThrow(/Pak Lama/);
    expect(t.dibuat).toHaveLength(0);
  });

  it('pemeriksaan pengampu lain hanya melihat yang aktif, pada mapel, rombel, dan semester yang sama', async () => {
    const dicari: Baris[] = [];
    const t = tabel({ pengampu: { findFirst: async (a: Baris) => { dicari.push(a.where); return null; } } });
    await layanan('SD', t.t).svc.buatPengampu(dto, aktor);
    expect(dicari).toContainEqual({ id_mata_pelajaran: 'm-1', id_rombel: 'r-1', id_semester: 's-1', is_active: true });
  });

  it('guru yang sama dua kali: 409 dengan pesan khusus', async () => {
    const t = tabel({ pengampu: { findFirst: async () => ({ id: 'p-0' }) } });
    await expect(layanan('SD', t.t).svc.buatPengampu(dto, aktor)).rejects.toThrow('Guru sudah mengampu mapel ini di rombel tersebut');
  });

  it('rombel dikunci (FOR UPDATE) sebelum pemeriksaan, supaya dua admin serentak tidak sama-sama lolos', async () => {
    const t = tabel();
    const { svc, kunci } = layanan('SD', t.t);
    await svc.buatPengampu(dto, aktor);
    expect(kunci.n).toBe(1);
  });

  it('rombel bukan milik semester itu tetap 422', async () => {
    const t = tabel();
    t.t.rombel.findUnique = async () => ({ id_semester: 's-lain', kelas: { tingkat: '1', program_keahlian: null } });
    await expect(layanan('SD', t.t).svc.buatPengampu(dto, aktor)).rejects.toThrow('Rombel bukan milik semester itu');
  });
});

describe('KurikulumService.gantiGuruPengampu (BUG-079)', () => {
  const baris = { id: 'p-1', id_guru: 'g-baru', id_mata_pelajaran: 'm-1', id_rombel: 'r-1', id_semester: 's-1', is_active: true, created_at: tgl,
    guru: { nama_lengkap: 'Bu Baru' }, mata_pelajaran: { kode_mapel: 'MTK', nama_mapel: 'Matematika' }, rombel: { nama_rombel: '1-A' } };

  function siap(o: { lama?: { id_guru: string } | null; guru?: { is_active: boolean } | null } = {}) {
    const diubah: Baris[] = [];
    const tx = {
      $executeRaw: async () => 0,
      $queryRaw: async () => (o.lama === null ? [] : [o.lama ?? { id_guru: 'g-lama' }]),
      guru: { findFirst: async () => (o.guru === undefined ? { is_active: true } : o.guru) },
      pengampuMapel: {
        update: async (a: Baris) => { diubah.push(a); return {}; },
        findUniqueOrThrow: async () => baris,
      },
    };
    const t = { jenjang: 'SD' as Jenjang, db: tx, transaksi: async (_a: unknown, fn: (x: Baris) => Promise<unknown>) => fn(tx) };
    return { svc: new KurikulumService(t as never), diubah };
  }

  it('mengganti id_guru lewat update dan mengembalikan baris dengan nama guru baru', async () => {
    const { svc, diubah } = siap();
    const r = await svc.gantiGuruPengampu('p-1', { id_guru: 'g-baru' }, aktor);
    expect(diubah[0]).toEqual({ where: { id: 'p-1' }, data: { id_guru: 'g-baru' } });
    expect(r.data).toMatchObject({ id: 'p-1', id_guru: 'g-baru', nama_guru: 'Bu Baru' });
    expect(r.message).toBe('Guru pengampu diganti');
  });

  it('guru yang sama = 409; pengampu tidak ada = 404; guru tidak ada = 422; guru nonaktif = 409', async () => {
    await expect(siap({ lama: { id_guru: 'g-baru' } }).svc.gantiGuruPengampu('p-1', { id_guru: 'g-baru' }, aktor)).rejects.toBeInstanceOf(ConflictException);
    await expect(siap({ lama: null }).svc.gantiGuruPengampu('p-x', { id_guru: 'g-baru' }, aktor)).rejects.toBeInstanceOf(NotFoundException);
    await expect(siap({ guru: null }).svc.gantiGuruPengampu('p-1', { id_guru: 'g-baru' }, aktor)).rejects.toBeInstanceOf(UnprocessableEntityException);
    await expect(siap({ guru: { is_active: false } }).svc.gantiGuruPengampu('p-1', { id_guru: 'g-baru' }, aktor)).rejects.toBeInstanceOf(ConflictException);
  });

  it('BUG-114: pengampu di semester lampau tidak boleh ditambah atau dihapus (423)', async () => {
    const semLampau = {
      findFirst: async () => ({ id: 's-2', tgl_mulai: new Date('2027-01-04') }),
      findUnique: async () => ({ tgl_mulai: new Date('2026-07-13') }),
    };
    const { svc } = layanan('SD', {
      semester: semLampau,
      pengampuMapel: { findUnique: async () => ({ id: 'p-1', id_semester: 's-1' }), delete: async () => ({}) },
    });
    await expect(svc.hapusPengampu('p-1', aktor)).rejects.toMatchObject({ status: 423 });
  });
});
