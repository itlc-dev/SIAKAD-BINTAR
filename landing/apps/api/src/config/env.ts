import { existsSync, mkdirSync } from 'node:fs';
import { resolve } from 'node:path';

export interface CmsEnvConfig {
  nodeEnv: string;
  port: number;
  databaseUrl: string;
  jwtSecret: string;
  jwtRefreshSecret: string;
  jwtExpiresIn: string;
  jwtRefreshDays: number;
  uploadDir: string;
  staticOutDir: string;
  assetsDir: string;
  corsOrigins: string[] | false;
}

function repoRoot(): string {
  // apps/api/dist/config -> ../../.. -> root repo, atau cwd jika dijalankan dari root.
  const kandidat = [process.cwd(), resolve(process.cwd(), '../..'), resolve(__dirname, '../../../..')];
  return kandidat.find((d) => existsSync(resolve(d, 'assets-bawaan'))) ?? process.cwd();
}

export function getCmsEnv(): CmsEnvConfig {
  const root = repoRoot();
  const databaseUrl = process.env.CMS_DATABASE_URL ?? '';
  const jwtSecret = process.env.CMS_JWT_SECRET ?? '';
  const jwtRefreshSecret = process.env.CMS_JWT_REFRESH_SECRET ?? '';
  if (!databaseUrl) throw new Error('CMS_DATABASE_URL wajib diisi');
  if (jwtSecret.length < 32 || jwtRefreshSecret.length < 32) {
    throw new Error('CMS_JWT_SECRET dan CMS_JWT_REFRESH_SECRET wajib minimal 32 karakter');
  }

  const uploadDir = resolve(root, process.env.CMS_UPLOAD_DIR ?? './storage/uploads');
  const staticOutDir = resolve(root, process.env.CMS_STATIC_OUT_DIR ?? './storage/site-dist');
  const assetsDir = resolve(root, process.env.CMS_ASSETS_DIR ?? './assets-bawaan');

  mkdirSync(uploadDir, { recursive: true });
  mkdirSync(staticOutDir, { recursive: true });

  const originsRaw = process.env.CMS_CORS_ORIGINS?.trim();
  const corsOrigins = originsRaw ? originsRaw.split(',').map((s) => s.trim()).filter(Boolean) : false;

  return {
    nodeEnv: process.env.NODE_ENV ?? 'development',
    port: Number(process.env.CMS_PORT ?? 3100),
    databaseUrl,
    jwtSecret,
    jwtRefreshSecret,
    jwtExpiresIn: process.env.CMS_JWT_EXPIRES_IN ?? '15m',
    jwtRefreshDays: Number(process.env.CMS_JWT_REFRESH_DAYS ?? 7),
    uploadDir,
    staticOutDir,
    assetsDir,
    corsOrigins,
  };
}
