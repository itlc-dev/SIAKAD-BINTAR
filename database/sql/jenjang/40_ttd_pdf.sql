-- database/sql/jenjang/40_ttd_pdf.sql (F5-01 bagian ajukan/setujui, F5-06; Vasha; sprint MVP Putaran 4). Rancangan: API_AND_DB_LOGIC.md §4.3
-- (fn_siapkan_pdf_ttd, sp_setujui_rapor, sp_lampirkan_pdf_ttd) dan §1.2 (ajukan, kembalikan). Dijalankan `pnpm db:deploy` untuk tiap schema
-- jenjang, setelah 20_rapor.sql dan 30_lock_guard.sql. IDEMPOTEN. Uji: database/tests/40_rapor_setujui.sql.
--
-- Alur (satu tulisan = satu fungsi, semuanya SECURITY DEFINER karena siakad_app tidak boleh menulis rapor_intrakurikuler, is_locked, dan
-- status_rapor; 95_grants.sql tahap 1b dan Putaran 4):
--   sp_ajukan_rapor   DRAFT -> DIAJUKAN          wali kelas rombel itu, atau ADMIN_JENJANG/SUPER_ADMIN
--   sp_kembalikan_rapor DIAJUKAN -> DRAFT        KEPALA_SEKOLAH/SUPER_ADMIN, catatan wajib
--   sp_setujui_rapor  DIAJUKAN -> DISETUJUI      KEPALA_SEKOLAH/SUPER_ADMIN: mengunci rapor + membuat storage_objects PENDING.
--                     Trigger KEP-21 (trg_rapor_kenaikan_otomatis, 24_kenaikan.sql) memindahkan siswa; service TIDAK menulis kenaikan.
--   sp_lampirkan_pdf_ttd  dipanggil backend setelah pdf-worker mengirim PDF: ATTACHED + sha256 + id PDF di rapor atau surat_digital.
-- Identitas aktor dibaca dari app.actor_* yang dipasang TenantPrisma.transaksi (schema_yayasan.fn_actor_id/fn_actor_punya_role).
--
-- Penyimpangan dari rancangan:
--   1. Kelengkapan dihitung terhadap pengampu aktif rombel siswa (mapel agama lain dilewati), hanya baris jenis_rapor = 'SAS':
--      "12 dari 14 mapel kosong" mencakup mapel yang belum pernah dihitung, bukan hanya nilai NULL. Baris STS tidak menghalangi.
--   2. sp_ajukan_rapor membuat baris rapor_catatan bila belum ada (wali kelas belum mengisi catatan), dari penempatan siswa di semester itu.
--   3. Semester genap (semester_ke = 2) wajib punya keputusan (NAIK/TINGGAL/LULUS) saat diajukan DAN saat disetujui: rapor_catatan terkunci
--      setelah disetujui, sehingga keputusan tidak bisa diisi belakangan (KEP-21 butuh keputusan untuk memindahkan siswa).
--   4. sp_setujui_rapor menolak p_id_user yang bukan aktor transaksi (BT403), supaya locked_by tidak bisa dipalsukan.
--   5. Catatan pengembalian tidak punya kolom (ERD tidak berubah): dicatat sebagai baris audit_log aksi KEMBALIKAN_RAPOR.

-- ─── 0. Kelengkapan nilai satu siswa satu semester (dipakai ajukan, setujui, dan layar ADM-20) ──────────────────────
CREATE OR REPLACE FUNCTION fn_kelengkapan_rapor(p_id_siswa uuid, p_id_semester uuid)
RETURNS TABLE (total integer, lengkap integer, id_rombel uuid)
LANGUAGE sql STABLE SET search_path FROM CURRENT AS $$
  WITH ro AS (
    SELECT r.id FROM penempatan_siswa ps JOIN rombel r ON r.id = ps.id_rombel
    WHERE ps.id_siswa = p_id_siswa AND r.id_semester = p_id_semester
    ORDER BY (ps.status = 'AKTIF') DESC, ps.created_at DESC LIMIT 1
  ), wajib AS (
    SELECT pm.id_mata_pelajaran FROM pengampu_mapel pm
    JOIN ro ON ro.id = pm.id_rombel
    JOIN mata_pelajaran mp ON mp.id = pm.id_mata_pelajaran
    JOIN siswa s ON s.id = p_id_siswa
    WHERE pm.id_semester = p_id_semester AND pm.is_active
      AND (mp.untuk_agama IS NULL OR mp.untuk_agama IS NOT DISTINCT FROM s.agama)
    GROUP BY pm.id_mata_pelajaran
  )
  SELECT (SELECT count(*)::integer FROM wajib),
         (SELECT count(*)::integer FROM wajib w
          WHERE EXISTS (SELECT 1 FROM rapor_intrakurikuler r
                        WHERE r.id_siswa = p_id_siswa AND r.id_semester = p_id_semester AND r.jenis_rapor = 'SAS'
                          AND r.id_mata_pelajaran = w.id_mata_pelajaran AND r.nilai_akhir_angka IS NOT NULL)),
         (SELECT id FROM ro)
$$;

-- ─── 0b. Deteksi nilai rapor basi: nilai sumber (sumatif/K13) berubah setelah Hitung terakhir (BUG-052) ─────────────
-- Membandingkan nilai akhir hasil hitung terkini dengan rapor_intrakurikuler.nilai_akhir_angka tanpa mengubah data.
CREATE OR REPLACE FUNCTION fn_rapor_basi(p_id_siswa uuid, p_id_semester uuid)
RETURNS TABLE (id_mata_pelajaran uuid, nama_mapel varchar)
LANGUAGE plpgsql STABLE SET search_path FROM CURRENT AS $$
DECLARE
  v_id_rombel uuid;
  v_kelas kelas;
