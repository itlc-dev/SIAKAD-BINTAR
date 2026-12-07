import 'reflect-metadata';
import type { Jenjang } from '@siakad/shared-types';
import { ROLES } from '../../common/guards/access';
import { OrangTuaService } from './orang-tua.service';
import { OrangTuaController } from './siswa.controller';

const userOrtu = (sub = 'u-ortu') => ({
  sub,
  jenjang: ['SMP'] as Jenjang[],
  roles: [{ role: 'ORANG_TUA' as const, jenjang: 'SMP' as Jenjang }],
});

describe('OrangTuaService.anakSaya (ROLE-02)', () => {
  it('mengurutkan anak AKTIF dulu lalu abjad, menduplikasi id_siswa (utamakan wali utama), dan fallback penempatan LULUS', async () => {
    let whereTangkap: unknown;
    const db = {
      siswaOrtu: {
        findMany: async (args: { where: unknown }) => {
          whereTangkap = args.where;
          return [
            {
              hubungan: 'WALI',
              is_wali_utama: false,
              siswa: {
                id: 's-budi',
                nis: '2026002',
                nisn: '002',
                nama_lengkap: 'Budi Pratama',
                status_siswa: 'AKTIF',
                penempatan_siswa: [
                  { status: 'AKTIF', rombel: { nama_rombel: '7-B', semester: { is_active: true }, kelas: { tingkat: '7' } } },
                ],
              },
            },
            {
              hubungan: 'AYAH',
              is_wali_utama: true,
              siswa: {
                id: 's-budi',
                nis: '2026002',
                nisn: '002',
                nama_lengkap: 'Budi Pratama',
                status_siswa: 'AKTIF',
                penempatan_siswa: [
                  { status: 'AKTIF', rombel: { nama_rombel: '7-B', semester: { is_active: true }, kelas: { tingkat: '7' } } },
                ],
              },
            },
            {
              hubungan: 'AYAH',
              is_wali_utama: true,
              siswa: {
                id: 's-andi',
                nis: '2026001',
                nisn: '001',
                nama_lengkap: 'Andi Wijaya',
                status_siswa: 'AKTIF',
                penempatan_siswa: [
                  { status: 'AKTIF', rombel: { nama_rombel: '8-A', semester: { is_active: true }, kelas: { tingkat: '8' } } },
                ],
              },
            },
            {
              hubungan: 'AYAH',
              is_wali_utama: true,
              siswa: {
                id: 's-alumni',
                nis: '2023009',
                nisn: null,
                nama_lengkap: 'Candra Alumni',
                status_siswa: 'LULUS',
                penempatan_siswa: [
                  { status: 'SELESAI', rombel: { nama_rombel: '9-A', semester: { is_active: false }, kelas: { tingkat: '9' } } },
                ],
              },
            },
          ];
        },
      },
    };

    const svc = new OrangTuaService({ db } as never);
    const res = await svc.anakSaya(userOrtu());

    expect(whereTangkap).toEqual({
      orang_tua: { id_user: 'u-ortu' },
      siswa: { deleted_at: null },
    });
    expect(res.data).toEqual([
      {
        id_siswa: 's-andi',
        nis: '2026001',
        nisn: '001',
        nama_lengkap: 'Andi Wijaya',
        status_siswa: 'AKTIF',
        nama_rombel: '8-A',
        tingkat: 8,
        hubungan: 'AYAH',
        is_wali_utama: true,
      },
      {
        id_siswa: 's-budi',
        nis: '2026002',
        nisn: '002',
        nama_lengkap: 'Budi Pratama',
        status_siswa: 'AKTIF',
        nama_rombel: '7-B',
        tingkat: 7,
        hubungan: 'AYAH',
        is_wali_utama: true,
      },
      {
        id_siswa: 's-alumni',
        nis: '2023009',
        nisn: null,
        nama_lengkap: 'Candra Alumni',
        status_siswa: 'LULUS',
        nama_rombel: '9-A',
        tingkat: 9,
        hubungan: 'AYAH',
        is_wali_utama: true,
      },
    ]);
  });

  it('controller GET /orang-tua/anak mengizinkan ORANG_TUA', () => {
    const roles: string[] = Reflect.getMetadata(ROLES, OrangTuaController.prototype.anakSaya) ?? [];
    expect(roles).toContain('ORANG_TUA');
  });
});
