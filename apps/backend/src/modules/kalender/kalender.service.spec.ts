import 'reflect-metadata';
import { BadRequestException, ForbiddenException, NotFoundException, UnprocessableEntityException } from '@nestjs/common';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import type { AuthUser } from '../../common/guards/access';
import { UpdateAgendaKalenderDto } from './kalender.dto';
import { KalenderService } from './kalender.service';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Baris = Record<string, any>;

const tgl = (s: string) => new Date(`${s}T00:00:00.000Z`);
const ts = new Date('2026-11-28T09:00:00.000Z');
const aktor = { id: 'u-1', roles: ['SUPER_ADMIN'] };
const saUser: AuthUser = { sub: 'u-sa', jenjang: ['SD', 'SMP'], roles: [{ role: 'SUPER_ADMIN', jenjang: null }] };
const yayasanUser: AuthUser = { sub: 'u-yay', jenjang: [], roles: [{ role: 'YAYASAN', jenjang: null }] };
const ajSdUser: AuthUser = { sub: 'u-aj', jenjang: ['SD'], roles: [{ role: 'ADMIN_JENJANG', jenjang: 'SD' }] };
const guruSdUser: AuthUser = { sub: 'u-gm', jenjang: ['SD'], roles: [{ role: 'GURU', jenjang: 'SD' }] };

const contohRow = (ov: Baris = {}) => ({
  id: 'ag-1',
  judul: 'Libur Semester Ganjil',
  deskripsi: 'Libur akhir semester',
  jenis: 'LIBUR',
  tgl_mulai: tgl('2026-12-21'),
  tgl_selesai: tgl('2026-12-31'),
  kode_jenjang: null,
  tahun_ajaran: '2026/2027',
  warna: '#ef4444',
  dibuat_oleh: 'u-sa',
  pembuat: { nama_lengkap: 'Super Admin' },
  created_at: ts,
  updated_at: ts,
  ...ov,
});

function buatSvc(db: {
  findMany?: (a: Baris) => Promise<Baris[]>;
  count?: (a: Baris) => Promise<number>;
  findUnique?: (a: Baris) => Promise<Baris | null>;
  create?: (a: Baris) => Promise<Baris>;
  update?: (a: Baris) => Promise<Baris>;
  delete?: (a: Baris) => Promise<Baris>;
}) {
  const agendaKalender = {
    findMany: db.findMany ?? (async () => []),
    count: db.count ?? (async () => 0),
    findUnique: db.findUnique ?? (async () => null),
    create: db.create ?? (async (a: Baris) => contohRow(a.data)),
    update: db.update ?? (async (a: Baris) => contohRow(a.data)),
    delete: db.delete ?? (async () => contohRow()),
  };
  const tenant = {
    yayasan: { agendaKalender },
    transaksiYayasan: async (_a: unknown, fn: (tx: Baris) => Promise<unknown>) => fn({ agendaKalender }),
  };
  return new KalenderService(tenant as never);
}

