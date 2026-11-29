-- database/tests/33_siswa_status_hapus.sql (Vasha).
-- Uji perubahan status siswa (termasuk DIKELUARKAN), larangan hapus siswa berriwayat transaksi (fn_siswa_punya_riwayat + trg_guard_hapus_siswa),
-- dan pencatatan audit_log (UBAH_STATUS_SISWA & HAPUS_SISWA beserta id_user, waktu, dan alasan).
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
       gen_random_uuid() AS id_u_s1,
       gen_random_uuid() AS id_u_s2,
       gen_random_uuid() AS id_s1,
       gen_random_uuid() AS id_s2,
       gen_random_uuid() AS id_ta,
       gen_random_uuid() AS id_sem,
       gen_random_uuid() AS id_kelas,
       gen_random_uuid() AS id_rombel,
       gen_random_uuid() AS id_jt,
       gen_random_uuid() AS id_tpl;

INSERT INTO schema_yayasan.users (id, username, nama_lengkap, auth_provider, is_active)
SELECT id_u_admin, 'uji33_adm_' || current_schema(), 'Admin Uji 33', 'LOCAL', true FROM fx
UNION ALL
SELECT id_u_s1, 'uji33_s1_' || current_schema(), 'Siswa Salah Input', 'LOCAL', true FROM fx
UNION ALL
SELECT id_u_s2, 'uji33_s2_' || current_schema(), 'Siswa Bertransaksi', 'LOCAL', true FROM fx;

INSERT INTO siswa (id, id_user, nis, nisn, nama_lengkap, jenis_kelamin, status_siswa, tahun_masuk)
SELECT id_s1, id_u_s1, 'UJI33-01', '9933000001', 'Siswa Salah Input', 'L', 'AKTIF', '2026' FROM fx
UNION ALL
SELECT id_s2, id_u_s2, 'UJI33-02', '9933000002', 'Siswa Bertransaksi', 'P', 'AKTIF', '2026' FROM fx;

-- Pasang identitas aktor dan alasan aksi.
SELECT set_config('app.actor_id', (SELECT id_u_admin::text FROM fx), true),
       set_config('app.actor_roles', 'ADMIN_JENJANG', true);

-- ─── A. CHECK status_siswa & Audit Log UBAH_STATUS_SISWA ───────────────────────────────────────────────────────────
SELECT set_config('app.alasan_aksi', 'Pindah domisili keluarga', true);
UPDATE siswa SET status_siswa = 'PINDAH' WHERE id = (SELECT id_s2 FROM fx);
UPDATE siswa SET status_siswa = 'DIKELUARKAN' WHERE id = (SELECT id_s2 FROM fx);
UPDATE siswa SET status_siswa = 'LULUS' WHERE id = (SELECT id_s2 FROM fx);
UPDATE siswa SET status_siswa = 'KELUAR' WHERE id = (SELECT id_s2 FROM fx);
UPDATE siswa SET status_siswa = 'AKTIF' WHERE id = (SELECT id_s2 FROM fx);

SELECT pg_temp.cek('A1 status_siswa menerima AKTIF/LULUS/PINDAH/KELUAR/DIKELUARKAN',
  EXISTS (SELECT 1 FROM siswa s, fx WHERE s.id = fx.id_s2 AND s.status_siswa = 'AKTIF'));
SELECT pg_temp.harus_tolak('A2 status_siswa menolak nilai di luar daftar resmi (23514)',
  format('UPDATE siswa SET status_siswa = ''ALUMNI'' WHERE id = %L', (SELECT id_s2 FROM fx)), '23514');
SELECT pg_temp.cek('A3 audit_log mencatat UBAH_STATUS_SISWA dengan id_user, waktu, diff, dan alasan',
  EXISTS (
    SELECT 1 FROM schema_yayasan.audit_log a, fx
    WHERE a.modul = current_schema() AND a.tabel_target = 'siswa' AND a.id_record_target = fx.id_s2
      AND a.aksi = 'UBAH_STATUS_SISWA' AND a.id_user = fx.id_u_admin AND a.created_at IS NOT NULL
      AND a.data_sebelum ->> 'status_siswa' = 'PINDAH'
      AND a.data_sesudah ->> 'status_siswa' = 'DIKELUARKAN'
      AND a.data_sesudah ->> 'alasan' = 'Pindah domisili keluarga'
  ));

