-- database/tests/10_kasir_kartu.sql (F4-01, F4-05; sprint MVP Putaran 5, Nabil). Uji untuk database/sql/jenjang/10_kasir_kartu.sql,
-- tabel idempotency_key (migrasi 20261114120000), dan hak siakad_app di 95_grants.sql.
-- Dijalankan SEBAGAI siakad_app (SET LOCAL ROLE) dengan konteks aktor (app.actor_*) seperti TenantPrisma.transaksi; fixture memakai
-- RESET ROLE. Satu transaksi, ROLLBACK. Prasyarat: db:deploy + seed sintetis (tagihan SPP, akun <jenjang>.kasir1, .kasir2, .bendahara).
--   docker exec -i -e PGOPTIONS="-c search_path=schema_sd" siakad-dev-postgres-1 \
--     psql -U siakad -d siakad_dev -v ON_ERROR_STOP=1 -f - < database/tests/10_kasir_kartu.sql
-- Tidak diuji di sini: header Idempotency-Key dan replay respons (backend, kasir.service.spec.ts), dispensasi (butuh
-- maks_hari_dispensasi di unit_jenjang, belum dikonfigurasi).
BEGIN;

CREATE FUNCTION pg_temp.cek(p_nama text, p_ok boolean, p_rinci text DEFAULT '') RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  IF p_ok THEN RAISE NOTICE 'LULUS  %', p_nama;
  ELSE RAISE EXCEPTION 'GAGAL  % %', p_nama, p_rinci; END IF;
END $$;

-- SQLSTATE dari satu pernyataan, atau 'OK'.
CREATE FUNCTION pg_temp.galat(p_sql text) RETURNS text LANGUAGE plpgsql AS $$
BEGIN
  EXECUTE p_sql;
  RETURN 'OK';
EXCEPTION WHEN OTHERS THEN RETURN SQLSTATE;
END $$;

CREATE FUNCTION pg_temp.aktor(p_id uuid, p_roles text) RETURNS void LANGUAGE sql AS $$
  SELECT set_config('app.actor_id', p_id::text, true), set_config('app.actor_roles', p_roles, true), set_config('app.actor_ip', '127.0.0.1', true)
$$;

-- ─── Fixture ─────────────────────────────────────────────────────────────────────────────────────────────────────────
CREATE TEMP TABLE f AS
SELECT (SELECT u.id FROM schema_yayasan.users u WHERE u.username = j.kode || '.kasir1') AS user_kasir,
       (SELECT st.id FROM staf st JOIN schema_yayasan.users u ON u.id = st.id_user WHERE u.username = j.kode || '.kasir1') AS staf_kasir,
       (SELECT st.id FROM staf st JOIN schema_yayasan.users u ON u.id = st.id_user WHERE u.username = j.kode || '.kasir2') AS staf_kasir2,
       (SELECT u.id FROM schema_yayasan.users u WHERE u.username = j.kode || '.bendahara') AS user_bendahara,
       (SELECT u.id FROM schema_yayasan.users u WHERE u.username = j.kode || '.guru001') AS user_guru,
       (SELECT s.id FROM semester s WHERE s.is_active) AS sem,
       (SELECT jt.id FROM jenis_tagihan jt WHERE jt.kode = 'SPP') AS jenis_spp,
       -- Siswa menunggak: punya tagihan SPP belum lunas yang sudah jatuh tempo.
       (SELECT t.id_siswa FROM tagihan_spp t JOIN siswa s ON s.id = t.id_siswa AND s.status_siswa = 'AKTIF'
        WHERE t.status_tagihan IN ('BELUM_BAYAR', 'SEBAGIAN') AND t.tgl_jatuh_tempo < current_date
        ORDER BY t.id_siswa LIMIT 1) AS siswa
FROM (SELECT lower(replace(current_schema(), 'schema_', '')) AS kode) j;
GRANT SELECT ON f TO siakad_app;

SELECT pg_temp.cek('F0 fixture lengkap (kasir1, kasir2, bendahara, guru, semester aktif, jenis SPP, siswa menunggak)',
  (SELECT user_kasir IS NOT NULL AND staf_kasir IS NOT NULL AND staf_kasir2 IS NOT NULL AND user_bendahara IS NOT NULL
          AND user_guru IS NOT NULL AND sem IS NOT NULL AND jenis_spp IS NOT NULL AND siswa IS NOT NULL FROM f));

