-- database/sql/jenjang/21_kokurikuler.sql (F5-01, Vasha). Rancangan: spesifikasi-msbd/04-SQL-RAPOR-KURIKULUM.md §3 (SQL-21).
-- Dijalankan `pnpm db:deploy` pada tiap schema jenjang, setelah 20_rapor.sql (memakai fn_template_deskripsi, fn_sapaan, fn_kalimat).
-- IDEMPOTEN. Semua fungsi memakai SET search_path FROM CURRENT dan kode galat BT4xx.

-- ─── 3a. Rata-rata skor capaian (1-4) per subdimensi profil pada satu semester ─────────────────────────────────────
CREATE OR REPLACE FUNCTION fn_rata_kokurikuler(p_id_siswa uuid, p_id_semester uuid)
RETURNS TABLE (id_subdimensi uuid, nama text, urutan int, rata numeric)
LANGUAGE sql STABLE SET search_path FROM CURRENT AS $$
  SELECT pk.id_subdimensi, sd.nama::text, sd.urutan, AVG(pk.skor)::numeric
  FROM penilaian_kokurikuler pk
  JOIN kegiatan_kokurikuler kg ON kg.id = pk.id_kegiatan AND kg.id_semester = p_id_semester
  JOIN schema_yayasan.subdimensi_profil sd ON sd.id = pk.id_subdimensi
  WHERE pk.id_siswa = p_id_siswa
  GROUP BY pk.id_subdimensi, sd.nama, sd.urutan
$$;

-- ─── 3b. Hitung dan simpan rapor_kokurikuler (SECURITY DEFINER + cek role aktor) ───────────────────────────────────
CREATE OR REPLACE FUNCTION sp_hitung_rapor_kokurikuler(p_id_siswa uuid, p_id_semester uuid, p_id_rombel uuid)
RETURNS rapor_kokurikuler
LANGUAGE plpgsql SECURITY DEFINER SET search_path FROM CURRENT AS $$
DECLARE
  v_siswa siswa;
  v_tpl template_deskripsi;
  v_sapaan text;
  v_teks text;
  v_frasa_rendah text;
  v_ringkasan jsonb;
  v_t_id uuid; v_t_nama text; v_t_n numeric;
  v_r_id uuid; v_r_nama text; v_r_n numeric;
  v_hasil rapor_kokurikuler;