BEGIN
  SELECT r.id INTO v_id_rombel
  FROM penempatan_siswa ps JOIN rombel r ON r.id = ps.id_rombel
  WHERE ps.id_siswa = p_id_siswa AND r.id_semester = p_id_semester
  ORDER BY (ps.status = 'AKTIF') DESC, ps.created_at DESC LIMIT 1;
  IF v_id_rombel IS NULL THEN RETURN; END IF;

  SELECT k.* INTO v_kelas FROM rombel ro JOIN kelas k ON k.id = ro.id_kelas WHERE ro.id = v_id_rombel;

  RETURN QUERY
  WITH target AS MATERIALIZED (
    SELECT r.id_mata_pelajaran,
           COALESCE(mp.nama_rapor, mp.nama_mapel)::varchar AS nama,
           r.jenis_kurikulum,
           r.nilai_akhir_angka,
           COALESCE(r.id_pengampu, pm.id) AS id_pengampu,
           cfg.metode_nilai_akhir,
           cfg.bobot_sumatif_lm,
           cfg.bobot_sumatif_akhir,
           cfg.bobot_tambahan
    FROM rapor_intrakurikuler r
    JOIN mata_pelajaran mp ON mp.id = r.id_mata_pelajaran
    JOIN siswa s ON s.id = p_id_siswa
    JOIN pengampu_mapel pm ON pm.id_rombel = v_id_rombel AND pm.id_semester = p_id_semester
      AND pm.id_mata_pelajaran = r.id_mata_pelajaran AND pm.is_active
    JOIN LATERAL (
      SELECT b.*
      FROM konfigurasi_bobot_nilai b
      WHERE (b.id_mata_pelajaran = r.id_mata_pelajaran OR b.id_mata_pelajaran IS NULL)
        AND (b.tingkat = v_kelas.tingkat OR b.tingkat IS NULL)
        AND (b.fase = v_kelas.fase OR b.fase IS NULL)
        AND (b.program_keahlian = v_kelas.program_keahlian OR b.program_keahlian IS NULL)
        AND (b.id_semester = p_id_semester OR b.id_semester IS NULL)
      ORDER BY (b.id_mata_pelajaran IS NOT NULL) DESC, (b.tingkat IS NOT NULL) DESC, (b.fase IS NOT NULL) DESC,
               (b.program_keahlian IS NOT NULL) DESC, (b.id_semester IS NOT NULL) DESC
      LIMIT 1
    ) cfg ON true
    WHERE r.id_siswa = p_id_siswa AND r.id_semester = p_id_semester AND r.jenis_rapor = 'SAS'
      AND r.nilai_akhir_angka IS NOT NULL
      AND (mp.untuk_agama IS NULL OR mp.untuk_agama IS NOT DISTINCT FROM s.agama)
  ),
  merdeka_slm AS (
    SELECT lm.id_pengampu, SUM(lm.nilai_lm) AS jumlah_lm, COUNT(*) AS n_lm, AVG(lm.nilai_lm) AS rata_lm
    FROM (
      SELECT ps.id_pengampu, ps.id_lingkup_materi, AVG(ps.nilai) AS nilai_lm
      FROM penilaian_sumatif ps
      WHERE ps.id_siswa = p_id_siswa AND ps.id_semester = p_id_semester
        AND ps.jenis_sumatif = 'SLM' AND ps.id_lingkup_materi IS NOT NULL
        AND EXISTS (SELECT 1 FROM target t WHERE t.id_pengampu = ps.id_pengampu AND t.jenis_kurikulum = 'MERDEKA')
      GROUP BY ps.id_pengampu, ps.id_lingkup_materi
    ) lm
    GROUP BY lm.id_pengampu
  ),
  merdeka_lm_rombel AS (
    SELECT ps.id_pengampu, COUNT(DISTINCT ps.id_lingkup_materi) AS lm_rombel
    FROM penilaian_sumatif ps
    JOIN siswa sw ON sw.id = ps.id_siswa AND sw.deleted_at IS NULL
    WHERE ps.id_semester = p_id_semester
      AND ps.jenis_sumatif = 'SLM' AND ps.id_lingkup_materi IS NOT NULL
      AND EXISTS (SELECT 1 FROM target t WHERE t.id_pengampu = ps.id_pengampu AND t.jenis_kurikulum = 'MERDEKA')
    GROUP BY ps.id_pengampu
  ),
  merdeka_sas AS (
    SELECT ps.id_pengampu, AVG(ps.nilai) AS akhir_sem
    FROM penilaian_sumatif ps
    WHERE ps.id_siswa = p_id_siswa AND ps.id_semester = p_id_semester AND ps.jenis_sumatif = 'SAS'
      AND EXISTS (SELECT 1 FROM target t WHERE t.id_pengampu = ps.id_pengampu AND t.jenis_kurikulum = 'MERDEKA')
    GROUP BY ps.id_pengampu
  ),
  k13_jenis AS (
    SELECT n.id_pengampu, n.aspek, n.jenis, AVG(n.nilai) AS rata
    FROM penilaian_k13 n
    WHERE n.id_siswa = p_id_siswa AND n.id_semester = p_id_semester
      AND EXISTS (SELECT 1 FROM target t WHERE t.id_pengampu = n.id_pengampu AND t.jenis_kurikulum = 'K13')
    GROUP BY n.id_pengampu, n.aspek, n.jenis
  ),
  k13_agg AS (
    SELECT t.id_pengampu,
           SUM(k.rata * COALESCE((t.bobot_tambahan ->> k.jenis)::numeric, 1)) FILTER (WHERE k.aspek = 'PENGETAHUAN')
             / NULLIF(SUM(COALESCE((t.bobot_tambahan ->> k.jenis)::numeric, 1)) FILTER (WHERE k.aspek = 'PENGETAHUAN'), 0) AS nilai_p,
           SUM(k.rata * COALESCE((t.bobot_tambahan ->> k.jenis)::numeric, 1)) FILTER (WHERE k.aspek = 'KETERAMPILAN')
             / NULLIF(SUM(COALESCE((t.bobot_tambahan ->> k.jenis)::numeric, 1)) FILTER (WHERE k.aspek = 'KETERAMPILAN'), 0) AS nilai_k
    FROM target t
    JOIN k13_jenis k ON k.id_pengampu = t.id_pengampu
    WHERE t.jenis_kurikulum = 'K13'
    GROUP BY t.id_pengampu
  )
  SELECT t.id_mata_pelajaran, t.nama
  FROM target t
  LEFT JOIN merdeka_slm mslm ON t.jenis_kurikulum = 'MERDEKA' AND mslm.id_pengampu = t.id_pengampu
  LEFT JOIN merdeka_lm_rombel mlr ON t.jenis_kurikulum = 'MERDEKA' AND mlr.id_pengampu = t.id_pengampu
  LEFT JOIN merdeka_sas msas ON t.jenis_kurikulum = 'MERDEKA' AND msas.id_pengampu = t.id_pengampu
  LEFT JOIN k13_agg ka ON t.jenis_kurikulum = 'K13' AND ka.id_pengampu = t.id_pengampu
  WHERE ROUND(
    CASE t.jenis_kurikulum
      WHEN 'MERDEKA' THEN CASE
        WHEN msas.akhir_sem IS NULL OR COALESCE(mslm.n_lm, 0) = 0 OR mslm.n_lm < COALESCE(mlr.lm_rombel, 0) THEN NULL
        WHEN t.metode_nilai_akhir = 'RATA_LM_SAS' THEN (mslm.jumlah_lm + msas.akhir_sem) / (mslm.n_lm + 1)
        ELSE (mslm.rata_lm * t.bobot_sumatif_lm + msas.akhir_sem * t.bobot_sumatif_akhir)
             / (t.bobot_sumatif_lm + t.bobot_sumatif_akhir)
      END
      WHEN 'K13' THEN CASE WHEN ka.nilai_p IS NULL OR ka.nilai_k IS NULL THEN NULL ELSE (ka.nilai_p + ka.nilai_k) / 2 END
      ELSE NULL
    END,
    2
  ) IS DISTINCT FROM t.nilai_akhir_angka;
