// database/tests/run-jadwal.mjs (F3-01, Vasha): runner uji bentrok jadwal (database/tests/15_jadwal.sql).
// Membuat database sementara (OWNER siakad_owner), db:deploy sebagai siakad_owner DUA KALI, mengisi seed sintetis skala 1 pada jenjang yang
// diuji (fixture pengampu, rombel, ruangan, siswa), menjalankan 15_jadwal.sql sebagai siakad_owner pada tiap jenjang, lalu menghapus
// database sementara. Database dev tidak disentuh.
// Syarat: `docker compose -f docker-compose.dev.yml up -d` dan bootstrap role sudah dijalankan sekali (sama dengan run-keamanan.mjs).
// Pakai: node database/tests/run-jadwal.mjs [--jenjang sd,smktr] [--simpan]   (--simpan menahan database sementara)
import { execFileSync, spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseArgs } from 'node:util';

const { values: opsi } = parseArgs({ options: { jenjang: { type: 'string', default: 'sd,smktr' }, simpan: { type: 'boolean', default: false } } });
const jenjang = opsi.jenjang.split(',').map((j) => j.trim()).filter(Boolean);
const container = process.env.PG_CONTAINER ?? 'siakad-dev-postgres-1';
const port = process.env.POSTGRES_PORT ?? '5432';
const nama = `uji_jadwal_${Date.now()}`;
const pwOwner = process.env.PW_OWNER ?? 'siakad_owner_dev';
// DB_DIR seperti pada deploy.mjs: folder database/ yang diuji (mis. worktree). deploy.mjs sendiri tetap dari checkout yang punya node_modules.
const root = process.env.DB_DIR ?? 'database';

const psqlSuper = (db, sql) =>
  execFileSync('docker', ['exec', container, 'psql', '-U', 'siakad', '-d', db, '-v', 'ON_ERROR_STOP=1', '-Atc', sql], { stdio: ['ignore', 'pipe', 'inherit'] });

// Menjalankan satu berkas SQL sebagai siakad_owner pada satu schema (search_path lewat PGOPTIONS, seperti database/seeds/README.md).
function jalankan(berkas, schema, pengaturan = []) {
  const opts = [`-c search_path=${schema}`, ...pengaturan.map((p) => `-c ${p}`)].join(' ');
  const r = spawnSync('docker', ['exec', '-i', '-e', `PGPASSWORD=${pwOwner}`, '-e', `PGOPTIONS=${opts}`, container, 'psql', '-h', 'localhost', '-U', 'siakad_owner', '-d', nama, '-v', 'ON_ERROR_STOP=1', '-q'],
    { input: readFileSync(berkas), stdio: ['pipe', 'pipe', 'inherit'], encoding: 'utf8' });
  if (r.stdout) process.stdout.write(r.stdout.split('\n').filter((l) => !/^\s*(uji|cek)\s*$|^-+$|^\s*$|^\(1 row\)$|^(CREATE|DO|UPDATE|INSERT|DELETE|BEGIN|ROLLBACK)/.test(l)).join('\n') + '\n');
  return r.status ?? 1;
}

console.log(`[1/5] CREATE DATABASE ${nama} OWNER siakad_owner`);
psqlSuper('postgres', `CREATE DATABASE ${nama} OWNER siakad_owner`);
// Tiru 00_bootstrap.sql bagian 4-5 (lihat run-keamanan.mjs).
psqlSuper('postgres', `REVOKE ALL ON DATABASE ${nama} FROM PUBLIC; GRANT CONNECT ON DATABASE ${nama} TO siakad_app`);
psqlSuper(nama, 'REVOKE CREATE ON SCHEMA public FROM PUBLIC');
let kode = 1;
try {
  const env = { ...process.env, DATABASE_URL_DEPLOY: `postgresql://siakad_owner:${pwOwner}@localhost:${port}/${nama}` };
  for (const ke of [1, 2]) {
    console.log(`[2/5] db:deploy sebagai siakad_owner, kali ke-${ke}`);
    execFileSync('node', [join('database', 'scripts', 'deploy.mjs')], { env, stdio: 'inherit' });
  }
  console.log('[3/5] seed sintetis skala 1');
  const seed = join(root, 'seeds');
  const sintetis = ['seed.lingkungan=uji', 'seed.skala=1'];
  for (const f of ['referensi/yayasan/10_kurikulum.sql', 'referensi/yayasan/20_dimensi_profil.sql', 'sintetis/05_superadmin.sql']) {
    if (jalankan(join(seed, f), 'schema_yayasan', sintetis) !== 0) throw new Error(`seed gagal: ${f}`);
  }
  for (const j of jenjang) {
    for (const f of ['referensi/jenjang/10_template_deskripsi.sql', 'sintetis/10_akademik.sql', 'sintetis/20_guru_staf.sql', 'sintetis/30_siswa.sql']) {
      if (jalankan(join(seed, f), `schema_${j}`, sintetis) !== 0) throw new Error(`seed gagal: ${j} ${f}`);
    }
  }
  console.log('[4/5] 15_jadwal.sql (uji) sebagai siakad_owner');
  kode = 0;
  for (const j of jenjang) {
    console.log(`--- schema_${j}`);
    if (jalankan(join(root, 'tests', '15_jadwal.sql'), `schema_${j}`) !== 0) kode = 1;
  }
} finally {
  if (opsi.simpan) console.log(`[5/5] database ${nama} DITAHAN (--simpan)`);
  else {
    console.log('[5/5] DROP DATABASE sementara');
    psqlSuper('postgres', `DROP DATABASE ${nama} WITH (FORCE)`);
  }
}
console.log(kode === 0 ? 'UJI JADWAL: LULUS' : 'UJI JADWAL: GAGAL');
process.exit(kode);
