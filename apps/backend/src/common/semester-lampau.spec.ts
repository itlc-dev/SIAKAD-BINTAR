import { HttpException } from '@nestjs/common';
import { pastikanSemesterBelumLampau } from './semester-lampau';

describe('pastikanSemesterBelumLampau (BUG-114)', () => {
  const aktif = { id: 'sem-2', tgl_mulai: new Date('2027-01-04') };
  const txDengan = (targetMulai: Date) => ({
    semester: {
      findFirst: async () => aktif,
      findUnique: async () => ({ tgl_mulai: targetMulai }),
    },
  });

  it('semester lebih awal dari semester aktif ditolak 423', async () => {
    await expect(pastikanSemesterBelumLampau(txDengan(new Date('2026-07-13')), 'sem-1')).rejects.toMatchObject({
      status: 423,
      message: expect.stringMatching(/terkunci baca saja/i),
    });
    await expect(pastikanSemesterBelumLampau(txDengan(new Date('2026-07-13')), 'sem-1')).rejects.toBeInstanceOf(HttpException);
  });

  it('semester aktif sendiri dan semester mendatang diperbolehkan', async () => {
    await expect(pastikanSemesterBelumLampau(txDengan(new Date('2027-01-04')), 'sem-2')).resolves.toBeUndefined();
    await expect(pastikanSemesterBelumLampau(txDengan(new Date('2027-07-12')), 'sem-3')).resolves.toBeUndefined();
  });

  it('bila belum ada semester aktif, tidak memblokir', async () => {
    const tx = { semester: { findFirst: async () => null, findUnique: async () => ({ tgl_mulai: new Date('2026-07-13') }) } };
    await expect(pastikanSemesterBelumLampau(tx, 'sem-1')).resolves.toBeUndefined();
  });
});