END $$;

-- ─── 0c. Deteksi LM belum lengkap per rombel/semester (BUG-056): siswa kosong pada LM yang sudah dinilai untuk siswa lain
--         pada pengampu dan semester yang sama. Aman untuk kurikulum multi-semester tanpa menambah kolom di lingkup_materi.
CREATE OR REPLACE FUNCTION fn_lm_kurang_rapor(p_id_siswa uuid, p_id_semester uuid)
RETURNS TABLE (id_mata_pelajaran uuid, nama_mapel varchar, lm_terisi integer, lm_rombel integer)
LANGUAGE sql STABLE SET search_path FROM CURRENT AS $$
  WITH ro AS (
    SELECT r.id, ku.jenis_penilaian
    FROM penempatan_siswa ps
    JOIN rombel r ON r.id = ps.id_rombel
    JOIN schema_yayasan.kurikulum ku ON ku.id = r.id_kurikulum
    WHERE ps.id_siswa = p_id_siswa AND r.id_semester = p_id_semester
    ORDER BY (ps.status = 'AKTIF') DESC, ps.created_at DESC LIMIT 1
  ), per_mapel AS (
    SELECT pm.id_mata_pelajaran,
           COALESCE(mp.nama_rapor, mp.nama_mapel)::varchar AS nama_mapel,
           (SELECT COUNT(DISTINCT ps.id_lingkup_materi)::integer
            FROM penilaian_sumatif ps
            WHERE ps.id_siswa = p_id_siswa AND ps.id_pengampu = pm.id AND ps.id_semester = p_id_semester
              AND ps.jenis_sumatif = 'SLM' AND ps.id_lingkup_materi IS NOT NULL) AS lm_terisi,
           (SELECT COUNT(DISTINCT ps.id_lingkup_materi)::integer
            FROM penilaian_sumatif ps
            JOIN siswa sw ON sw.id = ps.id_siswa AND sw.deleted_at IS NULL
            WHERE ps.id_pengampu = pm.id AND ps.id_semester = p_id_semester
              AND ps.jenis_sumatif = 'SLM' AND ps.id_lingkup_materi IS NOT NULL) AS lm_rombel
    FROM ro
    JOIN pengampu_mapel pm ON pm.id_rombel = ro.id AND pm.id_semester = p_id_semester AND pm.is_active
    JOIN mata_pelajaran mp ON mp.id = pm.id_mata_pelajaran
    JOIN siswa s ON s.id = p_id_siswa
    WHERE ro.jenis_penilaian = 'MERDEKA'
      AND (mp.untuk_agama IS NULL OR mp.untuk_agama IS NOT DISTINCT FROM s.agama)
  )
  SELECT id_mata_pelajaran, nama_mapel, lm_terisi, lm_rombel
  FROM per_mapel
  WHERE lm_rombel > 0 AND lm_terisi < lm_rombel
$$;

-- ─── 1. Penyiapan objek PDF bertanda tangan (PENDING + immutable) ──────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION fn_siapkan_pdf_ttd(p_id_storage uuid, p_bucket varchar, p_key varchar,
                                              p_filename varchar, p_modul varchar, p_id_record uuid) RETURNS void
