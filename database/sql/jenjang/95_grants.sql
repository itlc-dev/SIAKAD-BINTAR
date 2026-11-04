-- database/sql/jenjang/95_grants.sql (F1-03, tahap 1, Yosua). Rancangan: overhaul-msbd/08 §2. IDEMPOTEN.
-- Dijalankan untuk tiap schema jenjang oleh deploy.mjs (search_path dari ?schema= pada URL, jadi current_schema()).
-- Wajib nomor terakhir. Tahap 1 hanya hak dasar. TAHAP 2 (F4-01, H8) menambah di berkas ini: privilese kolom tabel uang
-- dan rapor (REVOKE INSERT/UPDATE/DELETE + GRANT UPDATE kolom) dan loop SECURITY DEFINER (overhaul-msbd/08 §3).
-- Jika role siakad_app belum ada (bootstrap belum dijalankan), berkas dilewati dengan NOTICE.
DO $grants$
DECLARE
  s text := current_schema();
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'siakad_app') THEN
    RAISE NOTICE 'siakad_app belum ada (bootstrap belum dijalankan): 95_grants.sql dilewati untuk %', s;
    RETURN;
  END IF;
  EXECUTE format('REVOKE ALL ON SCHEMA %I FROM PUBLIC', s);
  EXECUTE format('GRANT USAGE ON SCHEMA %I TO siakad_app, siakad_backup, siakad_replikasi', s);
  EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA %I TO siakad_app', s);
  EXECUTE format('GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA %I TO siakad_app', s);
  EXECUTE format('GRANT SELECT ON ALL TABLES IN SCHEMA %I TO siakad_replikasi', s);
  EXECUTE format('ALTER DEFAULT PRIVILEGES FOR ROLE siakad_owner IN SCHEMA %I GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO siakad_app', s);
  EXECUTE format('ALTER DEFAULT PRIVILEGES FOR ROLE siakad_owner IN SCHEMA %I REVOKE EXECUTE ON FUNCTIONS FROM PUBLIC', s);
END
$grants$;
