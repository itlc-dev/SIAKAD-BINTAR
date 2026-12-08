-- database/tests/36_paket1_aktivasi_ta_sql.sql (Paket 1 · BUG-01 + AUD-02).
-- Uji verifikasi SQL untuk fungsi SECURITY DEFINER:
--   * sp_aktifkan_tahun_ajaran(uuid, uuid, text)
--   * sp_aktifkan_semester(uuid, text)
-- Memverifikasi hak EXECUTE (siakad_app=true, PUBLIC=false), tolak non-admin (BT403), tolak alasan kosong/pendek (BT422),
-- tolak UUID tidak ditemukan (BT404), pergantian MAJU & MUNDUR atomik (TA + semester), idempotensi TETAP, dan audit_log.
-- Dijalankan sebagai superuser `siakad` pada tiap schema jenjang. Satu transaksi penuh di-ROLLBACK.
--   PGOPTIONS="-c search_path=schema_sd" psql -h 127.0.0.1 -U siakad -d <db> -v ON_ERROR_STOP=1 -f database/tests/36_paket1_aktivasi_ta_sql.sql
BEGIN;

CREATE FUNCTION pg_temp.cek(p_nama text, p_ok boolean, p_rinci text DEFAULT '') RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  IF p_ok THEN RAISE NOTICE 'LULUS  %', p_nama;
  ELSE RAISE EXCEPTION 'GAGAL  % %', p_nama, p_rinci; END IF;
END $$;

CREATE FUNCTION pg_temp.harus_tolak(p_nama text, p_sql text, p_state text) RETURNS void LANGUAGE plpgsql AS $$
DECLARE v_state text := '';
BEGIN
  BEGIN
    EXECUTE p_sql;
  EXCEPTION WHEN OTHERS THEN
    v_state := SQLSTATE;
  END;
  PERFORM pg_temp.cek(p_nama, COALESCE(v_state, '') = p_state, format('(dapat: %s, harap: %s)', v_state, p_state));
END $$;

-- T1: Hak EXECUTE hanya untuk siakad_app, dicabut dari PUBLIC
SELECT pg_temp.cek(
  'T1 hak EXECUTE sp_aktifkan_tahun_ajaran & sp_aktifkan_semester (siakad_app=true, PUBLIC=false)',
  has_function_privilege('siakad_app', 'sp_aktifkan_tahun_ajaran(uuid, uuid, text)', 'EXECUTE')
  AND has_function_privilege('siakad_app', 'sp_aktifkan_semester(uuid, text)', 'EXECUTE')
  AND NOT has_function_privilege('public', 'sp_aktifkan_tahun_ajaran(uuid, uuid, text)', 'EXECUTE')
  AND NOT has_function_privilege('public', 'sp_aktifkan_semester(uuid, text)', 'EXECUTE')
);

-- Fixture mandiri (tahun ajaran masa depan yang terisolasi dari data seed)
CREATE TEMP TABLE fx AS
SELECT
  gen_random_uuid() AS id_u_admin,
  gen_random_uuid() AS id_u_guru,
  gen_random_uuid() AS id_ta_1,
  gen_random_uuid() AS id_ta_2,
  gen_random_uuid() AS id_sem_1a,
  gen_random_uuid() AS id_sem_1b,
  gen_random_uuid() AS id_sem_2a;

INSERT INTO schema_yayasan.users (id, username, nama_lengkap, auth_provider, is_active)
SELECT id_u_admin, 'uji36_adm_' || current_schema(), 'Admin Uji 36', 'LOCAL', true FROM fx
UNION ALL
SELECT id_u_guru, 'uji36_gru_' || current_schema(), 'Guru Uji 36', 'LOCAL', true FROM fx;

-- Nonaktifkan TA/semester eksisting di dalam transaksi uji agar fixture 100% deterministik
SELECT set_config('app.naik_semester', 'on', true);
UPDATE semester SET is_active = false WHERE is_active;
UPDATE tahun_ajaran SET is_active = false WHERE is_active;
SELECT set_config('app.naik_semester', '', true);

INSERT INTO tahun_ajaran (id, kode, nama, tgl_mulai, tgl_selesai, is_active)
SELECT id_ta_1, '2096/2097', 'TA Uji 36 Awal', DATE '2096-07-01', DATE '2097-06-30', false FROM fx
UNION ALL
SELECT id_ta_2, '2097/2098', 'TA Uji 36 Baru', DATE '2097-07-01', DATE '2098-06-30', false FROM fx;

INSERT INTO semester (id, id_tahun_ajaran, semester_ke, nama, tgl_mulai, tgl_selesai, is_active)
SELECT id_sem_1a, id_ta_1, 1, 'Ganjil 2096/2097', DATE '2096-07-01', DATE '2096-12-20', false FROM fx
UNION ALL
SELECT id_sem_1b, id_ta_1, 2, 'Genap 2096/2097', DATE '2097-01-05', DATE '2097-06-20', false FROM fx
UNION ALL
SELECT id_sem_2a, id_ta_2, 1, 'Ganjil 2097/2098', DATE '2097-07-01', DATE '2097-12-20', false FROM fx;

-- T2: Non-admin ditolak BT403
DO $$
DECLARE v_fx fx;
BEGIN
  SELECT * INTO v_fx FROM fx;
  PERFORM set_config('app.actor_id', v_fx.id_u_guru::text, true);
  PERFORM set_config('app.actor_roles', 'GURU', true);
  PERFORM pg_temp.harus_tolak(
    'T2a non-admin ditolak pada sp_aktifkan_tahun_ajaran',
    format('SELECT sp_aktifkan_tahun_ajaran(%L::uuid, NULL, %L)', v_fx.id_ta_1, 'Alasan cukup panjang untuk uji'),
    'BT403'
  );
  PERFORM pg_temp.harus_tolak(
    'T2b non-admin ditolak pada sp_aktifkan_semester',
    format('SELECT sp_aktifkan_semester(%L::uuid, %L)', v_fx.id_sem_1a, 'Alasan cukup panjang untuk uji'),
    'BT403'
  );
