-- database/sql/jenjang/06_kurikulum.sql (F1-03 jenjang, Vasha). Rancangan: spesifikasi-msbd/04 §1 (SQL-06), erd.md §8.2, §8.4.
-- Dijalankan `pnpm db:deploy` SETELAH migrasi Prisma, 02_types.sql, dan 05_constraints.sql, untuk tiap schema jenjang
-- (nama objek tanpa prefiks). IDEMPOTEN. Isi: kolom range (generated) + EXCLUDE, trigger default kurikulum rombel,
-- specialization rapor {disjoint, total}, sumatif per TP, hierarki mapel, mapel pilihan.
-- Setiap fungsi memakai SET search_path FROM CURRENT: terkunci ke schema tempat ia dibuat (schema_sd, schema_smp, ...).
-- Kode galat BT422 diterjemahkan AllExceptionsFilter menjadi HTTP 422 (CLAUDE.md §3.1).
-- EXCLUDE dengan kolom uuid/varchar butuh btree_gist (schema ext, yayasan/00_extensions.sql berjalan lebih dulu).

-- ─── 1a. D10: rombel.id_kurikulum diisi otomatis dari kurikulum_berlaku ──────────────────────────────────────────
CREATE OR REPLACE FUNCTION trg_rombel_kurikulum_default() RETURNS trigger
LANGUAGE plpgsql SET search_path FROM CURRENT AS $$
DECLARE v_tingkat varchar;
BEGIN
  IF NEW.id_kurikulum IS NOT NULL THEN RETURN NEW; END IF;
  SELECT k.tingkat INTO v_tingkat FROM kelas k WHERE k.id = NEW.id_kelas;
  -- Baris khusus program keahlian menang atas baris umum (program_keahlian NULL).
  SELECT kb.id_kurikulum INTO NEW.id_kurikulum
  FROM kurikulum_berlaku kb
  JOIN semester s ON s.id = NEW.id_semester AND s.id_tahun_ajaran = kb.id_tahun_ajaran
  JOIN kelas k ON k.id = NEW.id_kelas
  WHERE kb.tingkat = k.tingkat
    AND (kb.program_keahlian IS NULL OR kb.program_keahlian = k.program_keahlian)
  ORDER BY (kb.program_keahlian IS NOT NULL) DESC
  LIMIT 1;
  IF NEW.id_kurikulum IS NULL THEN
    RAISE EXCEPTION 'Kurikulum untuk tingkat % pada tahun ajaran ini belum diatur', v_tingkat USING ERRCODE = 'BT422';
  END IF;
  RETURN NEW;
END $$;

CREATE OR REPLACE TRIGGER trg_rombel_kurikulum_default BEFORE INSERT ON rombel
FOR EACH ROW EXECUTE FUNCTION trg_rombel_kurikulum_default();

-- Prisma menulis kolom ini opsional (supaya INSERT tanpa nilai sampai ke trigger di atas). NOT NULL dipasang setelah trigger ada.
ALTER TABLE rombel ALTER COLUMN id_kurikulum SET NOT NULL;

-- ─── 1b. Specialization total: setiap rapor wajib punya detail subtype saat COMMIT ────────────────────────────────
CREATE OR REPLACE FUNCTION fn_cek_rapor_subtipe() RETURNS trigger
LANGUAGE plpgsql SET search_path FROM CURRENT AS $$
BEGIN
  -- Baris bisa sudah dihapus lagi dalam transaksi yang sama.
  IF NOT EXISTS (SELECT 1 FROM rapor_intrakurikuler WHERE id = NEW.id) THEN RETURN NULL; END IF;
  IF (NEW.jenis_kurikulum = 'MERDEKA' AND NOT EXISTS (SELECT 1 FROM rapor_detail_merdeka WHERE id_rapor = NEW.id))
  OR (NEW.jenis_kurikulum = 'K13'     AND NOT EXISTS (SELECT 1 FROM rapor_detail_k13     WHERE id_rapor = NEW.id)) THEN
    RAISE EXCEPTION 'Rapor % belum punya detail kurikulum %', NEW.id, NEW.jenis_kurikulum USING ERRCODE = 'BT422';
  END IF;
  RETURN NULL;
