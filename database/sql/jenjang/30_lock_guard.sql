-- database/sql/jenjang/30_lock_guard.sql (F5-01 bagian lock, Vasha; sprint MVP Putaran 4). Rancangan: API_AND_DB_LOGIC.md §4.2, disalin
-- kecuali butir "Penyimpangan" di bawah. Dijalankan `pnpm db:deploy` untuk tiap schema jenjang, setelah 20_rapor.sql dan 25_periode_input.sql.
-- IDEMPOTEN. Pengecekan di service memberi pesan yang rapi; trigger ini yang menjamin aturan berlaku untuk jalur apa pun
-- (skrip, impor, psql). Galat: BT423 -> HTTP 423.
--
-- Penyimpangan dari rancangan §4.2:
--   1. Fungsi penjaga SECURITY DEFINER + SET search_path FROM CURRENT (Delta v4 butir 3: pemeriksaan tidak boleh tersaring hak/RLS aktor).
--   2. Subtype rapor_detail_merdeka dan rapor_detail_k13 tidak punya is_locked: trigger menolak bila supertype-nya terkunci (Delta v4 butir 1).
--   3. fn_guard_penilaian ikut dipasang di penilaian_k13 (kolomnya sama: id_siswa, id_pengampu, id_semester).
--   4. Tabel yang belum ada di schema dilewati (to_regclass), sama dengan 35_audit.sql. surat_digital belum dipakai Putaran 4.
-- Urutan trigger BEFORE (abjad): trg_a_periode_input (25), trg_guard_*, trg_naikkan_versi, trg_sumatif_isi_lm.

-- ─── 1. Record yang terkunci tidak boleh diubah atau dihapus ────────────────────────────────────────────────────
-- Argumen trigger = kolom yang masih boleh berubah SEKALI dari NULL ke nilai (id PDF terisi saat PDF selesai dirender).
CREATE OR REPLACE FUNCTION fn_guard_locked() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path FROM CURRENT AS $$
DECLARE
  v_old jsonb; v_new jsonb; k text;
BEGIN
  IF NOT OLD.is_locked THEN
    IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
    RETURN NEW;
  END IF;
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'Record % terkunci, tidak dapat dihapus', TG_TABLE_NAME USING ERRCODE = 'BT423';
  END IF;
  -- Jalur pembukaan resmi dari sp_buka_persetujuan_rapor (40_ttd_pdf.sql): hanya untuk UPDATE yang benar-benar membuka is_locked.
  -- siakad_app tidak punya hak UPDATE pada kolom is_locked (95_grants.sql), jadi tidak bisa menyalahgunakan setting ini langsung.
  IF NOT NEW.is_locked AND current_setting('app.buka_persetujuan_rapor', true) = 'on' THEN
    RETURN NEW;
  END IF;

  v_old := to_jsonb(OLD) - 'updated_at';
  v_new := to_jsonb(NEW) - 'updated_at';
  FOREACH k IN ARRAY COALESCE(TG_ARGV, '{}'::text[]) LOOP
    IF v_old ->> k IS NULL THEN
      v_old := v_old - k;
      v_new := v_new - k;
    END IF;
  END LOOP;
  IF v_old IS DISTINCT FROM v_new THEN
    RAISE EXCEPTION 'Record % terkunci, tidak dapat diubah', TG_TABLE_NAME USING ERRCODE = 'BT423';
  END IF;
  RETURN NEW;
END $$;

REVOKE ALL ON FUNCTION fn_guard_locked() FROM PUBLIC;

DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['rapor_p5', 'rapor_catatan', 'rapor_kokurikuler', 'rapor_sikap_k13'] LOOP
    CONTINUE WHEN to_regclass(t) IS NULL;
    EXECUTE format('CREATE OR REPLACE TRIGGER trg_guard_locked BEFORE UPDATE OR DELETE ON %I FOR EACH ROW EXECUTE FUNCTION fn_guard_locked()', t);
  END LOOP;
  IF to_regclass('rapor_intrakurikuler') IS NOT NULL THEN
    CREATE OR REPLACE TRIGGER trg_guard_locked BEFORE UPDATE OR DELETE ON rapor_intrakurikuler
    FOR EACH ROW EXECUTE FUNCTION fn_guard_locked('id_storage_object_pdf');
  END IF;
  IF to_regclass('surat_digital') IS NOT NULL THEN
    CREATE OR REPLACE TRIGGER trg_guard_locked BEFORE UPDATE OR DELETE ON surat_digital
    FOR EACH ROW EXECUTE FUNCTION fn_guard_locked('id_storage_object_pdf', 'sha256_hash');
  END IF;
