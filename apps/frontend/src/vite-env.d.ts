/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** Ditanam saat build (DEPLOYMENT.md §3.4). */
  readonly VITE_API_BASE_URL: string;
  /** Hanya dev: SD, SMP, MTS, SMA, SMKTR, SMKBM, atau YAYASAN saat dibuka dari localhost. */
  readonly VITE_DEV_JENJANG?: string;
  /** Hanya dev: "true" menyalakan mock MSW. */
  readonly VITE_ENABLE_MSW?: string;
  /** "false" sampai Google Workspace disetujui (GAP-03). */
  readonly VITE_GOOGLE_SSO?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
