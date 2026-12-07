-- database/bootstrap/00_bootstrap.sql (F1-15)
-- Bootstrap 5 role database. Dijalankan SEKALI per server oleh SUPERUSER dengan psql, DI LUAR deploy.mjs
-- (db:deploy berjalan sebagai siakad_owner yang tidak boleh membuat role REPLICATION/BYPASSRLS).
-- Spesifikasi: docs/02_arsitektur/API_AND_DB_LOGIC.md §5.1 dan docs/02_arsitektur/spesifikasi-msbd/08 §1. Cara pakai: CLAUDE.md §2.5.
--
--   psql -h <host> -U <superuser> -d postgres -v ON_ERROR_STOP=1 \
--        -v db=<nama_database> \
--        -v pw_owner=... -v pw_app=... -v pw_laporan=... -v pw_replikasi=... -v pw_backup=... \
--        -f database/bootstrap/00_bootstrap.sql
--
-- Idempoten: role yang sudah ada tidak dibuat ulang dan kata sandinya TIDAK diubah, tetapi atributnya
-- ditegaskan ulang (mis. NOBYPASSRLS pada siakad_app). Role bersifat global per cluster, jadi di laptop
-- yang punya beberapa database (siakad_dev, siakad_authoring) cukup satu kali dengan db=siakad_dev.
-- Jangan menyimpan kata sandi asli di berkas yang di-commit.

\set ON_ERROR_STOP on

-- Semua parameter wajib. Tanpa pengecekan ini psql meneruskan teks ":'pw_x'" apa adanya ke SQL.
\if :{?db}
\else
  DO $$ BEGIN RAISE EXCEPTION 'Parameter -v db=<nama_database> wajib diisi'; END $$;
\endif
\if :{?pw_owner}
\else
  DO $$ BEGIN RAISE EXCEPTION 'Parameter -v pw_owner=... wajib diisi'; END $$;
\endif
\if :{?pw_app}
\else
  DO $$ BEGIN RAISE EXCEPTION 'Parameter -v pw_app=... wajib diisi'; END $$;
\endif
\if :{?pw_laporan}
\else
  DO $$ BEGIN RAISE EXCEPTION 'Parameter -v pw_laporan=... wajib diisi'; END $$;
\endif
\if :{?pw_replikasi}
\else
  DO $$ BEGIN RAISE EXCEPTION 'Parameter -v pw_replikasi=... wajib diisi'; END $$;
\endif
\if :{?pw_backup}
\else
  DO $$ BEGIN RAISE EXCEPTION 'Parameter -v pw_backup=... wajib diisi'; END $$;
\endif

-- Hanya superuser yang boleh membuat role REPLICATION/BYPASSRLS dan mengganti pemilik database.
SELECT rolsuper AS adalah_superuser FROM pg_roles WHERE rolname = current_user \gset
\if :adalah_superuser
\else
  DO $$ BEGIN RAISE EXCEPTION 'Bootstrap harus dijalankan oleh superuser (bukan siakad_owner atau siakad_app)'; END $$;
\endif

-- 1. Buat role bila belum ada (kata sandi hanya dipakai saat dibuat).
SELECT format('CREATE ROLE %I LOGIN NOSUPERUSER CREATEROLE PASSWORD %L', 'siakad_owner', :'pw_owner')
WHERE NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'siakad_owner') \gexec
SELECT format('CREATE ROLE %I LOGIN NOSUPERUSER NOBYPASSRLS CONNECTION LIMIT 160 PASSWORD %L', 'siakad_app', :'pw_app')
WHERE NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'siakad_app') \gexec
SELECT format('CREATE ROLE %I LOGIN NOSUPERUSER PASSWORD %L', 'siakad_laporan', :'pw_laporan')
WHERE NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'siakad_laporan') \gexec
SELECT format('CREATE ROLE %I LOGIN NOSUPERUSER REPLICATION BYPASSRLS PASSWORD %L', 'siakad_replikasi', :'pw_replikasi')
WHERE NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'siakad_replikasi') \gexec
SELECT format('CREATE ROLE %I LOGIN NOSUPERUSER BYPASSRLS PASSWORD %L', 'siakad_backup', :'pw_backup')
WHERE NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'siakad_backup') \gexec

