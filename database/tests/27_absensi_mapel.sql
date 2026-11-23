-- database/tests/27_absensi_mapel.sql (KEP-25 absensi dua buku). Uji untuk database/sql/jenjang/27_absensi_mapel.sql, migrasi
-- 20261119090000_absensi_dua_buku, dan FK di 90_fk_yayasan.sql. Satu transaksi, ROLLBACK: data dev tidak berubah.
-- Dijalankan sebagai pemilik objek (siakad_owner) atau superuser, karena butuh hak TEMP. Hak siakad_app diperiksa lewat
-- has_table_privilege, bukan SET ROLE, supaya bisa dijalankan tanpa keanggotaan role.
-- Prasyarat: db:deploy + seed sintetis (schema jenjang punya semester aktif, jadwal pelajaran, dan penempatan siswa).
--   PGOPTIONS="-c search_path=schema_smktr" psql "$DATABASE_URL_DEPLOY" -v ON_ERROR_STOP=1 -f database/tests/27_absensi_mapel.sql
--   docker exec -i -e PGOPTIONS="-c search_path=schema_smktr" siakad-dev-postgres-1 \
--     psql -U siakad -d siakad_dev -v ON_ERROR_STOP=1 -f - < database/tests/27_absensi_mapel.sql
BEGIN;

CREATE FUNCTION pg_temp.cek(p_nama text, p_ok boolean, p_rinci text DEFAULT '') RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  IF p_ok THEN RAISE NOTICE 'LULUS  %', p_nama;
  ELSE RAISE EXCEPTION 'GAGAL  % %', p_nama, p_rinci; END IF;
END $$;

-- Menjalankan SQL dan mengembalikan SQLSTATE galatnya ('' bila berhasil). Galat dibatalkan lewat subtransaksi.
CREATE FUNCTION pg_temp.galat(p_sql text) RETURNS text LANGUAGE plpgsql AS $$
BEGIN
  EXECUTE p_sql;
  RETURN '';
EXCEPTION WHEN OTHERS THEN
  RETURN SQLSTATE;
END $$;

-- Fixture: satu jadwal semester aktif, tanggal pertama di semester itu yang jatuh pada hari slotnya, satu siswa aktif rombelnya,
-- dan satu pengampu lain di rombel berbeda (untuk uji rombel tidak cocok).
CREATE TEMP TABLE f AS
SELECT j.id AS jadwal, j.id_pengampu AS pengampu, j.id_rombel AS rombel, j.id_slot_jam AS slot, sj.hari, sm.id AS sem,
       (sm.tgl_mulai + ((sj.hari - EXTRACT(ISODOW FROM sm.tgl_mulai)::int + 7) % 7))::date AS tgl
FROM jadwal_pelajaran j
JOIN slot_jam sj ON sj.id = j.id_slot_jam
JOIN semester sm ON sm.id = j.id_semester AND sm.is_active
WHERE EXISTS (SELECT 1 FROM penempatan_siswa ps WHERE ps.id_rombel = j.id_rombel AND ps.status = 'AKTIF')
ORDER BY sj.hari, sj.jam_ke, j.id LIMIT 1;
CREATE TEMP TABLE sis AS
SELECT ps.id_siswa FROM penempatan_siswa ps, f WHERE ps.id_rombel = f.rombel AND ps.status = 'AKTIF' ORDER BY ps.id_siswa LIMIT 1;
CREATE TEMP TABLE lain AS
SELECT pm.id AS pengampu FROM pengampu_mapel pm, f WHERE pm.id_rombel <> f.rombel AND pm.id_semester = f.sem LIMIT 1;

SELECT pg_temp.cek('F0 fixture lengkap (jadwal semester aktif, siswa aktif, pengampu rombel lain)',
  (SELECT count(*) = 1 FROM f) AND (SELECT count(*) = 1 FROM sis) AND (SELECT count(*) = 1 FROM lain));

-- Bersihkan tanggal fixture untuk siswa itu di dua buku (di dalam transaksi ini saja).
DELETE FROM absensi_mapel  WHERE id_siswa = (SELECT id_siswa FROM sis) AND tanggal = (SELECT tgl FROM f);
DELETE FROM absensi_harian WHERE id_siswa = (SELECT id_siswa FROM sis) AND tanggal = (SELECT tgl FROM f);

