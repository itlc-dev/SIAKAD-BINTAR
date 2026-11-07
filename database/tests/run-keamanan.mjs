// database/tests/run-keamanan.mjs — runner uji keamanan 1-3 (G1).
// Membuat database sementara (OWNER siakad_owner), db:deploy sebagai siakad_owner DUA KALI, menjalankan
// 50_keamanan.sql sebagai siakad_app, lalu menghapus database sementara. Database dev tidak disentuh.
// Syarat: `docker compose -f docker-compose.dev.yml up -d` dan bootstrap role sudah dijalankan sekali.
// Pakai: node database/tests/run-keamanan.mjs   (opsi --simpan menahan database sementara untuk diperiksa)
import { execFileSync, spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const container = process.env.PG_CONTAINER ?? 'siakad-dev-postgres-1';
const port = process.env.POSTGRES_PORT ?? '5432';
const nama = `uji_keamanan_${Date.now()}`;
const simpan = process.argv.includes('--simpan');
const pwOwner = process.env.PW_OWNER ?? 'siakad_owner_dev';
const pwApp = process.env.PW_APP ?? 'siakad_app_dev';

const psqlSuper = (db, sql) =>
  execFileSync('docker', ['exec', container, 'psql', '-U', 'siakad', '-d', db, '-v', 'ON_ERROR_STOP=1', '-Atc', sql], { stdio: ['ignore', 'pipe', 'inherit'] });

console.log(`[1/4] CREATE DATABASE ${nama} OWNER siakad_owner`);
psqlSuper('postgres', `CREATE DATABASE ${nama} OWNER siakad_owner`);
// Tiru 00_bootstrap.sql bagian 4-5: database dari template1 memberi hak TEMP/CONNECT ke PUBLIC, sehingga uji tidak
// mencerminkan database ber-bootstrap bila tidak dicabut.
psqlSuper('postgres', `REVOKE ALL ON DATABASE ${nama} FROM PUBLIC; GRANT CONNECT ON DATABASE ${nama} TO siakad_app`);
psqlSuper(nama, 'REVOKE CREATE ON SCHEMA public FROM PUBLIC');
let kode = 1;
try {
  const env = { ...process.env, DATABASE_URL_DEPLOY: `postgresql://siakad_owner:${pwOwner}@localhost:${port}/${nama}` };
  for (const ke of [1, 2]) {
    console.log(`[2/4] db:deploy sebagai siakad_owner, kali ke-${ke}`);
    execFileSync('node', [join('database', 'scripts', 'deploy.mjs')], { env, stdio: 'inherit' });
  }
  console.log('[3/4] 50_keamanan.sql sebagai siakad_app');
  const sql = join('database', 'tests', '50_keamanan.sql');
  const r = spawnSync('docker', ['exec', '-i', '-e', `PGPASSWORD=${pwApp}`, container, 'psql', '-h', 'localhost', '-U', 'siakad_app', '-d', nama, '-v', 'ON_ERROR_STOP=1'],
    { input: readFileSync(sql), stdio: ['pipe', 'inherit', 'inherit'] });
  kode = r.status ?? 1;
} finally {
  if (simpan) console.log(`[4/4] database ${nama} DITAHAN (--simpan)`);
  else {
    console.log('[4/4] DROP DATABASE sementara');
    psqlSuper('postgres', `DROP DATABASE ${nama} WITH (FORCE)`);
  }
}
console.log(kode === 0 ? 'UJI KEAMANAN: LULUS' : 'UJI KEAMANAN: GAGAL');
process.exit(kode);

