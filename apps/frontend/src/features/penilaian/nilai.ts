import {
  JENIS_K13_KETERAMPILAN_LIST, kunciK13, NILAI_MAKS, NILAI_MIN,
  type ApiFieldError, type AspekK13, type HitungRaporHasil, type JenisK13Keterampilan, type JenisNilaiK13, type JenisRapor, type KolomK13,
  type SelNilai, type SelTersimpan,
} from '@siakad/shared-types';

/**
 * Logika murni grid nilai ADM-18/ADM-19 (tanpa React, supaya diuji Vitest). Satu draf per sel, kunci `<id_siswa>|<kunci kolom>`.
 * Draf menyimpan `versi` server saat sel mulai diubah: itulah versi yang dikirim (optimistic lock, API_AND_DB_LOGIC.md §6.3),
 * sehingga perubahan orang lain di antara muat dan simpan ditolak 409, bukan ditimpa diam-diam.
 */

export interface DrafSel {
  /** Teks apa adanya dari input ("87,5", "", "abc"). */
  teks: string;
  /** Versi server saat sel mulai diubah (null = sel belum pernah diisi). */
  versi: number | null;
}
export type PetaDraf = Record<string, DrafSel>;

export const kunciSel = (idSiswa: string, kolom: string) => `${idSiswa}|${kolom}`;
export function pecahKunci(k: string): { id_siswa: string; kolom: string } {
  const i = k.indexOf('|');
  return { id_siswa: k.slice(0, i), kolom: k.slice(i + 1) };
}

/** Angka untuk ditampilkan di input: 87.5 → "87,5", null → "". */
export const tampilNilai = (n: number | null | undefined): string => (n === null || n === undefined ? '' : String(n).replace('.', ','));

/**
 * Teks input → nilai. Kosong = null (hapus). Menerima koma atau titik desimal, maksimal dua desimal, 0-100.
 * `galat` terisi bila teks tidak sah: sel ditandai merah dan tombol simpan dinonaktifkan.
 */
export function bacaNilai(teks: string): { nilai: number | null; galat: string | null } {
  const t = teks.trim().replace(',', '.');
  if (t === '') return { nilai: null, galat: null };
  if (!/^\d{1,3}(\.\d{1,2})?$/.test(t)) return { nilai: null, galat: 'Nilai harus angka dengan maksimal dua desimal' };
  const n = Number(t);
  if (n < NILAI_MIN || n > NILAI_MAKS) return { nilai: null, galat: `Nilai harus ${NILAI_MIN}-${NILAI_MAKS}` };
  return { nilai: n, galat: null };
}

/** Sel yang drafnya berbeda dari nilai server (bukan sekadar disentuh). */
export function selBerubah(draf: PetaDraf, server: (k: string) => SelNilai | undefined): string[] {
  return Object.keys(draf).filter((k) => {
    const d = draf[k]!;
    const { nilai, galat } = bacaNilai(d.teks);
    return galat !== null || nilai !== (server(k)?.nilai ?? null);
  });
}

export const adaGalat = (draf: PetaDraf): boolean => Object.values(draf).some((d) => bacaNilai(d.teks).galat !== null);

/** Item PUT dari sel yang berubah. Galat diabaikan di sini (tombol simpan sudah nonaktif). */
export function keItem(draf: PetaDraf, kunci: string[]): { id_siswa: string; kolom: string; nilai: number | null; versi: number | null }[] {
  return kunci.flatMap((k) => {
    const d = draf[k];
    if (!d) return [];
    const { nilai, galat } = bacaNilai(d.teks);
    return galat ? [] : [{ ...pecahKunci(k), nilai, versi: d.versi }];
  });
}

/** Ubah satu sel: versi dasar diambil dari server saat pertama diubah, lalu tidak berubah sampai disimpan. */
export function ubahSel(draf: PetaDraf, k: string, teks: string, server: SelNilai | undefined): PetaDraf {
  return { ...draf, [k]: { teks, versi: draf[k]?.versi ?? server?.versi ?? null } };
}

