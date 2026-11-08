import type { JenisImport } from '../../components/ui/ImportWizard';

/** SEMENTARA: kolom templat per jenis menunggu kontrak (GAP-37, ditetapkan Bayu di F2-07 dan dipublikasikan di `GET /import/template/:jenis`). */
export const IMPORT_SISWA: JenisImport = {
  kode: 'siswa',
  label: 'Siswa',
  endpoint: '/siswa/import',
  kolom: ['nisn', 'nis', 'nama_lengkap', 'tempat_lahir', 'tanggal_lahir', 'jenis_kelamin', 'agama', 'tahun_masuk'],
};

export const IMPORT_GURU: JenisImport = {
  kode: 'guru',
  label: 'Guru',
  endpoint: '/guru/import',
  kolom: ['nip', 'nuptk', 'nama_lengkap', 'jabatan', 'status_kepegawaian', 'no_hp', 'email'],
};
