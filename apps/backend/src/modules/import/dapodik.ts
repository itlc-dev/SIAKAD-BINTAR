import { KOLOM_IMPOR_SISWA_DAPODIK } from '@siakad/shared-types';
import { type BarisXlsx, XlsxError } from './xlsx-reader';

/**
 * Pemetaan unduhan "Daftar Peserta Didik" Dapodik (xlsx) ke kunci baku staging `import_baris.data` (jenis SISWA_DAPODIK).
 * Berlaku untuk semua unit jenjang: format unduhan Dapodik sama, yang berbeda hanya nama kelas.
 *
 * Bentuk berkas contoh (SMK, 2026): baris 1-4 judul dan identitas sekolah, baris 5 judul kolom, baris 6 anak judul untuk kolom
 * "Data Ayah" dan "Data Ibu" (judul induk digabung/merge), baris 7 dst. data. Pemetaan mencari baris judul lewat kolom NISN, jadi
 * tahan terhadap jumlah baris judul yang berbeda dan kolom tambahan (diabaikan, dilaporkan di `kolom_diabaikan`).
 * NIK tidak pernah dipetakan.
 */

export interface BarisDapodik {
  /** Nomor baris di berkas Excel. */
  no_baris: number;
  data: Record<string, string>;
}

export interface HasilPetaDapodik {
  baris: BarisDapodik[];
  /** Judul kolom di berkas yang tidak dipakai (termasuk NIK, yang sengaja tidak dibaca). */
  kolom_diabaikan: string[];
}

/** Kolom yang hanya dipakai membentuk `alamat`; tidak ikut disimpan di staging. */
const BAHAN_ALAMAT = ['rt', 'rw', 'dusun', 'kelurahan', 'kecamatan', 'kode_pos'];
const kunciSah = new Set<string>([...KOLOM_IMPOR_SISWA_DAPODIK, ...BAHAN_ALAMAT]);

export const normalisasiJudul = (h: string): string =>
  h.normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '');

const ALIAS_UTAMA: Record<string, string[]> = {
  nama: ['nama', 'nama_peserta_didik', 'nama_lengkap', 'nama_siswa'],
  kelas: ['kelas', 'rombel_saat_ini', 'rombel', 'nama_rombel', 'rombongan_belajar'],
  nipd: ['nipd', 'nis', 'nipd_nis'],
  jk: ['jk', 'jenis_kelamin', 'l_p'],
  nisn: ['nisn'],
  tempat_lahir: ['tempat_lahir'],
  tanggal_lahir: ['tanggal_lahir', 'tgl_lahir'],
  agama: ['agama', 'agama_id_str'],
  alamat: ['alamat', 'alamat_jalan'],
  rt: ['rt'],
  rw: ['rw'],
  dusun: ['dusun', 'nama_dusun'],
  kelurahan: ['kelurahan', 'desa_kelurahan', 'desa'],
  kecamatan: ['kecamatan'],
  kode_pos: ['kode_pos'],
  jenis_tinggal: ['jenis_tinggal'],
  no_hp: ['hp', 'no_hp', 'nomor_hp', 'telepon', 'no_telepon', 'nomor_telepon'],
  email: ['email', 'e_mail'],
  sekolah_asal: ['sekolah_asal'],
  anak_ke: ['anak_ke_berapa', 'anak_ke'],
};

const ORANG_TUA = ['ayah', 'ibu', 'wali'] as const;
const ANAK_JUDUL: Record<string, string> = {
  nama: 'nama', tahun_lahir: 'tahun_lahir', jenjang_pendidikan: 'jenjang_pendidikan', pendidikan: 'jenjang_pendidikan',
  pekerjaan: 'pekerjaan', penghasilan: 'penghasilan',
};

const petaAlias = new Map<string, string>();
for (const [kunci, daftar] of Object.entries(ALIAS_UTAMA)) for (const a of daftar) petaAlias.set(a, kunci);
// Bentuk datar tanpa judul induk: "Nama Ayah", "Pekerjaan Ibu", "Penghasilan Wali", ...
for (const o of ORANG_TUA) {
  for (const [anak, baku] of Object.entries(ANAK_JUDUL)) {
    petaAlias.set(`${anak}_${o}`, `${o}_${baku}`);
    petaAlias.set(`${anak}_orang_tua_${o}`, `${o}_${baku}`);
  }
}

const WAJIB = ['nisn', 'nama', 'jk', 'tanggal_lahir'] as const;

const orangTuaDariJudul = (h: string): (typeof ORANG_TUA)[number] | null => {
  const n = normalisasiJudul(h);
  return ORANG_TUA.find((o) => n === o || n === `data_${o}`) ?? null;
};

