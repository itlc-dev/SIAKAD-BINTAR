/** @type {import('jest').Config} */
// NestJS 12 hanya dikirim sebagai ESM (package.json "type": "module"), jadi Jest dijalankan dalam mode ESM:
// node --experimental-vm-modules jest (lihat script "test"). Catatan di docs/02_arsitektur/LOG_PERBAIKAN.md LP-25.
module.exports = {
  rootDir: '.',
  testEnvironment: 'node',
  roots: ['<rootDir>/src', '<rootDir>/test'],
  testRegex: '.*\\.(spec|e2e-spec)\\.ts$',
  extensionsToTreatAsEsm: ['.ts'],
  transform: { '^.+\\.ts$': ['ts-jest', { tsconfig: 'tsconfig.spec.json', useESM: true, diagnostics: false }] },
  setupFiles: ['<rootDir>/test/setup-env.ts'],
  // Node 20 --experimental-vm-modules menumpuk konteks VM per berkas uji; daur ulang worker mencegah V8 heap OOM di CI.
  // Batas 1024MB (selaras NODE_OPTIONS=4096MB di CI) + diagnostics: false (typecheck sudah dijalankan oleh `pnpm -r typecheck`)
  // mencegah worker terus di-respawn tiap satu berkas uji sehingga CI tidak menyentuh batas timeout 15 menit.
  workerIdleMemoryLimit: '1024MB',
};
