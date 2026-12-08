import {
  FASE_LIST, JENIS_K13_KETERAMPILAN_LIST, JENIS_K13_PENGETAHUAN_LIST,
  type Fase, type MetodeNilaiAkhir,
} from '@siakad/shared-types';

/** Singkatan unik komponen K13 (memperbaiki duplikasi "PRO" antara Produk dan Proyek, UX-01). */
export const SINGKATAN_K13: Record<string, string> = {
  HARIAN: 'PH',
  PTS: 'PTS',
  PAS: 'PAS',
  PRAKTIK: 'Prk',
  PRODUK: 'Prd',
  PROYEK: 'Pry',
  PORTOFOLIO: 'Prt',
};

export const LABEL_K13_LENGKAP: Record<string, string> = {
  HARIAN: 'Harian (PH)',
  PTS: 'PTS',
  PAS: 'PAS',
  PRAKTIK: 'Praktik',
  PRODUK: 'Produk',
  PROYEK: 'Proyek',
  PORTOFOLIO: 'Portofolio',
};

const FASE_PER_JENJANG: Record<string, readonly Fase[]> = {
  SD: ['A', 'B', 'C'],
  SMP: ['D'],
  MTS: ['D'],
  SMA: ['E', 'F'],
  SMKTR: ['E', 'F'],
  SMKBM: ['E', 'F'],
};

/** Fase Kurikulum Merdeka yang sah untuk jenjang aktif (UX-01 Poka-Yoke). */
export function faseUntukJenjang(jenjang: string | null | undefined): readonly Fase[] {
  if (!jenjang) return FASE_LIST;
  return FASE_PER_JENJANG[jenjang.toUpperCase()] ?? FASE_LIST;
}

/** Menghitung persentase tiap komponen dalam satu kelompok bobot K13. */
export function persenKomponenK13(bobot: Readonly<Record<string, number>>, daftarJenis: readonly string[]): Record<string, number> {
  const total = daftarJenis.reduce((s, j) => s + Math.max(0, bobot[j] ?? 0), 0);
  const hasil: Record<string, number> = {};
  for (const j of daftarJenis) {
    hasil[j] = total > 0 ? Math.round(((Math.max(0, bobot[j] ?? 0)) / total) * 100) : 0;
  }
  return hasil;
}

/** Validasi inline AUD-12: jumlah bobot Pengetahuan > 0 dan Keterampilan > 0 agar hitung K13 tidak membagi nol. */
export function validasiBobotK13(bobot: Readonly<Record<string, number>>): {
  totalP: number;
  totalK: number;
  validP: boolean;
  validK: boolean;
} {
  const totalP = JENIS_K13_PENGETAHUAN_LIST.reduce((s, j) => s + (Number.isFinite(bobot[j]) ? bobot[j]! : 0), 0);
  const totalK = JENIS_K13_KETERAMPILAN_LIST.reduce((s, j) => s + (Number.isFinite(bobot[j]) ? bobot[j]! : 0), 0);
  return { totalP, totalK, validP: totalP > 0, validK: totalK > 0 };
}

/** Simulasi nilai akhir Kurikulum Merdeka dengan contoh nilai SLM & SAS (cocok dengan `fn_hitung_rapor_merdeka`). */
export function simulasiNilaiMerdeka(
  metode: MetodeNilaiAkhir,
  slm: readonly number[],
  sas: number,
  bobotLm: number,
  bobotSas: number,
): number | null {
  if (slm.length === 0) return null;
  if (metode === 'RATA_LM_SAS') {
    const jumlah = slm.reduce((a, b) => a + b, 0) + sas;
    return Math.round((jumlah / (slm.length + 1)) * 100) / 100;
  }
  const total = bobotLm + bobotSas;
  if (total <= 0) return null;
  const rataSlm = slm.reduce((a, b) => a + b, 0) / slm.length;
  return Math.round(((rataSlm * bobotLm + sas * bobotSas) / total) * 100) / 100;
}

/** True bila semester sudah lampau terhadap semester aktif (K-14). */
export function adalahSemesterLampau(
  sem: { id: string; tgl_mulai: string },
  aktif: { id: string; tgl_mulai: string } | null | undefined,
): boolean {
  return Boolean(aktif && sem.id !== aktif.id && sem.tgl_mulai < aktif.tgl_mulai);
}