-- Periode ujian aktif seminggu lagi: semua tagihan yang sudah jatuh tempo masuk hitungan tunggakan.
-- Rentang periode wajib di dalam semester dan hanya satu periode yang boleh aktif (ACC-1): periode seed dinonaktifkan, tanggal mengikuti akhir semester.
UPDATE periode_ujian SET is_active = false WHERE is_active;
INSERT INTO periode_ujian (id_semester, jenis_ujian, tgl_mulai, tgl_selesai, is_active)
SELECT f.sem, 'PAS', s.tgl_selesai - 6, s.tgl_selesai, true FROM f JOIN semester s ON s.id = f.sem
WHERE NOT EXISTS (SELECT 1 FROM periode_ujian p WHERE p.id_semester = f.sem AND p.jenis_ujian = 'PAS');
CREATE TEMP TABLE pu AS SELECT id FROM periode_ujian WHERE is_active ORDER BY created_at DESC LIMIT 1;
GRANT SELECT ON pu TO siakad_app;

-- Tabel hasil antara dibuat di sini: siakad_app tidak punya hak TEMP (BUG-024), jadi di bawah hanya mengisinya.
CREATE TEMP TABLE tg (id uuid, sisa_tagihan numeric);
CREATE TEMP TABLE sh (id uuid);
CREATE TEMP TABLE g1 (dibuat integer, dilewati integer);
CREATE TEMP TABLE g2 (dibuat integer, dilewati integer);
CREATE TEMP TABLE td (id uuid, nominal_tagihan numeric);
GRANT ALL ON tg, sh, g1, g2, td TO siakad_app;

-- ─── Hak siakad_app ──────────────────────────────────────────────────────────────────────────────────────────────────
SET LOCAL ROLE siakad_app;

SELECT pg_temp.cek('K1 siakad_app tidak bisa INSERT pembayaran langsung (42501)',
  pg_temp.galat($q$INSERT INTO pembayaran (id_tagihan, id_shift_kasir, no_kwitansi, nominal_bayar, metode_pembayaran)
                   SELECT t.id, gen_random_uuid(), 'X', 1, 'TUNAI' FROM tagihan_spp t LIMIT 1$q$) = '42501');
SELECT pg_temp.cek('K2 siakad_app tidak bisa UPDATE tagihan_spp.sisa_tagihan langsung (42501)',
  pg_temp.galat('UPDATE tagihan_spp SET sisa_tagihan = 0 WHERE id_siswa = (SELECT siswa FROM f)') = '42501');
SELECT pg_temp.cek('K3 siakad_app tidak bisa UPDATE hak_akses_kartu_ujian langsung (42501)',
  pg_temp.galat($q$UPDATE hak_akses_kartu_ujian SET status_akses = 'REGULAR_UNLOCKED'$q$) = '42501');

-- ─── Evaluasi kartu awal ─────────────────────────────────────────────────────────────────────────────────────────────
SELECT pg_temp.aktor((SELECT user_kasir FROM f), 'KASIR');
SELECT pg_temp.cek('E1 tunggakan siswa menunggak > 0',
  fn_tunggakan_spp((SELECT siswa FROM f), (SELECT id FROM pu)) > 0);
SELECT pg_temp.cek('E2 fn_evaluasi_kartu siswa menunggak = BLOCKED, desain NONE',
  (SELECT status_akses = 'BLOCKED' AND jenis_desain_kartu = 'NONE' FROM fn_evaluasi_kartu((SELECT siswa FROM f), (SELECT id FROM pu))));

-- Tagihan menunggak siswa, urut id (urutan lock §3.1).
INSERT INTO tg
SELECT t.id, t.sisa_tagihan FROM tagihan_spp t
WHERE t.id_siswa = (SELECT siswa FROM f) AND t.status_tagihan IN ('BELUM_BAYAR', 'SEBAGIAN')
  AND t.tgl_jatuh_tempo <= (SELECT tgl_mulai FROM periode_ujian WHERE id = (SELECT id FROM pu))
ORDER BY t.id;

-- ─── Shift ───────────────────────────────────────────────────────────────────────────────────────────────────────────
SELECT pg_temp.cek('S1 bayar dengan shift TUTUP (seed) ditolak BT409',
  pg_temp.galat(format($q$SELECT sp_bayar_tagihan(%L, %L, %L, 1000, 'TUNAI')$q$,
    (SELECT id FROM tg LIMIT 1), (SELECT id FROM shift_kasir WHERE status_shift = 'TUTUP' AND id_petugas = (SELECT staf_kasir FROM f) LIMIT 1),
    (SELECT staf_kasir FROM f))) = 'BT409');

-- Kasir membuka shift (shift_kasir boleh ditulis siakad_app; total_penerimaan diubah sp_bayar_tagihan).
INSERT INTO shift_kasir (id_petugas, saldo_awal, status_shift) SELECT staf_kasir, 0, 'BUKA' FROM f;
INSERT INTO sh SELECT id FROM shift_kasir WHERE id_petugas = (SELECT staf_kasir FROM f) AND status_shift = 'BUKA';

