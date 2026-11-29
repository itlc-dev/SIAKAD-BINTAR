-- database/sql/jenjang/25_periode_input.sql (F5-01 bagian periode input, Vasha; sprint MVP Putaran 3; diperluas BUG-117 / K-13).
-- Rancangan: spesifikasi-msbd/04-SQL-RAPOR-KURIKULUM.md §5 (SQL-25, pola e_kelaslock RDM). Dijalankan `pnpm db:deploy`
-- untuk tiap schema jenjang. IDEMPOTEN.
--
-- Aturan (K-13, BUG-117):
--   1. Jika ada periode untuk semester + jenis + (rombel atau semua rombel), perubahan nilai DAN aksi rapor (hitung rapor,
--      deskripsi custom, catatan wali, ajukan rapor, penilaian & rapor kokurikuler/P5/ekstra/sikap) hanya boleh di dalam rentang itu.
--   2. Tanpa jadwal periode untuk kombinasi itu = tetap terbuka (sekolah belum mengatur).
--   3. Guru / wali kelas di luar rentang = BT423 (HTTP 423).
--   4. ADMIN_JENJANG / SUPER_ADMIN boleh menembus penutupan periode HANYA bila menyertakan `app.alasan_override_periode`
--      (3-500 karakter); tanpa alasan = BT422, dan setiap override dicatat di `schema_yayasan.audit_log` (aksi `OVERRIDE_PERIODE`).
--      SYSTEM (job internal) dan seed dev/uji tetap lewat tanpa alasan.
-- Kolom `berlaku` (tstzrange) dan EXCLUDE tumpang tindih sudah dipasang 06_kurikulum.sql (D21).
-- SECURITY DEFINER: penjaga tidak boleh tersaring hak/RLS aktor (spesifikasi-msbd/08 §5). Fungsi internal, jadi tidak di-GRANT.
-- Uji: database/tests/20_rapor.sql bagian H dan database/tests/40_rapor_setujui.sql.
CREATE OR REPLACE FUNCTION fn_cek_periode_input(
  p_id_semester uuid,
  p_id_rombel uuid,
  p_jenis varchar,
  p_sumber text DEFAULT 'penilaian',
  p_id_target uuid DEFAULT NULL
) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path FROM CURRENT AS $$
DECLARE
  v_alasan text;
  v_kunci text;
BEGIN
  IF p_id_semester IS NULL OR p_jenis IS NULL THEN RETURN; END IF;
  -- Seed sintetis (dev/uji) berjalan sebagai siakad_owner/superuser. Aplikasi (siakad_app) tidak pernah melewati penjaga ini.
  IF session_user <> 'siakad_app' AND current_setting('seed.lingkungan', true) IN ('dev', 'uji') THEN RETURN; END IF;

  -- Tanpa jadwal periode untuk kombinasi ini = tetap terbuka (K-13).
  IF NOT EXISTS (
    SELECT 1 FROM periode_input_nilai p
    WHERE p.id_semester = p_id_semester AND p.jenis = p_jenis
      AND (p.id_rombel IS NULL OR (p_id_rombel IS NOT NULL AND p.id_rombel = p_id_rombel))
  ) THEN
    RETURN;
  END IF;

  -- Ada periode yang sedang berlaku saat ini = terbuka.
  IF EXISTS (
    SELECT 1 FROM periode_input_nilai p
    WHERE p.id_semester = p_id_semester AND p.jenis = p_jenis
      AND (p.id_rombel IS NULL OR (p_id_rombel IS NOT NULL AND p.id_rombel = p_id_rombel))
      AND p.berlaku @> now()
  ) THEN
    RETURN;
  END IF;

  -- Periode ditutup atau belum dibuka. SYSTEM (job internal) selalu boleh lewat.
  IF schema_yayasan.fn_actor_punya_role('SYSTEM') THEN
    RETURN;
  END IF;

  IF NOT schema_yayasan.fn_actor_punya_role('SUPER_ADMIN', 'ADMIN_JENJANG') THEN
    RAISE EXCEPTION 'Periode input nilai % sudah ditutup atau belum dibuka', p_jenis USING ERRCODE = 'BT423';
  END IF;

  v_alasan := btrim(COALESCE(current_setting('app.alasan_override_periode', true), ''));
  IF char_length(v_alasan) < 3 OR char_length(v_alasan) > 500 THEN
    RAISE EXCEPTION 'Periode input % sudah ditutup atau belum dibuka; admin wajib menyertakan alasan koreksi (3-500 karakter)', p_jenis
      USING ERRCODE = 'BT422';
  END IF;

  -- Dedup baris audit dalam satu transaksi agar simpan massal atau hitung rombel tidak menggandakan log.
  v_kunci := p_sumber || '|' || p_id_semester::text || '|' || COALESCE(p_id_rombel::text, '-') || '|' || p_jenis;
  IF COALESCE(current_setting('app.override_periode_logged', true), '') IS DISTINCT FROM v_kunci THEN
    INSERT INTO schema_yayasan.audit_log (id_user, aksi, modul, tabel_target, id_record_target, data_sesudah, ip_address)
    VALUES (
      schema_yayasan.fn_actor_id(),
      'OVERRIDE_PERIODE',
      current_schema(),
      p_sumber,
      p_id_target,
      jsonb_build_object(
        'jenis_periode', p_jenis,
        'id_semester', p_id_semester,
        'id_rombel', p_id_rombel,
        'alasan', v_alasan
      ),
      NULLIF(current_setting('app.actor_ip', true), '')
    );
    PERFORM set_config('app.override_periode_logged', v_kunci, true);
  END IF;