LANGUAGE sql SECURITY DEFINER SET search_path FROM CURRENT AS $$
  INSERT INTO schema_yayasan.storage_objects (id, jenjang_unit, r2_bucket, r2_object_key, original_filename, mime_type,
      status_berkas, is_immutable_signed_pdf, modul_asal, id_record_asal, updated_at)
  VALUES (p_id_storage, upper(replace(current_schema(), 'schema_', '')), p_bucket, p_key, p_filename, 'application/pdf',
      'PENDING', TRUE, p_modul, p_id_record, now())
$$;

-- ─── 2. Ajukan: DRAFT -> DIAJUKAN ──────────────────────────────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION sp_ajukan_rapor(p_id_siswa uuid, p_id_semester uuid) RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER SET search_path FROM CURRENT AS $$
DECLARE
  v_catatan rapor_catatan; v_k record; v_rombel rombel; v_genap boolean;
  v_basi_n integer; v_basi_mapel text;
  v_lm_n integer; v_lm_mapel text;
BEGIN
  IF NOT schema_yayasan.fn_actor_punya_role('SUPER_ADMIN', 'ADMIN_JENJANG', 'WALI_KELAS') THEN
    RAISE EXCEPTION 'Hanya wali kelas atau admin yang dapat mengajukan rapor' USING ERRCODE = 'BT403';
  END IF;
  IF fn_semester_lampau(p_id_semester) THEN
    RAISE EXCEPTION 'Semester ini sudah selesai dan terkunci baca saja; rapor tidak dapat diajukan' USING ERRCODE = 'BT423';
  END IF;
  SELECT * INTO v_k FROM fn_kelengkapan_rapor(p_id_siswa, p_id_semester);
  IF v_k.id_rombel IS NULL THEN
    RAISE EXCEPTION 'Siswa tidak terdaftar di rombel pada semester ini' USING ERRCODE = 'BT404';
  END IF;
  SELECT * INTO v_rombel FROM rombel WHERE id = v_k.id_rombel;
  -- Wali kelas hanya untuk rombelnya sendiri; admin untuk semua. Fungsi ini menjaga sendiri karena service bisa keliru.
  IF NOT schema_yayasan.fn_actor_punya_role('SUPER_ADMIN', 'ADMIN_JENJANG')
     AND NOT EXISTS (SELECT 1 FROM guru g WHERE g.id = v_rombel.id_wali_kelas AND g.id_user = schema_yayasan.fn_actor_id()) THEN
    RAISE EXCEPTION 'Anda bukan wali kelas rombel siswa ini' USING ERRCODE = 'BT403';
  END IF;
  -- BUG-117 (K-13): pengajuan rapor SAS mengikuti penutupan periode input SAS (admin wajib alasan koreksi).
  PERFORM fn_cek_periode_input(p_id_semester, v_rombel.id, 'SAS', 'rapor_catatan', p_id_siswa);

  -- Kehadiran awal = jumlah rekap_absensi_bulanan semester itu (kontrak API_AND_DB_LOGIC §1.2). Tanpa ini wali kelas yang langsung mengajukan
  -- (tanpa membuka isian catatan) menghasilkan baris 0/0/0 (default kolom), dan PDF rapor menulis "0 hari" padahal rekap absensi punya data.
  INSERT INTO rapor_catatan (id_siswa, id_semester, id_rombel, id_wali_kelas, sakit, izin, alpha)
  SELECT p_id_siswa, p_id_semester, v_rombel.id, v_rombel.id_wali_kelas,
         COALESCE(sum(r.total_sakit), 0)::int, COALESCE(sum(r.total_izin), 0)::int, COALESCE(sum(r.total_alpha), 0)::int
  FROM (SELECT 1) AS x
  LEFT JOIN rekap_absensi_bulanan r ON r.id_siswa = p_id_siswa AND r.id_semester = p_id_semester
  ON CONFLICT (id_siswa, id_semester) DO NOTHING;
  SELECT * INTO v_catatan FROM rapor_catatan WHERE id_siswa = p_id_siswa AND id_semester = p_id_semester FOR UPDATE;
  IF v_catatan.status_rapor <> 'DRAFT' THEN
    RAISE EXCEPTION 'Rapor berstatus %, hanya DRAFT yang dapat diajukan', v_catatan.status_rapor USING ERRCODE = 'BT409';
  END IF;

  IF v_k.total > 0 AND EXISTS (SELECT 1 FROM rapor_intrakurikuler WHERE id_siswa = p_id_siswa AND id_semester = p_id_semester AND jenis_rapor = 'SAS') THEN
    SELECT count(*)::integer, string_agg(format('%s (%s/%s LM)', l.nama_mapel, l.lm_terisi, l.lm_rombel), ', ' ORDER BY l.nama_mapel)
    INTO v_lm_n, v_lm_mapel
    FROM fn_lm_kurang_rapor(p_id_siswa, p_id_semester) l;
    IF v_lm_n > 0 THEN
      RAISE EXCEPTION 'Lingkup materi belum lengkap (% mapel: %); lengkapi nilai SLM lalu hitung ulang', v_lm_n, v_lm_mapel USING ERRCODE = 'BT422';
    END IF;
  END IF;
  IF v_k.total = 0 OR v_k.lengkap < v_k.total THEN
    RAISE EXCEPTION 'Nilai rapor belum lengkap (% dari % mapel kosong)', v_k.total - v_k.lengkap, v_k.total USING ERRCODE = 'BT422';
  END IF;
  SELECT count(*)::integer, string_agg(b.nama_mapel, ', ' ORDER BY b.nama_mapel)
  INTO v_basi_n, v_basi_mapel
  FROM fn_rapor_basi(p_id_siswa, p_id_semester) b;
  IF v_basi_n > 0 THEN
    RAISE EXCEPTION 'Nilai rapor berubah sejak terakhir dihitung (% mapel: %); tekan Hitung ulang dulu', v_basi_n, v_basi_mapel USING ERRCODE = 'BT422';
  END IF;
  SELECT s.semester_ke = 2 INTO v_genap FROM semester s WHERE s.id = p_id_semester;
  IF v_genap AND v_catatan.keputusan IS NULL THEN
    RAISE EXCEPTION 'Keputusan (NAIK, TINGGAL, atau LULUS) wajib diisi untuk rapor semester genap' USING ERRCODE = 'BT422';
  END IF;
  -- BUG-083/084: keputusan harus sesuai semester dan tingkat (juga untuk data lama yang tersimpan sebelum aturan ini).
  PERFORM fn_cek_keputusan(v_catatan.id_rombel, p_id_semester, v_catatan.keputusan);

  UPDATE rapor_catatan SET status_rapor = 'DIAJUKAN', updated_at = now() WHERE id = v_catatan.id;
  RETURN v_k.total;