-- ─── Penolakan ───────────────────────────────────────────────────────────────────────────────────────────────────────
SELECT pg_temp.aktor((SELECT user_guru FROM f), 'GURU');
SELECT pg_temp.cek('P1 aktor bukan kasir (GURU) ditolak BT403',
  pg_temp.galat(format($q$SELECT sp_bayar_tagihan(%L, %L, %L, 1000, 'TUNAI')$q$,
    (SELECT id FROM tg LIMIT 1), (SELECT id FROM sh), (SELECT staf_kasir FROM f))) = 'BT403');

SELECT pg_temp.aktor((SELECT user_kasir FROM f), 'KASIR');
SELECT pg_temp.cek('P2 kasir memakai id staf kasir lain ditolak BT403',
  pg_temp.galat(format($q$SELECT sp_bayar_tagihan(%L, %L, %L, 1000, 'TUNAI')$q$,
    (SELECT id FROM tg LIMIT 1), (SELECT id FROM sh), (SELECT staf_kasir2 FROM f))) = 'BT403');
-- BUG-101: staf yang dinonaktifkan tidak boleh menerima uang walau role KASIR dan tokennya masih beredar. Fungsi bersama
-- fn_petugas_milik_aktor juga dipakai sp_override_kartu (dispensasi), jadi satu pemeriksaan menutup keduanya.
RESET ROLE;
UPDATE staf SET is_active = false WHERE id = (SELECT staf_kasir FROM f);
SET LOCAL ROLE siakad_app;
SELECT pg_temp.aktor((SELECT user_kasir FROM f), 'KASIR');
SELECT pg_temp.cek('P2b petugas nonaktif ditolak BT403 saat menerima pembayaran (BUG-101)',
  pg_temp.galat(format($q$SELECT sp_bayar_tagihan(%L, %L, %L, 1000, 'TUNAI')$q$,
    (SELECT id FROM tg LIMIT 1), (SELECT id FROM sh), (SELECT staf_kasir FROM f))) = 'BT403');
RESET ROLE;
SELECT pg_temp.cek('P2c fn_petugas_milik_aktor: nonaktif = false (juga untuk dispensasi)',
  NOT fn_petugas_milik_aktor((SELECT staf_kasir FROM f)));
UPDATE staf SET is_active = true WHERE id = (SELECT staf_kasir FROM f);
SELECT pg_temp.cek('P2d fn_petugas_milik_aktor: aktif kembali = true',
  fn_petugas_milik_aktor((SELECT staf_kasir FROM f)));
SET LOCAL ROLE siakad_app;
SELECT pg_temp.aktor((SELECT user_kasir FROM f), 'KASIR');
SELECT pg_temp.cek('P3 nominal 0 ditolak BT422',
  pg_temp.galat(format($q$SELECT sp_bayar_tagihan(%L, %L, %L, 0, 'TUNAI')$q$,
    (SELECT id FROM tg LIMIT 1), (SELECT id FROM sh), (SELECT staf_kasir FROM f))) = 'BT422');
SELECT pg_temp.cek('P4 nominal melebihi sisa tagihan ditolak BT409',
  pg_temp.galat(format($q$SELECT sp_bayar_tagihan(%L, %L, %L, %s, 'TUNAI')$q$,
    (SELECT id FROM tg LIMIT 1), (SELECT id FROM sh), (SELECT staf_kasir FROM f), (SELECT sisa_tagihan + 1 FROM tg LIMIT 1))) = 'BT409');
SELECT pg_temp.cek('P5 tagihan tidak ada ditolak BT404',
  pg_temp.galat(format($q$SELECT sp_bayar_tagihan(%L, %L, %L, 1000, 'TUNAI')$q$,
    gen_random_uuid(), (SELECT id FROM sh), (SELECT staf_kasir FROM f))) = 'BT404');

-- ─── Bayar sebagian lalu lunas ───────────────────────────────────────────────────────────────────────────────────────
SELECT sp_bayar_tagihan((SELECT id FROM tg LIMIT 1), (SELECT id FROM sh), (SELECT staf_kasir FROM f), 1000, 'TUNAI');
SELECT pg_temp.cek('B1 bayar sebagian: status SEBAGIAN, sisa berkurang 1000',
  (SELECT t.status_tagihan = 'SEBAGIAN' AND t.sisa_tagihan = tg.sisa_tagihan - 1000
   FROM tagihan_spp t JOIN tg ON tg.id = t.id WHERE t.id = (SELECT id FROM tg LIMIT 1)));
