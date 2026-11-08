// database/seeds/tools/buat-wilayah-sql.mjs (F1-08, Bayu)
// Membuat database/seeds/referensi/yayasan/30_wilayah.sql dari dump kode wilayah Kemendagri.
//
// Sumber data : https://github.com/cahyadsn/wilayah (db/wilayah.sql), lisensi MIT, memuat Kode dan Data Wilayah
//               Administrasi Pemerintahan sesuai Kepmendagri No 300.2.2-2138 Tahun 2025 (data publik, bukan data siswa).
// Pemakaian   : curl -o wilayah.sql https://raw.githubusercontent.com/cahyadsn/wilayah/master/db/wilayah.sql
//               node database/seeds/tools/buat-wilayah-sql.mjs wilayah.sql
// Hasilnya DI-COMMIT. Skrip ini hanya dijalankan saat regulasi wilayah berganti.
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const sumber = process.argv[2];
if (!sumber) {
  console.error('Pemakaian: node buat-wilayah-sql.mjs <wilayah.sql>');
  process.exit(1);
}
const keluar = join(dirname(fileURLToPath(import.meta.url)), '../referensi/yayasan/30_wilayah.sql');
const BATCH = 2000; // baris per INSERT

const baris = [];
for (const ln of readFileSync(sumber, 'utf8').split('\n')) {
  if (!ln.startsWith("('")) continue;
  const isi = ln.trimEnd().replace(/[,;]$/, '');
  if (!isi.endsWith("')")) throw new Error(`Baris tidak dikenali: ${ln}`);
  const [kode, ...sisa] = isi.slice(2, -2).split("','");
  const nama = sisa.join("','").replaceAll("\\'", "'").replaceAll("''", "'");
  baris.push([kode, nama]);
}

// Induk (awalan kode) selalu mendahului anak bila diurutkan sebagai string.
baris.sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0));
const kodeAda = new Set(baris.map((b) => b[0]));
if (kodeAda.size !== baris.length) throw new Error('Kode ganda di sumber');
const tingkat = [0, 0, 0, 0, 0];
for (const [kode, nama] of baris) {
  const t = kode.split('.').length;
  if (t < 1 || t > 4 || nama.length > 100 || kode.length > 13) throw new Error(`Baris tidak valid: ${kode}`);
  const induk = kode.includes('.') ? kode.slice(0, kode.lastIndexOf('.')) : null;
  if (induk && !kodeAda.has(induk)) throw new Error(`Induk ${induk} untuk ${kode} tidak ada`);
  tingkat[t]++;
}

const q = (s) => `'${s.replaceAll("'", "''")}'`;
let out = `-- database/seeds/referensi/yayasan/30_wilayah.sql (F1-08, Bayu). Dijalankan pada schema_yayasan. IDEMPOTEN.
-- DIHASILKAN oleh database/seeds/tools/buat-wilayah-sql.mjs. Jangan diedit tangan.
-- Kode dan nama wilayah administrasi (Kepmendagri No 300.2.2-2138 Tahun 2025): ${baris.length} baris
-- (${tingkat[1]} provinsi, ${tingkat[2]} kabupaten/kota, ${tingkat[3]} kecamatan, ${tingkat[4]} desa/kelurahan).
-- Data publik, bukan data siswa. Sumber: https://github.com/cahyadsn/wilayah (MIT). erd.md §8.4 D31.
-- tingkat dan kode_induk diturunkan dari kode (jumlah titik, awalan). Baris diurut supaya induk mendahului anak.
`;
for (let i = 0; i < baris.length; i += BATCH) {
  const potong = baris.slice(i, i + BATCH);
  out += `INSERT INTO wilayah (kode, nama, tingkat, kode_induk)
SELECT kode, nama, length(kode) - length(replace(kode, '.', '')) + 1,
       NULLIF(regexp_replace(kode, '\\.?[^.]+$', ''), '')
FROM (VALUES
${potong.map(([k, n]) => `(${q(k)},${q(n)})`).join(',\n')}
) AS v(kode, nama)
ON CONFLICT (kode) DO NOTHING;
`;
}
writeFileSync(keluar, out);
console.log(`${keluar}: ${baris.length} baris`, tingkat.slice(1));
