import 'reflect-metadata';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { CreateKelasDto } from './kelas.dto';

/** `program_keahlian` = peminatan (kompetensi keahlian) di dalam unit SMK, bukan lagi TR/BM (bidangnya ditentukan unit). */
const galatProgram = async (program: unknown) => {
  const dto = plainToInstance(CreateKelasDto, { nama_kelas: 'XI TKR 1', tingkat: '11', program_keahlian: program });
  return (await validate(dto)).filter((e) => e.property === 'program_keahlian');
};

describe('CreateKelasDto.program_keahlian (peminatan)', () => {
  it.each(['TKR', 'TSM', 'TRO', 'AKL', 'PM', 'DKV2'])('menerima kode %s', async (kode) => {
    expect(await galatProgram(kode)).toEqual([]);
  });

  it('spasi di tepi dibuang sebelum diperiksa', async () => {
    expect(await galatProgram('  TKR  ')).toEqual([]);
  });

  it.each(['tkr', 'T', 'TK R', 'TKR-1', 'A'.repeat(21)])('menolak %j', async (kode) => {
    expect(await galatProgram(kode)).toHaveLength(1);
  });

  it('boleh tidak diisi (kewajibannya di service, bergantung jenjang)', async () => {
    expect(await galatProgram(undefined)).toEqual([]);
  });
});
