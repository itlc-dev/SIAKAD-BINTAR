-- database/tests/34_gelombang2_n12_sql.sql (Gelombang 2 N12 & N6 sisa, Vasha).
-- Uji verifikasi trigger audit prestasi_siswa (35_audit.sql), CHECK prestasi_siswa, indeks N12 prestasi_siswa & N6 mutasi_siswa (05_constraints.sql).
-- Dijalankan sebagai superuser `siakad` pada tiap schema jenjang. Satu transaksi penuh di-ROLLBACK.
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

CREATE TEMP TABLE fx AS
SELECT gen_random_uuid() AS id_u_admin,
       gen_random_uuid() AS id_u_siswa,
       gen_random_uuid() AS id_siswa,
       gen_random_uuid() AS id_ta,
       gen_random_uuid() AS id_sem,
       gen_random_uuid() AS id_prestasi;

INSERT INTO schema_yayasan.users (id, username, nama_lengkap, auth_provider, is_active)
SELECT id_u_admin, 'uji34_adm_' || current_schema(), 'Admin Uji 34', 'LOCAL', true FROM fx
UNION ALL
SELECT id_u_siswa, 'uji34_sw_' || current_schema(), 'Siswa Uji 34', 'LOCAL', true FROM fx;

INSERT INTO siswa (id, id_user, nis, nisn, nama_lengkap, jenis_kelamin, status_siswa, tahun_masuk)
SELECT id_siswa, id_u_siswa, 'UJI34-01', '9934000001', 'Siswa Uji 34', 'P', 'AKTIF', '2026' FROM fx;

INSERT INTO tahun_ajaran (id, kode, nama, tgl_mulai, tgl_selesai, is_active)
SELECT id_ta, 'UJI34/2099', 'TA Uji 34', '2099-07-01', '2100-06-30', false FROM fx;

INSERT INTO semester (id, id_tahun_ajaran, nama, semester_ke, tgl_mulai, tgl_selesai, is_active)
SELECT id_sem, id_ta, 'Ganjil 2099', 1, '2099-07-01', '2099-12-31', false FROM fx;

SELECT set_config('app.actor_id', (SELECT id_u_admin::text FROM fx), true),
       set_config('app.actor_roles', 'ADMIN_JENJANG', true);

-- ─── A. prestasi_siswa: INSERT, UPDATE, DELETE + Audit Log + CHECK ──────────────────────────────────────────────────
INSERT INTO prestasi_siswa (id, id_siswa, id_semester, jenis, nama, tingkat, keterangan)
SELECT id_prestasi, id_siswa, id_sem, 'AKADEMIK', 'Olimpiade Matematika Uji', 'PROVINSI', 'Juara 1' FROM fx;

UPDATE prestasi_siswa SET tingkat = 'NASIONAL', keterangan = 'Juara 2 Nasional' WHERE id = (SELECT id_prestasi FROM fx);
DELETE FROM prestasi_siswa WHERE id = (SELECT id_prestasi FROM fx);

SELECT pg_temp.harus_tolak('A1 prestasi_siswa menolak jenis di luar daftar resmi (23514)',
  format('INSERT INTO prestasi_siswa (id_siswa, id_semester, jenis, nama, tingkat) VALUES (%L, %L, ''OLAHRAGA'', ''Lomba'', ''NASIONAL'')', (SELECT id_siswa FROM fx), (SELECT id_sem FROM fx)), '23514');
SELECT pg_temp.harus_tolak('A2 prestasi_siswa menolak tingkat di luar daftar resmi (23514)',
  format('INSERT INTO prestasi_siswa (id_siswa, id_semester, jenis, nama, tingkat) VALUES (%L, %L, ''NON_AKADEMIK'', ''Lomba'', ''GALAKSI'')', (SELECT id_siswa FROM fx), (SELECT id_sem FROM fx)), '23514');

SELECT pg_temp.cek('A3 audit_log mencatat INSERT prestasi_siswa dengan id_user aktor',
  EXISTS (SELECT 1 FROM schema_yayasan.audit_log a, fx WHERE a.modul = current_schema() AND a.tabel_target = 'prestasi_siswa' AND a.id_record_target = fx.id_prestasi AND a.aksi = 'INSERT' AND a.id_user = fx.id_u_admin));
SELECT pg_temp.cek('A4 audit_log mencatat UPDATE diff prestasi_siswa (tingkat & keterangan)',
  EXISTS (SELECT 1 FROM schema_yayasan.audit_log a, fx WHERE a.modul = current_schema() AND a.tabel_target = 'prestasi_siswa' AND a.id_record_target = fx.id_prestasi AND a.aksi = 'UPDATE' AND a.data_sesudah ->> 'tingkat' = 'NASIONAL'));
SELECT pg_temp.cek('A5 audit_log mencatat DELETE snapshot prestasi_siswa',
  EXISTS (SELECT 1 FROM schema_yayasan.audit_log a, fx WHERE a.modul = current_schema() AND a.tabel_target = 'prestasi_siswa' AND a.id_record_target = fx.id_prestasi AND a.aksi = 'DELETE' AND a.data_sebelum ->> 'nama' = 'Olimpiade Matematika Uji'));

-- ─── B. Indeks N12 (prestasi_siswa) & N6 (mutasi_siswa per semester) ─────────────────────────────────────────────────
SELECT pg_temp.cek('B1 indeks N12 prestasi_siswa terpasang (2 indeks)',
  (SELECT count(*) FROM pg_indexes WHERE schemaname = current_schema() AND tablename = 'prestasi_siswa'
    AND indexname IN ('ix_prestasi_siswa_daftar', 'ix_prestasi_siswa_riwayat')) = 2);
SELECT pg_temp.cek('B2 indeks N6 mutasi_siswa per semester terpasang',
  (SELECT count(*) FROM pg_indexes WHERE schemaname = current_schema() AND tablename = 'mutasi_siswa'
    AND indexname = 'ix_mutasi_siswa_semester') = 1);

ROLLBACK;