BEGIN
  IF session_user = 'siakad_app'
     AND NOT schema_yayasan.fn_actor_punya_role('SUPER_ADMIN', 'ADMIN_JENJANG', 'KEPALA_SEKOLAH', 'WAKIL_KEPALA_SEKOLAH', 'WALI_KELAS', 'GURU') THEN
    RAISE EXCEPTION 'Anda tidak berhak menghitung rapor kokurikuler' USING ERRCODE = 'BT403';
  END IF;

  SELECT * INTO v_siswa FROM siswa WHERE id = p_id_siswa AND deleted_at IS NULL;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Siswa tidak ditemukan' USING ERRCODE = 'BT404';
  END IF;

  IF EXISTS (
    SELECT 1 FROM rapor_catatan
    WHERE id_siswa = p_id_siswa AND id_semester = p_id_semester AND status_rapor <> 'DRAFT'
  ) THEN
    RAISE EXCEPTION 'Rapor siswa sedang diajukan atau sudah disetujui; kembalikan ke DRAFT sebelum menghitung ulang' USING ERRCODE = 'BT423';
  END IF;

  SELECT jsonb_object_agg(t.nama, ROUND(t.rata, 2) ORDER BY t.urutan, t.nama) INTO v_ringkasan
  FROM fn_rata_kokurikuler(p_id_siswa, p_id_semester) t;

  SELECT t.id_subdimensi, t.nama, t.rata INTO v_t_id, v_t_nama, v_t_n
  FROM fn_rata_kokurikuler(p_id_siswa, p_id_semester) t
  ORDER BY t.rata DESC, t.urutan, t.nama, t.id_subdimensi LIMIT 1;

  SELECT t.id_subdimensi, t.nama, t.rata INTO v_r_id, v_r_nama, v_r_n
  FROM fn_rata_kokurikuler(p_id_siswa, p_id_semester) t
  ORDER BY t.rata ASC, t.urutan, t.nama, t.id_subdimensi LIMIT 1;

  v_tpl := fn_template_deskripsi('KOKURIKULER', NULL);
  v_sapaan := fn_sapaan(v_tpl, v_siswa);
  v_frasa_rendah := btrim(COALESCE(v_tpl.frasa_terendah, ''));
  IF v_frasa_rendah <> '' AND lower(v_frasa_rendah) NOT LIKE 'dan %' THEN
    v_frasa_rendah := 'dan ' || v_frasa_rendah;
  END IF;

  -- Satu kalimat: bagian terendah hanya disambung bila subdimensi tertinggi dan terendah berbeda nilainya.
  v_teks := CASE
    WHEN v_t_id IS NULL THEN NULL
    WHEN v_t_id = v_r_id OR v_t_n = v_r_n THEN fn_kalimat(v_sapaan, v_tpl.frasa_tertinggi, v_t_nama)
    ELSE fn_kalimat(v_sapaan, v_tpl.frasa_tertinggi, v_t_nama || ' ' || v_frasa_rendah || ' ' || v_r_nama)
  END;

  INSERT INTO rapor_kokurikuler (
    id_siswa, id_semester, id_rombel, ringkasan,
    id_subdimensi_tertinggi, id_subdimensi_terendah, deskripsi_otomatis
  )
  VALUES (
    p_id_siswa, p_id_semester, p_id_rombel, COALESCE(v_ringkasan, '{}'::jsonb),
    v_t_id, v_r_id, v_teks
  )
  ON CONFLICT (id_siswa, id_semester) DO UPDATE SET
    id_rombel = EXCLUDED.id_rombel,
    ringkasan = EXCLUDED.ringkasan,
    id_subdimensi_tertinggi = EXCLUDED.id_subdimensi_tertinggi,
    id_subdimensi_terendah = EXCLUDED.id_subdimensi_terendah,
    deskripsi_otomatis = EXCLUDED.deskripsi_otomatis,
    updated_at = now()
  WHERE NOT rapor_kokurikuler.is_locked
  RETURNING * INTO v_hasil;

  IF v_hasil.id IS NULL THEN
    RAISE EXCEPTION 'Rapor kokurikuler sudah terkunci' USING ERRCODE = 'BT423';
  END IF;
  RETURN v_hasil;
END $$;

REVOKE ALL ON FUNCTION sp_hitung_rapor_kokurikuler(uuid, uuid, uuid) FROM PUBLIC;

-- ─── 3c. Penjaga penilaian_kokurikuler: tolak ubah bila rapor_kokurikuler siswa pada semester kegiatan terkunci ───
CREATE OR REPLACE FUNCTION fn_guard_penilaian_kokurikuler() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path FROM CURRENT AS $$
DECLARE
  v_id_kegiatan uuid := COALESCE(NEW.id_kegiatan, OLD.id_kegiatan);
  v_id_siswa    uuid := COALESCE(NEW.id_siswa, OLD.id_siswa);
BEGIN
  IF EXISTS (
    SELECT 1
    FROM kegiatan_kokurikuler kg
    JOIN rapor_kokurikuler rk
      ON rk.id_siswa = v_id_siswa AND rk.id_semester = kg.id_semester
    WHERE kg.id = v_id_kegiatan AND rk.is_locked
  ) THEN
    RAISE EXCEPTION 'Rapor kokurikuler sudah terkunci, penilaian tidak dapat diubah' USING ERRCODE = 'BT423';
  END IF;
  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END $$;

REVOKE ALL ON FUNCTION fn_guard_penilaian_kokurikuler() FROM PUBLIC;

DO $$
BEGIN
  IF to_regclass('penilaian_kokurikuler') IS NOT NULL THEN
    CREATE OR REPLACE TRIGGER trg_guard_penilaian_kokurikuler
    BEFORE INSERT OR UPDATE OR DELETE ON penilaian_kokurikuler
    FOR EACH ROW EXECUTE FUNCTION fn_guard_penilaian_kokurikuler();
  END IF;
END $$;

-- siakad_app tidak mendapat EXECUTE otomatis (95_grants.sql mencabut dari PUBLIC), ikuti pola 60_dashboard.sql.
DO $grant$
DECLARE s text := current_schema();
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'siakad_app') THEN
    EXECUTE format(
      'GRANT EXECUTE ON FUNCTION %1$I.fn_rata_kokurikuler(uuid, uuid), %1$I.sp_hitung_rapor_kokurikuler(uuid, uuid, uuid) TO siakad_app',
      s
    );
  END IF;
END
$grant$;