END $$;

-- T3: Aktivasi AWAL (belum ada TA/semester aktif) berhasil tanpa alasan, lalu pergantian tanpa alasan ditolak BT422
DO $$
DECLARE
  v_fx fx;
  v_res jsonb;
  v_audit_count int;
BEGIN
  SELECT * INTO v_fx FROM fx;
  PERFORM set_config('app.actor_id', v_fx.id_u_admin::text, true);
  PERFORM set_config('app.actor_roles', 'ADMIN_JENJANG', true);
  PERFORM set_config('app.actor_ip', '127.0.0.1', true);

  v_res := sp_aktifkan_tahun_ajaran(v_fx.id_ta_1, NULL, NULL);
  PERFORM pg_temp.cek(
    'T3a aktivasi AWAL berhasil & mengaktifkan semester pertama',
    (v_res->>'berubah')::boolean = true
    AND v_res->>'arah' = 'AWAL'
    AND (v_res->>'id_semester_baru')::uuid = v_fx.id_sem_1a
  );

  -- Tolak ganti TA tanpa alasan / alasan < 10 karakter
  PERFORM pg_temp.harus_tolak(
    'T3b ganti TA tanpa alasan ditolak BT422',
    format('SELECT sp_aktifkan_tahun_ajaran(%L::uuid, NULL, %L)', v_fx.id_ta_2, 'pendek'),
    'BT422'
  );

  -- Tolak ganti semester tanpa alasan
  PERFORM pg_temp.harus_tolak(
    'T3c ganti semester tanpa alasan ditolak BT422',
    format('SELECT sp_aktifkan_semester(%L::uuid, NULL)', v_fx.id_sem_1b),
    'BT422'
  );

  -- Tolak UUID tidak ditemukan
  PERFORM pg_temp.harus_tolak(
    'T4a TA tidak ditemukan ditolak BT404',
    format('SELECT sp_aktifkan_tahun_ajaran(%L::uuid, NULL, %L)', gen_random_uuid(), 'Alasan uji panjang 123'),
    'BT404'
  );
  PERFORM pg_temp.harus_tolak(
    'T4b semester tidak ditemukan ditolak BT404',
    format('SELECT sp_aktifkan_semester(%L::uuid, %L)', gen_random_uuid(), 'Alasan uji panjang 123'),
    'BT404'
  );

  -- T5: Ganti TA MAJU + audit_log
  v_res := sp_aktifkan_tahun_ajaran(v_fx.id_ta_2, v_fx.id_sem_2a, 'Persiapan operasional tahun ajaran baru 2097/2098');
  PERFORM pg_temp.cek(
    'T5a ganti TA MAJU mengaktifkan TA 2 & semester 2a serta menonaktifkan TA 1',
    (v_res->>'berubah')::boolean = true
    AND v_res->>'arah' = 'MAJU'
    AND (SELECT count(*) = 1 FROM tahun_ajaran WHERE is_active AND id = v_fx.id_ta_2)
    AND (SELECT count(*) = 1 FROM semester WHERE is_active AND id = v_fx.id_sem_2a)
  );

  SELECT count(*) INTO v_audit_count
  FROM schema_yayasan.audit_log
  WHERE aksi = 'GANTI_TAHUN_AJARAN' AND id_record_target = v_fx.id_ta_2 AND id_user = v_fx.id_u_admin;
  PERFORM pg_temp.cek('T5b audit_log mencatat aksi GANTI_TAHUN_AJARAN', v_audit_count = 1);

  -- T6: Idempotensi TETAP tidak menulis audit tambahan
  v_res := sp_aktifkan_tahun_ajaran(v_fx.id_ta_2, v_fx.id_sem_2a, 'Tidak seharusnya berubah');
  SELECT count(*) INTO v_audit_count
  FROM schema_yayasan.audit_log
  WHERE aksi = 'GANTI_TAHUN_AJARAN' AND id_record_target = v_fx.id_ta_2 AND id_user = v_fx.id_u_admin;
  PERFORM pg_temp.cek(
    'T6 panggilan ulang pada TA+semester aktif bersifat idempoten (TETAP)',
    (v_res->>'berubah')::boolean = false AND v_res->>'arah' = 'TETAP' AND v_audit_count = 1
  );

  -- T7: Ganti semester MUNDUR ke TA 1 semester 1b + audit_log GANTI_SEMESTER
  v_res := sp_aktifkan_semester(v_fx.id_sem_1b, 'Koreksi nilai rapor semester genap 2096/2097 atas izin kepsek');
  SELECT count(*) INTO v_audit_count
  FROM schema_yayasan.audit_log
  WHERE aksi = 'GANTI_SEMESTER' AND id_record_target = v_fx.id_sem_1b AND id_user = v_fx.id_u_admin;
  PERFORM pg_temp.cek(
    'T7 ganti semester MUNDUR mengaktifkan semester 1b + TA 1 induknya & mencatat GANTI_SEMESTER',
    (v_res->>'berubah')::boolean = true
    AND v_res->>'arah' = 'MUNDUR'
    AND (SELECT count(*) = 1 FROM tahun_ajaran WHERE is_active AND id = v_fx.id_ta_1)
    AND (SELECT count(*) = 1 FROM semester WHERE is_active AND id = v_fx.id_sem_1b)
    AND v_audit_count = 1
  );
END $$;

ROLLBACK;
