import type {
  ApiFieldError,
  CreatePrestasiRequest,
  JenisPrestasi,
  PrestasiSiswaItem,
  Role,
  TingkatPrestasi,
  UpdatePrestasiRequest,
} from '@siakad/shared-types';
import { JENIS_PRESTASI_LIST, TINGKAT_PRESTASI_LIST } from '@siakad/shared-types';

/** Batas sama dengan `CreatePrestasiDto` di backend (modul `prestasi`, N12). */
export const MIN_NAMA = 2;
export const MAKS_NAMA = 200;
export const MAKS_KETERANGAN = 1000;

export const LABEL_JENIS: Record<JenisPrestasi, string> = { AKADEMIK: 'Akademik', NON_AKADEMIK: 'Non-akademik' };
export const WARNA_JENIS: Record<JenisPrestasi, string> = { AKADEMIK: 'primary', NON_AKADEMIK: 'success' };

export const LABEL_TINGKAT: Record<TingkatPrestasi, string> = {
  SEKOLAH: 'Sekolah',
  KECAMATAN: 'Kecamatan',
  KABUPATEN: 'Kabupaten/Kota',
  PROVINSI: 'Provinsi',
  NASIONAL: 'Nasional',
  INTERNASIONAL: 'Internasional',
};

/** Makin tinggi tingkat, makin pekat warnanya: SEKOLAH netral, INTERNASIONAL paling menonjol. */
export const WARNA_TINGKAT: Record<TingkatPrestasi, string> = {
  SEKOLAH: 'secondary',
  KECAMATAN: 'info',
  KABUPATEN: 'info',
  PROVINSI: 'warning',
  NASIONAL: 'danger',
  INTERNASIONAL: 'dark',
};

export const PILIHAN_JENIS = JENIS_PRESTASI_LIST.map((v) => ({ value: v, label: LABEL_JENIS[v] }));
export const PILIHAN_TINGKAT = TINGKAT_PRESTASI_LIST.map((v) => ({ value: v, label: LABEL_TINGKAT[v] }));

/** Tambah dan ubah: AJ, TU, wali kelas, Guru BK (`@Roles` POST/PATCH di backend). */
export const bolehTulisPrestasi = (roles: Role[]): boolean =>
  roles.some((r) => r === 'ADMIN_JENJANG' || r === 'STAF_TU' || r === 'WALI_KELAS' || r === 'GURU_BK');

/** Hapus: hanya AJ dan TU (`@Roles` DELETE di backend). */
export const bolehHapusPrestasi = (roles: Role[]): boolean => roles.some((r) => r === 'ADMIN_JENJANG' || r === 'STAF_TU');

export interface FormPrestasiNilai {
  id_siswa: string;
  id_semester: string;
  jenis: JenisPrestasi;
  nama: string;
  tingkat: TingkatPrestasi;
  keterangan: string;
}

export const formAwal = (idSemesterAktif = ''): FormPrestasiNilai => ({
  id_siswa: '',
  id_semester: idSemesterAktif,
  jenis: 'NON_AKADEMIK',
  nama: '',
  tingkat: 'SEKOLAH',
  keterangan: '',
});

export const dariItemKeForm = (p: PrestasiSiswaItem): FormPrestasiNilai => ({
  id_siswa: p.id_siswa,
  id_semester: p.id_semester,
  jenis: p.jenis,
  nama: p.nama,
  tingkat: p.tingkat,
  keterangan: p.keterangan ?? '',
});

/** Pemeriksaan sisi klien sebelum kirim; server tetap memvalidasi ulang (termasuk kepemilikan rombel wali kelas). */
export function validasiPrestasi(n: FormPrestasiNilai, mode: 'tambah' | 'ubah'): ApiFieldError[] {
  const galat: ApiFieldError[] = [];
  if (mode === 'tambah' && !n.id_siswa) galat.push({ field: 'id_siswa', message: 'Pilih siswa' });
  if (!n.id_semester) galat.push({ field: 'id_semester', message: 'Pilih semester' });
  const nama = n.nama.trim();
  if (nama.length < MIN_NAMA) galat.push({ field: 'nama', message: `Nama prestasi minimal ${MIN_NAMA} karakter` });
  else if (nama.length > MAKS_NAMA) galat.push({ field: 'nama', message: `Nama prestasi maksimal ${MAKS_NAMA} karakter` });
  if (n.keterangan.trim().length > MAKS_KETERANGAN) {
    galat.push({ field: 'keterangan', message: `Keterangan maksimal ${MAKS_KETERANGAN} karakter` });
  }
  return galat;
}

export function keBodyBuatPrestasi(n: FormPrestasiNilai): CreatePrestasiRequest {
  const keterangan = n.keterangan.trim();
  return {
    id_siswa: n.id_siswa,
    id_semester: n.id_semester,
    jenis: n.jenis,
    nama: n.nama.trim(),
    tingkat: n.tingkat,
    ...(keterangan ? { keterangan } : {}),
  };
}

/** Siswa tidak dapat dipindahkan; keterangan yang dikosongkan dikirim `null` agar benar-benar terhapus. */
export const keBodyUbahPrestasi = (n: FormPrestasiNilai): UpdatePrestasiRequest => ({
  id_semester: n.id_semester,
  jenis: n.jenis,
  nama: n.nama.trim(),
  tingkat: n.tingkat,
  keterangan: n.keterangan.trim() || null,
});

/** "Semester Ganjil 2026/2027" dari data respons prestasi. */
export const labelSemesterPrestasi = (p: Pick<PrestasiSiswaItem, 'nama_semester' | 'tahun_ajaran'>): string =>
  `${p.nama_semester} ${p.tahun_ajaran}`;

/** "Budi (1001)" atau nama saja bila NIS kosong. */
export const labelSiswaPrestasi = (p: Pick<PrestasiSiswaItem, 'nama_siswa' | 'nis'>): string =>
  p.nis ? `${p.nama_siswa} (${p.nis})` : p.nama_siswa;