END $$;

REVOKE ALL ON FUNCTION fn_cek_periode_input(uuid, uuid, varchar, text, uuid) FROM PUBLIC;

CREATE OR REPLACE FUNCTION fn_guard_periode_input() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path FROM CURRENT AS $$
DECLARE
  v_baris jsonb; v_old jsonb; v_new jsonb;
  v_semester uuid; v_rombel uuid; v_jenis varchar; v_id uuid; v_siswa uuid;
BEGIN
  -- Dibaca lewat jsonb: satu fungsi untuk tabel penilaian dan rapor yang kolomnya berbeda.
  IF TG_OP IN ('UPDATE', 'DELETE') THEN v_old := to_jsonb(OLD); END IF;
  IF TG_OP IN ('INSERT', 'UPDATE') THEN v_new := to_jsonb(NEW); END IF;
  v_baris := CASE WHEN TG_OP = 'DELETE' THEN v_old ELSE v_new END;
  v_id := NULLIF(v_baris ->> 'id', '')::uuid;

  -- Perubahan hanya pada is_locked / updated_at (dari sp_setujui_rapor / sp_buka_persetujuan_rapor) tidak terhalang penutupan periode input.
  IF TG_TABLE_NAME IN ('rapor_kokurikuler', 'rapor_p5', 'rapor_sikap_k13') AND TG_OP = 'UPDATE'
     AND (v_old - 'is_locked' - 'updated_at') IS NOT DISTINCT FROM (v_new - 'is_locked' - 'updated_at') THEN
    RETURN NEW;
  END IF;

  IF TG_TABLE_NAME IN ('penilaian_formatif', 'penilaian_sumatif', 'penilaian_k13') THEN
    v_semester := NULLIF(v_baris ->> 'id_semester', '')::uuid;
    v_jenis := CASE
      WHEN v_baris ->> 'jenis_sumatif' IN ('STS', 'SAS') THEN v_baris ->> 'jenis_sumatif'   -- penilaian_sumatif
      WHEN v_baris ->> 'jenis' = 'PTS' THEN 'STS'                                            -- penilaian_k13
      WHEN v_baris ->> 'jenis' = 'PAS' THEN 'SAS'
      ELSE 'HARIAN' END;
    SELECT pm.id_rombel INTO v_rombel FROM pengampu_mapel pm WHERE pm.id = NULLIF(v_baris ->> 'id_pengampu', '')::uuid;
  ELSIF TG_TABLE_NAME = 'penilaian_kokurikuler' THEN
    v_jenis := 'KOKURIKULER';
    SELECT k.id_semester, k.id_rombel INTO v_semester, v_rombel
    FROM kegiatan_kokurikuler k WHERE k.id = NULLIF(v_baris ->> 'id_kegiatan', '')::uuid;
    IF v_rombel IS NULL AND v_semester IS NOT NULL THEN
      v_siswa := NULLIF(v_baris ->> 'id_siswa', '')::uuid;
      SELECT r.id INTO v_rombel
      FROM penempatan_siswa ps JOIN rombel r ON r.id = ps.id_rombel
      WHERE ps.id_siswa = v_siswa AND r.id_semester = v_semester
      ORDER BY (ps.status = 'AKTIF') DESC, ps.created_at DESC LIMIT 1;
    END IF;
  ELSIF TG_TABLE_NAME IN ('rapor_kokurikuler', 'rapor_p5') THEN
    v_jenis := 'KOKURIKULER';
    v_semester := NULLIF(v_baris ->> 'id_semester', '')::uuid;
    v_rombel := NULLIF(v_baris ->> 'id_rombel', '')::uuid;
  ELSIF TG_TABLE_NAME = 'rapor_intrakurikuler' THEN
    v_semester := NULLIF(v_baris ->> 'id_semester', '')::uuid;
    v_rombel := NULLIF(v_baris ->> 'id_rombel', '')::uuid;
    v_jenis := COALESCE(NULLIF(v_baris ->> 'jenis_rapor', ''), 'SAS');
  ELSIF TG_TABLE_NAME = 'rapor_detail_k13' THEN
    v_id := NULLIF(v_baris ->> 'id_rapor', '')::uuid;
    SELECT r.id_semester, r.id_rombel, COALESCE(NULLIF(r.jenis_rapor, ''), 'SAS')
    INTO v_semester, v_rombel, v_jenis
    FROM rapor_intrakurikuler r WHERE r.id = v_id;
  ELSIF TG_TABLE_NAME = 'rapor_catatan' THEN
    v_jenis := 'SAS';
    v_semester := NULLIF(v_baris ->> 'id_semester', '')::uuid;
    v_rombel := NULLIF(v_baris ->> 'id_rombel', '')::uuid;
  ELSIF TG_TABLE_NAME IN ('rapor_ekstra', 'rapor_sikap_k13') THEN
    v_jenis := 'SAS';
    v_semester := NULLIF(v_baris ->> 'id_semester', '')::uuid;
    v_siswa := NULLIF(v_baris ->> 'id_siswa', '')::uuid;
    IF v_semester IS NOT NULL AND v_siswa IS NOT NULL THEN
      SELECT r.id INTO v_rombel
      FROM penempatan_siswa ps JOIN rombel r ON r.id = ps.id_rombel
      WHERE ps.id_siswa = v_siswa AND r.id_semester = v_semester
      ORDER BY (ps.status = 'AKTIF') DESC, ps.created_at DESC LIMIT 1;
    END IF;
  END IF;

  PERFORM fn_cek_periode_input(v_semester, v_rombel, v_jenis, TG_TABLE_NAME, v_id);

  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END $$;

