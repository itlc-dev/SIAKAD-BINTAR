// database/seeds/seed.mjs (F2-01, Bayu dan Vasha). Runner seed referensi dan data sintetis.
//
//   pnpm db:seed                                    seed referensi saja (aman di mana pun)
//   pnpm db:seed:sintetis --skala 1                 referensi + data sintetis 5 jenjang (hanya dev dan uji)
//   node database/seeds/seed.mjs --sintetis --skala 10 --jenjang smktr --lingkungan uji
//
// Berkas dan urutannya dijelaskan di database/seeds/README.md. Semua berkas idempoten.
// Penyimpangan dari rencana: ditulis .mjs, bukan seed.ts, seperti database/scripts/deploy.mjs. Node 20 tidak menjalankan TypeScript
// tanpa runner tambahan (tsx atau ts-node), dan library baru butuh ACC (CLAUDE.md §6). Isinya hanya memanggil Prisma CLI.
//
// Cara kerja: sama seperti deploy.mjs, tiap berkas dikirim lewat `prisma db execute` ke schema yang dituju. Parameter sintetis
// (seed.lingkungan, seed.skala) dipasang dengan SET di awal skrip yang sama, jadi berjalan di satu sesi dengan isi berkas.
import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';

const JENJANG = ['sd', 'smp', 'mts', 'sma', 'smktr', 'smkbm'];
const SKALA_MAKS = 30; // sama dengan pemeriksaan di database/seeds/sintetis/*.sql
const root = dirname(fileURLToPath(import.meta.url));
const prismaCli = createRequire(import.meta.url).resolve('prisma/build/index.js');

const { values: opsi } = parseArgs({
  options: {
    sintetis: { type: 'boolean', default: false },
    skala: { type: 'string', default: '1' },
    jenjang: { type: 'string', default: JENJANG.join(',') },
    lingkungan: { type: 'string' },
    'dry-run': { type: 'boolean', default: false },
  },
});

function gagal(pesan) {
  console.error(`seed: ${pesan}`);
  process.exit(1);
}

const skala = Number(opsi.skala);
if (!Number.isInteger(skala) || skala < 1 || skala > SKALA_MAKS) gagal(`--skala harus bilangan bulat 1 sampai ${SKALA_MAKS}`);
const jenjang = opsi.jenjang.split(',').map((j) => j.trim().toLowerCase()).filter(Boolean);
const tidakDikenal = jenjang.filter((j) => !JENJANG.includes(j));
if (!jenjang.length || tidakDikenal.length) gagal(`--jenjang tidak dikenal: ${tidakDikenal.join(',') || '(kosong)'}. Pilihan: ${JENJANG.join(', ')}`);
if (opsi.lingkungan !== undefined && !['dev', 'uji'].includes(opsi.lingkungan)) gagal('--lingkungan harus dev atau uji');

// Role siakad_owner lewat DATABASE_URL_DEPLOY (siakad_app tidak boleh menulis uang dan rapor). Fallback seperti deploy.mjs.
const base = process.env.DATABASE_URL_DEPLOY || process.env.DATABASE_URL;
if (!base) gagal('DATABASE_URL_DEPLOY (atau DATABASE_URL) belum diisi. Salin .env.example ke .env, lalu jalankan: node --env-file=.env database/seeds/seed.mjs');
const url = new URL(base);
const host = url.hostname;
const lokal = ['localhost', '127.0.0.1', '::1', '[::1]', 'postgres'].includes(host);

let lingkungan = opsi.lingkungan;
if (opsi.sintetis) {
  if (process.env.NODE_ENV === 'production') gagal('data sintetis tidak boleh dijalankan dengan NODE_ENV=production');
  // Di luar laptop dan compose dev, wajib sebut lingkungannya secara eksplisit supaya tidak terjadi tanpa sengaja.
  if (!lokal && lingkungan === undefined) gagal(`host ${host} bukan lokal: tambahkan --lingkungan dev atau --lingkungan uji secara eksplisit`);
  lingkungan ??= 'dev';
}

const urlFor = (schema) => {
  const u = new URL(base);
  u.searchParams.set('schema', schema);
  return u.toString();
};