SELECT pg_temp.cek('B2 pembayaran tercatat dengan no_kwitansi berawalan KW/',
  (SELECT count(*) = 1 AND bool_and(no_kwitansi LIKE 'KW/%') FROM pembayaran WHERE id_shift_kasir = (SELECT id FROM sh)));
SELECT pg_temp.cek('B3 total_penerimaan shift bertambah 1000',
  (SELECT total_penerimaan = 1000 FROM shift_kasir WHERE id = (SELECT id FROM sh)));
SELECT pg_temp.cek('B4 kartu masih BLOCKED selama masih menunggak',
  (SELECT status_akses = 'BLOCKED' FROM hak_akses_kartu_ujian
   WHERE id_siswa = (SELECT siswa FROM f) AND id_periode_ujian = (SELECT id FROM pu)));

-- Lunasi semua tunggakan, urut id, dalam transaksi yang sama.
SELECT sp_bayar_tagihan(t.id, (SELECT id FROM sh), (SELECT staf_kasir FROM f), t.sisa_tagihan, 'TUNAI')
FROM (SELECT x.id, x.sisa_tagihan FROM tagihan_spp x JOIN tg ON tg.id = x.id ORDER BY x.id) t;

SELECT pg_temp.cek('B5 semua tunggakan LUNAS, tunggakan = 0',
  fn_tunggakan_spp((SELECT siswa FROM f), (SELECT id FROM pu)) = 0
  AND (SELECT bool_and(t.status_tagihan = 'LUNAS') FROM tagihan_spp t JOIN tg ON tg.id = t.id));
SELECT pg_temp.cek('B6 trigger mengubah kartu menjadi REGULAR_UNLOCKED, desain KARTU_REGULER',
  (SELECT status_akses = 'REGULAR_UNLOCKED' AND jenis_desain_kartu = 'KARTU_REGULER' FROM hak_akses_kartu_ujian
   WHERE id_siswa = (SELECT siswa FROM f) AND id_periode_ujian = (SELECT id FROM pu)));
SELECT pg_temp.cek('B7 bayar tagihan LUNAS ditolak BT409',
  pg_temp.galat(format($q$SELECT sp_bayar_tagihan(%L, %L, %L, 1000, 'TUNAI')$q$,
    (SELECT id FROM tg LIMIT 1), (SELECT id FROM sh), (SELECT staf_kasir FROM f))) = 'BT409');

-- Shift ditutup: pembayaran berikutnya ditolak.
UPDATE shift_kasir SET status_shift = 'TUTUP', waktu_tutup = now() WHERE id = (SELECT id FROM sh);
SELECT pg_temp.cek('S2 bayar di shift yang sudah ditutup ditolak BT409',
  pg_temp.galat(format($q$SELECT sp_bayar_tagihan(t.id, %L, %L, 1000, 'TUNAI') FROM tagihan_spp t
                         WHERE t.status_tagihan = 'BELUM_BAYAR' LIMIT 1$q$,
    (SELECT id FROM sh), (SELECT staf_kasir FROM f))) = 'BT409');

-- ─── Generate tagihan (idempoten) ────────────────────────────────────────────────────────────────────────────────────
SELECT pg_temp.cek('G1 kasir tidak boleh generate tagihan (BT403)',
  pg_temp.galat(format($q$SELECT * FROM sp_generate_tagihan(%L, %L, 'UJI-01', current_date + 30)$q$,
    (SELECT jenis_spp FROM f), (SELECT sem FROM f))) = 'BT403');

SELECT pg_temp.aktor((SELECT user_bendahara FROM f), 'BENDAHARA');
INSERT INTO g1 SELECT * FROM sp_generate_tagihan((SELECT jenis_spp FROM f), (SELECT sem FROM f), 'UJI-01', current_date + 30);
INSERT INTO g2 SELECT * FROM sp_generate_tagihan((SELECT jenis_spp FROM f), (SELECT sem FROM f), 'UJI-01', current_date + 30);
SELECT pg_temp.cek('G2 generate pertama membuat tagihan untuk siswa aktif (dibuat > 0, dilewati 0)',
  (SELECT dibuat > 0 AND dilewati = 0 FROM g1));
SELECT pg_temp.cek('G3 generate kedua tidak menggandakan (dibuat 0, dilewati = dibuat pertama)',
  (SELECT g2.dibuat = 0 AND g2.dilewati = g1.dibuat FROM g1, g2));
