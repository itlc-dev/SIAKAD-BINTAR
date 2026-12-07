// database/seeds/seed.mjs (F2-01, Bayu dan Vasha). Runner seed referensi dan data sintetis.
//
//   pnpm db:seed                                    seed referensi saja (aman di mana pun)
//   pnpm db:seed:sintetis --skala 1                 referensi + data sintetis 6 jenjang (hanya dev dan uji)
//   node database/seeds/seed.mjs --demo             khusus unit DEMO + akun global demo.* (tanpa menyentuh 6 jenjang nyata)
//   node database/seeds/seed.mjs --sintetis --skala 10 --jenjang smktr --lingkungan uji
//   node --env-file=.env database/seeds/seed.mjs --riwayat-rapor --pdf-sampel 0     tambah riwayat rapor 2 TA lalu saja
//   node --env-file=.env database/seeds/seed.mjs --sintetis --riwayat-rapor         seed penuh + riwayat rapor 2 TA lalu
//
// Berkas dan urutannya dijelaskan di database/seeds/README.md. Semua berkas idempoten.
// Penyimpangan dari rencana: ditulis .mjs, bukan seed.ts, seperti database/scripts/deploy.mjs. Node 20 tidak menjalankan TypeScript
// tanpa runner tambahan (tsx atau ts-node), dan library baru butuh ACC (CLAUDE.md §6). Isinya hanya memanggil Prisma CLI.
//
// Cara kerja: sama seperti deploy.mjs, tiap berkas dikirim lewat `prisma db execute` ke schema yang dituju. Parameter sintetis
// (seed.lingkungan, seed.skala, seed.pdf_sampel) dipasang dengan SET di awal skrip yang sama, jadi berjalan di satu sesi dengan isi berkas.
import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';

// `demo` = sekolah fiktif untuk demo (database/seeds/demo). Boleh dipilih lewat --jenjang demo, tetapi BUKAN bagian dari bawaan
// (semua jenjang nyata), supaya seed biasa di laptop tim tidak ikut mengisi sekolah demo.
const JENJANG_NYATA = ['sd', 'smp', 'mts', 'sma', 'smktr', 'smkbm'];
const JENJANG = [...JENJANG_NYATA, 'demo'];
const SKALA_MAKS = 30; // sama dengan pemeriksaan di database/seeds/sintetis/*.sql
const PDF_SAMPEL_MAKS = 500; // sama dengan pemeriksaan di database/seeds/sintetis/80_riwayat_rapor.sql
const root = dirname(fileURLToPath(import.meta.url));
const prismaCli = createRequire(import.meta.url).resolve('prisma/build/index.js');

const { values: opsi } = parseArgs({
  options: {
    sintetis: { type: 'boolean', default: false },
    demo: { type: 'boolean', default: false },
    'riwayat-rapor': { type: 'boolean', default: false },
    'pdf-sampel': { type: 'string', default: '15' },
    skala: { type: 'string', default: '1' },
    jenjang: { type: 'string' },
    lingkungan: { type: 'string' },
    'dry-run': { type: 'boolean', default: false },
  },
});

function gagal(pesan) {
  console.error(`seed: ${pesan}`);
  process.exit(1);
}

const modeSintetis = opsi.sintetis || opsi.demo;
const jenjangMentah = opsi.jenjang ?? (opsi.demo ? 'demo' : JENJANG_NYATA.join(','));
const skala = Number(opsi.skala);
if (!Number.isInteger(skala) || skala < 1 || skala > SKALA_MAKS) gagal(`--skala harus bilangan bulat 1 sampai ${SKALA_MAKS}`);
const pdfSampel = Number(opsi['pdf-sampel']);
if (!Number.isInteger(pdfSampel) || pdfSampel < 0 || pdfSampel > PDF_SAMPEL_MAKS) {
  gagal(`--pdf-sampel harus bilangan bulat 0 sampai ${PDF_SAMPEL_MAKS}`);
}
const jenjang = jenjangMentah.split(',').map((j) => j.trim().toLowerCase()).filter(Boolean);
const tidakDikenal = jenjang.filter((j) => !JENJANG.includes(j));
if (!jenjang.length || tidakDikenal.length) gagal(`--jenjang tidak dikenal: ${tidakDikenal.join(',') || '(kosong)'}. Pilihan: ${JENJANG.join(', ')}`);
if (opsi.lingkungan !== undefined && !['dev', 'uji'].includes(opsi.lingkungan)) gagal('--lingkungan harus dev atau uji');