REVOKE ALL ON FUNCTION fn_guard_periode_input() FROM PUBLIC;

-- Nama trigger diawali "trg_a_" supaya berjalan setelah trg_a_guard_semester_lampau ('g' < 'p') dan sebelum trg_guard_* ('p' > 'g').
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'penilaian_formatif', 'penilaian_sumatif', 'penilaian_k13', 'penilaian_kokurikuler',
    'rapor_kokurikuler', 'rapor_p5', 'rapor_ekstra', 'rapor_sikap_k13'
  ] LOOP
    CONTINUE WHEN to_regclass(t) IS NULL;
    EXECUTE format('CREATE OR REPLACE TRIGGER trg_a_periode_input BEFORE INSERT OR UPDATE OR DELETE ON %I FOR EACH ROW EXECUTE FUNCTION fn_guard_periode_input()', t);
  END LOOP;

  -- rapor_catatan: hanya blokir INSERT, DELETE, dan perubahan kolom isian wali kelas (bukan transisi status/lock oleh KS/SP).
  IF to_regclass('rapor_catatan') IS NOT NULL THEN
    CREATE OR REPLACE TRIGGER trg_a_periode_input
    BEFORE INSERT OR UPDATE OF catatan_wali_kelas, sakit, izin, alpha, tinggi_badan, berat_badan, kondisi_kesehatan, keputusan OR DELETE
    ON rapor_catatan FOR EACH ROW EXECUTE FUNCTION fn_guard_periode_input();
  END IF;

  -- rapor_intrakurikuler: hanya blokir perubahan deskripsi_capaian_custom (hitung rapor memeriksa lewat sp_hitung_rapor_*, PDF & lock tidak terganggu).
  IF to_regclass('rapor_intrakurikuler') IS NOT NULL THEN
    CREATE OR REPLACE TRIGGER trg_a_periode_input
    BEFORE UPDATE OF deskripsi_capaian_custom
    ON rapor_intrakurikuler FOR EACH ROW EXECUTE FUNCTION fn_guard_periode_input();
  END IF;

  -- rapor_detail_k13: hanya blokir perubahan deskripsi custom Pengetahuan dan Keterampilan (hitung rapor memeriksa lewat sp_hitung_rapor_*).
  IF to_regclass('rapor_detail_k13') IS NOT NULL THEN
    CREATE OR REPLACE TRIGGER trg_a_periode_input
    BEFORE UPDATE OF deskripsi_pengetahuan_custom, deskripsi_keterampilan_custom
    ON rapor_detail_k13 FOR EACH ROW EXECUTE FUNCTION fn_guard_periode_input();
  END IF;
END $$;

-- Optimistic lock grid nilai (API_AND_DB_LOGIC.md §6.3): setiap UPDATE menaikkan `versi`, apa pun jalurnya (grid, skrip, impor),
-- sehingga klien yang memegang versi lama ditolak 409 oleh service. Juga mengisi updated_at (Prisma @updatedAt hanya berlaku di
-- klien Prisma, bukan untuk UPDATE mentah). Rancangan rinci belum ada di spesifikasi; ditulis Putaran 3 sesuai §6.3.
CREATE OR REPLACE FUNCTION trg_naikkan_versi() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  NEW.versi := OLD.versi + 1;
  NEW.updated_at := now();
  RETURN NEW;
END $$;

DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['penilaian_formatif', 'penilaian_sumatif', 'penilaian_k13', 'penilaian_kokurikuler'] LOOP
    CONTINUE WHEN to_regclass(t) IS NULL;
    EXECUTE format('CREATE OR REPLACE TRIGGER trg_naikkan_versi BEFORE UPDATE ON %I FOR EACH ROW EXECUTE FUNCTION trg_naikkan_versi()', t);
  END LOOP;
END $$;