SELECT pg_temp.cek('G4 tepat satu tagihan per siswa untuk bulan itu',
  (SELECT count(*) = count(DISTINCT id_siswa) AND count(*) = (SELECT dibuat FROM g1)
   FROM tagihan_spp WHERE bulan = 'UJI-01' AND id_semester = (SELECT sem FROM f)));

-- ─── Diskon (USL-023) ────────────────────────────────────────────────────────────────────────────────────────────────
INSERT INTO td SELECT id, nominal_tagihan FROM tagihan_spp WHERE bulan = 'UJI-01' ORDER BY id LIMIT 2;
SELECT pg_temp.cek('D1 diskon tanpa alasan ditolak BT422',
  pg_temp.galat(format($q$SELECT sp_ubah_diskon(%L, 1000, '')$q$, (SELECT id FROM td ORDER BY id LIMIT 1))) = 'BT422');
SELECT pg_temp.cek('D2 diskon melebihi nominal ditolak BT422',
  pg_temp.galat(format($q$SELECT sp_ubah_diskon(%L, %s, 'uji')$q$,
    (SELECT id FROM td ORDER BY id LIMIT 1), (SELECT nominal_tagihan + 1 FROM td ORDER BY id LIMIT 1))) = 'BT422');
SELECT sp_ubah_diskon((SELECT id FROM td ORDER BY id LIMIT 1), 50000, 'keringanan uji');
SELECT pg_temp.cek('D3 diskon 50000: total = nominal - diskon, sisa = total, alasan di catatan',
  (SELECT t.nominal_diskon = 50000 AND t.total_tagihan = t.nominal_tagihan - 50000 AND t.sisa_tagihan = t.total_tagihan
          AND t.catatan = 'keringanan uji'
   FROM tagihan_spp t WHERE t.id = (SELECT id FROM td ORDER BY id LIMIT 1)));
SELECT sp_ubah_diskon((SELECT id FROM td ORDER BY id OFFSET 1 LIMIT 1), (SELECT nominal_tagihan FROM td ORDER BY id OFFSET 1 LIMIT 1), 'beasiswa penuh');
SELECT pg_temp.cek('D4 diskon penuh menjadikan tagihan LUNAS',
  (SELECT status_tagihan = 'LUNAS' AND sisa_tagihan = 0 FROM tagihan_spp WHERE id = (SELECT id FROM td ORDER BY id OFFSET 1 LIMIT 1)));
SELECT pg_temp.cek('D5 diskon tagihan yang sudah LUNAS ditolak BT409',
  pg_temp.galat(format($q$SELECT sp_ubah_diskon(%L, 0, 'batal')$q$, (SELECT id FROM td ORDER BY id OFFSET 1 LIMIT 1))) = 'BT409');
SELECT pg_temp.aktor((SELECT user_kasir FROM f), 'KASIR');
SELECT pg_temp.cek('D6 kasir tidak boleh mengubah diskon (BT403)',
  pg_temp.galat(format($q$SELECT sp_ubah_diskon(%L, 0, 'x')$q$, (SELECT id FROM td ORDER BY id LIMIT 1))) = 'BT403');

-- ─── idempotency_key ─────────────────────────────────────────────────────────────────────────────────────────────────
INSERT INTO idempotency_key (id_petugas, kunci, hash_body, status_http, respons)
SELECT user_kasir, 'kunci-uji-0123456789', repeat('a', 64), 201, '{"ok": true}'::jsonb FROM f;
SELECT pg_temp.cek('I1 siakad_app boleh INSERT dan SELECT idempotency_key',
  (SELECT count(*) = 1 FROM idempotency_key WHERE kunci = 'kunci-uji-0123456789'));
SELECT pg_temp.cek('I2 kunci sama untuk petugas yang sama ditolak unik (23505)',
  pg_temp.galat($q$INSERT INTO idempotency_key (id_petugas, kunci, hash_body, status_http, respons)
                   SELECT user_kasir, 'kunci-uji-0123456789', repeat('b', 64), 201, '{}' FROM f$q$) = '23505');
SELECT pg_temp.cek('I3 siakad_app tidak boleh UPDATE idempotency_key (42501)',
  pg_temp.galat($q$UPDATE idempotency_key SET status_http = 500$q$) = '42501');
DELETE FROM idempotency_key WHERE kunci = 'kunci-uji-0123456789';
SELECT pg_temp.cek('I4 siakad_app boleh DELETE idempotency_key (TTL)',
  (SELECT count(*) = 0 FROM idempotency_key WHERE kunci = 'kunci-uji-0123456789'));

RESET ROLE;
DO $$ BEGIN RAISE NOTICE 'SELESAI 10_kasir_kartu: semua uji LULUS (schema %)', current_schema(); END $$;
ROLLBACK;