END $$;

-- CREATE OR REPLACE TRIGGER tidak berlaku untuk constraint trigger, jadi DROP lalu CREATE.
DROP TRIGGER IF EXISTS ctrg_rapor_subtipe ON rapor_intrakurikuler;
CREATE CONSTRAINT TRIGGER ctrg_rapor_subtipe AFTER INSERT ON rapor_intrakurikuler
DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION fn_cek_rapor_subtipe();

-- ─── 1c. Disjoint: CHECK diskriminator di subtype (FK komposit (id_rapor, jenis_kurikulum) dibuat Prisma) ─────────
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE connamespace = current_schema()::regnamespace AND conrelid = to_regclass(format('%I.rapor_detail_merdeka', current_schema())) AND conname = 'ck_detail_merdeka_jenis') THEN
    ALTER TABLE rapor_detail_merdeka ADD CONSTRAINT ck_detail_merdeka_jenis CHECK (jenis_kurikulum = 'MERDEKA');
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE connamespace = current_schema()::regnamespace AND conrelid = to_regclass(format('%I.rapor_detail_k13', current_schema())) AND conname = 'ck_detail_k13_jenis') THEN
    ALTER TABLE rapor_detail_k13 ADD CONSTRAINT ck_detail_k13_jenis CHECK (jenis_kurikulum = 'K13');
  END IF;
END $$;

-- ─── 1d. D19, D21, D27: kolom range (generated) + EXCLUDE (idempoten tanpa drop/rebuild indeks GiST) ─────────────
-- Prisma tidak bisa menulis tipe range, jadi kolomnya dibuat di sini. Prisma tetap membaca tabel tanpa masalah.
-- D19: rentang nilai predikat tidak boleh tumpang tindih untuk (semester, tingkat, mapel) yang sama.
ALTER TABLE interval_predikat
  ADD COLUMN IF NOT EXISTS rentang numrange GENERATED ALWAYS AS (numrange(nilai_min, nilai_maks, '[]')) STORED;
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE connamespace = current_schema()::regnamespace AND conrelid = to_regclass(format('%I.interval_predikat', current_schema())) AND conname = 'ex_interval_predikat_tumpang') THEN
    ALTER TABLE interval_predikat ADD CONSTRAINT ex_interval_predikat_tumpang EXCLUDE USING gist (
      id_semester WITH =,
      (COALESCE(tingkat, '*')) WITH =,
      (COALESCE(id_mata_pelajaran, '00000000-0000-0000-0000-000000000000'::uuid)) WITH =,
      rentang WITH &&);
  END IF;
END $$;

-- D21: dua periode input nilai untuk (semester, jenis, rombel atau semua) tidak boleh berimpit.
ALTER TABLE periode_input_nilai
  ADD COLUMN IF NOT EXISTS berlaku tstzrange GENERATED ALWAYS AS (tstzrange(mulai, selesai, '[)')) STORED;
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE connamespace = current_schema()::regnamespace AND conrelid = to_regclass(format('%I.periode_input_nilai', current_schema())) AND conname = 'ex_periode_input_tumpang') THEN
    ALTER TABLE periode_input_nilai ADD CONSTRAINT ex_periode_input_tumpang EXCLUDE USING gist (
      id_semester WITH =, jenis WITH =,
      (COALESCE(id_rombel, '00000000-0000-0000-0000-000000000000'::uuid)) WITH =,
      berlaku WITH &&);
  END IF;
END $$;

-- D27: satu jabatan hanya dijabat satu orang pada satu waktu. tgl_selesai NULL = masih menjabat (batas atas terbuka).
-- PDF rapor memilih pejabat yang berlaku @> tanggal_cetak.
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE connamespace = current_schema()::regnamespace AND conrelid = to_regclass(format('%I.pejabat_penandatangan', current_schema())) AND conname = 'ck_pejabat_tanggal') THEN
    ALTER TABLE pejabat_penandatangan ADD CONSTRAINT ck_pejabat_tanggal CHECK (tgl_selesai IS NULL OR tgl_selesai >= tgl_mulai);
  END IF;
