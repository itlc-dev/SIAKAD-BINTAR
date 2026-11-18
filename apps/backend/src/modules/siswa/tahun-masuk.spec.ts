import 'reflect-metadata';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { UpdateSiswaDto } from './siswa.dto';

const galatTahun = async (tahun: unknown) => {
  const errs = await validate(plainToInstance(UpdateSiswaDto, { tahun_masuk: tahun }));
  return errs.some((e) => e.property === 'tahun_masuk');
};

describe('tahun_masuk wajar (BUG-030)', () => {
  it('menerima tahun sekarang, menolak tahun depan', async () => {
    const y = new Date().getFullYear();
    expect(await galatTahun(String(y))).toBe(false);
    expect(await galatTahun(String(y + 1))).toBe(true);
  });

  it('menolak 2099, 1900, dan format bukan 4 digit', async () => {
    expect(await galatTahun('2099')).toBe(true);
    expect(await galatTahun('1900')).toBe(true);
    expect(await galatTahun('26')).toBe(true);
    expect(await galatTahun(2026)).toBe(true);
  });
});