describe('KalenderService (F3-12)', () => {
  it('list non-SUPER_ADMIN memfilter ke agenda yayasan + jenjang milik user dan memakai irisan bulan', async () => {
    let whereDipakai: Baris = {};
    const svc = buatSvc({
      findMany: async (a) => {
        whereDipakai = a.where;
        return [contohRow()];
      },
      count: async () => 1,
    });
    const r = await svc.list({ bulan: '2026-12', q: 'Libur' }, guruSdUser);
    expect(r.data).toHaveLength(1);
    expect(r.data[0].tgl_mulai).toBe('2026-12-21');
    expect(r.data[0].nama_pembuat).toBe('Super Admin');
    expect(JSON.stringify(whereDipakai)).toContain('2026-12-31T00:00:00.000Z');
    expect(JSON.stringify(whereDipakai)).toContain('2026-12-01T00:00:00.000Z');
    expect(JSON.stringify(whereDipakai)).toContain('"in":["SD"]');
  });

  it('list dengan filter jenjang yang bukan hak user ditolak 403', async () => {
    const svc = buatSvc({});
    await expect(svc.list({ jenjang: 'SMP' }, guruSdUser)).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('detail mengembalikan 404 bila tidak ditemukan dan 403 untuk agenda unit lain', async () => {
    const svcKosong = buatSvc({ findUnique: async () => null });
    await expect(svcKosong.detail('ag-404', saUser)).rejects.toBeInstanceOf(NotFoundException);

    const svcSmp = buatSvc({ findUnique: async () => contohRow({ kode_jenjang: 'SMP' }) });
    await expect(svcSmp.detail('ag-1', guruSdUser)).rejects.toBeInstanceOf(ForbiddenException);
    const rYayasan = await buatSvc({ findUnique: async () => contohRow({ kode_jenjang: null }) }).detail('ag-1', guruSdUser);
    expect(rYayasan.data.id).toBe('ag-1');
  });

  it('buat memvalidasi tanggal kalender nyata, urutan tgl_selesai >= tgl_mulai, dan scope yayasan/unit', async () => {
    const svc = buatSvc({});
    await expect(
      svc.buat({ judul: 'Tes', tgl_mulai: '2026-02-30', tgl_selesai: '2026-03-01' }, saUser, aktor),
    ).rejects.toBeInstanceOf(UnprocessableEntityException);
    await expect(
      svc.buat({ judul: 'Tes', tgl_mulai: '2026-12-10', tgl_selesai: '2026-12-09' }, saUser, aktor),
    ).rejects.toBeInstanceOf(UnprocessableEntityException);
    await expect(
      svc.buat({ judul: 'Agenda Yayasan oleh AJ', tgl_mulai: '2026-12-10', tgl_selesai: '2026-12-11' }, ajSdUser, aktor),
    ).rejects.toBeInstanceOf(ForbiddenException);
    await expect(
      svc.buat({ judul: 'Agenda SMP oleh AJ SD', tgl_mulai: '2026-12-10', tgl_selesai: '2026-12-11', kode_jenjang: 'SMP' }, ajSdUser, aktor),
    ).rejects.toBeInstanceOf(ForbiddenException);

    const okSd = await svc.buat(
      { judul: 'Ujian Akhir SD', jenis: 'UJIAN', tgl_mulai: '2026-12-07', tgl_selesai: '2026-12-12', kode_jenjang: 'SD', tahun_ajaran: '2026/2027' },
      ajSdUser,
      aktor,
    );
    expect(okSd.data.kode_jenjang).toBe('SD');
  });

  it('ubah menolak body kosong (400), tanggal mundur setelah digabung (422), dan akses lintas unit (403)', async () => {
    const svc = buatSvc({
      findUnique: async () => contohRow({ kode_jenjang: 'SD', tgl_mulai: tgl('2026-12-10'), tgl_selesai: tgl('2026-12-15') }),
    });
    await expect(svc.ubah('ag-1', {}, ajSdUser, aktor)).rejects.toBeInstanceOf(BadRequestException);
    await expect(svc.ubah('ag-1', { tgl_mulai: '2026-12-20' }, ajSdUser, aktor)).rejects.toBeInstanceOf(UnprocessableEntityException);
    await expect(svc.ubah('ag-1', { kode_jenjang: null }, ajSdUser, aktor)).rejects.toBeInstanceOf(ForbiddenException);
    await expect(svc.ubah('ag-1', { kode_jenjang: 'SMP' }, ajSdUser, aktor)).rejects.toBeInstanceOf(ForbiddenException);

    const updated = await svc.ubah('ag-1', { deskripsi: null, judul: 'Diperbarui' }, ajSdUser, aktor);
    expect(updated.data.judul).toBe('Diperbarui');
  });

  it('hapus memverifikasi kepemilikan jenjang sebelum menghapus', async () => {
    const svc = buatSvc({ findUnique: async () => ({ id: 'ag-1', kode_jenjang: 'SMP' }) });
    await expect(svc.hapus('ag-1', ajSdUser, aktor)).rejects.toBeInstanceOf(ForbiddenException);

    let terhapus = false;
    const svcOk = buatSvc({
      findUnique: async () => ({ id: 'ag-1', kode_jenjang: 'SD' }),
      delete: async () => { terhapus = true; return contohRow({ kode_jenjang: 'SD' }); },
    });
    const res = await svcOk.hapus('ag-1', ajSdUser, aktor);
    expect(terhapus).toBe(true);
    expect(res.data.id).toBe('ag-1');
  });

  it('UpdateAgendaKalenderDto menolak null pada kolom wajib dan mengizinkan null pada kolom opsional (BUG-037)', async () => {
    const gagal = await validate(plainToInstance(UpdateAgendaKalenderDto, { judul: null, jenis: null, tgl_mulai: null, tgl_selesai: null }));
    expect(gagal.map((e) => e.property)).toEqual(expect.arrayContaining(['judul', 'jenis', 'tgl_mulai', 'tgl_selesai']));

    const bolehNull = await validate(plainToInstance(UpdateAgendaKalenderDto, { deskripsi: null, kode_jenjang: null, tahun_ajaran: null, warna: null }));
    expect(bolehNull).toEqual([]);
  });

  it('YAYASAN dapat membaca agenda semua jenjang dan mengelola agenda tingkat yayasan, tetapi ditolak 403 untuk agenda unit', async () => {
    const svcSmp = buatSvc({ findUnique: async () => contohRow({ kode_jenjang: 'SMP' }) });
    const det = await svcSmp.detail('ag-1', yayasanUser);
    expect(det.data.kode_jenjang).toBe('SMP');

    const okYayasan = await buatSvc({}).buat(
      { judul: 'Rapat Yayasan', tgl_mulai: '2026-12-10', tgl_selesai: '2026-12-10' },
      yayasanUser,
      { id: 'u-yay', roles: ['YAYASAN'] },
    );
    expect(okYayasan.data.kode_jenjang).toBeNull();

    await expect(
      buatSvc({}).buat({ judul: 'Agenda SD', tgl_mulai: '2026-12-10', tgl_selesai: '2026-12-10', kode_jenjang: 'SD' }, yayasanUser, {
        id: 'u-yay',
        roles: ['YAYASAN'],
      }),
    ).rejects.toBeInstanceOf(ForbiddenException);
    await expect(svcSmp.hapus('ag-1', yayasanUser, { id: 'u-yay', roles: ['YAYASAN'] })).rejects.toBeInstanceOf(ForbiddenException);
  });
});
