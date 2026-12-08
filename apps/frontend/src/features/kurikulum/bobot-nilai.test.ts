import { describe, expect, it } from 'vitest';
import {
  adalahSemesterLampau, faseUntukJenjang, persenKomponenK13, simulasiNilaiMerdeka, SINGKATAN_K13, validasiBobotK13,
} from './bobot-nilai';

describe('bobot-nilai (UX-01 & AUD-12)', () => {
  it('SINGKATAN_K13 membedakan Praktik, Produk, Proyek, dan Portofolio tanpa duplikat PRO', () => {
    const nilai = Object.values(SINGKATAN_K13);
    expect(new Set(nilai).size).toBe(nilai.length);
    expect(SINGKATAN_K13.PRAKTIK).toBe('Prk');
    expect(SINGKATAN_K13.PRODUK).toBe('Prd');
    expect(SINGKATAN_K13.PROYEK).toBe('Pry');
    expect(SINGKATAN_K13.PORTOFOLIO).toBe('Prt');
  });

  it('faseUntukJenjang menyaring fase sesuai jenjang', () => {
    expect(faseUntukJenjang('SD')).toEqual(['A', 'B', 'C']);
    expect(faseUntukJenjang('SMP')).toEqual(['D']);
    expect(faseUntukJenjang('MTS')).toEqual(['D']);
    expect(faseUntukJenjang('SMA')).toEqual(['E', 'F']);
    expect(faseUntukJenjang('SMKTR')).toEqual(['E', 'F']);
    expect(faseUntukJenjang('SMKBM')).toEqual(['E', 'F']);
  });

  it('validasiBobotK13 menolak jumlah bobot Pengetahuan atau Keterampilan 0 (AUD-12)', () => {
    expect(validasiBobotK13({ HARIAN: 2, PTS: 1, PAS: 1, PRAKTIK: 1, PRODUK: 0, PROYEK: 0, PORTOFOLIO: 0 })).toMatchObject({
      validP: true, validK: true, totalP: 4, totalK: 1,
    });
    expect(validasiBobotK13({ HARIAN: 0, PTS: 0, PAS: 0, PRAKTIK: 1, PRODUK: 1, PROYEK: 1, PORTOFOLIO: 1 }).validP).toBe(false);
    expect(validasiBobotK13({ HARIAN: 2, PTS: 1, PAS: 1, PRAKTIK: 0, PRODUK: 0, PROYEK: 0, PORTOFOLIO: 0 }).validK).toBe(false);
  });

  it('persenKomponenK13 menghitung proporsi persentase komponen', () => {
    expect(persenKomponenK13({ HARIAN: 2, PTS: 1, PAS: 1 }, ['HARIAN', 'PTS', 'PAS'])).toEqual({ HARIAN: 50, PTS: 25, PAS: 25 });
  });

  it('simulasiNilaiMerdeka cocok untuk RATA_LM_SAS dan BOBOT_LM_SAS', () => {
    // SLM: [80, 90], SAS: 70 -> RATA_LM_SAS = (80+90+70)/3 = 80
    expect(simulasiNilaiMerdeka('RATA_LM_SAS', [80, 90], 70, 60, 40)).toBe(80);
    // BOBOT_LM_SAS 60/40: rata SLM = 85 -> 85*0.6 + 70*0.4 = 51 + 28 = 79
    expect(simulasiNilaiMerdeka('BOBOT_LM_SAS', [80, 90], 70, 60, 40)).toBe(79);
  });

  it('adalahSemesterLampau mendeteksi semester lebih awal dari aktif', () => {
    const aktif = { id: 's2', tgl_mulai: '2026-07-14' };
    expect(adalahSemesterLampau({ id: 's1', tgl_mulai: '2026-01-05' }, aktif)).toBe(true);
    expect(adalahSemesterLampau(aktif, aktif)).toBe(false);
    expect(adalahSemesterLampau({ id: 's3', tgl_mulai: '2027-01-05' }, aktif)).toBe(false);
  });
});
