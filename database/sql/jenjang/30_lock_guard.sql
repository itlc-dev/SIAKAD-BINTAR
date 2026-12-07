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

-- ─── 5. Semester lampau terkunci baca saja (K-14, BUG-114) ──────────────────────────────────────────────────────────
-- Semester lampau = semester yang tgl_mulai-nya lebih awal daripada semester aktif saat ini.
-- Semester aktif dan semester mendatang (untuk penyiapan TA/semester baru) tetap dapat ditulis.
-- Tabel keuangan (tagihan_spp, pembayaran, hak_akses_kartu_ujian) sengaja tidak dikunci karena tunggakan semester lama tetap
-- harus dapat dibayar kasir.
CREATE OR REPLACE FUNCTION fn_semester_lampau(p_id_semester uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path FROM CURRENT AS $$
  SELECT p_id_semester IS NOT NULL AND EXISTS (
    SELECT 1
    FROM semester s_cek
    JOIN semester s_aktif ON s_aktif.is_active
    WHERE s_cek.id = p_id_semester
      AND s_cek.tgl_mulai < s_aktif.tgl_mulai
  )
$$;

CREATE OR REPLACE FUNCTION fn_guard_semester_lampau() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path FROM CURRENT AS $$
DECLARE
  v_mode text := COALESCE(TG_ARGV[0], 'id_semester');
  v_sem_old uuid; v_sem_new uuid;
  v_ta_old uuid; v_ta_new uuid;
  v_kunci_old uuid; v_kunci_new uuid;
  v_old_j jsonb; v_new_j jsonb;
BEGIN
  -- Seed riwayat (80_riwayat_rapor.sql) berjalan sebagai siakad_owner/superuser dengan seed.lingkungan dev/uji.
  -- Aplikasi (siakad_app) tidak pernah bisa melewati penjaga ini.
  IF session_user <> 'siakad_app' AND current_setting('seed.lingkungan', true) IN ('dev', 'uji') THEN
    IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
    RETURN NEW;
  END IF;

  IF TG_OP IN ('UPDATE', 'DELETE') THEN v_old_j := to_jsonb(OLD); END IF;
  IF TG_OP IN ('INSERT', 'UPDATE') THEN v_new_j := to_jsonb(NEW); END IF;

  -- Lampiran PDF asinkron dari pdf-worker (sp_lampirkan_pdf_ttd): boleh mengisi id_storage_object_pdf SEKALI dari NULL.
  IF TG_TABLE_NAME = 'rapor_intrakurikuler' AND TG_OP = 'UPDATE'
     AND v_old_j ->> 'id_storage_object_pdf' IS NULL AND v_new_j ->> 'id_storage_object_pdf' IS NOT NULL THEN
    IF (v_old_j - 'id_storage_object_pdf' - 'updated_at') IS NOT DISTINCT FROM (v_new_j - 'id_storage_object_pdf' - 'updated_at') THEN
      RETURN NEW;
    END IF;
  END IF;

  -- Penonaktifan periode_ujian otomatis saat semester berakhir (trg_semester_nonaktifkan_periode).
  IF TG_TABLE_NAME = 'periode_ujian' AND TG_OP = 'UPDATE'
     AND (v_old_j ->> 'is_active')::boolean IS TRUE AND (v_new_j ->> 'is_active')::boolean IS FALSE THEN
    IF (v_old_j - 'is_active' - 'updated_at') IS NOT DISTINCT FROM (v_new_j - 'is_active' - 'updated_at') THEN
      RETURN NEW;
    END IF;
  END IF;

  IF v_mode = 'id_semester' THEN
    IF TG_OP IN ('UPDATE', 'DELETE') THEN v_sem_old := NULLIF(v_old_j ->> 'id_semester', '')::uuid; END IF;
    IF TG_OP IN ('INSERT', 'UPDATE') THEN v_sem_new := NULLIF(v_new_j ->> 'id_semester', '')::uuid; END IF;
  ELSIF v_mode IN ('id_rombel', 'id_periode_ujian', 'id_rapor', 'id_kegiatan') THEN
    IF TG_OP IN ('UPDATE', 'DELETE') THEN v_kunci_old := NULLIF(v_old_j ->> v_mode, '')::uuid; END IF;
    IF TG_OP IN ('INSERT', 'UPDATE') THEN v_kunci_new := NULLIF(v_new_j ->> v_mode, '')::uuid; END IF;
    IF v_mode = 'id_rombel' THEN
      IF v_kunci_old IS NOT NULL THEN SELECT id_semester INTO v_sem_old FROM rombel WHERE id = v_kunci_old; END IF;
      IF v_kunci_new IS NOT NULL THEN
        IF v_kunci_new IS NOT DISTINCT FROM v_kunci_old THEN v_sem_new := v_sem_old;
        ELSE SELECT id_semester INTO v_sem_new FROM rombel WHERE id = v_kunci_new; END IF;
      END IF;
    ELSIF v_mode = 'id_periode_ujian' THEN
      IF v_kunci_old IS NOT NULL THEN SELECT id_semester INTO v_sem_old FROM periode_ujian WHERE id = v_kunci_old; END IF;
      IF v_kunci_new IS NOT NULL THEN
        IF v_kunci_new IS NOT DISTINCT FROM v_kunci_old THEN v_sem_new := v_sem_old;
        ELSE SELECT id_semester INTO v_sem_new FROM periode_ujian WHERE id = v_kunci_new; END IF;
      END IF;
    ELSIF v_mode = 'id_rapor' THEN
      IF v_kunci_old IS NOT NULL THEN SELECT id_semester INTO v_sem_old FROM rapor_intrakurikuler WHERE id = v_kunci_old; END IF;
      IF v_kunci_new IS NOT NULL THEN
        IF v_kunci_new IS NOT DISTINCT FROM v_kunci_old THEN v_sem_new := v_sem_old;
        ELSE SELECT id_semester INTO v_sem_new FROM rapor_intrakurikuler WHERE id = v_kunci_new; END IF;
      END IF;
    ELSIF v_mode = 'id_kegiatan' THEN
      IF v_kunci_old IS NOT NULL THEN SELECT id_semester INTO v_sem_old FROM kegiatan_kokurikuler WHERE id = v_kunci_old; END IF;
      IF v_kunci_new IS NOT NULL THEN
        IF v_kunci_new IS NOT DISTINCT FROM v_kunci_old THEN v_sem_new := v_sem_old;
        ELSE SELECT id_semester INTO v_sem_new FROM kegiatan_kokurikuler WHERE id = v_kunci_new; END IF;
      END IF;
    END IF;
  ELSIF v_mode = 'id_tahun_ajaran' THEN
    IF TG_OP IN ('UPDATE', 'DELETE') THEN v_ta_old := NULLIF(v_old_j ->> 'id_tahun_ajaran', '')::uuid; END IF;
    IF TG_OP IN ('INSERT', 'UPDATE') THEN v_ta_new := NULLIF(v_new_j ->> 'id_tahun_ajaran', '')::uuid; END IF;
    IF (v_ta_old IS NOT NULL AND EXISTS (SELECT 1 FROM tahun_ajaran t JOIN semester sa ON sa.is_active WHERE t.id = v_ta_old AND t.tgl_selesai < sa.tgl_mulai))
       OR (v_ta_new IS NOT NULL AND v_ta_new IS DISTINCT FROM v_ta_old AND EXISTS (SELECT 1 FROM tahun_ajaran t JOIN semester sa ON sa.is_active WHERE t.id = v_ta_new AND t.tgl_selesai < sa.tgl_mulai)) THEN
      RAISE EXCEPTION 'Tahun ajaran ini sudah selesai dan terkunci baca saja (% tidak dapat diubah)', TG_TABLE_NAME USING ERRCODE = 'BT423';
    END IF;
    IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
    RETURN NEW;
  END IF;

  IF fn_semester_lampau(v_sem_old)
     OR (v_sem_new IS DISTINCT FROM v_sem_old AND fn_semester_lampau(v_sem_new)) THEN
    RAISE EXCEPTION 'Semester ini sudah selesai dan terkunci baca saja (% tidak dapat diubah)', TG_TABLE_NAME USING ERRCODE = 'BT423';
  END IF;

  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END $$;

REVOKE ALL ON FUNCTION fn_guard_semester_lampau() FROM PUBLIC;

DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'penilaian_formatif', 'penilaian_sumatif', 'penilaian_k13',
    'pengampu_mapel', 'jadwal_pelajaran', 'slot_jam', 'rombel',
    'rapor_intrakurikuler', 'rapor_catatan', 'rapor_p5', 'rapor_kokurikuler', 'rapor_sikap_k13', 'rapor_ekstra',
    'rekap_absensi_bulanan', 'periode_input_nilai', 'periode_ujian', 'interval_predikat', 'kegiatan_kokurikuler',
    'konfigurasi_bobot_nilai'
  ] LOOP
    CONTINUE WHEN to_regclass(t) IS NULL;
    EXECUTE format('CREATE OR REPLACE TRIGGER trg_a_guard_semester_lampau BEFORE INSERT OR UPDATE OR DELETE ON %I FOR EACH ROW EXECUTE FUNCTION fn_guard_semester_lampau(''id_semester'')', t);
  END LOOP;

  FOREACH t IN ARRAY ARRAY['penempatan_siswa', 'absensi_harian', 'absensi_mapel'] LOOP
    CONTINUE WHEN to_regclass(t) IS NULL;
    EXECUTE format('CREATE OR REPLACE TRIGGER trg_a_guard_semester_lampau BEFORE INSERT OR UPDATE OR DELETE ON %I FOR EACH ROW EXECUTE FUNCTION fn_guard_semester_lampau(''id_rombel'')', t);
  END LOOP;

  FOREACH t IN ARRAY ARRAY['sesi_ujian', 'ruang_ujian', 'jadwal_ujian', 'peserta_ujian', 'pengawas_ujian'] LOOP
    CONTINUE WHEN to_regclass(t) IS NULL;
    EXECUTE format('CREATE OR REPLACE TRIGGER trg_a_guard_semester_lampau BEFORE INSERT OR UPDATE OR DELETE ON %I FOR EACH ROW EXECUTE FUNCTION fn_guard_semester_lampau(''id_periode_ujian'')', t);
  END LOOP;

  FOREACH t IN ARRAY ARRAY['rapor_detail_merdeka', 'rapor_detail_k13'] LOOP
    CONTINUE WHEN to_regclass(t) IS NULL;
    EXECUTE format('CREATE OR REPLACE TRIGGER trg_a_guard_semester_lampau BEFORE INSERT OR UPDATE OR DELETE ON %I FOR EACH ROW EXECUTE FUNCTION fn_guard_semester_lampau(''id_rapor'')', t);
  END LOOP;

  IF to_regclass('penilaian_kokurikuler') IS NOT NULL THEN
    CREATE OR REPLACE TRIGGER trg_a_guard_semester_lampau BEFORE INSERT OR UPDATE OR DELETE ON penilaian_kokurikuler
    FOR EACH ROW EXECUTE FUNCTION fn_guard_semester_lampau('id_kegiatan');
  END IF;

  IF to_regclass('kurikulum_berlaku') IS NOT NULL THEN
    CREATE OR REPLACE TRIGGER trg_a_guard_semester_lampau BEFORE INSERT OR UPDATE OR DELETE ON kurikulum_berlaku
    FOR EACH ROW EXECUTE FUNCTION fn_guard_semester_lampau('id_tahun_ajaran');
  END IF;
