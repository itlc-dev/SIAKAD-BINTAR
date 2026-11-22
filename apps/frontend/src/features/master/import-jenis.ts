import { KOLOM_IMPOR_SISWA } from '@siakad/shared-types';
import type { JenisImport } from '../../components/ui/ImportWizard';

/**
 * Jenis impor yang didukung `POST /import/batch` (`JENIS_IMPOR_LIST` di shared-types): SISWA (CSV) dan SISWA_DAPODIK (xlsx). Impor guru belum ada di
 * backend, jadi tidak ada `IMPORT_GURU` dan halaman Guru tidak menampilkan tombol Import (BUG-007).
 * Kolom templat = `KOLOM_IMPOR_SISWA`, header baku backend.
 */
export const IMPORT_SISWA: JenisImport = {
  kode: 'siswa',
  label: 'Siswa',
  jenis: 'SISWA',
  kolom: [...KOLOM_IMPOR_SISWA],
};

/**
 * Impor "Daftar Peserta Didik" hasil unduhan Dapodik (.xlsx), berlaku di semua unit jenjang. Tidak ada templat: berkasnya dibuat Dapodik,
 * dan pemetaan kolomnya ada di backend (`import/dapodik.ts`). NIK tidak dibaca. Siswa ditempatkan ke rombel semester aktif sesuai kolom kelas.
 */
export const IMPORT_SISWA_DAPODIK: JenisImport = {
  kode: 'siswa-dapodik',
  label: 'Siswa dari Dapodik',
  jenis: 'SISWA_DAPODIK',
  kolom: [],
  format: 'xlsx',
  petunjuk:
    'Unggah berkas Excel (.xlsx) hasil unduhan "Daftar Peserta Didik" dari Dapodik. Semua baris diperiksa dulu dan hasilnya ditampilkan sebelum ' +
    'data disimpan. NIK tidak dibaca. Siswa ditempatkan ke rombel semester aktif sesuai kolom kelas; siswa yang sudah punya rombel tidak dipindahkan.',
};
