import type { KolomK13, SelNilai } from '@siakad/shared-types';
import { describe, expect, it } from 'vitest';
import {
  adaGalat, bacaNilai, buangDraf, hitungPratinjauK13, keItem, kelengkapan, kelengkapanLive, kelompokLm, kelompokRombel, kelompokTp, kunciSel,
  pecahKunci, ringkasHitung, selBerubah, selKonflik, tambahBanyakKolomK13, tambahKolomK13, tampilNilai, tebakTingkatDariNamaRombel, tempelBlok2D,
  tempelKolom, ubahSel, type PetaDraf,
} from './nilai';

const SERVER = new Map<string, SelNilai>([
  [kunciSel('s1', 'SLM:tp-1'), { nilai: 80, versi: 3 }],
  [kunciSel('s2', 'SLM:tp-1'), { nilai: null, versi: null }],
]);
const server = (k: string) => SERVER.get(k);

describe('bacaNilai', () => {
  it('menerima koma dan titik desimal, maksimal dua desimal, 0-100; kosong = hapus', () => {
    expect(bacaNilai('87,5')).toEqual({ nilai: 87.5, galat: null });
    expect(bacaNilai(' 87.25 ')).toEqual({ nilai: 87.25, galat: null });
    expect(bacaNilai('100')).toEqual({ nilai: 100, galat: null });
    expect(bacaNilai('0')).toEqual({ nilai: 0, galat: null });
    expect(bacaNilai('')).toEqual({ nilai: null, galat: null });
  });

  it('menolak 101, angka negatif, tiga desimal, dan teks', () => {
    expect(bacaNilai('101').galat).toMatch(/0-100/);
    expect(bacaNilai('-1').galat).not.toBeNull();
    expect(bacaNilai('80,555').galat).not.toBeNull();
    expect(bacaNilai('abc').galat).not.toBeNull();
  });

  it('tampilNilai memakai koma', () => {
    expect(tampilNilai(87.5)).toBe('87,5');
    expect(tampilNilai(null)).toBe('');
  });
});

describe('draf dan item simpan', () => {
  it('versi dasar diambil dari server saat sel pertama kali diubah dan tidak bergeser', () => {
    let d: PetaDraf = {};
    d = ubahSel(d, kunciSel('s1', 'SLM:tp-1'), '9', server('s1|SLM:tp-1'));
    d = ubahSel(d, kunciSel('s1', 'SLM:tp-1'), '90', { nilai: 85, versi: 7 });
    expect(d['s1|SLM:tp-1']).toEqual({ teks: '90', versi: 3 });
  });

  it('hanya sel yang benar-benar berbeda dari server yang dikirim; kosong = hapus (nilai null)', () => {
    const d: PetaDraf = {
      's1|SLM:tp-1': { teks: '80', versi: 3 }, // sama dengan server: tidak dikirim
      's2|SLM:tp-1': { teks: '70', versi: null },
      's3|SAS': { teks: '', versi: 1 },
    };
    const getter = (k: string) => (k === 's3|SAS' ? { nilai: 90, versi: 1 } : server(k));
    const berubah = selBerubah(d, getter);
    expect(berubah.sort()).toEqual(['s2|SLM:tp-1', 's3|SAS']);
    expect(keItem(d, berubah)).toEqual([
      { id_siswa: 's2', kolom: 'SLM:tp-1', nilai: 70, versi: null },
      { id_siswa: 's3', kolom: 'SAS', nilai: null, versi: 1 },
    ]);
  });

  it('sel tidak sah ikut terhitung berubah dan menonaktifkan simpan', () => {
    const d: PetaDraf = { 's1|SLM:tp-1': { teks: '101', versi: 3 } };
    expect(selBerubah(d, server)).toEqual(['s1|SLM:tp-1']);
    expect(adaGalat(d)).toBe(true);
    expect(keItem(d, ['s1|SLM:tp-1'])).toEqual([]);
  });

  it('pecahKunci memisahkan pada | pertama (kunci kolom boleh memuat titik dua)', () => {
    expect(pecahKunci('s1|SLM:tp-1')).toEqual({ id_siswa: 's1', kolom: 'SLM:tp-1' });
  });
});

