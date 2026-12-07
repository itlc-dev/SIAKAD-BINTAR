-- database/sql/yayasan/50_ppdb.sql (F3-05, Yosua). Dijalankan pada schema_yayasan (nama objek tanpa prefiks; search_path dari ?schema=). IDEMPOTEN.
-- Pelengkap tabel ppdb_* di migrasi awal dan 05_constraints.sql. Rancangan: API_AND_DB_LOGIC.md §1 (PPDB), USL-015.

-- Nomor pendaftaran: PPDB-<tahun ajaran 4 digit>-<jenjang>-<urutan 5 digit>, mis. PPDB-2627-SMKTR-00012. Urutan dari sequence supaya
-- dua pendaftar bersamaan tidak pernah mendapat nomor sama (tanpa MAX()+1). Sequence tidak mundur saat transaksi dibatalkan,
-- jadi nomor boleh berlubang. Hak USAGE diberikan 95_grants.sql (ALL SEQUENCES).
CREATE SEQUENCE IF NOT EXISTS seq_ppdb_pendaftaran;

-- Bentuk data yang dijaga database, bukan hanya DTO: baris yang masuk lewat jalur lain (seed, impor, psql) ikut tertolak.
DO $$
DECLARE r text[];
BEGIN
  FOREACH r SLICE 1 IN ARRAY ARRAY[
    ['ppdb_periode', 'ck_ppdb_periode_tahun',       $c$tahun_ajaran ~ '^[0-9]{4}/[0-9]{4}$'$c$],
    ['ppdb_periode', 'ck_ppdb_periode_persyaratan', $c$jsonb_typeof(persyaratan) = 'array'$c$],
    ['ppdb_berkas',  'ck_ppdb_berkas_jenis',        $c$jenis_berkas ~ '^[A-Z0-9_]{1,30}$'$c$]
  ] LOOP
    IF NOT EXISTS (
      SELECT 1 FROM pg_constraint c
      JOIN pg_namespace n ON n.oid = c.connamespace
      WHERE n.nspname = current_schema()
        AND c.conrelid = to_regclass(format('%I.%I', current_schema(), r[1]))
        AND c.conname = r[2]
    ) THEN
      EXECUTE format('ALTER TABLE %I ADD CONSTRAINT %I CHECK (%s)', r[1], r[2], r[3]);
    END IF;
  END LOOP;
END $$;

-- Daftar pendaftar per periode dan status dipakai ADM-36 (sudah ada: ix pada id_ppdb_periode + status). Pencarian nama.
CREATE INDEX IF NOT EXISTS ix_ppdb_pendaftar_nama_trgm ON ppdb_pendaftar USING gin (nama_lengkap ext.gin_trgm_ops);