/**
 * Tempel satu kolom dari Excel/Classroom mulai sel aktif ke bawah (ADM-18 "Perilaku grid"). Baris terkunci dilewati.
 * Mengembalikan draf baru; teks yang tidak muat (melebihi jumlah baris) dibuang.
 */
export function tempelKolom(
  draf: PetaDraf, teks: string, urutanSiswa: string[], mulai: number, kolom: string,
  server: (k: string) => SelNilai | undefined, terkunci: (idSiswa: string) => boolean,
): PetaDraf {
  const nilai = teks.replace(/\r/g, '').split('\n').map((t) => t.split('\t')[0] ?? '');
  while (nilai.length && nilai[nilai.length - 1] === '') nilai.pop();
  let hasil = draf;
  let baris = mulai;
  for (const t of nilai) {
    while (baris < urutanSiswa.length && terkunci(urutanSiswa[baris]!)) baris++;
    if (baris >= urutanSiswa.length) break;
    const k = kunciSel(urutanSiswa[baris]!, kolom);
    hasil = ubahSel(hasil, k, t.trim(), server(k));
    baris++;
  }
  return hasil;
}

/** `errors[].field` 409 dari server (`nilai[<id_siswa>][<kunci>]`) → kunci sel grid. */
export function selKonflik(errors: ApiFieldError[] | null): Set<string> {
  const hasil = new Set<string>();
  for (const e of errors ?? []) {
    const m = /^nilai\[([^\]]+)\]\[(.+)\]$/.exec(e.field);
    if (m) hasil.add(kunciSel(m[1]!, m[2]!));
  }
  return hasil;
}

/**
 * Setelah simpan berhasil: buang draf sel yang tersimpan. Setelah 409: buang draf sel yang konflik (nilai orang lain ditampilkan
 * dan ditandai), pertahankan draf lain beserta versi dasarnya.
 */
export function buangDraf(draf: PetaDraf, kunci: Iterable<string>): PetaDraf {
  const hasil = { ...draf };
  for (const k of kunci) delete hasil[k];
  return hasil;
}
export const kunciTersimpan = (sel: SelTersimpan[]): string[] => sel.map((s) => kunciSel(s.id_siswa, s.kunci));

/** Kelengkapan untuk rapor (ADM-19 panel kelengkapan): minimal satu SLM dan SAS terisi. */
export function kelengkapan(sel: Record<string, SelNilai>): { slm: number; totalSlm: number; sas: boolean; sts: boolean; lengkap: boolean } {
  const kunci = Object.keys(sel);
  const slmKunci = kunci.filter((k) => k.startsWith('SLM:'));
  const slm = slmKunci.filter((k) => sel[k]!.nilai !== null).length;
  const sas = sel.SAS?.nilai != null;
  const sts = sel.STS?.nilai != null;
  return { slm, totalSlm: slmKunci.length, sas, sts, lengkap: slm > 0 && sas };
}

/** Kelompok kepala kolom SLM per lingkup materi (colSpan), urut sesuai kolom. */
export function kelompokLm<K extends { kunci: string; jenis_sumatif: string; nama_lingkup_materi: string | null }>(kolom: K[]): { nama: string; jumlah: number }[] {
  const hasil: { nama: string; jumlah: number }[] = [];
  for (const k of kolom) {
    const nama = k.jenis_sumatif === 'SLM' ? (k.nama_lingkup_materi ?? 'Tanpa LM') : 'Ujian';
    const akhir = hasil[hasil.length - 1];
    if (akhir?.nama === nama) akhir.jumlah++;
    else hasil.push({ nama, jumlah: 1 });
  }
  return hasil;
}

/** SEMENTARA: GAP-07, daftar teknik penilaian formatif belum ditetapkan sekolah. Seed memakai KUIS. */
export const TEKNIK_FORMATIF = ['KUIS', 'TUGAS', 'PENGAMATAN', 'PRAKTIK', 'LISAN'] as const;