END $$;

-- ─── 3. Kembalikan: DIAJUKAN -> DRAFT ──────────────────────────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION sp_kembalikan_rapor(p_id_siswa uuid, p_id_semester uuid, p_catatan text) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path FROM CURRENT AS $$
DECLARE v_catatan rapor_catatan;
BEGIN
  IF NOT schema_yayasan.fn_actor_punya_role('SUPER_ADMIN', 'KEPALA_SEKOLAH') THEN
    RAISE EXCEPTION 'Hanya kepala sekolah yang dapat mengembalikan rapor' USING ERRCODE = 'BT403';
  END IF;
  IF fn_semester_lampau(p_id_semester) THEN
    RAISE EXCEPTION 'Semester ini sudah selesai dan terkunci baca saja; rapor tidak dapat dikembalikan' USING ERRCODE = 'BT423';
  END IF;
  IF COALESCE(btrim(p_catatan), '') = '' THEN
    RAISE EXCEPTION 'Catatan pengembalian wajib diisi' USING ERRCODE = 'BT422';
  END IF;
  SELECT * INTO v_catatan FROM rapor_catatan WHERE id_siswa = p_id_siswa AND id_semester = p_id_semester FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Catatan rapor belum dibuat' USING ERRCODE = 'BT404';
  END IF;
  IF v_catatan.status_rapor <> 'DIAJUKAN' THEN
    RAISE EXCEPTION 'Rapor berstatus %, hanya DIAJUKAN yang dapat dikembalikan', v_catatan.status_rapor USING ERRCODE = 'BT409';
  END IF;
  UPDATE rapor_catatan SET status_rapor = 'DRAFT', updated_at = now() WHERE id = v_catatan.id;
  INSERT INTO schema_yayasan.audit_log (id_user, aksi, modul, tabel_target, id_record_target, data_sesudah, ip_address)
  VALUES (schema_yayasan.fn_actor_id(), 'KEMBALIKAN_RAPOR', current_schema(), 'rapor_catatan', v_catatan.id,
          jsonb_build_object('catatan', btrim(p_catatan), 'id_siswa', p_id_siswa, 'id_semester', p_id_semester),
          NULLIF(current_setting('app.actor_ip', true), ''));
  RETURN TRUE;
END $$;

-- ─── 4. Setujui: DIAJUKAN -> DISETUJUI, rapor terkunci, objek PDF PENDING ──────────────────────────────────────────
CREATE OR REPLACE FUNCTION sp_setujui_rapor(p_id_siswa uuid, p_id_semester uuid, p_id_user uuid,
                                            p_id_storage uuid, p_bucket varchar, p_key varchar) RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER SET search_path FROM CURRENT AS $$
DECLARE
  v_catatan rapor_catatan; v_k record; v_genap boolean;
  v_basi_n integer; v_basi_mapel text;
  v_lm_n integer; v_lm_mapel text;
