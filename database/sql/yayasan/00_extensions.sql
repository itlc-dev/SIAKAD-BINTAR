-- database/sql/yayasan/00_extensions.sql (F1-03 bagian yayasan, Yosua). Rancangan: spesifikasi-msbd/04 §0.
-- Dijalankan siakad_owner lewat `pnpm db:deploy`. IDEMPOTEN. Ekstensi dipusatkan di schema `ext` supaya tidak tercampur
-- dengan objek aplikasi. btree_gist, pg_trgm, dan pgcrypto berstatus *trusted* (PG 13+), jadi tidak butuh superuser.
-- pg_stat_statements TIDAK dibuat di sini (bukan trusted, butuh shared_preload_libraries): dibuat di 00_bootstrap.sql.
-- Panggil dengan prefiks: ext.similarity(), ext.pgp_sym_encrypt(), opclass ext.gin_trgm_ops.
CREATE SCHEMA IF NOT EXISTS ext;
CREATE EXTENSION IF NOT EXISTS btree_gist SCHEMA ext;   -- EXCLUDE dengan kolom uuid/varchar (D19, D21, D27)
CREATE EXTENSION IF NOT EXISTS pg_trgm    SCHEMA ext;   -- pencarian nama (SK1)
CREATE EXTENSION IF NOT EXISTS pgcrypto   SCHEMA ext;   -- enkripsi NIK (D29)
GRANT USAGE ON SCHEMA ext TO PUBLIC;