/** TP dikelompokkan per lingkup materi untuk `<optgroup>` ADM-18, urutan dipertahankan. */
export function kelompokTp<T extends { nama_lingkup_materi: string | null }>(tp: T[]): { lm: string; tp: T[] }[] {
  const hasil: { lm: string; tp: T[] }[] = [];
  for (const t of tp) {
    const lm = t.nama_lingkup_materi ?? 'Tanpa lingkup materi';
    const akhir = hasil[hasil.length - 1];
    if (akhir?.lm === lm) akhir.tp.push(t);
    else hasil.push({ lm, tp: [t] });
  }
  return hasil;
}

/** Hasil hitung rapor apa adanya (ADM-19 "Hitung rapor"): "28 siswa dihitung · 3 belum lengkap · 1 sudah terkunci". */
export const ringkasHitung = (h: HitungRaporHasil): string =>
  `${h.dihitung} siswa dihitung · ${h.belum_lengkap} belum lengkap · ${h.terkunci} sudah terkunci${h.dilewati_agama ? ` · ${h.dilewati_agama} dilewati (mapel agama)` : ''}`;

// ─── Logika murni Grid K13 (Pengetahuan & Keterampilan) ──────────────────────────────────────────────────────────

const META_KOLOM_K13: Record<JenisNilaiK13, { kode: string; nama: string }> = {
  HARIAN: { kode: 'PH', nama: 'Penilaian Harian' },
  PTS: { kode: 'PTS', nama: 'Penilaian Tengah Semester' },
  PAS: { kode: 'PAS', nama: 'Penilaian Akhir Semester' },
  PRAKTIK: { kode: 'PRK', nama: 'Praktik' },
  PRODUK: { kode: 'PRD', nama: 'Produk' },
  PROYEK: { kode: 'PRY', nama: 'Proyek' },
  PORTOFOLIO: { kode: 'PRT', nama: 'Portofolio' },
};

/** Membuat kolom K13 urutan berikutnya (maks. 20) untuk menambah kolom PH atau keterampilan dinamis di UI. */
export function tambahKolomK13(kolom: readonly KolomK13[], aspek: AspekK13, jenis: JenisNilaiK13): KolomK13 | null {
  const maks = kolom.filter((c) => c.aspek === aspek && c.jenis === jenis).reduce((m, c) => Math.max(m, c.urutan), 0);
  const urutan = maks + 1;
  if (urutan > 20) return null;
  const meta = META_KOLOM_K13[jenis];
  return {
    kunci: kunciK13(aspek, jenis, urutan),
    aspek,
    jenis,
    urutan,
    kode: `${meta.kode}${urutan}`,
    label: `${meta.nama} ${urutan}`,
  };
}

/** Menghasilkan beberapa kolom keterampilan K13 sekaligus sesuai jumlah yang dipilih per jenis (maks. 20 per jenis). */
export function tambahBanyakKolomK13(
  kolom: readonly KolomK13[],
  rencana: Partial<Record<JenisK13Keterampilan, number>>,
): KolomK13[] {
  const hasil: KolomK13[] = [];
  for (const jenis of JENIS_K13_KETERAMPILAN_LIST) {
    const jumlah = Math.max(0, Math.floor(rencana[jenis] ?? 0));
    if (jumlah === 0) continue;
    let maks = kolom.filter((c) => c.aspek === 'KETERAMPILAN' && c.jenis === jenis).reduce((m, c) => Math.max(m, c.urutan), 0);
    const meta = META_KOLOM_K13[jenis];
    for (let i = 0; i < jumlah && maks < 20; i += 1) {
      maks += 1;
      hasil.push({
        kunci: kunciK13('KETERAMPILAN', jenis, maks),
        aspek: 'KETERAMPILAN',
        jenis,
        urutan: maks,
        kode: `${meta.kode}${maks}`,
        label: `${meta.nama} ${maks}`,
      });
    }
  }
  return hasil;
}

export interface PratinjauNilaiK13 {
  pengetahuan: number | null;
  keterampilan: number | null;
  akhir: number | null;
  lengkap: boolean;
}

/**
 * Pratinjau nilai P, K, dan NA K13 menggunakan rumus identik dengan `fn_hitung_rapor_k13` (20_rapor.sql):
 * rata-rata per jenis -> rata-rata berbobot `bobot_tambahan` per aspek (default bobot 1) -> NA = (P + K) / 2.
 * Rapor STS tidak mengikutkan PAS.
 */