-- A. Struktur dan hak
SELECT pg_temp.cek('A1 tabel absensi_mapel, kolom alasan, dan view v_konflik_absensi ada',
  to_regclass('absensi_mapel') IS NOT NULL AND to_regclass('v_konflik_absensi') IS NOT NULL
  AND EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = current_schema() AND table_name = 'absensi_mapel' AND column_name = 'alasan'));
SELECT pg_temp.cek('A2 kolom rombel.id_user_sekretaris dan absensi_harian.id_user_pencatat ada',
  EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = current_schema() AND table_name = 'rombel' AND column_name = 'id_user_sekretaris')
  AND EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = current_schema() AND table_name = 'absensi_harian' AND column_name = 'id_user_pencatat'));
SELECT pg_temp.cek('A3 siakad_app boleh SELECT/INSERT/UPDATE absensi_mapel dan SELECT v_konflik_absensi',
  has_table_privilege('siakad_app', 'absensi_mapel', 'SELECT, INSERT, UPDATE')
  AND has_table_privilege('siakad_app', 'v_konflik_absensi', 'SELECT'));
SELECT pg_temp.cek('A4 FK lintas schema ke users terpasang (sekretaris, pencatat harian, pencatat mapel)',
  (SELECT count(*) = 3 FROM pg_constraint WHERE connamespace = current_schema()::regnamespace AND conname IN
    ('fk_y_rombel_id_user_sekretaris', 'fk_y_absensi_harian_id_user_pencatat', 'fk_y_absensi_mapel_id_user_pencatat')));
SELECT pg_temp.cek('A5 role SEKRETARIS_KELAS ada di schema_yayasan.roles',
  EXISTS (SELECT 1 FROM schema_yayasan.roles WHERE nama_role = 'SEKRETARIS_KELAS'));

-- B. Penjaga baris presensi mapel
SELECT pg_temp.cek('B1 status di luar HADIR/SAKIT/IZIN/ALPHA ditolak CHECK (23514)',
  pg_temp.galat(format($q$INSERT INTO absensi_mapel (id_siswa, id_rombel, id_pengampu, id_slot_jam, tanggal, status_kehadiran)
    VALUES (%L, %L, %L, %L, %L, 'TELAT')$q$, (SELECT id_siswa FROM sis), (SELECT rombel FROM f), (SELECT pengampu FROM f), (SELECT slot FROM f), (SELECT tgl FROM f))) = '23514');
SELECT pg_temp.cek('B2 pengampu rombel lain ditolak trigger (BT422)',
  pg_temp.galat(format($q$INSERT INTO absensi_mapel (id_siswa, id_rombel, id_pengampu, id_slot_jam, tanggal, status_kehadiran)
    VALUES (%L, %L, %L, %L, %L, 'HADIR')$q$, (SELECT id_siswa FROM sis), (SELECT rombel FROM f), (SELECT pengampu FROM lain), (SELECT slot FROM f), (SELECT tgl FROM f))) = 'BT422');
SELECT pg_temp.cek('B3 tanggal yang bukan hari slot itu ditolak trigger (BT422)',
  pg_temp.galat(format($q$INSERT INTO absensi_mapel (id_siswa, id_rombel, id_pengampu, id_slot_jam, tanggal, status_kehadiran)
    VALUES (%L, %L, %L, %L, %L, 'HADIR')$q$, (SELECT id_siswa FROM sis), (SELECT rombel FROM f), (SELECT pengampu FROM f), (SELECT slot FROM f), (SELECT tgl + 1 FROM f))) = 'BT422');
SELECT pg_temp.cek('B4 tanggal di luar semester ditolak trigger (BT422)',
  pg_temp.galat(format($q$INSERT INTO absensi_mapel (id_siswa, id_rombel, id_pengampu, id_slot_jam, tanggal, status_kehadiran)
    VALUES (%L, %L, %L, %L, %L, 'HADIR')$q$, (SELECT id_siswa FROM sis), (SELECT rombel FROM f), (SELECT pengampu FROM f), (SELECT slot FROM f), (SELECT tgl - 364 FROM f))) = 'BT422');

-- Catatan sah: siswa IZIN di jam ini, dengan alasan.
CREATE TEMP TABLE sebelum AS
SELECT (SELECT count(*) FROM absensi_harian) AS harian, (SELECT count(*) FROM rekap_absensi_bulanan) AS rekap;
INSERT INTO absensi_mapel (id_siswa, id_rombel, id_pengampu, id_slot_jam, tanggal, status_kehadiran, alasan)
SELECT s.id_siswa, f.rombel, f.pengampu, f.slot, f.tgl, 'IZIN', 'Dipanggil guru BK' FROM f, sis s;