-- 2. Tegaskan atribut (role yang sudah ada sebelumnya tidak boleh menyimpang dari spesifikasi).
ALTER ROLE siakad_owner      LOGIN NOSUPERUSER CREATEROLE NOCREATEDB NOREPLICATION NOBYPASSRLS;
ALTER ROLE siakad_app        LOGIN NOSUPERUSER NOCREATEROLE NOCREATEDB NOREPLICATION NOBYPASSRLS CONNECTION LIMIT 160;
ALTER ROLE siakad_laporan    LOGIN NOSUPERUSER NOCREATEROLE NOCREATEDB NOREPLICATION NOBYPASSRLS;
ALTER ROLE siakad_replikasi  LOGIN NOSUPERUSER NOCREATEROLE NOCREATEDB REPLICATION BYPASSRLS;
ALTER ROLE siakad_backup     LOGIN NOSUPERUSER NOCREATEROLE NOCREATEDB NOREPLICATION BYPASSRLS;

GRANT pg_read_all_data TO siakad_backup;

-- 3. Parameter per role. log_parameter_max_length = 0: kunci enkripsi NIK tidak boleh tercetak di log kueri lambat.
ALTER ROLE siakad_app SET lock_timeout = '5s';
ALTER ROLE siakad_app SET statement_timeout = '30s';
ALTER ROLE siakad_app SET idle_in_transaction_session_timeout = '30s';
ALTER ROLE siakad_app SET log_parameter_max_length = 0;

-- 4. Database: pemilik siakad_owner, akses ditutup untuk PUBLIC.
--    Nama database mengikuti POSTGRES_DB di .env server (laptop dev: siakad_dev).
ALTER DATABASE :"db" OWNER TO siakad_owner;
REVOKE ALL ON DATABASE :"db" FROM PUBLIC;
GRANT CONNECT ON DATABASE :"db" TO siakad_app, siakad_laporan, siakad_replikasi, siakad_backup;

-- 5. Di dalam database tujuan.
\connect :"db"
REVOKE CREATE ON SCHEMA public FROM PUBLIC;
-- Bukan ekstensi "trusted", wajib superuser. Ekstensi trusted (btree_gist, pg_trgm, pgcrypto) dipasang
-- siakad_owner lewat db:deploy.
CREATE EXTENSION IF NOT EXISTS pg_stat_statements;

-- 6. Serah-terima objek lama. Database yang pernah di-deploy sebelum bootstrap (mis. `pnpm db:deploy` sebagai
--    superuser lokal, hanya berisi _prisma_migrations) punya schema dan tabel milik superuser, sehingga
--    siakad_owner gagal menjalankan migrate deploy ("migration persistence is not initialized"). Hanya pemilik
--    yang berubah, tidak ada data yang dihapus. Database baru tidak punya schema ini, jadi blok ini tidak berefek.
DO $$
DECLARE
  r record;
BEGIN
  FOR r IN
    SELECT n.nspname
    FROM pg_namespace n
    WHERE n.nspname IN ('ext', 'schema_yayasan', 'schema_sd', 'schema_smp', 'schema_mts', 'schema_sma', 'schema_smk', 'schema_smktr', 'schema_smkbm', 'schema_demo', 'schema_laporan')
      AND pg_get_userbyid(n.nspowner) <> 'siakad_owner'
  LOOP
    EXECUTE format('ALTER SCHEMA %I OWNER TO siakad_owner', r.nspname);
  END LOOP;

  FOR r IN
    SELECT n.nspname, c.relname, c.relkind
    FROM pg_class c
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname IN ('ext', 'schema_yayasan', 'schema_sd', 'schema_smp', 'schema_mts', 'schema_sma', 'schema_smk', 'schema_smktr', 'schema_smkbm', 'schema_demo', 'schema_laporan')
      AND c.relkind IN ('r', 'p', 'v', 'm', 'S', 'f')
      AND pg_get_userbyid(c.relowner) <> 'siakad_owner'
      AND (c.relkind <> 'S' OR NOT EXISTS (SELECT 1 FROM pg_depend d WHERE d.objid = c.oid AND d.deptype IN ('a', 'i'))) -- sequence milik kolom ikut tabelnya
  LOOP
    EXECUTE format(
      'ALTER %s %I.%I OWNER TO siakad_owner',
      CASE r.relkind WHEN 'S' THEN 'SEQUENCE' WHEN 'v' THEN 'VIEW' WHEN 'm' THEN 'MATERIALIZED VIEW' WHEN 'f' THEN 'FOREIGN TABLE' ELSE 'TABLE' END,
      r.nspname, r.relname
    );
  END LOOP;
END $$;