describe('tempelKolom', () => {
  it('mengisi ke bawah mulai sel aktif, melewati baris terkunci, membuang sisa', () => {
    const urutan = ['s1', 's2', 's3', 's4'];
    const d = tempelKolom({}, '90\r\n85,5\n70\n60\n50\n', urutan, 1, 'SAS', () => undefined, (id) => id === 's3');
    expect(d).toEqual({
      's2|SAS': { teks: '90', versi: null },
      's4|SAS': { teks: '85,5', versi: null },
    });
  });

  it('hanya kolom pertama dari tempelan bertab yang dipakai', () => {
    expect(tempelKolom({}, '90\tx\n80\ty', ['s1', 's2'], 0, 'SAS', () => undefined, () => false)['s2|SAS']?.teks).toBe('80');
  });

  it('tempelBlok2D mengisi lintas baris dan kolom serta melewati baris/kolom terkunci (UX-WF-A8)', () => {
    const d = tempelBlok2D(
      {},
      '80\t90\n75\t85\n',
      ['s1', 's2', 's3'],
      ['SLM:1', 'SLM:2', 'SAS'],
      0,
      0,
      () => undefined,
      (id) => id === 's2',
      (kol) => kol === 'SLM:2',
    );
    expect(d).toEqual({
      's1|SLM:1': { teks: '80', versi: null },
      's1|SAS': { teks: '90', versi: null },
      's3|SLM:1': { teks: '75', versi: null },
      's3|SAS': { teks: '85', versi: null },
    });
  });

  it('kelengkapanLive memperbarui status kelengkapan langsung dari draf yang valid (UX-WF-A5)', () => {
    const srv = { 'SLM:a': { nilai: 80, versi: 1 }, SAS: { nilai: null, versi: null } };
    expect(kelengkapanLive('s1', srv, {}).lengkap).toBe(false);
    expect(kelengkapanLive('s1', srv, { 's1|SAS': { teks: '88', versi: null } }).lengkap).toBe(true);
    expect(kelengkapanLive('s1', srv, { 's1|SAS': { teks: '999', versi: null } }).lengkap).toBe(false);
  });
});

describe('konflik 409', () => {
  it('errors[].field server dipetakan ke kunci sel; draf sel konflik dibuang, lainnya tetap', () => {
    const sel = selKonflik([
      { field: 'nilai[s1][SLM:tp-1]', message: 'Nilai sudah diubah pengguna lain' },
      { field: 'items', message: 'lain' },
    ]);
    expect([...sel]).toEqual(['s1|SLM:tp-1']);
    const d: PetaDraf = { 's1|SLM:tp-1': { teks: '1', versi: 3 }, 's2|SAS': { teks: '2', versi: null } };
    expect(buangDraf(d, sel)).toEqual({ 's2|SAS': { teks: '2', versi: null } });
  });
});

describe('ringkasan', () => {
  it('kelengkapan: lengkap bila minimal satu SLM dan SAS terisi', () => {
    expect(kelengkapan({ 'SLM:a': { nilai: 80, versi: 1 }, 'SLM:b': { nilai: null, versi: null }, STS: { nilai: null, versi: null }, SAS: { nilai: 90, versi: 1 } }))
      .toEqual({ slm: 1, totalSlm: 2, sas: true, sts: false, lengkap: true });
    expect(kelengkapan({ 'SLM:a': { nilai: 80, versi: 1 }, SAS: { nilai: null, versi: null } }).lengkap).toBe(false);
  });

  it('kepala kolom dikelompokkan per LM, STS/SAS menjadi "Ujian"', () => {
    expect(kelompokLm([
      { kunci: 'SLM:1', jenis_sumatif: 'SLM', nama_lingkup_materi: 'LM1' },
      { kunci: 'SLM:2', jenis_sumatif: 'SLM', nama_lingkup_materi: 'LM1' },
      { kunci: 'SLM:3', jenis_sumatif: 'SLM', nama_lingkup_materi: 'LM2' },
      { kunci: 'STS', jenis_sumatif: 'STS', nama_lingkup_materi: null },
      { kunci: 'SAS', jenis_sumatif: 'SAS', nama_lingkup_materi: null },
    ])).toEqual([{ nama: 'LM1', jumlah: 2 }, { nama: 'LM2', jumlah: 1 }, { nama: 'Ujian', jumlah: 2 }]);
  });

  it('TP dikelompokkan per LM untuk optgroup', () => {
    expect(kelompokTp([{ id: 'a', nama_lingkup_materi: 'LM1' }, { id: 'b', nama_lingkup_materi: 'LM1' }, { id: 'c', nama_lingkup_materi: null }]).map((g) => [g.lm, g.tp.length]))
      .toEqual([['LM1', 2], ['Tanpa lingkup materi', 1]]);
  });

  it('hasil hitung rapor ditampilkan apa adanya', () => {
    expect(ringkasHitung({ dihitung: 28, belum_lengkap: 3, terkunci: 1, dilewati_agama: 0 })).toBe('28 siswa dihitung · 3 belum lengkap · 1 sudah terkunci');
    expect(ringkasHitung({ dihitung: 5, belum_lengkap: 0, terkunci: 0, dilewati_agama: 2 })).toContain('2 dilewati (mapel agama)');
  });
});

