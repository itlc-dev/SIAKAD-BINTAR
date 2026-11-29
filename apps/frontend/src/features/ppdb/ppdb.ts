import type {
  ApiFieldError,
  HasilSeleksi,
  PendaftarPpdbRingkas,
  PersyaratanPpdb,
  StatusPendaftaran,
  StatusPeriodePpdb,
  StatusVerifikasiBerkas,
} from '@siakad/shared-types';
import { HASIL_SELEKSI_LIST, STATUS_PENDAFTARAN_LIST, STATUS_PERIODE_PPDB_LIST, STATUS_VERIFIKASI_BERKAS_LIST } from '@siakad/shared-types';

// Pembantu murni modul PPDB (Gelombang 3 · S1): portal publik `ppdb.` dan layar admin ADM-35/ADM-36.
// Batas dan pola mengikuti `ppdb.dto.ts` di backend; server tetap penentu.

const POLA_TANGGAL = /^\d{4}-\d{2}-\d{2}$/;
/** Nomor ponsel Indonesia, sama dengan `POLA_HP_INDONESIA` di backend. */
export const POLA_HP = /^(\+62|0)8\d{7,12}$/;

export const LABEL_STATUS_PENDAFTARAN: Record<StatusPendaftaran, string> = {
  DAFTAR: 'Terdaftar',
  VERIFIKASI: 'Berkas diperiksa',
  DITERIMA: 'Diterima',
  DITOLAK: 'Tidak diterima',
  DAFTAR_ULANG: 'Daftar ulang',
  MUNDUR: 'Mengundurkan diri',
};

export const WARNA_STATUS_PENDAFTARAN: Record<StatusPendaftaran, string> = {
  DAFTAR: 'secondary',
  VERIFIKASI: 'info',
  DITERIMA: 'success',
  DITOLAK: 'danger',
  DAFTAR_ULANG: 'primary',
  MUNDUR: 'dark',
};

/** Pesan tindak lanjut di halaman lacak. Lacak hanya mengembalikan status, tanpa biodata (PUB-04). */
export const PESAN_LACAK: Record<StatusPendaftaran, string> = {
  DAFTAR: 'Pendaftaran Anda sudah kami terima dan menunggu pemeriksaan berkas.',
  VERIFIKASI: 'Berkas Anda sedang diperiksa oleh sekolah.',
  DITERIMA: 'Selamat, Anda diterima. Tunggu informasi daftar ulang dari sekolah.',
  DITOLAK: 'Mohon maaf, Anda belum diterima pada periode ini.',
  DAFTAR_ULANG: 'Pendaftaran ulang Anda sudah tercatat. Selamat bergabung.',
  MUNDUR: 'Pendaftaran ini tercatat sebagai pengunduran diri.',
};

export const LABEL_STATUS_PERIODE: Record<StatusPeriodePpdb, string> = {
  DRAFT: 'Draf',
  DIBUKA: 'Dibuka',
  DITUTUP: 'Ditutup',
  SELESAI: 'Selesai',
};

export const WARNA_STATUS_PERIODE: Record<StatusPeriodePpdb, string> = {
  DRAFT: 'secondary',
  DIBUKA: 'success',
  DITUTUP: 'warning',
  SELESAI: 'dark',
};

export const LABEL_VERIFIKASI: Record<StatusVerifikasiBerkas, string> = { PENDING: 'Menunggu', VALID: 'Valid', DITOLAK: 'Ditolak' };
export const WARNA_VERIFIKASI: Record<StatusVerifikasiBerkas, string> = { PENDING: 'secondary', VALID: 'success', DITOLAK: 'danger' };
export const LABEL_HASIL: Record<HasilSeleksi, string> = { DITERIMA: 'Diterima', DITOLAK: 'Ditolak', CADANGAN: 'Cadangan' };

const opsi = <K extends string>(daftar: readonly K[], label: Record<K, string>) => daftar.map((v) => ({ value: v, label: label[v] }));
export const PILIHAN_STATUS_PENDAFTARAN = opsi(STATUS_PENDAFTARAN_LIST, LABEL_STATUS_PENDAFTARAN);
export const PILIHAN_STATUS_PERIODE = opsi(STATUS_PERIODE_PPDB_LIST, LABEL_STATUS_PERIODE);
export const PILIHAN_VERIFIKASI = opsi(STATUS_VERIFIKASI_BERKAS_LIST, LABEL_VERIFIKASI);
export const PILIHAN_HASIL = opsi(HASIL_SELEKSI_LIST, LABEL_HASIL);