/** Baris judul = baris yang memuat kolom NISN dan nama, di 40 baris pertama. */
function cariBarisJudul(baris: BarisXlsx[]): number {
  for (let i = 0; i < Math.min(baris.length, 40); i++) {
    const n = baris[i]!.sel.map(normalisasiJudul);
    if (n.includes('nisn') && n.some((x) => petaAlias.get(x) === 'nama')) return i;
  }
  throw new XlsxError('Baris judul Dapodik tidak ditemukan: berkas harus memuat kolom "NISN" dan "Nama" (unduhan "Daftar Peserta Didik")');
}

interface PetaKolom {
  kolomKe: Map<number, string>;
  diabaikan: string[];
  /** Jumlah baris yang dipakai sebagai judul (1 atau 2 bila ada anak judul untuk orang tua). */
  barisJudul: number;
}

function petakanKolom(baris: BarisXlsx[], idx: number): PetaKolom {
  const judul = baris[idx]!;
  const kolomKe = new Map<number, string>();
  const diabaikan: string[] = [];

  // Judul induk "Data Ayah"/"Data Ibu" memayungi beberapa kolom: kolom turunannya dibaca dari baris di bawahnya.
  const kelompok = new Map<number, (typeof ORANG_TUA)[number]>();
  judul.sel.forEach((h, c) => {
    const o = h ? orangTuaDariJudul(h) : null;
    if (o) kelompok.set(c, o);
  });
  const anak = kelompok.size > 0 ? baris[idx + 1] : undefined;
  let kelompokAktif: (typeof ORANG_TUA)[number] | null = null;
  const lebar = Math.max(judul.sel.length, anak?.sel.length ?? 0);
  for (let c = 0; c < lebar; c++) {
    const h = judul.sel[c] ?? '';
    if (kelompok.has(c)) kelompokAktif = kelompok.get(c)!;
    else if (h) kelompokAktif = null; // judul utama lain mengakhiri payung
    if (kelompokAktif && anak) {
      const sub = normalisasiJudul(anak.sel[c] ?? '');
      if (!sub) continue;
      const baku = ANAK_JUDUL[sub];
      if (baku) kolomKe.set(c, `${kelompokAktif}_${baku}`);
      else diabaikan.push(`${kelompokAktif}_${sub}`);
      continue;
    }
    if (!h) continue;
    const n = normalisasiJudul(h);
    const kunci = petaAlias.get(n);
    if (kunci && kunciSah.has(kunci) && ![...kolomKe.values()].includes(kunci)) kolomKe.set(c, kunci);
    else diabaikan.push(n);
  }
  const hilang = WAJIB.filter((k) => ![...kolomKe.values()].includes(k));
  if (hilang.length) throw new XlsxError(`Kolom wajib tidak ada di berkas: ${hilang.join(', ')}`);
  return { kolomKe, diabaikan: [...new Set(diabaikan)], barisJudul: anak ? 2 : 1 };
}

// ─── Nilai per kolom ──────────────────────────────────────────────────────────────────────────────────────────────────
const ROMAWI = ['XII', 'XI', 'X', 'IX', 'VIII', 'VII', 'VI', 'IV', 'V', 'III', 'II', 'I'] as const;
const NILAI_ROMAWI: Record<string, number> = { I: 1, II: 2, III: 3, IV: 4, V: 5, VI: 6, VII: 7, VIII: 8, IX: 9, X: 10, XI: 11, XII: 12 };

export interface KelasUrai {
  tingkat: string;
  /** Kode peminatan (kompetensi keahlian), hanya untuk unit SMK. */
  peminatan: string;
  /** Nama rombel menurut Dapodik tanpa awalan "KELAS", mis. "XI TKR 1". */
  nama_rombel: string;
}

/**
 * Menguraikan nama rombel Dapodik. Contoh: "KELAS XI TKR 1" -> tingkat 11, peminatan TKR (unit SMK), rombel "XI TKR 1".
 * "Kelas 7A" -> tingkat 7, rombel "7A". Null bila tingkatnya tidak terbaca. Angka Romawi harus berdiri sendiri ("XI TKR", bukan "XITKR").
 */
export function uraiKelas(mentah: string, smk: boolean): KelasUrai | null {
  const s = mentah.toUpperCase().replace(/\s+/g, ' ').trim().replace(/^(?:KELAS|KLS)\.?\s*/, '');
  if (!s) return null;
  let tingkat: number | null = null;
  let sisa = s;
  const angka = s.match(/^(\d{1,2})(?!\d)/);
  if (angka) {
    tingkat = Number(angka[1]);
    sisa = s.slice(angka[0].length);
  } else {
    for (const r of ROMAWI) {
      if (s.startsWith(r) && !/^[A-Z]/.test(s.slice(r.length))) {
        tingkat = NILAI_ROMAWI[r]!;
        sisa = s.slice(r.length);
        break;
      }
    }
  }
  if (tingkat === null || tingkat < 1 || tingkat > 12) return null;
  sisa = sisa.replace(/^[\s\-_.]+/, '');
  const peminatan = smk ? (sisa.match(/^([A-Z]{2,20})(?![A-Z0-9])/)?.[1] ?? '') : '';
  return { tingkat: String(tingkat), peminatan, nama_rombel: s };
}