END $$;

-- ─── 2. Subtype rapor mengikuti supertype ──────────────────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION fn_guard_rapor_detail() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path FROM CURRENT AS $$
DECLARE v_id uuid := COALESCE(OLD.id_rapor, NEW.id_rapor);
BEGIN
  IF EXISTS (SELECT 1 FROM rapor_intrakurikuler r WHERE r.id = v_id AND r.is_locked) THEN
    RAISE EXCEPTION 'Rapor terkunci, detail kurikulum tidak dapat diubah' USING ERRCODE = 'BT423';
  END IF;
  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END $$;

REVOKE ALL ON FUNCTION fn_guard_rapor_detail() FROM PUBLIC;

DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['rapor_detail_merdeka', 'rapor_detail_k13'] LOOP
    CONTINUE WHEN to_regclass(t) IS NULL;
    EXECUTE format('CREATE OR REPLACE TRIGGER trg_guard_locked BEFORE UPDATE OR DELETE ON %I FOR EACH ROW EXECUTE FUNCTION fn_guard_rapor_detail()', t);
  END LOOP;
END $$;

-- ─── 3. Nilai sumber tidak boleh berubah setelah rapor mapel terkait terkunci ──────────────────────────────────────
CREATE OR REPLACE FUNCTION fn_guard_penilaian() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path FROM CURRENT AS $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM rapor_intrakurikuler r
    JOIN pengampu_mapel pm ON pm.id = COALESCE(NEW.id_pengampu, OLD.id_pengampu)
    WHERE r.id_siswa = COALESCE(NEW.id_siswa, OLD.id_siswa)
      AND r.id_semester = COALESCE(NEW.id_semester, OLD.id_semester)
      AND r.id_mata_pelajaran = pm.id_mata_pelajaran
      AND r.is_locked
  ) THEN
    RAISE EXCEPTION 'Rapor mapel ini sudah terkunci, nilai tidak dapat diubah' USING ERRCODE = 'BT423';
  END IF;
  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END $$;

REVOKE ALL ON FUNCTION fn_guard_penilaian() FROM PUBLIC;

DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['penilaian_formatif', 'penilaian_sumatif', 'penilaian_k13'] LOOP
    CONTINUE WHEN to_regclass(t) IS NULL;
    EXECUTE format('CREATE OR REPLACE TRIGGER trg_guard_penilaian BEFORE INSERT OR UPDATE OR DELETE ON %I FOR EACH ROW EXECUTE FUNCTION fn_guard_penilaian()', t);
  END LOOP;
END $$;

-- ─── 4. rapor_ekstra tidak punya is_locked, jadi mengikuti rapor_catatan ───────────────────────────────────────────
CREATE OR REPLACE FUNCTION fn_guard_ekstra() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path FROM CURRENT AS $$
BEGIN
  IF EXISTS (SELECT 1 FROM rapor_catatan c
             WHERE c.id_siswa = COALESCE(NEW.id_siswa, OLD.id_siswa)
               AND c.id_semester = COALESCE(NEW.id_semester, OLD.id_semester)
               AND c.is_locked) THEN
    RAISE EXCEPTION 'Rapor sudah terkunci' USING ERRCODE = 'BT423';
  END IF;
  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END $$;

REVOKE ALL ON FUNCTION fn_guard_ekstra() FROM PUBLIC;

DO $$
BEGIN
  IF to_regclass('rapor_ekstra') IS NOT NULL THEN
    CREATE OR REPLACE TRIGGER trg_guard_ekstra BEFORE INSERT OR UPDATE OR DELETE ON rapor_ekstra
    FOR EACH ROW EXECUTE FUNCTION fn_guard_ekstra();
  END IF;
END $$;