SELECT pg_temp.cek('B5 catatan sah tersimpan dengan alasan',
  (SELECT alasan FROM absensi_mapel a, f, sis s WHERE a.id_siswa = s.id_siswa AND a.tanggal = f.tgl AND a.id_slot_jam = f.slot) = 'Dipanggil guru BK');
SELECT pg_temp.cek('B6 siswa yang sama, tanggal dan jam yang sama tidak bisa dua kali (23505)',
  pg_temp.galat(format($q$INSERT INTO absensi_mapel (id_siswa, id_rombel, id_pengampu, id_slot_jam, tanggal, status_kehadiran)
    VALUES (%L, %L, %L, %L, %L, 'HADIR')$q$, (SELECT id_siswa FROM sis), (SELECT rombel FROM f), (SELECT pengampu FROM f), (SELECT slot FROM f), (SELECT tgl FROM f))) = '23505');

-- C. Dua buku independen
SELECT pg_temp.cek('C1 menulis buku mapel tidak menambah buku harian atau rekap bulanan',
  (SELECT harian = (SELECT count(*) FROM absensi_harian) AND rekap = (SELECT count(*) FROM rekap_absensi_bulanan) FROM sebelum));
SELECT pg_temp.cek('C2 tanpa catatan harian tidak ada konflik (belum diisi bukan konflik)',
  NOT EXISTS (SELECT 1 FROM v_konflik_absensi k, f, sis s WHERE k.id_siswa = s.id_siswa AND k.tanggal = f.tgl));

INSERT INTO absensi_harian (id_siswa, id_rombel, tanggal, status_kehadiran) SELECT s.id_siswa, f.rombel, f.tgl, 'HADIR' FROM f, sis s;
SELECT pg_temp.cek('C3 harian HADIR vs mapel IZIN muncul di v_konflik_absensi beserta alasan dan nama mapel',
  EXISTS (SELECT 1 FROM v_konflik_absensi k, f, sis s
          WHERE k.id_siswa = s.id_siswa AND k.tanggal = f.tgl AND k.id_rombel = f.rombel
            AND k.status_harian = 'HADIR' AND k.status_mapel = 'IZIN' AND k.alasan = 'Dipanggil guru BK' AND k.nama_mapel IS NOT NULL));

UPDATE absensi_harian SET status_kehadiran = 'IZIN' WHERE id_siswa = (SELECT id_siswa FROM sis) AND tanggal = (SELECT tgl FROM f);
SELECT pg_temp.cek('C4 status kedua buku sama = bukan konflik',
  NOT EXISTS (SELECT 1 FROM v_konflik_absensi k, f, sis s WHERE k.id_siswa = s.id_siswa AND k.tanggal = f.tgl));
SELECT pg_temp.cek('C5 mengubah buku harian tidak menyentuh buku mapel',
  (SELECT status_kehadiran FROM absensi_mapel a, f, sis s WHERE a.id_siswa = s.id_siswa AND a.tanggal = f.tgl AND a.id_slot_jam = f.slot) = 'IZIN');

-- D. Akun sekretaris: satu akun paling banyak satu rombel per semester (indeks ux_rombel_sekretaris).
CREATE TEMP TABLE dua AS
SELECT r.id FROM rombel r, f WHERE r.id_semester = f.sem ORDER BY r.id LIMIT 2;
UPDATE rombel SET id_user_sekretaris = NULL WHERE id IN (SELECT id FROM dua);
UPDATE rombel SET id_user_sekretaris = '00000000-0000-0000-0000-000000000001' WHERE id = (SELECT min(id::text)::uuid FROM dua);
SELECT pg_temp.cek('D1 akun yang sama di rombel kedua semester yang sama ditolak (23505)',
  pg_temp.galat(format($q$UPDATE rombel SET id_user_sekretaris = '00000000-0000-0000-0000-000000000001' WHERE id = %L$q$,
    (SELECT max(id::text)::uuid FROM dua))) = '23505');
SELECT pg_temp.cek('D2 akun yang tidak ada di schema_yayasan.users ditolak FK (23503)',
  pg_temp.galat(format($q$UPDATE rombel SET id_user_sekretaris = %L WHERE id = %L$q$,
    gen_random_uuid(), (SELECT max(id::text)::uuid FROM dua))) = '23503');

ROLLBACK;
