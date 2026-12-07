// Berdasarkan CLAUDE.md §2.5 (docs/02_arsitektur/LOG_PERBAIKAN.md LP-08). Dua penyimpangan:
// 1. Folder sql/ yang belum ada dilewati dengan pesan, bukan error, supaya `pnpm db:deploy` bisa dijalankan
//    sebelum Vasha membuat file SQL pertama.
// 2. Prisma CLI dipanggil lewat execFileSync (tanpa shell). Versi `execSync` dengan string perintah rusak jika
//    password di DATABASE_URL berisi tanda kutip atau `$`, dan membuka celah injeksi perintah.
import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';

const prismaCli = createRequire(import.meta.url).resolve('prisma/build/index.js');

// SMK dipecah menjadi dua sekolah: smktr (SMK lama) dan smkbm. `demo` = sekolah fiktif untuk demo dan presentasi (schema ada di semua
// lingkungan tetapi kosong kecuali diisi database/seeds/demo). Nama schema = `schema_<kode jenjang huruf kecil>`.
const JENJANG = ['sd', 'smp', 'mts', 'sma', 'smktr', 'smkbm', 'demo'];
// Role siakad_owner (pemilik objek) lewat DATABASE_URL_DEPLOY. Fallback ke DATABASE_URL (role siakad_app, tanpa hak
// DDL) hanya untuk laptop yang belum menjalankan database/bootstrap/00_bootstrap.sql. String kosong dianggap belum diisi.
const base = process.env.DATABASE_URL_DEPLOY || process.env.DATABASE_URL;
if (!base) {
  console.error('DATABASE_URL_DEPLOY (atau DATABASE_URL) belum diisi. Salin .env.example ke .env, lalu jalankan: node --env-file=.env database/scripts/deploy.mjs');
  process.exit(1);
}
console.log(`db:deploy sebagai ${decodeURIComponent(new URL(base).username)}${process.env.DATABASE_URL_DEPLOY ? '' : ' (fallback DATABASE_URL)'}`);
const root = process.env.DB_DIR ?? 'database';
const urlFor = (schema) => {
  const url = new URL(base);
  // BUG-048: `localhost` di-resolve ke ::1 dulu dan menunggu ±2 detik per koneksi baru (port DB hanya di IPv4). Tiap
  // `prisma db execute` membuka koneksi baru, jadi satu deploy penuh memakan ±5 menit. Pakai 127.0.0.1.
  if (url.hostname === 'localhost') url.hostname = '127.0.0.1';
  url.searchParams.set('schema', schema);
  return url.toString();
};
const prisma = (args, env = {}) =>
  execFileSync(process.execPath, [prismaCli, ...args], {
    stdio: ['ignore', 'ignore', 'inherit'],
    env: { ...process.env, ...env },
  });
const applySql = (dir, schema) => {
  if (!existsSync(dir)) {
    console.log(`  ${schema}: ${dir} belum ada, dilewati`);
    return;
  }
  for (const file of readdirSync(dir).filter((f) => f.endsWith('.sql')).sort()) {
    prisma(['db', 'execute', '--url', urlFor(schema), '--file', join(dir, file)]);
    console.log(`  ${schema} <- ${file}`);
  }
};

// Migrasi data lama harus sebelum `migrate deploy`: mengganti nama schema_smk menjadi schema_smktr (sql/migrasi/01_pecah_smk.sql).
if (existsSync(join(root, 'sql/migrasi'))) applySql(join(root, 'sql/migrasi'), 'schema_yayasan');
prisma(['migrate', 'deploy', '--schema', join(root, 'prisma/yayasan/schema.prisma')], { DATABASE_URL_YAYASAN: urlFor('schema_yayasan') });
for (const j of JENJANG) {
  prisma(['migrate', 'deploy', '--schema', join(root, 'prisma/jenjang/schema.prisma')], { DATABASE_URL_JENJANG: urlFor(`schema_${j}`) });
}
applySql(join(root, 'sql/yayasan'), 'schema_yayasan');
for (const j of JENJANG) applySql(join(root, 'sql/jenjang'), `schema_${j}`);
console.log('db:deploy selesai');