// ───────────────────────────── Periode ─────────────────────────────

/** Periode tampil di portal publik hanya selama hari ini berada di antara tanggal buka dan tutup (inklusif). */
export const periodeMasihBerlaku = (p: { tgl_buka: string; tgl_tutup: string }, hari: string): boolean => p.tgl_buka <= hari && hari <= p.tgl_tutup;

/** Sisa hari sampai tutup (0 = hari terakhir), `null` bila sudah lewat. Dihitung dengan UTC agar tidak bergeser zona waktu. */
export function sisaHari(tglTutup: string, hari: string): number | null {
  const [y1, m1, d1] = hari.split('-').map(Number) as [number, number, number];
  const [y2, m2, d2] = tglTutup.split('-').map(Number) as [number, number, number];
  const selisih = Math.round((Date.UTC(y2, m2 - 1, d2) - Date.UTC(y1, m1 - 1, d1)) / 86_400_000);
  return selisih < 0 ? null : selisih;
}

/** Transisi status periode yang ditawarkan UI (alur server: DRAFT → DIBUKA → DITUTUP → SELESAI; DITUTUP boleh dibuka lagi). */
export function aksiStatusPeriode(status: StatusPeriodePpdb): { ke: StatusPeriodePpdb; label: string; konfirmasi: string }[] {
  switch (status) {
    case 'DRAFT':
      return [{ ke: 'DIBUKA', label: 'Buka pendaftaran', konfirmasi: 'Periode akan tampil di portal pendaftaran publik. Buka sekarang?' }];
    case 'DIBUKA':
      return [{ ke: 'DITUTUP', label: 'Tutup', konfirmasi: 'Calon siswa tidak dapat mendaftar atau mengunggah berkas lagi. Tutup periode?' }];
    case 'DITUTUP':
      return [
        { ke: 'DIBUKA', label: 'Buka kembali', konfirmasi: 'Periode akan dibuka kembali untuk pendaftar. Lanjutkan?' },
        { ke: 'SELESAI', label: 'Selesaikan', konfirmasi: 'Periode ditandai selesai dan tidak dapat dibuka lagi. Lanjutkan?' },
      ];
    default:
      return [];
  }
}

export interface FormPeriodeNilai {
  tahun_ajaran: string;
  nama_periode: string;
  tgl_buka: string;
  tgl_tutup: string;
  kuota: string;
  persyaratan: PersyaratanPpdb[];
}

export const FORM_PERIODE_AWAL: FormPeriodeNilai = { tahun_ajaran: '', nama_periode: '', tgl_buka: '', tgl_tutup: '', kuota: '', persyaratan: [] };

/** Persyaratan bawaan yang umum dipakai sekolah; admin dapat menambah, mengubah, atau menghapusnya. */
export const SARAN_PERSYARATAN: PersyaratanPpdb[] = [
  { jenis_berkas: 'AKTA_LAHIR', nama: 'Akta kelahiran', wajib: true },
  { jenis_berkas: 'KARTU_KELUARGA', nama: 'Kartu keluarga', wajib: true },
  { jenis_berkas: 'IJAZAH', nama: 'Ijazah / SKL', wajib: false },
  { jenis_berkas: 'PAS_FOTO', nama: 'Pas foto', wajib: false },
];

/** `Akta Lahir` → `AKTA_LAHIR`: huruf besar, angka, garis bawah, maksimal 30 (pola `PersyaratanDto`). */
export const kodeBerkas = (nama: string): string =>
  nama.trim().toUpperCase().replace(/[^A-Z0-9]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 30);

