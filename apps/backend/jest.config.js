/** @type {import('jest').Config} */
// NestJS 12 hanya dikirim sebagai ESM (package.json "type": "module"), jadi Jest dijalankan dalam mode ESM:
// node --experimental-vm-modules jest (lihat script "test"). Catatan di docs/02_arsitektur/LOG_PERBAIKAN.md LP-25.
module.exports = {
  rootDir: '.',
  testEnvironment: 'node',
  roots: ['<rootDir>/src', '<rootDir>/test'],
  testRegex: '.*\\.(spec|e2e-spec)\\.ts$',
  extensionsToTreatAsEsm: ['.ts'],
  transform: { '^.+\\.ts$':['ts-jest', { tsconfig: 'tsconfig.spec.json', useESM: true }] },
  setupFiles: ['<rootDir>/test/setup-env.ts'],
};
