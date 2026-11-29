// database/scripts/rekap-absensi.mjs (F3-03 sisa, sprint MVP). Job malam rekap kehadiran bulanan.
// Menjalankan sp_hitung_rekap_absensi (database/sql/jenjang/26_rekap_absensi.sql) untuk semester AKTIF di tiap schema jenjang,
// tanpa filter siswa: memperbaiki selisih rekap (absensi diubah lewat jalur lain, siswa pindah rombel, catatan dihapus).
// Bulan bawaan = bulan ini dan bulan lalu (WIB), supaya perubahan terlambat di awal bulan ikut terkoreksi.
//
//   node --env-file=.env database/scripts/rekap-absensi.mjs                    # bulan ini + bulan lalu, semua jenjang
//   node --env-file=.env database/scripts/rekap-absensi.mjs --bulan 8 --tahun 2026
//   node --env-file=.env database/scripts/rekap-absensi.mjs --jenjang smktr,sd
//
// Dijadwalkan di VPS lewat cron, 23:30 WIB (16:30 UTC), sama dengan job `rekap-absensi` di API_AND_DB_LOGIC.md §4.4:
//   30 16 * * *  cd /opt/siakad && node --env-file=.env database/scripts/rekap-absensi.mjs >> /var/log/siakad/rekap-absensi.log 2>&1
// SEMENTARA: pemicu cron ini dipakai sampai job scheduler BullMQ (F5-09, `upsertJobScheduler`) selesai; isi jobnya tetap fungsi SQL
// yang sama. Memakai DATABASE_URL (role siakad_app, hak EXECUTE sudah di 95_grants.sql), bukan role pemilik. Idempoten.
// Prisma CLI dipanggil lewat execFileSync tanpa shell (alasan sama dengan deploy.mjs).
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const prismaCli = createRequire(import.meta.url).resolve('prisma/build/index.js');
const SEMUA = ['sd', 'smp', 'mts', 'sma', 'smktr', 'smkbm', 'demo'];

const argv = process.argv.slice(2);
const opsi = (nama) => {
  const i = argv.indexOf(`--${nama}`);
  return i >= 0 ? argv[i + 1] : undefined;
};
const bulatPositif = (nama, teks, min, maks) => {
  const n = Number(teks);
  if (!Number.isInteger(n) || n < min || n > maks) {
    console.error(`--${nama} harus bilangan bulat ${min}-${maks} (diterima: ${teks})`);
    process.exit(1);
  }
  return n;
};

const base = process.env.DATABASE_URL || process.env.DATABASE_URL_DEPLOY;
if (!base) {
  console.error('DATABASE_URL belum diisi. Jalankan: node --env-file=.env database/scripts/rekap-absensi.mjs');
  process.exit(1);
}

// Bulan sasaran. Tanggal sekarang dibaca dalam WIB (UTC+7) karena semester dan absensi memakai tanggal WIB.
let bulanSasaran;
if (opsi('bulan') !== undefined || opsi('tahun') !== undefined) {
  if (opsi('bulan') === undefined || opsi('tahun') === undefined) {
    console.error('--bulan dan --tahun harus diberikan bersamaan');
    process.exit(1);
  }
  bulanSasaran = [[bulatPositif('tahun', opsi('tahun'), 2000, 2100), bulatPositif('bulan', opsi('bulan'), 1, 12)]];
} else {
  const wib = new Date(Date.now() + 7 * 3600 * 1000);
  const tahun = wib.getUTCFullYear();
  const bulan = wib.getUTCMonth() + 1;
  bulanSasaran = [bulan === 1 ? [tahun - 1, 12] : [tahun, bulan - 1], [tahun, bulan]];
}

const daftar = (opsi('jenjang') ?? SEMUA.join(',')).split(',').map((x) => x.trim().toLowerCase()).filter(Boolean);
const tidakDikenal = daftar.filter((j) => !SEMUA.includes(j));
if (tidakDikenal.length) {
  console.error(`Jenjang tidak dikenal: ${tidakDikenal.join(', ')}. Pilihan: ${SEMUA.join(', ')}`);
  process.exit(1);
}

const urlFor = (schema) => {
  const url = new URL(base);
  url.searchParams.set('schema', schema);
  return url.toString();
};

// Hanya bilangan bulat tervalidasi yang masuk ke teks SQL.
const sql = bulanSasaran
  .map(([t, b]) => `SELECT sp_hitung_rekap_absensi(s.id, ${b}, ${t}) FROM semester s WHERE s.is_active;`)
  .join('\n');

const kerja = mkdtempSync(join(tmpdir(), 'rekap-absensi-'));
const berkas = join(kerja, 'rekap.sql');
writeFileSync(berkas, `${sql}\n`);
let gagal = 0;
try {
  for (const j of daftar) {
    try {
      execFileSync(process.execPath, [prismaCli, 'db', 'execute', '--url', urlFor(`schema_${j}`), '--file', berkas], {
        stdio: ['ignore', 'ignore', 'inherit'],
        env: process.env,
      });
      console.log(`${new Date().toISOString()} schema_${j}: rekap ${bulanSasaran.map(([t, b]) => `${b}/${t}`).join(' dan ')} dihitung`);
    } catch {
      gagal++;
      console.error(`${new Date().toISOString()} schema_${j}: GAGAL`);
    }
  }
} finally {
  rmSync(kerja, { recursive: true, force: true });
}
if (gagal) process.exit(1);
