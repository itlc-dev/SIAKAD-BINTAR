/** Validasi env saat boot. Pesan menyebut nama variabel, bukan "Invalid URL" (LP-10). */
const WAJIB = ['DATABASE_URL'] as const;
const WAJIB_PRODUKSI = ['REDIS_URL', 'JWT_ACCESS_SECRET', 'JWT_REFRESH_SECRET', 'HMAC_SIGNATURE_SECRET', 'CORS_ORIGINS', 'PUBLIC_API_URL', 'NIK_ENCRYPTION_KEY', 'NIK_HMAC_KEY'] as const;

export function validateEnv(env: NodeJS.ProcessEnv = process.env): void {
  const names: string[] = [...WAJIB];
  if (env.NODE_ENV === 'production') names.push(...WAJIB_PRODUKSI);
  const kosong = names.filter((n) => !env[n]?.trim());
  if (kosong.length) {
    throw new Error(`Variabel env belum diisi: ${kosong.join(', ')}. Salin .env.example ke .env (lihat docs/01_panduan/PANDUAN_INSTALASI_LOKAL.pdf).`);
  }
  try {
    new URL(env.DATABASE_URL!);
  } catch {
    throw new Error('DATABASE_URL bukan URL yang valid. Contoh: postgresql://siakad:siakad_dev@localhost:5432/siakad_dev');
  }
}

/** Mengurai CORS_ORIGINS dipisah koma, memangkas spasi, dan membuang entri kosong. */
export function bacaCorsOrigins(raw: string | undefined): string[] | false {
  const daftar = (raw ?? '').split(',').map((s) => s.trim()).filter(Boolean);
  return daftar.length ? daftar : false;
}