// Urutan: lihat database/seeds/README.md. Nama berkas relatif terhadap folder seeds/.
const REFERENSI_YAYASAN = ['referensi/yayasan/10_kurikulum.sql', 'referensi/yayasan/20_dimensi_profil.sql', 'referensi/yayasan/30_wilayah.sql'];
const SINTETIS_YAYASAN = ['sintetis/05_superadmin.sql'];
const REFERENSI_JENJANG_AWAL = ['referensi/jenjang/10_template_deskripsi.sql'];
const SINTETIS_JENJANG = ['sintetis/10_akademik.sql', 'sintetis/20_guru_staf.sql', 'sintetis/30_siswa.sql', 'sintetis/40_lingkup_tp.sql'];
// interval_predikat butuh semester, jadi jalan setelah sintetis/10_akademik (atau setelah admin membuat semester).
const REFERENSI_JENJANG_AKHIR = ['referensi/jenjang/20_interval_predikat.sql'];
const SINTETIS_JENJANG_AKHIR = ['sintetis/50_penilaian.sql', 'sintetis/60_absensi.sql', 'sintetis/65_jadwal.sql', 'sintetis/66_absensi_dua_buku.sql', 'sintetis/67_jadwal_sabtu.sql',
  'sintetis/70_keuangan.sql',
  'sintetis/75_ujian.sql'];
// Setelah semua jenjang: status aktivasi akun demo (T2-04). Lihat sintetis/90_aktivasi_demo.sql.
const SINTETIS_YAYASAN_AKHIR = ['sintetis/90_aktivasi_demo.sql'];

const rencana = [];
const tambah = (schema, berkas) => berkas.forEach((b) => rencana.push({ schema, berkas: b }));
tambah('schema_yayasan', REFERENSI_YAYASAN);
if (opsi.sintetis) tambah('schema_yayasan', SINTETIS_YAYASAN);
for (const j of jenjang) {
  const schema = `schema_${j}`;
  tambah(schema, REFERENSI_JENJANG_AWAL);
  if (opsi.sintetis) tambah(schema, SINTETIS_JENJANG);
  // Tanpa data sintetis tidak ada semester, jadi interval predikat dilewati (ditambah saat semester dibuat).
  if (opsi.sintetis) tambah(schema, REFERENSI_JENJANG_AKHIR);
  if (opsi.sintetis) tambah(schema, SINTETIS_JENJANG_AKHIR);
}
if (opsi.sintetis) tambah('schema_yayasan', SINTETIS_YAYASAN_AKHIR);

for (const { berkas } of rencana) {
  if (!existsSync(join(root, berkas))) gagal(`berkas ${berkas} tidak ada`);
}

console.log(`seed sebagai ${decodeURIComponent(url.username)}@${host}` + (opsi.sintetis ? ` (sintetis, skala ${skala}, lingkungan ${lingkungan})` : ' (referensi)'));
if (opsi['dry-run']) {
  for (const { schema, berkas } of rencana) console.log(`  ${schema} <- ${berkas}`);
  process.exit(0);
}

const kerja = mkdtempSync(join(tmpdir(), 'siakad-seed-'));
try {
  for (const { schema, berkas } of rencana) {
    const sintetis = berkas.startsWith('sintetis/');
    // SET LOCAL tidak dipakai: skrip dikirim sebagai satu pernyataan majemuk, dan SET biasa cukup untuk satu sesi ini.
    const kepala = sintetis ? `SET seed.lingkungan = '${lingkungan}';\nSET seed.skala = '${skala}';\n` : '';
    const file = join(kerja, 'seed.sql');
    writeFileSync(file, kepala + readFileSync(join(root, berkas), 'utf8'));
    const mulai = Date.now();
    execFileSync(process.execPath, [prismaCli, 'db', 'execute', '--url', urlFor(schema), '--file', file], {
      stdio: ['ignore', 'ignore', 'inherit'],
      env: process.env,
    });
    console.log(`  ${schema} <- ${berkas} (${((Date.now() - mulai) / 1000).toFixed(1)} dtk)`);
  }
} finally {
  rmSync(kerja, { recursive: true, force: true });
}
console.log('seed selesai');