export function hitungPratinjauK13(
  kolom: readonly KolomK13[],
  nilaiSel: (kunciKolom: string) => number | null,
  bobotTambahan: Readonly<Record<string, number>> = { HARIAN: 2, PTS: 1, PAS: 1 },
  jenisRapor: JenisRapor = 'SAS',
): PratinjauNilaiK13 {
  const hitungAspek = (aspek: AspekK13): number | null => {
    const perJenis = new Map<string, number[]>();
    for (const c of kolom) {
      if (c.aspek !== aspek) continue;
      if (jenisRapor === 'STS' && c.jenis === 'PAS') continue;
      const v = nilaiSel(c.kunci);
      if (v === null) continue;
      const arr = perJenis.get(c.jenis) ?? [];
      arr.push(v);
      perJenis.set(c.jenis, arr);
    }
    let pembilang = 0;
    let penyebut = 0;
    for (const [jenis, daftar] of perJenis.entries()) {
      const rata = daftar.reduce((a, b) => a + b, 0) / daftar.length;
      const bobot = bobotTambahan[jenis] ?? 1;
      pembilang += rata * bobot;
      penyebut += bobot;
    }
    return penyebut > 0 ? Math.round((pembilang / penyebut) * 100) / 100 : null;
  };

  const p = hitungAspek('PENGETAHUAN');
  const k = hitungAspek('KETERAMPILAN');
  const akhir = p !== null && k !== null ? Math.round(((p + k) / 2) * 100) / 100 : null;
  return { pengetahuan: p, keterampilan: k, akhir, lengkap: akhir !== null };
}

// ─── Pemilih kelas bertingkat (Tingkat → Rombel) ─────────────────────────────────────────────────────────────────

export interface PilihanPengampuItem {
  id: string;
  label: string;
  id_rombel: string;
  nama_rombel: string;
  nama_mapel: string;
  tingkat: string;
}

const ROMAWI_TINGKAT: readonly [RegExp, string][] = [
  [/^XII(?:\b|[\s-])/i, '12'],
  [/^XI(?:\b|[\s-])/i, '11'],
  [/^X(?:\b|[\s-])/i, '10'],
  [/^IX(?:\b|[\s-])/i, '9'],
  [/^VIII(?:\b|[\s-])/i, '8'],
  [/^VII(?:\b|[\s-])/i, '7'],
  [/^VI(?:\b|[\s-])/i, '6'],
  [/^IV(?:\b|[\s-])/i, '4'],
  [/^V(?:\b|[\s-])/i, '5'],
  [/^III(?:\b|[\s-])/i, '3'],
  [/^II(?:\b|[\s-])/i, '2'],
  [/^I(?:\b|[\s-])/i, '1'],
];

/** Fallback pembacaan tingkat dari nama rombel (mis. "10-TKR-A" → "10", "XI IPA 1" → "11") jika field `tingkat` tidak dikirim. */
export function tebakTingkatDariNamaRombel(namaRombel: string): string {
  const s = namaRombel.trim();
  const angka = /^(\d{1,2})(?:\b|[\s-])/.exec(s);
  if (angka?.[1]) return angka[1];
  for (const [pola, tingkat] of ROMAWI_TINGKAT) {
    if (pola.test(s)) return tingkat;
  }
  return '';
}

/** Mengelompokkan pilihan pengampu berdasarkan rombel dalam satu tingkat agar dropdown Rombel rapi. */
export function kelompokRombel(daftar: readonly PilihanPengampuItem[]): { rombel: string; items: PilihanPengampuItem[] }[] {
  const peta = new Map<string, PilihanPengampuItem[]>();
  for (const item of daftar) {
    const arr = peta.get(item.nama_rombel) ?? [];
    arr.push(item);
    peta.set(item.nama_rombel, arr);
  }
  return [...peta.entries()]
    .sort(([a], [b]) => a.localeCompare(b, 'id', { numeric: true }))
    .map(([rombel, items]) => ({ rombel, items }));
}