export function validasiPeriode(n: FormPeriodeNilai): ApiFieldError[] {
  const galat: ApiFieldError[] = [];
  if (!/^\d{4}\/\d{4}$/.test(n.tahun_ajaran.trim())) galat.push({ field: 'tahun_ajaran', message: 'Tahun ajaran berbentuk 2026/2027' });
  const nama = n.nama_periode.trim();
  if (!nama) galat.push({ field: 'nama_periode', message: 'Nama periode wajib diisi' });
  else if (nama.length > 100) galat.push({ field: 'nama_periode', message: 'Nama periode maksimal 100 karakter' });
  const bukaSah = POLA_TANGGAL.test(n.tgl_buka);
  const tutupSah = POLA_TANGGAL.test(n.tgl_tutup);
  if (!bukaSah) galat.push({ field: 'tgl_buka', message: 'Tanggal buka wajib diisi' });
  if (!tutupSah) galat.push({ field: 'tgl_tutup', message: 'Tanggal tutup wajib diisi' });
  if (bukaSah && tutupSah && n.tgl_tutup < n.tgl_buka) galat.push({ field: 'tgl_tutup', message: 'Tanggal tutup tidak boleh sebelum tanggal buka' });
  const kuota = Number(n.kuota.trim());
  if (n.kuota.trim() === '' || !Number.isInteger(kuota) || kuota < 0 || kuota > 100_000) {
    galat.push({ field: 'kuota', message: 'Kuota berupa bilangan bulat 0 sampai 100.000' });
  }
  if (n.persyaratan.length > 20) galat.push({ field: 'persyaratan', message: 'Persyaratan maksimal 20 berkas' });
  const lihat = new Set<string>();
  for (const s of n.persyaratan) {
    if (!/^[A-Z0-9_]{1,30}$/.test(s.jenis_berkas)) galat.push({ field: 'persyaratan', message: `Kode berkas "${s.jenis_berkas || '(kosong)'}" tidak valid` });
    else if (lihat.has(s.jenis_berkas)) galat.push({ field: 'persyaratan', message: `Kode berkas "${s.jenis_berkas}" dipakai dua kali` });
    lihat.add(s.jenis_berkas);
    const nm = s.nama.trim();
    if (!nm || nm.length > 100) galat.push({ field: 'persyaratan', message: `Nama berkas ${s.jenis_berkas || '(kosong)'} wajib diisi, maksimal 100 karakter` });
  }
  return galat;
}

export function keBodyPeriode(n: FormPeriodeNilai) {
  return {
    tahun_ajaran: n.tahun_ajaran.trim(),
    nama_periode: n.nama_periode.trim(),
    tgl_buka: n.tgl_buka,
    tgl_tutup: n.tgl_tutup,
    kuota: Number(n.kuota.trim()),
    persyaratan: n.persyaratan.map((s) => ({ jenis_berkas: s.jenis_berkas, nama: s.nama.trim(), wajib: s.wajib })),
  };
}

// ───────────────────────────── Pendaftaran publik ─────────────────────────────

/** Isian wizard pendaftaran (PUB-03). Disimpan di `sessionStorage`, bukan `localStorage`, karena memuat NIK. */
export interface FormDaftarNilai {
  nama_lengkap: string;
  nisn: string;
  nik: string;
  tempat_lahir: string;
  tanggal_lahir: string;
  jenis_kelamin: '' | 'L' | 'P';
  agama: string;
  alamat: string;
  asal_sekolah: string;
  nama_ayah: string;
  pekerjaan_ayah: string;
  nama_ibu: string;
  pekerjaan_ibu: string;
  no_hp_ortu: string;
}

export const FORM_DAFTAR_AWAL: FormDaftarNilai = {
  nama_lengkap: '', nisn: '', nik: '', tempat_lahir: '', tanggal_lahir: '', jenis_kelamin: '', agama: '', alamat: '',
  asal_sekolah: '', nama_ayah: '', pekerjaan_ayah: '', nama_ibu: '', pekerjaan_ibu: '', no_hp_ortu: '',
};

/** Bidang tiap langkah wizard, untuk kembali ke langkah yang memuat galat server. */
export const BIDANG_LANGKAH: Record<1 | 2, (keyof FormDaftarNilai)[]> = {
  1: ['nama_lengkap', 'nisn', 'nik', 'tempat_lahir', 'tanggal_lahir', 'jenis_kelamin', 'agama', 'alamat', 'asal_sekolah'],
  2: ['nama_ayah', 'pekerjaan_ayah', 'nama_ibu', 'pekerjaan_ibu', 'no_hp_ortu'],
};

/** Langkah terkecil yang memuat salah satu galat; `3` bila tidak ada yang cocok (mis. captcha). */
export function langkahDariGalat(galat: ApiFieldError[]): 1 | 2 | 3 {
  for (const langkah of [1, 2] as const) {
    if (galat.some((e) => (BIDANG_LANGKAH[langkah] as string[]).includes(e.field))) return langkah;
  }
  return 3;
}

const kosong = (v: string) => v.trim() === '';

