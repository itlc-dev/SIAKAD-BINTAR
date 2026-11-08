/// <reference types="vitest/config" />
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

export default defineConfig({
  plugins: [react()],
  // Uji murni tanpa DOM (USL-008: hanya Vitest). Komponen diuji lewat renderToStaticMarkup, fungsi murni langsung.
  test: { environment: 'node', include: ['src/**/*.test.{ts,tsx}'] },
  // .env ada di root repo (PLAN frontend §3).
  envDir: '../../',
  // LP-16: @siakad/shared-types dikompilasi ke CommonJS dan di-link (workspace), jadi Vite dev tidak mem-pre-bundle-nya
  // dan browser menerima `exports`/`require` mentah. `include` memaksa konversi ke ESM. `vite build` tidak butuh ini.
  optimizeDeps: { include: ['@siakad/shared-types'] },
  css: {
    preprocessorOptions: {
      scss: {
        // CoreUI 5 masih memakai @import dan fungsi Sass lama. Peringatannya berasal dari paket, bukan dari kode kita.
        quietDeps: true,
        silenceDeprecations: ['import', 'global-builtin', 'color-functions', 'if-function'],
      },
    },
  },
});
