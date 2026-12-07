-- database/sql/migrasi/01_pecah_smk.sql. Pemecahan SMK menjadi dua sekolah: SMKTR (SMK lama) dan SMKBM (baru).
-- Dijalankan deploy.mjs SEBELUM `migrate deploy` (lewat koneksi schema_yayasan), jadi harus IDEMPOTEN dan boleh dijalankan di database
-- kosong (tidak berbuat apa-apa) maupun di database lama yang masih memakai nama `schema_smk`.
--
-- Mengapa rename, bukan buat ulang: `_prisma_migrations`, seluruh data, dan FK ikut pindah bersama schema-nya. Tanpa langkah ini
-- `migrate deploy` ke `schema_smktr` akan membuat schema kosong dan data lama tertinggal di `schema_smk`. Fungsi yang memakai
-- `SET search_path FROM CURRENT` menyimpan nama schema lama; semuanya dibuat ulang oleh `CREATE OR REPLACE` pada db:deploy yang sama.
DO $$
DECLARE
  fn text;
BEGIN
  IF EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = 'schema_smk')
     AND NOT EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = 'schema_smktr') THEN
    ALTER SCHEMA schema_smk RENAME TO schema_smktr;
    RAISE NOTICE 'schema_smk diganti nama menjadi schema_smktr';
  END IF;

  -- Fungsi lama dari schema_smk mempertahankan literal search_path=schema_smk setelah RENAME SCHEMA;
  -- perbarui sebelum `prisma migrate deploy` mengeksekusi DDL/DML yang memicu trigger (mis. slot_jam).
  IF EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = 'schema_smktr') THEN
    FOR fn IN
      SELECT p.oid::regprocedure::text
      FROM pg_proc p
      JOIN pg_namespace n ON n.oid = p.pronamespace
      WHERE n.nspname = 'schema_smktr'
        AND p.proconfig IS NOT NULL
        AND EXISTS (SELECT 1 FROM unnest(p.proconfig) cfg WHERE cfg ~ '^search_path=.*"?schema_smk"?($|[, ])')
    LOOP
      EXECUTE format('ALTER ROUTINE %s SET search_path = schema_smktr', fn);
    END LOOP;
  END IF;
END $$;

-- Kode unit pada tabel yayasan. Baris dipertahankan (id sama) supaya user_roles dan user_jenjang_access tetap tertaut.
-- Tabel belum ada pada database yang baru pertama kali di-deploy: dilewati, lalu diisi oleh 10_referensi_dasar.sql.
DO $$
BEGIN
  IF to_regclass('schema_yayasan.unit_jenjang') IS NOT NULL THEN
    UPDATE schema_yayasan.unit_jenjang
    SET kode_jenjang = 'SMKTR', nama_jenjang = 'SMK Teknik Rekayasa (TR)'
    WHERE kode_jenjang = 'SMK'
      AND NOT EXISTS (SELECT 1 FROM schema_yayasan.unit_jenjang WHERE kode_jenjang = 'SMKTR');
  END IF;
END $$;