export function validasiLangkah(langkah: 1 | 2, n: FormDaftarNilai, hari: string): ApiFieldError[] {
  const g: ApiFieldError[] = [];
  const wajib = (f: keyof FormDaftarNilai, label: string, maks: number) => {
    const v = n[f].trim();
    if (!v) g.push({ field: f, message: `${label} wajib diisi` });
    else if (v.length > maks) g.push({ field: f, message: `${label} maksimal ${maks} karakter` });
  };
  const opsional = (f: keyof FormDaftarNilai, label: string, maks: number) => {
    if (n[f].trim().length > maks) g.push({ field: f, message: `${label} maksimal ${maks} karakter` });
  };
  if (langkah === 1) {
    wajib('nama_lengkap', 'Nama lengkap', 150);
    if (!kosong(n.nisn) && !/^\d{10}$/.test(n.nisn.trim())) g.push({ field: 'nisn', message: 'NISN harus 10 digit angka' });
    if (!/^\d{16}$/.test(n.nik.trim())) g.push({ field: 'nik', message: 'NIK harus 16 digit angka' });
    wajib('tempat_lahir', 'Tempat lahir', 100);
    if (!POLA_TANGGAL.test(n.tanggal_lahir)) g.push({ field: 'tanggal_lahir', message: 'Tanggal lahir wajib diisi' });
    else if (n.tanggal_lahir > hari) g.push({ field: 'tanggal_lahir', message: 'Tanggal lahir tidak boleh di masa depan' });
    if (n.jenis_kelamin === '') g.push({ field: 'jenis_kelamin', message: 'Jenis kelamin wajib dipilih' });
    wajib('agama', 'Agama', 20);
    wajib('alamat', 'Alamat', 500);
    opsional('asal_sekolah', 'Asal sekolah', 150);
  } else {
    opsional('nama_ayah', 'Nama ayah', 150);
    opsional('pekerjaan_ayah', 'Pekerjaan ayah', 100);
    opsional('nama_ibu', 'Nama ibu', 150);
    opsional('pekerjaan_ibu', 'Pekerjaan ibu', 100);
    if (!POLA_HP.test(n.no_hp_ortu.trim())) g.push({ field: 'no_hp_ortu', message: 'Nomor HP orang tua: nomor Indonesia 08… atau +628…' });
  }
  return g;
}

/** Body `POST /ppdb/pendaftar`. Isian opsional yang kosong dibuang (DTO menolak string kosong). */
export function keBodyDaftar(idPeriode: string, n: FormDaftarNilai, captchaToken?: string) {
  const opsional = (v: string) => (v.trim() ? v.trim() : undefined);
  return {
    id_ppdb_periode: idPeriode,
    nama_lengkap: n.nama_lengkap.trim(),
    nik: n.nik.trim(),
    tempat_lahir: n.tempat_lahir.trim(),
    tanggal_lahir: n.tanggal_lahir,
    jenis_kelamin: n.jenis_kelamin,
    agama: n.agama.trim(),
    alamat: n.alamat.trim(),
    no_hp_ortu: n.no_hp_ortu.trim(),
    ...(opsional(n.nisn) ? { nisn: n.nisn.trim() } : {}),
    ...(opsional(n.nama_ayah) ? { nama_ayah: n.nama_ayah.trim() } : {}),
    ...(opsional(n.nama_ibu) ? { nama_ibu: n.nama_ibu.trim() } : {}),
    ...(opsional(n.pekerjaan_ayah) ? { pekerjaan_ayah: n.pekerjaan_ayah.trim() } : {}),
    ...(opsional(n.pekerjaan_ibu) ? { pekerjaan_ibu: n.pekerjaan_ibu.trim() } : {}),
    ...(opsional(n.asal_sekolah) ? { asal_sekolah: n.asal_sekolah.trim() } : {}),
    ...(captchaToken ? { captcha_token: captchaToken } : {}),
  };
}

/** Berkas persyaratan: PDF, JPG, PNG, maksimal 10 MB (sama dengan `StorageService`). Mengembalikan pesan galat atau `null`. */
export const MAKS_BYTE_BERKAS = 10 * 1024 * 1024;
export const TIPE_BERKAS_DIIZINKAN = ['application/pdf', 'image/jpeg', 'image/png'];
export function periksaBerkas(f: { type: string; size: number }): string | null {
  if (!TIPE_BERKAS_DIIZINKAN.includes(f.type)) return 'Hanya PDF, JPG, PNG, maksimal 10 MB';
  if (f.size <= 0) return 'Berkas kosong';
  if (f.size > MAKS_BYTE_BERKAS) return 'Hanya PDF, JPG, PNG, maksimal 10 MB';
  return null;
}

