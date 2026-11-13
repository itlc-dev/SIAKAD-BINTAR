import { KOLOM_IMPOR_SISWA } from '@siakad/shared-types';
import type { JenisImport } from '../../components/ui/ImportWizard';

/**
 * Jenis impor yang didukung `POST /import/batch` (`JENIS_IMPOR_LIST` di shared-types): hanya SISWA. Impor guru belum ada di
 * backend, jadi tidak ada `IMPORT_GURU` dan halaman Guru tidak menampilkan tombol Import (BUG-007).
 * Kolom templat = `KOLOM_IMPOR_SISWA`, header baku backend.
 */
export const IMPORT_SISWA: JenisImport = {
  kode: 'siswa',
  label: 'Siswa',
  jenis: 'SISWA',
  kolom: [...KOLOM_IMPOR_SISWA],
};