BEGIN
  IF NOT schema_yayasan.fn_actor_punya_role('SUPER_ADMIN', 'KEPALA_SEKOLAH') THEN
    RAISE EXCEPTION 'Hanya kepala sekolah yang dapat menyetujui rapor' USING ERRCODE = 'BT403';
  END IF;
  IF p_id_user IS DISTINCT FROM schema_yayasan.fn_actor_id() THEN
    RAISE EXCEPTION 'Penyetuju harus sama dengan pengguna yang sedang masuk' USING ERRCODE = 'BT403';
  END IF;
  IF fn_semester_lampau(p_id_semester) THEN
    RAISE EXCEPTION 'Semester ini sudah selesai dan terkunci baca saja; rapor tidak dapat disetujui' USING ERRCODE = 'BT423';
  END IF;

  SELECT * INTO v_catatan FROM rapor_catatan
  WHERE id_siswa = p_id_siswa AND id_semester = p_id_semester FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Catatan rapor belum dibuat' USING ERRCODE = 'BT404';
  END IF;
  IF v_catatan.status_rapor <> 'DIAJUKAN' THEN
    RAISE EXCEPTION 'Rapor berstatus %, hanya DIAJUKAN yang dapat disetujui', v_catatan.status_rapor USING ERRCODE = 'BT409';
  END IF;

  PERFORM 1 FROM rapor_intrakurikuler WHERE id_siswa = p_id_siswa AND id_semester = p_id_semester ORDER BY id FOR UPDATE;
  SELECT * INTO v_k FROM fn_kelengkapan_rapor(p_id_siswa, p_id_semester);
  IF v_k.total > 0 AND EXISTS (SELECT 1 FROM rapor_intrakurikuler WHERE id_siswa = p_id_siswa AND id_semester = p_id_semester AND jenis_rapor = 'SAS') THEN
    SELECT count(*)::integer, string_agg(format('%s (%s/%s LM)', l.nama_mapel, l.lm_terisi, l.lm_rombel), ', ' ORDER BY l.nama_mapel)
    INTO v_lm_n, v_lm_mapel
    FROM fn_lm_kurang_rapor(p_id_siswa, p_id_semester) l;
    IF v_lm_n > 0 THEN
      RAISE EXCEPTION 'Lingkup materi belum lengkap (% mapel: %); lengkapi nilai SLM lalu hitung ulang', v_lm_n, v_lm_mapel USING ERRCODE = 'BT422';
    END IF;
  END IF;
  IF v_k.total = 0 OR v_k.lengkap < v_k.total THEN
    RAISE EXCEPTION 'Nilai rapor belum lengkap (% dari % mapel kosong)', v_k.total - v_k.lengkap, v_k.total USING ERRCODE = 'BT422';
  END IF;
  SELECT count(*)::integer, string_agg(b.nama_mapel, ', ' ORDER BY b.nama_mapel)
  INTO v_basi_n, v_basi_mapel
  FROM fn_rapor_basi(p_id_siswa, p_id_semester) b;
  IF v_basi_n > 0 THEN
    RAISE EXCEPTION 'Nilai rapor berubah sejak terakhir dihitung (% mapel: %); tekan Hitung ulang dulu', v_basi_n, v_basi_mapel USING ERRCODE = 'BT422';
  END IF;
  SELECT s.semester_ke = 2 INTO v_genap FROM semester s WHERE s.id = p_id_semester;
  IF v_genap AND v_catatan.keputusan IS NULL THEN
    RAISE EXCEPTION 'Keputusan (NAIK, TINGGAL, atau LULUS) wajib diisi untuk rapor semester genap' USING ERRCODE = 'BT422';
  END IF;
  -- BUG-083/084: keputusan harus sesuai semester dan tingkat (juga untuk data lama yang tersimpan sebelum aturan ini).
  PERFORM fn_cek_keputusan(v_catatan.id_rombel, p_id_semester, v_catatan.keputusan);

  PERFORM fn_siapkan_pdf_ttd(p_id_storage, p_bucket, p_key, format('rapor-%s.pdf', p_id_siswa), 'RAPOR', v_catatan.id);

  UPDATE rapor_intrakurikuler SET is_locked = TRUE, locked_at = now(), locked_by = p_id_user, updated_at = now()
  WHERE id_siswa = p_id_siswa AND id_semester = p_id_semester;
  UPDATE rapor_p5 SET is_locked = TRUE, updated_at = now() WHERE id_siswa = p_id_siswa AND id_semester = p_id_semester;
  UPDATE rapor_kokurikuler SET is_locked = TRUE, updated_at = now() WHERE id_siswa = p_id_siswa AND id_semester = p_id_semester;
  UPDATE rapor_sikap_k13 SET is_locked = TRUE, updated_at = now() WHERE id_siswa = p_id_siswa AND id_semester = p_id_semester;
  -- K-14 Opsi 1 (BUG-053): rapor terkunci dan PDF terbit, siswa tetap AKTIF di rombel berjalan sampai Admin menaikkan semester (sp_naik_semester).
  UPDATE rapor_catatan SET status_rapor = 'DISETUJUI', is_locked = TRUE, updated_at = now() WHERE id = v_catatan.id;
  RETURN v_k.total;
END $$;

-- ─── 5. Lampirkan PDF: dipanggil backend setelah pdf-worker mengirim PDF. Idempoten ────────────────────────────────
CREATE OR REPLACE FUNCTION sp_lampirkan_pdf_ttd(p_id_storage uuid, p_sha256 varchar, p_size bigint) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path FROM CURRENT AS $$
DECLARE
  v_modul varchar; v_record uuid; v_status varchar;
BEGIN
  SELECT status_berkas, modul_asal, id_record_asal INTO v_status, v_modul, v_record
  FROM schema_yayasan.storage_objects
  WHERE id = p_id_storage AND is_immutable_signed_pdf FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Objek PDF tidak ditemukan' USING ERRCODE = 'BT404';
  END IF;
  IF v_status = 'ATTACHED' THEN
    RETURN FALSE;
  END IF;

  IF v_modul = 'RAPOR' THEN
    UPDATE rapor_intrakurikuler r SET id_storage_object_pdf = p_id_storage, updated_at = now()
    FROM rapor_catatan c
    WHERE c.id = v_record AND r.id_siswa = c.id_siswa AND r.id_semester = c.id_semester;
  ELSIF v_modul = 'SURAT' THEN
    UPDATE surat_digital SET id_storage_object_pdf = p_id_storage, sha256_hash = p_sha256, updated_at = now()
    WHERE id = v_record;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'Surat digital tidak ditemukan' USING ERRCODE = 'BT404';
    END IF;
  ELSE
    RAISE EXCEPTION 'Modul % tidak didukung', v_modul USING ERRCODE = 'BT422';
  END IF;

  UPDATE schema_yayasan.storage_objects
  SET sha256_hash = p_sha256, size_bytes = p_size, status_berkas = 'ATTACHED', updated_at = now()
  WHERE id = p_id_storage;
  RETURN TRUE;
END $$;