describe('K13 (tambahKolomK13 & hitungPratinjauK13)', () => {
  const kolomK13: KolomK13[] = [
    { kunci: 'PENGETAHUAN:HARIAN:1', aspek: 'PENGETAHUAN', jenis: 'HARIAN', urutan: 1, kode: 'PH1', label: 'Penilaian Harian 1' },
    { kunci: 'PENGETAHUAN:HARIAN:2', aspek: 'PENGETAHUAN', jenis: 'HARIAN', urutan: 2, kode: 'PH2', label: 'Penilaian Harian 2' },
    { kunci: 'PENGETAHUAN:PTS:1', aspek: 'PENGETAHUAN', jenis: 'PTS', urutan: 1, kode: 'PTS', label: 'Penilaian Tengah Semester' },
    { kunci: 'PENGETAHUAN:PAS:1', aspek: 'PENGETAHUAN', jenis: 'PAS', urutan: 1, kode: 'PAS', label: 'Penilaian Akhir Semester' },
    { kunci: 'KETERAMPILAN:PRAKTIK:1', aspek: 'KETERAMPILAN', jenis: 'PRAKTIK', urutan: 1, kode: 'PRK1', label: 'Praktik 1' },
    { kunci: 'KETERAMPILAN:PRODUK:1', aspek: 'KETERAMPILAN', jenis: 'PRODUK', urutan: 1, kode: 'PRD1', label: 'Produk 1' },
    { kunci: 'KETERAMPILAN:PROYEK:1', aspek: 'KETERAMPILAN', jenis: 'PROYEK', urutan: 1, kode: 'PRY1', label: 'Proyek 1' },
  ];

  it('tambahKolomK13 mengisi celah urutan terkecil di 1..20 dan berhenti bila 20 slot penuh (AUD-08)', () => {
    expect(tambahKolomK13(kolomK13, 'PENGETAHUAN', 'HARIAN')).toEqual({
      kunci: 'PENGETAHUAN:HARIAN:3',
      aspek: 'PENGETAHUAN',
      jenis: 'HARIAN',
      urutan: 3,
      kode: 'PH3',
      label: 'Penilaian Harian 3',
    });
    const adaCelah: KolomK13[] = [
      { kunci: 'PENGETAHUAN:HARIAN:1', aspek: 'PENGETAHUAN', jenis: 'HARIAN', urutan: 1, kode: 'PH1', label: 'Penilaian Harian 1' },
      { kunci: 'PENGETAHUAN:HARIAN:3', aspek: 'PENGETAHUAN', jenis: 'HARIAN', urutan: 3, kode: 'PH3', label: 'Penilaian Harian 3' },
    ];
    expect(tambahKolomK13(adaCelah, 'PENGETAHUAN', 'HARIAN')?.kode).toBe('PH2');
    const penuh: KolomK13[] = Array.from({ length: 20 }, (_, i) => ({
      kunci: `PENGETAHUAN:HARIAN:${i + 1}`, aspek: 'PENGETAHUAN', jenis: 'HARIAN', urutan: i + 1, kode: `PH${i + 1}`, label: `Penilaian Harian ${i + 1}`,
    }));
    expect(tambahKolomK13(penuh, 'PENGETAHUAN', 'HARIAN')).toBeNull();
  });

  it('tambahBanyakKolomK13 membuat beberapa kolom lintas jenis keterampilan dan menghormati batas 20 (AUD-08)', () => {
    const tambahan = tambahBanyakKolomK13(kolomK13, { PRAKTIK: 2, PROYEK: 1, PORTOFOLIO: 1 });
    expect(tambahan.map((c) => c.kode)).toEqual(['PRK2', 'PRK3', 'PRY2', 'PRT1']);
    const hampirPenuh: KolomK13[] = Array.from({ length: 19 }, (_, i) => ({
      kunci: `KETERAMPILAN:PRAKTIK:${i + 1}`, aspek: 'KETERAMPILAN', jenis: 'PRAKTIK', urutan: i + 1, kode: `PRK${i + 1}`, label: `Praktik ${i + 1}`,
    }));
    expect(tambahBanyakKolomK13(hampirPenuh, { PRAKTIK: 5 }).map((c) => c.kode)).toEqual(['PRK20']);
  });

  it('hitungPratinjauK13 cocok dengan rumus fn_hitung_rapor_k13 untuk SAS dan STS', () => {
    const nilai: Record<string, number | null> = {
      'PENGETAHUAN:HARIAN:1': 80,
      'PENGETAHUAN:HARIAN:2': 90,
      'PENGETAHUAN:PTS:1': 76,
      'PENGETAHUAN:PAS:1': 88,
      'KETERAMPILAN:PRAKTIK:1': 90,
      'KETERAMPILAN:PRODUK:1': 75,
      'KETERAMPILAN:PROYEK:1': 84,
    };
    const bobot = { HARIAN: 2, PTS: 1, PAS: 1, PRAKTIK: 2, PRODUK: 1 };
    expect(hitungPratinjauK13(kolomK13, (k) => nilai[k] ?? null, bobot, 'SAS')).toEqual({
      pengetahuan: 83.5,
      keterampilan: 84.75,
      akhir: 84.13,
      lengkap: true,
    });
    expect(hitungPratinjauK13(kolomK13, (k) => nilai[k] ?? null, bobot, 'STS')).toEqual({
      pengetahuan: 82,
      keterampilan: 84.75,
      akhir: 83.38,
      lengkap: true,
    });
    expect(hitungPratinjauK13(kolomK13, (k) => (k.startsWith('PENGETAHUAN') ? nilai[k] ?? null : null), bobot, 'SAS')).toEqual({
      pengetahuan: 83.5,
      keterampilan: null,
      akhir: null,
      lengkap: false,
    });
  });
});