END $$;

-- ─── 6. Larangan hapus siswa yang sudah memiliki riwayat transaksi/akademik ─────────────────────────────────────────
-- Siswa yang sudah pernah punya transaksi (tagihan, nilai, rapor, absensi, surat, mutasi, prestasi, ujian, perpustakaan, PKL/UKK)
-- tidak boleh dihapus (baik soft-delete maupun hard-delete); admin wajib mengubah status_siswa (LULUS/PINDAH/KELUAR/DIKELUARKAN).
-- Siswa salah input yang belum memiliki riwayat transaksi tetap dapat dihapus (termasuk bila baru ditempatkan di rombel).
CREATE OR REPLACE FUNCTION fn_siswa_punya_riwayat(p_id_siswa uuid) RETURNS text
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path FROM CURRENT AS $$
DECLARE
  v_id_user uuid;
  v_jenjang text := upper(substr(current_schema(), 8));
BEGIN
  IF p_id_siswa IS NULL THEN RETURN NULL; END IF;
  SELECT id_user INTO v_id_user FROM siswa WHERE id = p_id_siswa;
  IF EXISTS (SELECT 1 FROM tagihan_spp WHERE id_siswa = p_id_siswa) THEN RETURN 'tagihan/keuangan'; END IF;
  IF EXISTS (SELECT 1 FROM penilaian_formatif WHERE id_siswa = p_id_siswa)
     OR EXISTS (SELECT 1 FROM penilaian_sumatif WHERE id_siswa = p_id_siswa)
     OR EXISTS (SELECT 1 FROM penilaian_k13 WHERE id_siswa = p_id_siswa)
     OR EXISTS (SELECT 1 FROM penilaian_kokurikuler WHERE id_siswa = p_id_siswa) THEN
    RETURN 'penilaian';
  END IF;
  IF EXISTS (SELECT 1 FROM rapor_intrakurikuler WHERE id_siswa = p_id_siswa)
     OR EXISTS (SELECT 1 FROM rapor_catatan WHERE id_siswa = p_id_siswa)
     OR EXISTS (SELECT 1 FROM rapor_p5 WHERE id_siswa = p_id_siswa)
     OR EXISTS (SELECT 1 FROM rapor_kokurikuler WHERE id_siswa = p_id_siswa)
     OR EXISTS (SELECT 1 FROM rapor_sikap_k13 WHERE id_siswa = p_id_siswa)
     OR EXISTS (SELECT 1 FROM rapor_ekstra WHERE id_siswa = p_id_siswa) THEN
    RETURN 'rapor';
  END IF;
  IF EXISTS (SELECT 1 FROM absensi_harian WHERE id_siswa = p_id_siswa)
     OR EXISTS (SELECT 1 FROM absensi_mapel WHERE id_siswa = p_id_siswa)
     OR EXISTS (SELECT 1 FROM rekap_absensi_bulanan WHERE id_siswa = p_id_siswa) THEN
    RETURN 'absensi';
  END IF;
  IF EXISTS (SELECT 1 FROM surat_digital WHERE id_siswa = p_id_siswa) THEN RETURN 'surat digital'; END IF;
  IF EXISTS (SELECT 1 FROM mutasi_siswa WHERE id_siswa = p_id_siswa) THEN RETURN 'mutasi siswa'; END IF;
  IF EXISTS (SELECT 1 FROM prestasi_siswa WHERE id_siswa = p_id_siswa) THEN RETURN 'prestasi siswa'; END IF;
  IF EXISTS (SELECT 1 FROM peserta_ujian WHERE id_siswa = p_id_siswa) THEN RETURN 'ujian'; END IF;
  IF EXISTS (SELECT 1 FROM peminjaman WHERE id_siswa = p_id_siswa)
     OR (v_id_user IS NOT NULL AND EXISTS (
       SELECT 1 FROM schema_yayasan.peminjaman p
       JOIN schema_yayasan.unit_jenjang uj ON uj.id = p.id_unit_jenjang
       WHERE p.id_peminjam = v_id_user
         AND (uj.kode_jenjang = v_jenjang OR p.tgl_kembali IS NULL)
     )) THEN
    RETURN 'peminjaman perpustakaan';
  END IF;
  IF EXISTS (SELECT 1 FROM pkl_penempatan WHERE id_siswa = p_id_siswa)
     OR EXISTS (SELECT 1 FROM ukk_peserta WHERE id_siswa = p_id_siswa) THEN
    RETURN 'PKL/UKK';
  END IF;
  RETURN NULL;
