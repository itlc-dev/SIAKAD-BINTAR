import { pasangAlasanOverridePeriode } from './periode-override';

describe('pasangAlasanOverridePeriode (BUG-117 / K-13)', () => {
  it('tidak memanggil $executeRaw bila alasan kosong atau hanya spasi', async () => {
    const dipanggil: unknown[] = [];
    const tx = { $executeRaw: async (...a: unknown[]) => { dipanggil.push(a); return 1; } };
    await pasangAlasanOverridePeriode(tx, undefined);
    await pasangAlasanOverridePeriode(tx, null);
    await pasangAlasanOverridePeriode(tx, '   ');
    expect(dipanggil).toHaveLength(0);
  });

  it('memasang app.alasan_override_periode yang sudah di-trim pada transaksi', async () => {
    const panggilan: { sql: string; args: unknown[] }[] = [];
    const tx = {
      $executeRaw: async (s: TemplateStringsArray, ...args: unknown[]) => {
        panggilan.push({ sql: s.join('?'), args });
        return 1;
      },
    };
    await pasangAlasanOverridePeriode(tx, '  Koreksi nilai atas izin Wakasek  ');
    expect(panggilan).toHaveLength(1);
    expect(panggilan[0]!.sql).toContain("set_config('app.alasan_override_periode'");
    expect(panggilan[0]!.args).toEqual(['Koreksi nilai atas izin Wakasek']);
  });
});