-- ─── B. Guard hapus siswa berriwayat transaksi ─────────────────────────────────────────────────────────────────────
-- Siapkan riwayat tagihan untuk s2 (transaksi keuangan).
INSERT INTO tahun_ajaran (id, kode, nama, tgl_mulai, tgl_selesai, is_active)
SELECT id_ta, 'UJI33/2099', 'TA Uji 33', '2099-07-01', '2100-06-30', false FROM fx;
INSERT INTO semester (id, id_tahun_ajaran, nama, semester_ke, tgl_mulai, tgl_selesai, is_active)
SELECT id_sem, id_ta, 'Ganjil 2099', 1, '2099-07-01', '2099-12-31', false FROM fx;
INSERT INTO jenis_tagihan (id, kode, nama, kategori, nominal_default, frekuensi)
SELECT id_jt, 'UJI33-SPP', 'SPP Uji 33', 'SPP', 150000, 'BULANAN' FROM fx;
INSERT INTO tagihan_spp (id_siswa, id_jenis_tagihan, id_semester, bulan, nominal_tagihan, nominal_diskon, total_tagihan, total_dibayar, sisa_tagihan, status_tagihan, tgl_jatuh_tempo)
SELECT id_s2, id_jt, id_sem, '2099-07', 150000, 0, 150000, 0, 150000, 'BELUM_BAYAR', '2099-07-10' FROM fx;

GRANT SELECT ON fx TO siakad_app;
SET LOCAL ROLE siakad_app;

SELECT pg_temp.cek('B1 fn_siswa_punya_riwayat mengembalikan NULL untuk siswa baru tanpa transaksi (sebagai siakad_app)',
  (SELECT fn_siswa_punya_riwayat(id_s1) IS NULL FROM fx));
SELECT pg_temp.cek('B2 fn_siswa_punya_riwayat mendeteksi riwayat tagihan/keuangan untuk siswa s2',
  (SELECT fn_siswa_punya_riwayat(id_s2) = 'tagihan/keuangan' FROM fx));
SELECT pg_temp.harus_tolak('B3 soft-delete siswa berriwayat tagihan ditolak BT409',
  format('UPDATE siswa SET deleted_at = now() WHERE id = %L', (SELECT id_s2 FROM fx)), 'BT409');
SELECT pg_temp.harus_tolak('B4 hard-delete siswa berriwayat tagihan ditolak BT409',
  format('DELETE FROM siswa WHERE id = %L', (SELECT id_s2 FROM fx)), 'BT409');

-- Siswa s1 tanpa riwayat transaksi tetap boleh di-soft-delete dan tercatat sebagai HAPUS_SISWA.
SELECT set_config('app.alasan_aksi', 'Data ganda salah ketik NISN', true);
UPDATE siswa SET deleted_at = now() WHERE id = (SELECT id_s1 FROM fx);
SELECT pg_temp.cek('B5 siswa salah input tanpa transaksi berhasil di-soft-delete',
  EXISTS (SELECT 1 FROM siswa s, fx WHERE s.id = fx.id_s1 AND s.deleted_at IS NOT NULL));

RESET ROLE;

SELECT pg_temp.cek('B6 audit_log mencatat HAPUS_SISWA beserta id_user, nisn, nama_lengkap, waktu, dan alasan',
  EXISTS (
    SELECT 1 FROM schema_yayasan.audit_log a, fx
    WHERE a.modul = current_schema() AND a.tabel_target = 'siswa' AND a.id_record_target = fx.id_s1
      AND a.aksi = 'HAPUS_SISWA' AND a.id_user = fx.id_u_admin AND a.created_at IS NOT NULL
      AND a.data_sebelum ->> 'nisn' = '9933000001'
      AND a.data_sebelum ->> 'nama_lengkap' = 'Siswa Salah Input'
      AND a.data_sesudah ->> 'alasan' = 'Data ganda salah ketik NISN'
  ));

ROLLBACK;