/** Form unggah: `jenis_berkas` WAJIB ditambahkan sebelum `file` (server membaca aliran multipart berurutan). */
export function buatFormBerkas(jenis: string, file: Blob, namaFile: string): FormData {
  const fd = new FormData();
  fd.append('jenis_berkas', jenis);
  fd.append('file', file, namaFile);
  return fd;
}

export function validasiLacak(noPendaftaran: string, tanggalLahir: string): ApiFieldError[] {
  const g: ApiFieldError[] = [];
  const no = noPendaftaran.trim();
  if (!no) g.push({ field: 'no_pendaftaran', message: 'Nomor pendaftaran wajib diisi' });
  else if (no.length > 30) g.push({ field: 'no_pendaftaran', message: 'Nomor pendaftaran maksimal 30 karakter' });
  if (!POLA_TANGGAL.test(tanggalLahir)) g.push({ field: 'tanggal_lahir', message: 'Tanggal lahir wajib diisi' });
  return g;
}

/** Berkas wajib yang belum terunggah, untuk pengingat setelah mendaftar. */
export const berkasWajibBelumAda = (persyaratan: PersyaratanPpdb[], terunggah: ReadonlySet<string>): PersyaratanPpdb[] =>
  persyaratan.filter((s) => s.wajib && !terunggah.has(s.jenis_berkas));

// ───────────────────────────── Admin pendaftar ─────────────────────────────

/** "3/4 valid" bila ada berkas diminta, "-" bila periode tanpa persyaratan. */
export const labelKelengkapan = (p: Pick<PendaftarPpdbRingkas, 'berkas_valid' | 'berkas_diminta' | 'berkas_terunggah'>): string =>
  p.berkas_diminta === 0 ? '-' : `${p.berkas_valid}/${p.berkas_diminta} valid`;

/** Pendaftar yang masih diproses: berkas masih bisa diverifikasi dan seleksi masih bisa diubah. */
export const masihDiproses = (s: StatusPendaftaran): boolean => s === 'DAFTAR' || s === 'VERIFIKASI';

/** Finalisasi (jadikan siswa) hanya untuk pendaftar `DITERIMA`; sesudahnya status menjadi `DAFTAR_ULANG`. */
export const bolehFinalisasi = (s: StatusPendaftaran): boolean => s === 'DITERIMA';

export function validasiVerifikasiBerkas(status: StatusVerifikasiBerkas, catatan: string): string | null {
  if (status === 'DITOLAK' && catatan.trim().length === 0) return 'Catatan wajib diisi bila berkas ditolak';
  if (catatan.trim().length > 255) return 'Catatan maksimal 255 karakter';
  return null;
}

/** Body seleksi: nilai kosong tidak dikirim; catatan kosong dibuang. */
export function validasiSeleksi(nilai: string, catatan: string): ApiFieldError[] {
  const g: ApiFieldError[] = [];
  const t = nilai.trim().replace(',', '.');
  if (t !== '') {
    const n = Number(t);
    if (Number.isNaN(n) || n < 0 || n > 100) g.push({ field: 'nilai_seleksi', message: 'Nilai berupa angka 0 sampai 100' });
    else if (!/^\d+(\.\d{1,2})?$/.test(t)) g.push({ field: 'nilai_seleksi', message: 'Nilai maksimal dua angka desimal' });
  }
  if (catatan.trim().length > 1000) g.push({ field: 'catatan', message: 'Catatan maksimal 1000 karakter' });
  return g;
}

export function keBodySeleksi(nilai: string, hasil: HasilSeleksi, catatan: string) {
  const t = nilai.trim().replace(',', '.');
  return {
    hasil,
    ...(t !== '' ? { nilai_seleksi: Number(t) } : {}),
    ...(catatan.trim() ? { catatan: catatan.trim() } : {}),
  };
}

export function validasiFinalisasi(nis: string, nisn: string): ApiFieldError[] {
  const g: ApiFieldError[] = [];
  const n = nis.trim();
  if (!n) g.push({ field: 'nis', message: 'NIS wajib diisi' });
  else if (n.length > 20) g.push({ field: 'nis', message: 'NIS maksimal 20 karakter' });
  if (nisn.trim() !== '' && !/^\d{10}$/.test(nisn.trim())) g.push({ field: 'nisn', message: 'NISN harus 10 digit angka' });
  return g;
}
