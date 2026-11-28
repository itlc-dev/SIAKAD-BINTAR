// database/tests/konkurensi/run-konkurensi.mjs (F4-04, Vasha).
// Menjalankan seluruh uji konkurensi kasir (pgbench bayar_ganda, bayar_multi aman deadlock, dan demo kontrol 40P01)
// lewat container Postgres (tidak butuh psql/pgbench lokal). Membersihkan fixture setelah selesai.
//
//   PG_CONTAINER=vasha-uji-pg PG_DB=uji_gel0 node database/tests/konkurensi/run-konkurensi.mjs
import { execFileSync, spawn } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const DIR = dirname(fileURLToPath(import.meta.url));
const CONTAINER = process.env.PG_CONTAINER ?? 'siakad-dev-postgres-1';
const DB = process.env.PG_DB ?? 'siakad_dev';
const SCHEMA = process.env.PG_SCHEMA ?? 'schema_smktr';

function psql(sql, user = 'siakad') {
  return execFileSync(
    'docker',
    ['exec', '-i', '-e', `PGOPTIONS=-c search_path=${SCHEMA}`, CONTAINER, 'psql', '-U', user, '-d', DB, '-v', 'ON_ERROR_STOP=1', '-At'],
    { input: sql, encoding: 'utf8' }
  ).trim();
}

function runAsync(args, input) {
  return new Promise((resolve) => {
    const p = spawn('docker', args, { stdio: ['pipe', 'pipe', 'pipe'] });
    let out = '', err = '';
    p.stdout.on('data', (d) => (out += d));
    p.stderr.on('data', (d) => (err += d));
    p.on('close', (code) => resolve({ code, out, err }));
    if (input) p.stdin.write(input);
    p.stdin.end();
  });
}

// 1. Siapkan fixture: 1 shift kasir aktif milik petugas kasir, 3 tagihan baru (Rp 300.000, Rp 100.000, Rp 100.000)
const setup = psql(`
WITH kasir AS (
  SELECT st.id AS id_petugas, st.id_user
  FROM staf st
  JOIN schema_yayasan.user_roles ur ON ur.id_user = st.id_user
  JOIN schema_yayasan.roles r ON r.id = ur.id_role AND r.nama_role = 'KASIR'
  WHERE st.deleted_at IS NULL AND st.is_active
  LIMIT 1
),
sw AS (SELECT id FROM siswa WHERE deleted_at IS NULL AND status_siswa = 'AKTIF' LIMIT 1),
sem AS (SELECT id FROM semester WHERE is_active ORDER BY tgl_mulai DESC LIMIT 1),
jt AS (SELECT id FROM jenis_tagihan LIMIT 1),
sh AS (
  INSERT INTO shift_kasir (id_petugas, saldo_awal, total_penerimaan, status_shift)
  SELECT id_petugas, 0, 0, 'BUKA' FROM kasir RETURNING id
),
t_ganda AS (
  INSERT INTO tagihan_spp (id_siswa, id_semester, id_jenis_tagihan, bulan, nominal_tagihan, nominal_diskon, total_tagihan, total_dibayar, sisa_tagihan, tgl_jatuh_tempo, status_tagihan)
  SELECT sw.id, sem.id, jt.id, '2099-01', 300000, 0, 300000, 0, 300000, DATE '2099-01-10', 'BELUM_BAYAR'
  FROM sw, sem, jt RETURNING id
),
t_m1 AS (
  INSERT INTO tagihan_spp (id_siswa, id_semester, id_jenis_tagihan, bulan, nominal_tagihan, nominal_diskon, total_tagihan, total_dibayar, sisa_tagihan, tgl_jatuh_tempo, status_tagihan)
  SELECT sw.id, sem.id, jt.id, '2099-02', 100000, 0, 100000, 0, 100000, DATE '2099-02-10', 'BELUM_BAYAR'
  FROM sw, sem, jt RETURNING id
),
t_m2 AS (
  INSERT INTO tagihan_spp (id_siswa, id_semester, id_jenis_tagihan, bulan, nominal_tagihan, nominal_diskon, total_tagihan, total_dibayar, sisa_tagihan, tgl_jatuh_tempo, status_tagihan)
  SELECT sw.id, sem.id, jt.id, '2099-03', 100000, 0, 100000, 0, 100000, DATE '2099-03-10', 'BELUM_BAYAR'
  FROM sw, sem, jt RETURNING id
)
SELECT kasir.id_user || '|' || kasir.id_petugas || '|' || sh.id || '|' || t_ganda.id || '|' || t_m1.id || '|' || t_m2.id
FROM kasir, sh, t_ganda, t_m1, t_m2;
`);