-- ─── 6. Buka persetujuan: DISETUJUI -> DRAFT (koreksi keputusan; disetujui Yosua 2026-11-23, menggantikan "tidak ada unlock") ────
-- Hanya ADMIN_JENJANG/SUPER_ADMIN, alasan wajib (audit_log BUKA_RAPOR). Yang dilakukan, satu transaksi:
--   0. Hanya rapor DISETUJUI paling akhir milik siswa yang boleh dibuka (BUG-115): bila siswa punya rapor DISETUJUI di semester
--      sesudahnya, ditolak (BT409). Membuka rapor yang lebih lama akan menghidupkan lagi alumni atau menghapus kelas barunya.
--   1. Pemindahan KEP-21 dibatalkan: penempatan tujuan dihapus dan penempatan asal AKTIF lagi; siswa LULUS jadi AKTIF lagi.
--      Tujuan = semester LANGSUNG sesudah semester rapor (tgl_mulai terdekat, urutan yang sama dengan sp_naikkan_siswa), bukan
--      penempatan AKTIF terbaru di semester mana pun. Penempatan AKTIF di luar tujuan langsung berarti siswa sudah jauh di depan: BT409.
--      Ditolak (BT409) bila siswa sudah punya absensi, nilai, atau rapor di rombel/semester tujuan: data itu tidak boleh hilang diam-diam.
--   2. Rapor dibuka: is_locked false, status DRAFT, id PDF dilepas dari rapor. Baris storage_objects PDF lama TIDAK diubah (immutable);
--      PDF baru dibuat saat rapor disetujui ulang (sp_setujui_rapor), dan trigger KEP-21 memindahkan siswa lagi.
-- Penjaga trg_guard_locked (30_lock_guard.sql) mengizinkan pembukaan hanya bila `is_locked` menjadi FALSE dengan tanda transaksi
-- `app.buka_persetujuan_rapor = 'on'`, tanpa ALTER TABLE (tidak mengunci tabel dan aman di dalam transaksi yang punya event trigger).
CREATE OR REPLACE FUNCTION sp_buka_persetujuan_rapor(p_id_siswa uuid, p_id_semester uuid, p_alasan text) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path FROM CURRENT AS $$
DECLARE
  v_catatan rapor_catatan; v_ps penempatan_siswa; v_tujuan penempatan_siswa; v_sem_tujuan uuid; v_tgl_mulai date;
  v_pindah text := 'TIDAK_ADA';
BEGIN
  IF NOT schema_yayasan.fn_actor_punya_role('SUPER_ADMIN', 'ADMIN_JENJANG') THEN
    RAISE EXCEPTION 'Hanya admin jenjang yang dapat membuka persetujuan rapor' USING ERRCODE = 'BT403';
  END IF;
  IF COALESCE(btrim(p_alasan), '') = '' THEN
    RAISE EXCEPTION 'Alasan membuka persetujuan wajib diisi' USING ERRCODE = 'BT422';
  END IF;
  IF fn_semester_lampau(p_id_semester) THEN
    RAISE EXCEPTION 'Semester ini sudah selesai dan terkunci baca saja; persetujuan rapor tidak dapat dibuka' USING ERRCODE = 'BT423';
  END IF;
  SELECT * INTO v_catatan FROM rapor_catatan WHERE id_siswa = p_id_siswa AND id_semester = p_id_semester FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Catatan rapor belum dibuat' USING ERRCODE = 'BT404';
  END IF;
  IF v_catatan.status_rapor <> 'DISETUJUI' THEN
    RAISE EXCEPTION 'Rapor berstatus %, hanya DISETUJUI yang dapat dibuka', v_catatan.status_rapor USING ERRCODE = 'BT409';
  END IF;

  -- 0. Hanya rapor DISETUJUI paling akhir milik siswa (BUG-115). Urutan semester memakai tgl_mulai.
  SELECT tgl_mulai INTO v_tgl_mulai FROM semester WHERE id = p_id_semester;
  IF EXISTS (SELECT 1 FROM rapor_catatan c JOIN semester s ON s.id = c.id_semester
             WHERE c.id_siswa = p_id_siswa AND c.status_rapor = 'DISETUJUI' AND s.tgl_mulai > v_tgl_mulai) THEN
    RAISE EXCEPTION 'Siswa punya rapor DISETUJUI di semester sesudahnya; buka persetujuan rapor semester terakhir lebih dulu' USING ERRCODE = 'BT409';
  END IF;

  -- 1. Batalkan pemindahan kenaikan (hanya bila siswa memang sudah dipindah dari rombel rapor ini).
  SELECT * INTO v_ps FROM penempatan_siswa WHERE id_siswa = p_id_siswa AND id_rombel = v_catatan.id_rombel FOR UPDATE;
  IF FOUND AND v_ps.status = 'SELESAI' THEN
    -- Tujuan langsung: semester dengan tgl_mulai terdekat sesudah semester rapor ini.
    SELECT s.id INTO v_sem_tujuan FROM semester s WHERE s.tgl_mulai > v_tgl_mulai ORDER BY s.tgl_mulai LIMIT 1;
    SELECT p.* INTO v_tujuan FROM penempatan_siswa p JOIN rombel r ON r.id = p.id_rombel
    WHERE p.id_siswa = p_id_siswa AND p.status = 'AKTIF' AND r.id_semester = v_sem_tujuan
    ORDER BY p.created_at DESC LIMIT 1 FOR UPDATE OF p;
    -- Tanpa indeks unik "satu AKTIF per siswa", penjaganya di sini: penempatan AKTIF selain tujuan langsung tidak boleh dibiarkan
    -- (penempatan asal dijadikan AKTIF lagi di bawah, siswa bisa berada di dua rombel sekaligus).
    IF EXISTS (SELECT 1 FROM penempatan_siswa p WHERE p.id_siswa = p_id_siswa AND p.status = 'AKTIF' AND p.id IS DISTINCT FROM v_tujuan.id) THEN
      RAISE EXCEPTION 'Siswa aktif di rombel selain tujuan langsung; persetujuan tidak dapat dibuka' USING ERRCODE = 'BT409';
    END IF;
    IF v_tujuan.id IS NOT NULL THEN
      IF EXISTS (SELECT 1 FROM absensi_harian WHERE id_siswa = p_id_siswa AND id_rombel = v_tujuan.id_rombel)
         OR EXISTS (SELECT 1 FROM absensi_mapel WHERE id_siswa = p_id_siswa AND id_rombel = v_tujuan.id_rombel)
         OR EXISTS (SELECT 1 FROM penilaian_formatif WHERE id_siswa = p_id_siswa AND id_semester = v_sem_tujuan)
         OR EXISTS (SELECT 1 FROM penilaian_sumatif WHERE id_siswa = p_id_siswa AND id_semester = v_sem_tujuan)
         OR EXISTS (SELECT 1 FROM rapor_intrakurikuler WHERE id_siswa = p_id_siswa AND id_semester = v_sem_tujuan)
         OR EXISTS (SELECT 1 FROM rapor_catatan WHERE id_siswa = p_id_siswa AND id_semester = v_sem_tujuan) THEN
        RAISE EXCEPTION 'Siswa sudah punya absensi, nilai, atau rapor di rombel tujuan; persetujuan tidak dapat dibuka' USING ERRCODE = 'BT409';
      END IF;
      DELETE FROM penempatan_siswa WHERE id = v_tujuan.id;
      v_pindah := 'DIBATALKAN';
    ELSIF EXISTS (SELECT 1 FROM siswa WHERE id = p_id_siswa AND status_siswa = 'LULUS') THEN
      UPDATE siswa SET status_siswa = 'AKTIF', updated_at = now() WHERE id = p_id_siswa;
      v_pindah := 'LULUS_DIBATALKAN';
    END IF;
    UPDATE penempatan_siswa SET status = 'AKTIF', updated_at = now() WHERE id = v_ps.id;
  END IF;

  -- 2. Buka kunci dengan tanda transaksi yang hanya berlaku selama 5 UPDATE ini.
  PERFORM set_config('app.buka_persetujuan_rapor', 'on', true);
  UPDATE rapor_intrakurikuler SET is_locked = FALSE, locked_at = NULL, locked_by = NULL, id_storage_object_pdf = NULL, updated_at = now()
  WHERE id_siswa = p_id_siswa AND id_semester = p_id_semester;
  UPDATE rapor_p5 SET is_locked = FALSE, updated_at = now() WHERE id_siswa = p_id_siswa AND id_semester = p_id_semester;
  UPDATE rapor_kokurikuler SET is_locked = FALSE, updated_at = now() WHERE id_siswa = p_id_siswa AND id_semester = p_id_semester;
  UPDATE rapor_sikap_k13 SET is_locked = FALSE, updated_at = now() WHERE id_siswa = p_id_siswa AND id_semester = p_id_semester;
  UPDATE rapor_catatan SET status_rapor = 'DRAFT', is_locked = FALSE, updated_at = now() WHERE id = v_catatan.id;
  PERFORM set_config('app.buka_persetujuan_rapor', '', true);

  INSERT INTO schema_yayasan.audit_log (id_user, aksi, modul, tabel_target, id_record_target, data_sesudah, ip_address)
  VALUES (schema_yayasan.fn_actor_id(), 'BUKA_RAPOR', current_schema(), 'rapor_catatan', v_catatan.id,
          jsonb_build_object('alasan', btrim(p_alasan), 'id_siswa', p_id_siswa, 'id_semester', p_id_semester,
                             'keputusan_sebelumnya', v_catatan.keputusan, 'pemindahan', v_pindah),
          NULLIF(current_setting('app.actor_ip', true), ''));
  RETURN jsonb_build_object('pemindahan', v_pindah);