// Role siakad_owner lewat DATABASE_URL_DEPLOY (siakad_app tidak boleh menulis uang dan rapor). Fallback seperti deploy.mjs.
const base = process.env.DATABASE_URL_DEPLOY || process.env.DATABASE_URL;
if (!base) gagal('DATABASE_URL_DEPLOY (atau DATABASE_URL) belum diisi. Salin .env.example ke .env, lalu jalankan: node --env-file=.env database/seeds/seed.mjs');
const url = new URL(base);
const host = url.hostname;
const lokal = ['localhost', '127.0.0.1', '::1', '[::1]', 'postgres'].includes(host);

const riwayatRapor = opsi['riwayat-rapor'];
const butuhLingkungan = modeSintetis || riwayatRapor;
let lingkungan = opsi.lingkungan;
if (butuhLingkungan) {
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
const REFERENSI_YAYASAN = [
  'referensi/yayasan/10_kurikulum.sql',
  'referensi/yayasan/20_dimensi_profil.sql',
  'referensi/yayasan/30_wilayah.sql',
  'referensi/yayasan/40_kategori_buku.sql',
];
const SINTETIS_YAYASAN = ['sintetis/05_superadmin.sql'];
const REFERENSI_JENJANG_AWAL = ['referensi/jenjang/10_template_deskripsi.sql', 'referensi/jenjang/15_template_kelas.sql', 'referensi/jenjang/18_template_surat.sql'];
const SINTETIS_JENJANG = ['sintetis/10_akademik.sql', 'sintetis/20_guru_staf.sql', 'sintetis/30_siswa.sql', 'sintetis/40_lingkup_tp.sql'];
// interval_predikat butuh semester, jadi jalan setelah sintetis/10_akademik (atau setelah admin membuat semester).
const REFERENSI_JENJANG_AKHIR = ['referensi/jenjang/20_interval_predikat.sql'];
const SINTETIS_JENJANG_AKHIR = ['sintetis/50_penilaian.sql', 'sintetis/60_absensi.sql', 'sintetis/65_jadwal.sql', 'sintetis/66_absensi_dua_buku.sql', 'sintetis/67_jadwal_sabtu.sql',
  'sintetis/70_keuangan.sql',
  'sintetis/75_ujian.sql'];
// Tambahan opsional: riwayat rapor 2 tahun ajaran sebelumnya (harus jalan SETELAH 75_ujian.sql atau di DB dev yang sudah terisi seed utama).
const SINTETIS_RIWAYAT_RAPOR = ['sintetis/80_riwayat_rapor.sql'];
// Setelah semua jenjang: akun demo multi-unit SSO (USL-033), perpustakaan yayasan (S2), data uji PPDB (S1), dan aktivasi akun demo (T2-04).
const SINTETIS_YAYASAN_AKHIR = [
  'sintetis/85_multi_unit.sql',
  'sintetis/86_perpustakaan.sql',
  'sintetis/87_ppdb.sql',
  'sintetis/90_aktivasi_demo.sql',
];
// Lapisan demo khusus unit DEMO: aman dijalankan di database yang 6 jenjang nyatanya akan/sudah berisi data asli.
const DEMO_YAYASAN_AWAL = ['demo/05_akun_global.sql'];
const DEMO_YAYASAN_AKHIR = ['demo/10_yayasan.sql'];
const DEMO_JENJANG = ['demo/20_cerita_kelas.sql', 'demo/30_rapor.sql', 'demo/40_layanan.sql'];

const adaNyata = jenjang.some((j) => JENJANG_NYATA.includes(j));
const adaDemo = jenjang.includes('demo');

const rencana = [];
const tambah = (schema, berkas) => berkas.forEach((b) => rencana.push({ schema, berkas: b }));
if (riwayatRapor && !modeSintetis) {
  // Mode tambal cepat ke DB dev yang sudah terisi seed sintetis utama, tanpa mengulang seed dari awal.
  for (const j of jenjang) tambah(`schema_${j}`, SINTETIS_RIWAYAT_RAPOR);
} else {
  tambah('schema_yayasan', REFERENSI_YAYASAN);
  if (modeSintetis && adaNyata) tambah('schema_yayasan', SINTETIS_YAYASAN);
  if (modeSintetis && adaDemo) tambah('schema_yayasan', DEMO_YAYASAN_AWAL);
  for (const j of jenjang) {
    const schema = `schema_${j}`;
    tambah(schema, REFERENSI_JENJANG_AWAL);
    if (modeSintetis) tambah(schema, SINTETIS_JENJANG);
    // Tanpa data sintetis tidak ada semester, jadi interval predikat dilewati (ditambah saat semester dibuat).
    if (modeSintetis) tambah(schema, REFERENSI_JENJANG_AKHIR);
    if (modeSintetis) tambah(schema, SINTETIS_JENJANG_AKHIR);
  }
  if (modeSintetis && adaNyata) tambah('schema_yayasan', SINTETIS_YAYASAN_AKHIR);
  if (modeSintetis && adaDemo) {
    tambah('schema_yayasan', DEMO_YAYASAN_AKHIR);
    tambah('schema_demo', DEMO_JENJANG);
  }
  // Jalan setelah aktivasi & lapisan demo agar pemilihan sampel PDF dan nama rapor historis sudah memakai nama demo unik.
  if (riwayatRapor) {
    for (const j of jenjang) tambah(`schema_${j}`, SINTETIS_RIWAYAT_RAPOR);
  }
}

for (const { berkas } of rencana) {
  if (!existsSync(join(root, berkas))) gagal(`berkas ${berkas} tidak ada`);
}

const labelMode = riwayatRapor && !modeSintetis
  ? ` (riwayat-rapor, pdf_sampel ${pdfSampel}, lingkungan ${lingkungan})`
  : modeSintetis
    ? ` (${adaDemo && !adaNyata ? 'demo' : 'sintetis'}, skala ${skala}${riwayatRapor ? `, +riwayat-rapor pdf_sampel ${pdfSampel}` : ''}, lingkungan ${lingkungan})`
    : ' (referensi)';
console.log(`seed sebagai ${decodeURIComponent(url.username)}@${host}${labelMode}`);
if (opsi['dry-run']) {
  for (const { schema, berkas } of rencana) console.log(`  ${schema} <- ${berkas}`);
  process.exit(0);
}

const kerja = mkdtempSync(join(tmpdir(), 'siakad-seed-'));
try {
  for (const { schema, berkas } of rencana) {
    const pakaiEnv = berkas.startsWith('sintetis/') || berkas.startsWith('demo/');
    // SET LOCAL tidak dipakai: skrip dikirim sebagai satu pernyataan majemuk, dan SET biasa cukup untuk satu sesi ini.
    const kepala = pakaiEnv
      ? `SET seed.lingkungan = '${lingkungan}';\nSET seed.skala = '${skala}';\nSET seed.pdf_sampel = '${pdfSampel}';\n${berkas === 'demo/10_yayasan.sql' ? "SET demo.jenjang = 'DEMO';\n" : ''}`
      : '';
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