END $$;
ALTER TABLE pejabat_penandatangan
  ADD COLUMN IF NOT EXISTS berlaku daterange GENERATED ALWAYS AS (daterange(tgl_mulai, tgl_selesai, '[]')) STORED;
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE connamespace = current_schema()::regnamespace AND conrelid = to_regclass(format('%I.pejabat_penandatangan', current_schema())) AND conname = 'ex_pejabat_tumpang') THEN
    ALTER TABLE pejabat_penandatangan ADD CONSTRAINT ex_pejabat_tumpang EXCLUDE USING gist (
      jabatan WITH =, berlaku WITH &&);
  END IF;
END $$;

-- ─── 1e. D17: sumatif per TP, id_lingkup_materi diisi otomatis dari TP ──────────────────────────────────────────
CREATE OR REPLACE FUNCTION trg_sumatif_isi_lm() RETURNS trigger
LANGUAGE plpgsql SET search_path FROM CURRENT AS $$
BEGIN
  IF NEW.id_tujuan_pembelajaran IS NOT NULL THEN
    SELECT tp.id_lingkup_materi INTO NEW.id_lingkup_materi
    FROM tujuan_pembelajaran tp WHERE tp.id = NEW.id_tujuan_pembelajaran;
    IF NEW.id_lingkup_materi IS NULL THEN
      RAISE EXCEPTION 'TP belum terhubung ke lingkup materi' USING ERRCODE = 'BT422';
    END IF;
  END IF;
  RETURN NEW;
END $$;

CREATE OR REPLACE TRIGGER trg_sumatif_isi_lm BEFORE INSERT OR UPDATE OF id_tujuan_pembelajaran ON penilaian_sumatif
FOR EACH ROW EXECUTE FUNCTION trg_sumatif_isi_lm();

-- ─── 1f. D16: hierarki mapel maksimal 2 tingkat, tanpa siklus ───────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION trg_mapel_hierarki() RETURNS trigger
LANGUAGE plpgsql SET search_path FROM CURRENT AS $$
BEGIN
  IF NEW.id_induk IS NULL THEN RETURN NEW; END IF;
  IF NEW.id_induk = NEW.id OR EXISTS (SELECT 1 FROM mata_pelajaran WHERE id = NEW.id_induk AND id_induk IS NOT NULL) THEN
    RAISE EXCEPTION 'Mapel induk tidak boleh punya induk lagi' USING ERRCODE = 'BT422';
  END IF;
  -- Mapel yang sudah menjadi induk bagi mapel lain tidak boleh dijadikan anak (kedalaman akan menjadi 3).
  IF EXISTS (SELECT 1 FROM mata_pelajaran WHERE id_induk = NEW.id) THEN
    RAISE EXCEPTION 'Mapel ini sudah menjadi induk, tidak boleh punya induk' USING ERRCODE = 'BT422';
  END IF;
  RETURN NEW;
END $$;

CREATE OR REPLACE TRIGGER trg_mapel_hierarki BEFORE INSERT OR UPDATE OF id_induk ON mata_pelajaran
FOR EACH ROW EXECUTE FUNCTION trg_mapel_hierarki();

-- ─── 1g. D25: siswa hanya boleh memilih mapel berkelompok PILIHAN ────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION trg_mapel_pilihan_valid() RETURNS trigger
LANGUAGE plpgsql SET search_path FROM CURRENT AS $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM mata_pelajaran WHERE id = NEW.id_mata_pelajaran AND kelompok_mapel = 'PILIHAN') THEN
    RAISE EXCEPTION 'Mapel ini bukan mapel pilihan' USING ERRCODE = 'BT422';
  END IF;
  RETURN NEW;
END $$;

CREATE OR REPLACE TRIGGER trg_mapel_pilihan_valid BEFORE INSERT OR UPDATE OF id_mata_pelajaran ON siswa_mapel_pilihan
FOR EACH ROW EXECUTE FUNCTION trg_mapel_pilihan_valid();