END $$;

REVOKE ALL ON FUNCTION fn_siapkan_pdf_ttd(uuid, varchar, varchar, varchar, varchar, uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION sp_buka_persetujuan_rapor(uuid, uuid, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION sp_ajukan_rapor(uuid, uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION sp_kembalikan_rapor(uuid, uuid, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION sp_setujui_rapor(uuid, uuid, uuid, uuid, varchar, varchar) FROM PUBLIC;
REVOKE ALL ON FUNCTION sp_lampirkan_pdf_ttd(uuid, varchar, bigint) FROM PUBLIC;

-- ═══ Batas kehadiran rapor (ACC-2, BUG-087) ═════════════════════════════════════════════════════════════════════════
-- Jumlah sakit + izin + alpha satu siswa tidak boleh melebihi jumlah hari semester (Senin sampai Sabtu, sesuai slot_jam.hari 1-6).
-- Batas atas longgar (hari libur tidak dikurangi): tujuannya menolak angka mustahil, bukan menghitung hari efektif.
CREATE OR REPLACE FUNCTION fn_hari_semester(p_id_semester uuid) RETURNS int
LANGUAGE sql STABLE SET search_path FROM CURRENT AS $$
  SELECT count(*)::int
  FROM semester s, generate_series(s.tgl_mulai::timestamp, s.tgl_selesai::timestamp, interval '1 day') d
  WHERE s.id = p_id_semester AND extract(isodow FROM d) <= 6
$$;

CREATE OR REPLACE FUNCTION trg_rapor_catatan_absen() RETURNS trigger
LANGUAGE plpgsql SET search_path FROM CURRENT AS $$
DECLARE v_hari int; v_total int := NEW.sakit + NEW.izin + NEW.alpha;
BEGIN
  IF TG_OP = 'UPDATE' AND NEW.sakit = OLD.sakit AND NEW.izin = OLD.izin AND NEW.alpha = OLD.alpha THEN RETURN NEW; END IF;
  v_hari := fn_hari_semester(NEW.id_semester);
  IF v_total > v_hari THEN
    RAISE EXCEPTION 'Jumlah sakit, izin, dan alpha (% hari) melebihi jumlah hari semester (% hari)', v_total, v_hari USING ERRCODE = 'BT422';
  END IF;
  RETURN NEW;
END $$;

CREATE OR REPLACE TRIGGER trg_rapor_catatan_absen
BEFORE INSERT OR UPDATE OF sakit, izin, alpha ON rapor_catatan
FOR EACH ROW EXECUTE FUNCTION trg_rapor_catatan_absen();
