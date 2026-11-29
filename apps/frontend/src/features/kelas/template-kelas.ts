import { formatNamaKelas, formatNamaRombel, type PosisiTemplateKelas, type TemplateKelas } from '@siakad/shared-types';

export interface OpsiNamaKelas {
  nilai: string;
  label: string;
}

export interface ParamPilihanNamaKelas {
  tingkat: string;
  programKeahlian?: string | null;
  adaProgram: boolean;
  templates: readonly Pick<TemplateKelas, 'nama_template' | 'urutan' | 'is_active'>[];
  /** Nilai saat ini (mode ubah): dipertahankan di dropdown bila belum/tidak ada di daftar template aktif. */
  nilaiSaatIni?: string;
}

/**
 * Menyusun opsi dropdown `Nama Rombel` (ADM-12) dari template akhiran aktif + tingkat (+ peminatan pada SMK).
 * Pada mode ubah, bila nama rombel lama tidak cocok dengan template aktif mana pun, nilainya tetap disisipkan di atas
 * supaya data lama tetap tampil dan dapat disimpan tanpa error.
 */
export function pilihanNamaRombel(p: ParamPilihanNamaKelas): OpsiNamaKelas[] {
  const tingkat = p.tingkat.trim();
  const program = p.adaProgram ? (p.programKeahlian?.trim().toUpperCase() ?? '') : '';
  const saatIni = p.nilaiSaatIni?.trim() ?? '';

  const opsi: OpsiNamaKelas[] = [];
  const sudah = new Set<string>();

  if (tingkat && (!p.adaProgram || program)) {
    const aktif = [...p.templates]
      .filter((t) => t.is_active)
      .sort((a, b) => a.urutan - b.urutan || a.nama_template.localeCompare(b.nama_template));

    for (const t of aktif) {
      const nama = formatNamaRombel(tingkat, t.nama_template, p.adaProgram ? program : null);
      if (nama && !sudah.has(nama)) {
        sudah.add(nama);
        opsi.push({ nilai: nama, label: nama });
      }
    }
  }

  if (saatIni && !sudah.has(saatIni)) {
    opsi.unshift({ nilai: saatIni, label: `${saatIni} (saat ini)` });
  }

  return opsi;
}

/** Teks placeholder kontekstual untuk dropdown `Nama Rombel` pada FormBuilder. */
export function placeholderNamaRombel(kelasDipilih: boolean, jumlahTemplateAktif: number): string {
  if (!kelasDipilih) return 'Pilih kelas terlebih dahulu…';
  if (jumlahTemplateAktif === 0) return 'Belum ada template rombel aktif';
  return 'Pilih nama rombel…';
}

/** Mengurai nilai dropdown posisi urutan template (`TETAP`, `ATAS`, `BAWAH`, `TUKAR:<id>`) menjadi payload API. */
export function parsePilihanPosisiTemplate(nilai: string): { posisi?: PosisiTemplateKelas; tukar_dengan_id?: string } {
  if (nilai === 'ATAS') return { posisi: 'ATAS' };
  if (nilai === 'BAWAH') return { posisi: 'BAWAH' };
  if (nilai.startsWith('TUKAR:')) {
    const id = nilai.slice('TUKAR:'.length).trim();
    return id ? { posisi: 'TUKAR', tukar_dengan_id: id } : {};
  }
  return {};
}

/**
 * Helper lama untuk menyusun nama kelas dari template (dipertahankan bila dipakai modul/uji lain).
 */
export function pilihanNamaKelas(p: ParamPilihanNamaKelas): OpsiNamaKelas[] {
  const tingkat = p.tingkat.trim();
  const program = p.adaProgram ? (p.programKeahlian?.trim().toUpperCase() ?? '') : '';
  const saatIni = p.nilaiSaatIni?.trim() ?? '';

  const opsi: OpsiNamaKelas[] = [];
  const sudah = new Set<string>();

  if (tingkat && (!p.adaProgram || program)) {
    const aktif = [...p.templates]
      .filter((t) => t.is_active)
      .sort((a, b) => a.urutan - b.urutan || a.nama_template.localeCompare(b.nama_template));

    for (const t of aktif) {
      const nama = formatNamaKelas(tingkat, t.nama_template, p.adaProgram ? program : null);
      if (nama && !sudah.has(nama)) {
        sudah.add(nama);
        opsi.push({ nilai: nama, label: nama });
      }
    }
  }

  if (saatIni && !sudah.has(saatIni)) {
    opsi.unshift({ nilai: saatIni, label: `${saatIni} (saat ini)` });
  }

  return opsi;
}

/** Teks placeholder kontekstual lama untuk dropdown `Nama Kelas`. */
export function placeholderNamaKelas(tingkat: string, programKeahlian: string, adaProgram: boolean, jumlahTemplateAktif: number): string {
  if (!tingkat.trim()) return 'Pilih tingkat terlebih dahulu…';
  if (adaProgram && !programKeahlian.trim()) return 'Isi peminatan terlebih dahulu…';
  if (jumlahTemplateAktif === 0) return 'Belum ada template kelas aktif';
  return 'Pilih nama kelas…';
}