/** Tanggal serial Excel (hari sejak 30-12-1899) menjadi YYYY-MM-DD. */
export function serialKeIso(serial: number): string | null {
  if (!Number.isFinite(serial) || serial < 1 || serial > 100_000) return null;
  const d = new Date(Date.UTC(1899, 11, 30) + Math.floor(serial) * 86_400_000);
  return d.toISOString().slice(0, 10);
}

const jenisKelamin = (v: string): string => {
  const n = v.trim().toUpperCase();
  if (n.startsWith('L')) return 'L';
  if (n.startsWith('P')) return 'P';
  return n;
};

/** Gabungan alamat jalan, RT/RW, dusun, kelurahan, kecamatan, dan kode pos menjadi satu teks `siswa.alamat`. */
function gabungAlamat(r: Record<string, string>): string {
  const kel = (r.kelurahan ?? '').split('/').map((x) => x.trim()).filter(Boolean);
  const rtRw = [r.rt ? `RT ${r.rt}` : '', r.rw ? `RW ${r.rw}` : ''].filter(Boolean).join(' ');
  return [r.alamat, rtRw, r.dusun, [...new Set(kel)].join(' / '), r.kecamatan, r.kode_pos]
    .map((x) => (x ?? '').trim())
    .filter(Boolean)
    .join(', ');
}

/** Hanya menyisakan nomor yang bermakna: Dapodik mengisi "0" atau "-" untuk HP yang tidak ada. */
const bersihkanHp = (v: string): string => (/^[0\-\s.]*$/.test(v) ? '' : v.trim());

export function petakanDapodik(rows: BarisXlsx[], opsi: { smk: boolean }): HasilPetaDapodik {
  const idx = cariBarisJudul(rows);
  const { kolomKe, diabaikan, barisJudul } = petakanKolom(rows, idx);
  const kolomNisn = [...kolomKe].find(([, k]) => k === 'nisn')![0];
  const kolomTanggal = [...kolomKe].find(([, k]) => k === 'tanggal_lahir')![0];

  const baris: BarisDapodik[] = [];
  for (const row of rows.slice(idx + barisJudul)) {
    const mentah: Record<string, string> = {};
    for (const [c, kunci] of kolomKe) {
      const v = (row.sel[c] ?? '').trim();
      if (v) mentah[kunci] = v;
    }
    if (!mentah.nisn && !mentah.nama) continue; // baris kosong atau catatan kaki

    // Excel membuang nol di depan angka: NISN 0102136638 tersimpan 102136638 bila selnya bertipe angka.
    if (mentah.nisn && row.angka.has(kolomNisn)) {
      const polos = mentah.nisn.replace(/\.0+$/, '');
      if (/^\d{1,9}$/.test(polos)) mentah.nisn = polos.padStart(10, '0');
      else mentah.nisn = polos;
    }
    if (mentah.tanggal_lahir && row.angka.has(kolomTanggal)) {
      mentah.tanggal_lahir = serialKeIso(Number(mentah.tanggal_lahir)) ?? mentah.tanggal_lahir;
    }

    const data: Record<string, string> = {};
    for (const kunci of KOLOM_IMPOR_SISWA_DAPODIK) {
      const v = mentah[kunci];
      if (v !== undefined) data[kunci] = v;
    }
    if (data.jk) data.jk = jenisKelamin(data.jk);
    if (data.no_hp) {
      data.no_hp = bersihkanHp(data.no_hp);
      if (!data.no_hp) delete data.no_hp;
    }
    const alamat = gabungAlamat(mentah);
    if (alamat) data.alamat = alamat;
    else delete data.alamat;

    if (data.kelas) {
      const k = uraiKelas(data.kelas, opsi.smk);
      if (k) {
        data.tingkat = k.tingkat;
        data.nama_rombel = k.nama_rombel;
        if (k.peminatan) data.peminatan = k.peminatan;
      }
    }
    baris.push({ no_baris: row.no, data });
  }
  if (baris.length === 0) throw new XlsxError('Berkas hanya berisi judul kolom, tidak ada baris peserta didik');
  return { baris, kolom_diabaikan: diabaikan };
}