const [actor, petugas, shift, tagihanGanda, t1, t2] = setup.split('\n').pop().split('|');
console.log(`Fixture: schema=${SCHEMA} shift=${shift} tagihanGanda=${tagihanGanda} t1=${t1} t2=${t2}`);

try {
  // 2. Uji 1: pgbench bayar_ganda.sql (-c 20 -j 4 -t 10 = 200 percobaan pembayaran Rp 50.000 atas tagihan Rp 300.000)
  console.log('\n=== UJI 1: pgbench bayar_ganda.sql (20 klien x 10 tx = 200 percobaan) ===');
  const scriptGanda = readFileSync(join(DIR, 'bayar_ganda.sql'), 'utf8');
  execFileSync('docker', ['exec', '-i', CONTAINER, 'sh', '-c', 'cat > /tmp/bayar_ganda.sql'], { input: scriptGanda });
  const pgRes = await runAsync([
    'exec', '-e', 'PGPASSWORD=siakad_app_dev', '-e', `PGOPTIONS=-c search_path=${SCHEMA}`, CONTAINER,
    'pgbench', '-h', '127.0.0.1', '-U', 'siakad_app', '-d', DB,
    '-n', '-c', '20', '-j', '4', '-t', '10',
    '-f', '/tmp/bayar_ganda.sql',
    '-D', `actor=${actor}`, '-D', `petugas=${petugas}`, '-D', `shift=${shift}`, '-D', `tagihan=${tagihanGanda}`,
  ]);
  console.log(pgRes.out.trim());
  const errLines = pgRes.err.split(/\r?\n/).filter((l) => l.includes('BT409') || l.includes('ERROR'));
  console.log(`Penolakan BT409 tertangkap: ${errLines.length} baris`);

  const cek1 = psql(`
    SELECT (SELECT count(*) FROM pembayaran WHERE id_tagihan = '${tagihanGanda}') || '|' ||
           (SELECT sisa_tagihan FROM tagihan_spp WHERE id = '${tagihanGanda}') || '|' ||
           (SELECT total_dibayar FROM tagihan_spp WHERE id = '${tagihanGanda}') || '|' ||
           (SELECT status_tagihan FROM tagihan_spp WHERE id = '${tagihanGanda}') || '|' ||
           (SELECT total_penerimaan FROM shift_kasir WHERE id = '${shift}');
  `);
  const [jmlBayar, sisa, dibayar, status, penerimaan] = cek1.split('|');
  console.log(`Verifikasi Uji 1: pembayaran=${jmlBayar}, sisa=${sisa}, dibayar=${dibayar}, status=${status}, shift_penerimaan=${penerimaan}`);
  if (Number(jmlBayar) !== 6 || Number(sisa) !== 0 || Number(dibayar) !== 300000 || status !== 'LUNAS' || Number(penerimaan) !== 300000) {
    throw new Error(`Uji 1 GAGAL: ${cek1}`);
  }
  console.log('LULUS  Uji 1: tepat 6 pembayaran berhasil, sisa_tagihan=0, status=LUNAS, shift=300000');

  // 3. Uji 2: Dua klien paralel membayar 2 tagihan urutan terbalik (ORDER BY id -> 0 deadlock)
  console.log('\n=== UJI 2: bayar_multi_a + bayar_multi_b paralel (urutan terbalik, ORDER BY id) ===');
  const runMulti = (sqlFile) => runAsync(
    ['exec', '-i', '-e', 'PGPASSWORD=siakad_app_dev', '-e', `PGOPTIONS=-c search_path=${SCHEMA}`, CONTAINER,
     'psql', '-h', '127.0.0.1', '-U', 'siakad_app', '-d', DB, '-v', 'ON_ERROR_STOP=1',
     '-v', `actor=${actor}`, '-v', `petugas=${petugas}`, '-v', `shift=${shift}`, '-v', `t1=${t1}`, '-v', `t2=${t2}`],
    `SELECT set_config('uji.t1','${t1}',false), set_config('uji.t2','${t2}',false), set_config('uji.shift','${shift}',false), set_config('uji.petugas','${petugas}',false);\n`
      + readFileSync(join(DIR, sqlFile), 'utf8')
  );
  const [rA1, rB1, rA2, rB2] = await Promise.all([
    runMulti('bayar_multi_a.sql'),
    runMulti('bayar_multi_b.sql'),
    runMulti('bayar_multi_a.sql'),
    runMulti('bayar_multi_b.sql'),
  ]);
  const deadlockAman = [rA1, rB1, rA2, rB2].filter((r) => /deadlock/i.test(r.err)).length;
  const gagalAman = [rA1, rB1, rA2, rB2].filter((r) => r.code !== 0);
  if (deadlockAman > 0 || gagalAman.length > 0) {
    console.error(gagalAman.map((g) => g.err).join('\n'));
    throw new Error(`Uji 2 GAGAL: deadlock=${deadlockAman}, gagal=${gagalAman.length}`);
  }
  const cek2 = psql(`
    SELECT (SELECT status_tagihan FROM tagihan_spp WHERE id = '${t1}') || '|' ||
           (SELECT status_tagihan FROM tagihan_spp WHERE id = '${t2}') || '|' ||
           (SELECT total_penerimaan FROM shift_kasir WHERE id = '${shift}');
  `);
  const [st1, st2, pen2] = cek2.split('|');
  console.log(`Verifikasi Uji 2: deadlock=0, t1=${st1}, t2=${st2}, shift_penerimaan=${pen2}`);
  if (st1 !== 'LUNAS' || st2 !== 'LUNAS' || Number(pen2) !== 500000) {
    throw new Error(`Uji 2 hasil tidak sesuai: ${cek2}`);
  }
  console.log('LULUS  Uji 2: 4 klien paralel urutan terbalik selesai dengan 0 deadlock, kedua tagihan LUNAS');

  // 4. Uji 3: Demo kontrol deadlock (tanpa ORDER BY id -> wajib memicu 40P01 deadlock detected)
  console.log('\n=== UJI 3: Demo kontrol deadlock (tanpa ORDER BY id) ===');
  const runDeadlock = (sqlFile) => runAsync(
    ['exec', '-i', '-e', `PGOPTIONS=-c search_path=${SCHEMA}`, CONTAINER,
     'psql', '-U', 'siakad', '-d', DB, '-v', 'ON_ERROR_STOP=1', '-v', `t1=${t1}`, '-v', `t2=${t2}`],
    readFileSync(join(DIR, sqlFile), 'utf8')
  );
  const [dA, dB] = await Promise.all([
    runDeadlock('deadlock_kontrol_a.sql'),
    runDeadlock('deadlock_kontrol_b.sql'),
  ]);
  const gabunganErr = `${dA.err}\n${dB.err}`;
  const kenaDeadlock = /deadlock detected/i.test(gabunganErr);
  console.log(`Hasil demo kontrol: A.code=${dA.code}, B.code=${dB.code}, deadlock_detected=${kenaDeadlock}`);
  if (!kenaDeadlock) {
    throw new Error(`Uji 3 GAGAL: deadlock kontrol tidak terdeteksi!\n${gabunganErr}`);
  }
  console.log(gabunganErr.trim().split(/\r?\n/).filter((l) => /deadlock|ERROR|DETAIL/i.test(l)).join('\n'));
  console.log('LULUS  Uji 3: demo kontrol tanpa ORDER BY id benar-benar memicu deadlock detected (40P01)');
} finally {
  // Bersihkan seluruh data fixture uji (tidak menyentuh data seed)
  psql(`
    DELETE FROM pembayaran WHERE id_tagihan IN ('${tagihanGanda}', '${t1}', '${t2}');
    DELETE FROM tagihan_spp WHERE id IN ('${tagihanGanda}', '${t1}', '${t2}');
    DELETE FROM shift_kasir WHERE id = '${shift}';
  `);
  execFileSync('docker', ['exec', CONTAINER, 'rm', '-f', '/tmp/bayar_ganda.sql']);
  console.log('\nFixture uji dibersihkan.');
}
