-- database/sql/yayasan/95_grants.sql (F1-03 bagian yayasan, tahap 1, Yosua). Rancangan: spesifikasi-msbd/08 §2-§3. IDEMPOTEN.
-- Wajib nomor terakhir: dijalankan setelah semua fungsi dan tabel ada. Dijalankan siakad_owner lewat `pnpm db:deploy`.
-- Jika role siakad_app belum ada (laptop yang belum menjalankan database/bootstrap/00_bootstrap.sql), berkas dilewati
-- dengan NOTICE. Uji G1 memakai pemisahan penuh (bootstrap dijalankan).
-- Hak siakad_replikasi (column list) ditulis bersama publikasi di 70_publikasi.sql (Vasha), bukan di sini: tabel users
-- berisi password_hash dan refresh_tokens berisi token_hash, yang tidak boleh ikut direplikasi ke node laporan.
DO $grants$
DECLARE
  part regclass;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'siakad_app') THEN
    RAISE NOTICE 'siakad_app belum ada (bootstrap belum dijalankan): 95_grants.sql dilewati';
    RETURN;
  END IF;

  REVOKE ALL ON SCHEMA schema_yayasan FROM PUBLIC;
  GRANT USAGE ON SCHEMA schema_yayasan TO siakad_app, siakad_backup, siakad_replikasi;

  -- Aplikasi: CRUD semua tabel yayasan. Pengecualian audit_log di bawah.
  GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA schema_yayasan TO siakad_app;
  GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA schema_yayasan TO siakad_app;
  ALTER DEFAULT PRIVILEGES FOR ROLE siakad_owner IN SCHEMA schema_yayasan
    GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO siakad_app;
  ALTER DEFAULT PRIVILEGES FOR ROLE siakad_owner IN SCHEMA schema_yayasan
    REVOKE EXECUTE ON FUNCTIONS FROM PUBLIC;

  -- Audit append-only (riwayat YAY-03): aplikasi hanya boleh INSERT dan SELECT lewat tabel induk. Partisi yang sudah ada
  -- dicabut total, supaya tidak bisa diubah lewat nama partisi. Partisi baru dicabut oleh fn_siapkan_partisi_audit.
  REVOKE UPDATE, DELETE, TRUNCATE ON schema_yayasan.audit_log FROM siakad_app;
  FOR part IN SELECT inhrelid::regclass FROM pg_inherits WHERE inhparent = 'schema_yayasan.audit_log'::regclass LOOP
    EXECUTE format('REVOKE ALL ON %s FROM siakad_app', part);
  END LOOP;

  -- Log reset sandi append-only (D36, T2-02): aplikasi hanya INSERT dan SELECT. Koreksi dilakukan dengan baris baru.
  REVOKE UPDATE, DELETE, TRUNCATE ON schema_yayasan.riwayat_reset_sandi FROM siakad_app;

  -- Pemantauan lock (80_monitor.sql): view mentah hanya untuk siakad_owner/pg_monitor, aplikasi lewat fn_lock_tunggu().
  IF to_regclass('schema_yayasan.v_lock_tunggu') IS NOT NULL THEN
    REVOKE ALL ON schema_yayasan.v_lock_tunggu FROM siakad_app;
  END IF;

  -- Fungsi: tutup untuk PUBLIC, buka hanya yang dipakai aplikasi.
  REVOKE ALL ON ALL FUNCTIONS IN SCHEMA schema_yayasan FROM PUBLIC;
  GRANT EXECUTE ON FUNCTION schema_yayasan.fn_actor_id() TO siakad_app, siakad_backup;
  GRANT EXECUTE ON FUNCTION schema_yayasan.fn_actor_punya_role(text[]) TO siakad_app, siakad_backup;
  GRANT EXECUTE ON FUNCTION schema_yayasan.fn_siapkan_partisi_audit(int) TO siakad_app;
  -- GC berkas (10_storage.sql). fn_guard_signed_pdf adalah fungsi trigger dan tidak dipanggil langsung.
  GRANT EXECUTE ON FUNCTION schema_yayasan.fn_gc_tandai_orphan() TO siakad_app;
  GRANT EXECUTE ON FUNCTION schema_yayasan.fn_gc_kandidat(integer) TO siakad_app;
  IF to_regprocedure('schema_yayasan.fn_lock_tunggu()') IS NOT NULL THEN
    GRANT EXECUTE ON FUNCTION schema_yayasan.fn_lock_tunggu() TO siakad_app;
  END IF;
END
$grants$;