END $$;

CREATE OR REPLACE FUNCTION fn_guard_hapus_siswa() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path FROM CURRENT AS $$
DECLARE v_riwayat text;
BEGIN
  IF TG_OP = 'UPDATE' AND NOT (OLD.deleted_at IS NULL AND NEW.deleted_at IS NOT NULL) THEN
    RETURN NEW;
  END IF;
  v_riwayat := fn_siswa_punya_riwayat(OLD.id);
  IF v_riwayat IS NOT NULL THEN
    RAISE EXCEPTION 'Siswa sudah memiliki riwayat % sehingga tidak dapat dihapus; ubah status siswa menjadi LULUS, PINDAH, KELUAR, atau DIKELUARKAN', v_riwayat
      USING ERRCODE = 'BT409';
  END IF;
  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END $$;

REVOKE ALL ON FUNCTION fn_siswa_punya_riwayat(uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION fn_guard_hapus_siswa() FROM PUBLIC;

DO $$
BEGIN
  IF to_regclass('siswa') IS NOT NULL THEN
    CREATE OR REPLACE TRIGGER trg_guard_hapus_siswa BEFORE DELETE OR UPDATE OF deleted_at ON siswa
    FOR EACH ROW EXECUTE FUNCTION fn_guard_hapus_siswa();
  END IF;
END $$;