describe('pilihan pengampu (tingkat & rombel)', () => {
  it('tebakTingkatDariNamaRombel mengenali angka dan Romawi', () => {
    expect(tebakTingkatDariNamaRombel('10-TKR-A')).toBe('10');
    expect(tebakTingkatDariNamaRombel('X TRO 1')).toBe('10');
    expect(tebakTingkatDariNamaRombel('XI IPA 2')).toBe('11');
    expect(tebakTingkatDariNamaRombel('XII-B')).toBe('12');
    expect(tebakTingkatDariNamaRombel('VII-A')).toBe('7');
  });

  it('kelompokRombel mengelompokkan mapel per rombel urut numerik', () => {
    const grup = kelompokRombel([
      { id: '1', id_rombel: 'r2', nama_rombel: '10-TKR-2', nama_mapel: 'Matematika', tingkat: '10', label: '10-TKR-2 · Matematika' },
      { id: '2', id_rombel: 'r1', nama_rombel: '10-TKR-1', nama_mapel: 'IPA', tingkat: '10', label: '10-TKR-1 · IPA' },
      { id: '3', id_rombel: 'r1', nama_rombel: '10-TKR-1', nama_mapel: 'Matematika', tingkat: '10', label: '10-TKR-1 · Matematika' },
    ]);
    expect(grup.map((g) => [g.rombel, g.items.length])).toEqual([['10-TKR-1', 2], ['10-TKR-2', 1]]);
  });
});
