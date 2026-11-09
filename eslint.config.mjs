// ESLint 9 (flat config). Aturan menegakkan docs/02_arsitektur/LOG_PERBAIKAN.md §3.2 (lapisan modul) dan §4 (aturan AI).
import importPlugin from 'eslint-plugin-import';
import tseslint from 'typescript-eslint';

// L1 = shared kernel (boleh dipakai semua modul). L2 = modul fitur (tidak boleh saling import).
const KERNEL = ['auth', 'audit', 'storage', 'queue', 'health', 'user'];
const FITUR = ['absensi', 'arsip', 'guru', 'inventaris', 'jadwal', 'keuangan', 'kelas', 'kurikulum', 'penilaian', 'perpustakaan',
  'pengaduan', 'ppdb', 'rapor', 'scheduler', 'siswa', 'surat', 'ujian'];
const dir = (m) => `./apps/backend/src/modules/${m}`;

const zonaFitur = FITUR.map((f) => ({
  target: dir(f),
  from: FITUR.filter((x) => x !== f).map(dir),
  message: `Modul fitur "${f}" dilarang meng-import modul fitur lain (docs/02_arsitektur/LOG_PERBAIKAN.md LP-06). Baca tabelnya lewat this.tenant.db.`,
}));
const zonaKernel = KERNEL.map((k) => ({
  target: dir(k),
  from: FITUR.map(dir),
  message: `Modul kernel "${k}" (L1) dilarang meng-import modul fitur (L2).`,
}));

export default tseslint.config(
  { ignores: ['**/dist/**', '**/node_modules/**', 'apps/backend/src/generated/**', 'graphify-out/**'] },
  ...tseslint.configs.recommended,
  {
    files: ['apps/**/*.ts', 'packages/**/*.ts'],
    plugins: { import: importPlugin },
    settings: {
      'import/parsers': { '@typescript-eslint/parser': ['.ts'] },
      'import/resolver': { node: { extensions: ['.js', '.ts'] } },
    },
    rules: {
      'import/no-cycle': 'error',
      // basePath dikunci ke folder config ini, kalau tidak path zona dibaca relatif ke cwd (beda tiap paket).
      'import/no-restricted-paths': ['error', { basePath: import.meta.dirname, zones: [...zonaFitur, ...zonaKernel] }],
      '@typescript-eslint/no-explicit-any': 'error',
      '@typescript-eslint/ban-ts-comment': ['error', { 'ts-expect-error': 'allow-with-description', minimumDescriptionLength: 10 }],
      '@typescript-eslint/no-unused-vars': ['error', { argsIgnorePattern: '^_', varsIgnorePattern: '^_' }],
    },
  },
);
