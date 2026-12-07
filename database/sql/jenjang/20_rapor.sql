-- database/sql/jenjang/20_rapor.sql (F4-09, Vasha; sprint MVP Putaran 3). Rancangan: spesifikasi-msbd/04-SQL-RAPOR-KURIKULUM.md §2
-- (SQL-20), disalin apa adanya kecuali butir "Penyimpangan" di bawah. Dijalankan `pnpm db:deploy` untuk tiap schema jenjang. IDEMPOTEN.
--
-- Mesin hitung nilai rapor intrakurikuler. Pintu masuk aplikasi: sp_hitung_rapor_rombel(id_pengampu, jenis_rapor) dari
-- POST /rapor/intrakurikuler/hitung. Layar dan PDF membaca v_rapor_intrakurikuler (KEP-12).
-- SECURITY DEFINER (INSTRUKSI_PUTARAN §4.1): fn_hitung_rapor_*, sp_hitung_rapor_mapel, sp_hitung_rapor_rombel menulis rapor_intrakurikuler
-- dan rapor_detail_*, yang tidak bisa ditulis siakad_app (95_grants.sql tahap 1b). Fungsi tidak memeriksa kepemilikan: service
-- memeriksa pengampu/wali kelas sebelum memanggil (CLAUDE.md §3.2). Helper lain SECURITY INVOKER.
-- EXECUTE untuk siakad_app di 95_grants.sql (blok "Putaran 3"). Uji: database/tests/20_rapor.sql.
--
-- Penyimpangan dari spesifikasi:
--   1. Predikat dihitung dari nilai akhir yang sudah dibulatkan 2 desimal (nilai yang disimpan). Seed interval_predikat memakai
--      batas 89.99/90.00, jadi nilai mentah 89.996 tidak masuk rentang mana pun dan predikatnya NULL.
--   2. sp_hitung_rapor_mapel menolak BT422 bila kurikulum rombel belum diatur (spesifikasi diam-diam mengembalikan NULL).
-- SEMENTARA: KEP-19 (rumus STS = rumus SAS dengan nilai STS; NA K13 = rata-rata P dan K). Konfirmasi ke sekolah.

-- 2a. Konfigurasi paling spesifik
CREATE OR REPLACE FUNCTION fn_konfigurasi_bobot(p_pm pengampu_mapel, p_kelas kelas) RETURNS konfigurasi_bobot_nilai
LANGUAGE plpgsql STABLE SET search_path FROM CURRENT AS $$
DECLARE v konfigurasi_bobot_nilai;
BEGIN
  SELECT b.* INTO v FROM konfigurasi_bobot_nilai b
  WHERE (b.id_mata_pelajaran = p_pm.id_mata_pelajaran OR b.id_mata_pelajaran IS NULL)
    AND (b.tingkat = p_kelas.tingkat OR b.tingkat IS NULL)
    AND (b.fase = p_kelas.fase OR b.fase IS NULL)
    AND (b.program_keahlian = p_kelas.program_keahlian OR b.program_keahlian IS NULL)
    AND (b.id_semester = p_pm.id_semester OR b.id_semester IS NULL)
  ORDER BY (b.id_mata_pelajaran IS NOT NULL) DESC, (b.tingkat IS NOT NULL) DESC, (b.fase IS NOT NULL) DESC,
           (b.program_keahlian IS NOT NULL) DESC, (b.id_semester IS NOT NULL) DESC
  LIMIT 1;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Bobot nilai belum dikonfigurasi untuk mapel ini' USING ERRCODE = 'BT422';
  END IF;
  RETURN v;
END $$;

-- 2b. Predikat dari rentang (D19). Paling spesifik menang.
CREATE OR REPLACE FUNCTION fn_predikat(p_nilai numeric, p_id_semester uuid, p_tingkat varchar, p_id_mapel uuid)
RETURNS varchar LANGUAGE sql STABLE SET search_path FROM CURRENT AS $$
  SELECT ip.predikat FROM interval_predikat ip
  WHERE ip.id_semester = p_id_semester
    AND (ip.tingkat = p_tingkat OR ip.tingkat IS NULL)
    AND (ip.id_mata_pelajaran = p_id_mapel OR ip.id_mata_pelajaran IS NULL)
    AND ip.rentang @> p_nilai
  ORDER BY (ip.id_mata_pelajaran IS NOT NULL) DESC, (ip.tingkat IS NOT NULL) DESC
  LIMIT 1
$$;

-- 2c. Rakit satu kalimat deskripsi: "{sapaan }{frasa} {teks}."
CREATE OR REPLACE FUNCTION fn_kalimat(p_sapaan text, p_frasa text, p_teks text) RETURNS text
LANGUAGE sql IMMUTABLE AS $$
  SELECT CASE WHEN p_sapaan = '' THEN upper(left(k, 1)) || substr(k, 2) ELSE k END
  FROM (SELECT p_sapaan || btrim(p_frasa) || ' ' || rtrim(btrim(p_teks), '.') || '.' AS k) s
$$;

CREATE OR REPLACE FUNCTION fn_sapaan(p_tpl template_deskripsi, p_siswa siswa) RETURNS text
LANGUAGE sql IMMUTABLE AS $$
  SELECT CASE WHEN p_tpl.pakai_sapaan
    THEN p_tpl.sapaan || ' ' || COALESCE(NULLIF(btrim(p_siswa.nama_panggilan), ''), split_part(p_siswa.nama_lengkap, ' ', 1)) || ' '
    ELSE '' END
$$;

CREATE OR REPLACE FUNCTION fn_template_deskripsi(p_jenis varchar, p_id_mapel uuid) RETURNS template_deskripsi
LANGUAGE plpgsql STABLE SET search_path FROM CURRENT AS $$
DECLARE v template_deskripsi;
BEGIN
  SELECT * INTO v FROM template_deskripsi
  WHERE jenis = p_jenis AND (id_mata_pelajaran = p_id_mapel OR id_mata_pelajaran IS NULL)
  ORDER BY (id_mata_pelajaran IS NOT NULL) DESC LIMIT 1;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Template deskripsi % belum diatur', p_jenis USING ERRCODE = 'BT422';
  END IF;
  RETURN v;
END $$;

-- 2d. Rata-rata per TP dari sumber yang dikonfigurasi. Juga dipakai layar "rincian capaian".
CREATE OR REPLACE FUNCTION fn_rata_per_tp(p_id_siswa uuid, p_id_pengampu uuid, p_id_semester uuid, p_sumber varchar)
RETURNS TABLE (id_tp uuid, deskripsi_tp text, urutan int, rata numeric)
LANGUAGE sql STABLE SET search_path FROM CURRENT AS $$
  SELECT tp.id, tp.deskripsi_tp, tp.urutan, AVG(x.nilai)
  FROM (
    SELECT s.id_tujuan_pembelajaran AS id_tp, s.nilai FROM penilaian_sumatif s
    WHERE p_sumber = 'SUMATIF_TP' AND s.id_siswa = p_id_siswa AND s.id_pengampu = p_id_pengampu
      AND s.id_semester = p_id_semester AND s.jenis_sumatif = 'SLM' AND s.id_tujuan_pembelajaran IS NOT NULL
    UNION ALL
    SELECT f.id_tujuan_pembelajaran, f.nilai FROM penilaian_formatif f
    WHERE p_sumber = 'FORMATIF_TP' AND f.id_siswa = p_id_siswa AND f.id_pengampu = p_id_pengampu
      AND f.id_semester = p_id_semester
  ) x
  JOIN tujuan_pembelajaran tp ON tp.id = x.id_tp
  GROUP BY tp.id, tp.deskripsi_tp, tp.urutan
$$;

-- 2e. Kurikulum Merdeka: rumus sheet M1 Excel SD/SMP
CREATE OR REPLACE FUNCTION fn_hitung_rapor_merdeka(p_pm pengampu_mapel, p_kelas kelas, p_siswa siswa, p_jenis_rapor varchar)
RETURNS rapor_intrakurikuler
LANGUAGE plpgsql SECURITY DEFINER SET search_path FROM CURRENT AS $$
DECLARE
  v_cfg konfigurasi_bobot_nilai;
  v_tpl template_deskripsi;
  v_jumlah_lm numeric; v_n_lm int; v_lm_rombel int; v_rata_lm numeric; v_akhir_sem numeric; v_akhir numeric;
  v_tinggi_id uuid; v_tinggi_txt text; v_tinggi_n numeric;
  v_rendah_id uuid; v_rendah_txt text; v_rendah_n numeric;
  v_sapaan text; v_kalimat text;
  v_rapor rapor_intrakurikuler;
BEGIN
  v_cfg := fn_konfigurasi_bobot(p_pm, p_kelas);

  -- Nilai LM = rata-rata semua sumatif SLM di LM itu (per TP atau per LM), tes dan non-tes.
  SELECT SUM(lm.nilai_lm), COUNT(*), AVG(lm.nilai_lm) INTO v_jumlah_lm, v_n_lm, v_rata_lm
  FROM (
    SELECT AVG(s.nilai) AS nilai_lm
    FROM penilaian_sumatif s
    WHERE s.id_siswa = p_siswa.id AND s.id_pengampu = p_pm.id AND s.id_semester = p_pm.id_semester
      AND s.jenis_sumatif = 'SLM' AND s.id_lingkup_materi IS NOT NULL
    GROUP BY s.id_lingkup_materi
  ) lm;

  -- BUG-056: jumlah LM yang sudah dinilai untuk siswa aktif mana pun pada pengampu & semester ini (aman multi-semester).
  -- Bila siswa belum punya nilai pada salah satu LM yang sudah dinilai di rombelnya, nilai akhir dikosongkan agar tidak
  -- melambung/jatuh atau lolos diajukan/disetujui.
  SELECT COUNT(DISTINCT s.id_lingkup_materi) INTO v_lm_rombel
  FROM penilaian_sumatif s
  JOIN siswa sw ON sw.id = s.id_siswa AND sw.deleted_at IS NULL
  WHERE s.id_pengampu = p_pm.id AND s.id_semester = p_pm.id_semester
    AND s.jenis_sumatif = 'SLM' AND s.id_lingkup_materi IS NOT NULL;

  -- SAS untuk rapor akhir, STS untuk rapor tengah semester.
  -- SEMENTARA: KEP-19, rumus STS = rumus SAS dengan nilai STS. Konfirmasi ke sekolah.
  SELECT AVG(s.nilai) INTO v_akhir_sem
  FROM penilaian_sumatif s
  WHERE s.id_siswa = p_siswa.id AND s.id_pengampu = p_pm.id AND s.id_semester = p_pm.id_semester
    AND s.jenis_sumatif = CASE p_jenis_rapor WHEN 'STS' THEN 'STS' ELSE 'SAS' END;

  v_akhir := CASE
    WHEN v_akhir_sem IS NULL OR COALESCE(v_n_lm, 0) = 0 OR v_n_lm < v_lm_rombel THEN NULL   -- rapor belum bisa disetujui (BUG-056)
    WHEN v_cfg.metode_nilai_akhir = 'RATA_LM_SAS' THEN (v_jumlah_lm + v_akhir_sem) / (v_n_lm + 1)
    ELSE (v_rata_lm * v_cfg.bobot_sumatif_lm + v_akhir_sem * v_cfg.bobot_sumatif_akhir)
         / (v_cfg.bobot_sumatif_lm + v_cfg.bobot_sumatif_akhir)
  END;

  -- TP tertinggi dan terendah. Seri: TP dengan urutan terkecil (sama dengan HLOOKUP Excel).
  WITH tp AS MATERIALIZED (
    SELECT t.id_tp, t.deskripsi_tp, t.rata, t.urutan
    FROM fn_rata_per_tp(p_siswa.id, p_pm.id, p_pm.id_semester, v_cfg.sumber_deskripsi) t
  )
  SELECT
    (SELECT id_tp FROM tp ORDER BY rata DESC, urutan ASC LIMIT 1),
    (SELECT deskripsi_tp FROM tp ORDER BY rata DESC, urutan ASC LIMIT 1),
    (SELECT rata FROM tp ORDER BY rata DESC, urutan ASC LIMIT 1),
    (SELECT id_tp FROM tp ORDER BY rata ASC, urutan ASC LIMIT 1),
    (SELECT deskripsi_tp FROM tp ORDER BY rata ASC, urutan ASC LIMIT 1),
    (SELECT rata FROM tp ORDER BY rata ASC, urutan ASC LIMIT 1)
  INTO v_tinggi_id, v_tinggi_txt, v_tinggi_n, v_rendah_id, v_rendah_txt, v_rendah_n;

  v_tpl := fn_template_deskripsi('INTRA', p_pm.id_mata_pelajaran);
  v_sapaan := fn_sapaan(v_tpl, p_siswa);
  v_kalimat := CASE
    WHEN v_tinggi_id IS NULL THEN NULL
    WHEN v_tinggi_id = v_rendah_id OR v_tinggi_n = v_rendah_n THEN fn_kalimat(v_sapaan, v_tpl.frasa_tertinggi, v_tinggi_txt)
    ELSE fn_kalimat(v_sapaan, v_tpl.frasa_tertinggi, v_tinggi_txt) || E'\n' || fn_kalimat(v_sapaan, v_tpl.frasa_terendah, v_rendah_txt)
  END;

  INSERT INTO rapor_intrakurikuler (id_siswa, id_mata_pelajaran, id_semester, id_rombel, id_pengampu,
    jenis_kurikulum, jenis_rapor, nilai_akhir_angka, predikat, deskripsi_capaian_otomatis)
  VALUES (p_siswa.id, p_pm.id_mata_pelajaran, p_pm.id_semester, p_pm.id_rombel, p_pm.id,
    'MERDEKA', p_jenis_rapor, ROUND(v_akhir, 2),
    fn_predikat(ROUND(v_akhir, 2), p_pm.id_semester, p_kelas.tingkat, p_pm.id_mata_pelajaran), v_kalimat)
  ON CONFLICT (id_siswa, id_mata_pelajaran, id_semester, jenis_rapor) DO UPDATE SET
    id_rombel = EXCLUDED.id_rombel,
    id_pengampu = EXCLUDED.id_pengampu,
    nilai_akhir_angka = EXCLUDED.nilai_akhir_angka,
    predikat = EXCLUDED.predikat,
    deskripsi_capaian_otomatis = EXCLUDED.deskripsi_capaian_otomatis,
    updated_at = now()
  WHERE NOT rapor_intrakurikuler.is_locked AND rapor_intrakurikuler.jenis_kurikulum = 'MERDEKA'
  RETURNING * INTO v_rapor;

  IF v_rapor.id IS NULL THEN
    RAISE EXCEPTION 'Rapor sudah terkunci atau tercatat dengan kurikulum lain' USING ERRCODE = 'BT423';
  END IF;

  INSERT INTO rapor_detail_merdeka (id_rapor, jenis_kurikulum, rata_lm, nilai_sas, jumlah_lm,
    id_tp_tertinggi, id_tp_terendah, metode_nilai_akhir)
  VALUES (v_rapor.id, 'MERDEKA', ROUND(v_rata_lm, 2), ROUND(v_akhir_sem, 2), v_n_lm,
    v_tinggi_id, v_rendah_id, v_cfg.metode_nilai_akhir)
  ON CONFLICT (id_rapor) DO UPDATE SET
    rata_lm = EXCLUDED.rata_lm, nilai_sas = EXCLUDED.nilai_sas, jumlah_lm = EXCLUDED.jumlah_lm,
    id_tp_tertinggi = EXCLUDED.id_tp_tertinggi, id_tp_terendah = EXCLUDED.id_tp_terendah,
    metode_nilai_akhir = EXCLUDED.metode_nilai_akhir, updated_at = now();

  RETURN v_rapor;
END $$;

-- 2f. K13: rata-rata berbobot per jenis nilai (pola e_jenisnilai RDM), NA = rata-rata P dan K
CREATE OR REPLACE FUNCTION fn_hitung_rapor_k13(p_pm pengampu_mapel, p_kelas kelas, p_siswa siswa, p_jenis_rapor varchar)
RETURNS rapor_intrakurikuler
LANGUAGE plpgsql SECURITY DEFINER SET search_path FROM CURRENT AS $$
DECLARE
  v_cfg konfigurasi_bobot_nilai;
  v_p numeric; v_k numeric; v_akhir numeric;
  v_pred_p varchar; v_pred_k varchar;
  v_ket_p text; v_ket_k text;
  v_rapor rapor_intrakurikuler;
BEGIN
  v_cfg := fn_konfigurasi_bobot(p_pm, p_kelas);

  WITH per_jenis AS (
    SELECT n.aspek, n.jenis, AVG(n.nilai) AS rata,
           COALESCE((v_cfg.bobot_tambahan ->> n.jenis)::numeric, 1) AS bobot
    FROM penilaian_k13 n
    WHERE n.id_siswa = p_siswa.id AND n.id_pengampu = p_pm.id AND n.id_semester = p_pm.id_semester
      AND (p_jenis_rapor = 'SAS' OR n.jenis <> 'PAS')   -- rapor tengah semester tanpa PAS
    GROUP BY n.aspek, n.jenis
  )
  SELECT SUM(rata * bobot) FILTER (WHERE aspek = 'PENGETAHUAN') / NULLIF(SUM(bobot) FILTER (WHERE aspek = 'PENGETAHUAN'), 0),
         SUM(rata * bobot) FILTER (WHERE aspek = 'KETERAMPILAN') / NULLIF(SUM(bobot) FILTER (WHERE aspek = 'KETERAMPILAN'), 0)
  INTO v_p, v_k
  FROM per_jenis;

  -- SEMENTARA: KEP-19, NA K13 = rata-rata P dan K (Excel SMK NILAI1!AK).
  v_akhir := CASE WHEN v_p IS NULL OR v_k IS NULL THEN NULL ELSE (v_p + v_k) / 2 END;
  v_pred_p := fn_predikat(ROUND(v_p, 2), p_pm.id_semester, p_kelas.tingkat, p_pm.id_mata_pelajaran);
  v_pred_k := fn_predikat(ROUND(v_k, 2), p_pm.id_semester, p_kelas.tingkat, p_pm.id_mata_pelajaran);

  IF v_p IS NOT NULL THEN
    SELECT ip.keterangan INTO v_ket_p FROM interval_predikat ip
    WHERE ip.id_semester = p_pm.id_semester
      AND (ip.tingkat = p_kelas.tingkat OR ip.tingkat IS NULL)
      AND (ip.id_mata_pelajaran = p_pm.id_mata_pelajaran OR ip.id_mata_pelajaran IS NULL)
      AND ip.rentang @> ROUND(v_p, 2)
    ORDER BY (ip.id_mata_pelajaran IS NOT NULL) DESC, (ip.tingkat IS NOT NULL) DESC
    LIMIT 1;
  END IF;
  IF v_k IS NOT NULL THEN
    SELECT ip.keterangan INTO v_ket_k FROM interval_predikat ip
    WHERE ip.id_semester = p_pm.id_semester
      AND (ip.tingkat = p_kelas.tingkat OR ip.tingkat IS NULL)
      AND (ip.id_mata_pelajaran = p_pm.id_mata_pelajaran OR ip.id_mata_pelajaran IS NULL)
      AND ip.rentang @> ROUND(v_k, 2)
    ORDER BY (ip.id_mata_pelajaran IS NOT NULL) DESC, (ip.tingkat IS NOT NULL) DESC
    LIMIT 1;
  END IF;

  INSERT INTO rapor_intrakurikuler (id_siswa, id_mata_pelajaran, id_semester, id_rombel, id_pengampu,
    jenis_kurikulum, jenis_rapor, nilai_akhir_angka, predikat)
  VALUES (p_siswa.id, p_pm.id_mata_pelajaran, p_pm.id_semester, p_pm.id_rombel, p_pm.id,
    'K13', p_jenis_rapor, ROUND(v_akhir, 2),
    fn_predikat(ROUND(v_akhir, 2), p_pm.id_semester, p_kelas.tingkat, p_pm.id_mata_pelajaran))
  ON CONFLICT (id_siswa, id_mata_pelajaran, id_semester, jenis_rapor) DO UPDATE SET
    id_rombel = EXCLUDED.id_rombel, id_pengampu = EXCLUDED.id_pengampu,
    nilai_akhir_angka = EXCLUDED.nilai_akhir_angka, predikat = EXCLUDED.predikat, updated_at = now()
  WHERE NOT rapor_intrakurikuler.is_locked AND rapor_intrakurikuler.jenis_kurikulum = 'K13'
  RETURNING * INTO v_rapor;

  IF v_rapor.id IS NULL THEN
    RAISE EXCEPTION 'Rapor sudah terkunci atau tercatat dengan kurikulum lain' USING ERRCODE = 'BT423';
  END IF;

  -- Deskripsi otomatis K13 mengikuti keterangan predikat; deskripsi custom P dan K terpisah tetap dipertahankan saat hitung ulang.
  INSERT INTO rapor_detail_k13 (id_rapor, jenis_kurikulum, kkm, nilai_pengetahuan, predikat_pengetahuan,
    deskripsi_pengetahuan, nilai_keterampilan, predikat_keterampilan, deskripsi_keterampilan)
  VALUES (
    v_rapor.id, 'K13', v_cfg.kkm, ROUND(v_p, 2), v_pred_p,
    CASE WHEN v_p IS NULL THEN NULL ELSE format('Memiliki penguasaan pengetahuan yang %s.', lower(COALESCE(v_ket_p, '-'))) END,
    ROUND(v_k, 2), v_pred_k,
    CASE WHEN v_k IS NULL THEN NULL ELSE format('Memiliki penguasaan keterampilan yang %s.', lower(COALESCE(v_ket_k, '-'))) END
  )
  ON CONFLICT (id_rapor) DO UPDATE SET
    kkm = EXCLUDED.kkm, nilai_pengetahuan = EXCLUDED.nilai_pengetahuan, predikat_pengetahuan = EXCLUDED.predikat_pengetahuan,
    deskripsi_pengetahuan = EXCLUDED.deskripsi_pengetahuan, nilai_keterampilan = EXCLUDED.nilai_keterampilan,
    predikat_keterampilan = EXCLUDED.predikat_keterampilan, deskripsi_keterampilan = EXCLUDED.deskripsi_keterampilan,
    updated_at = now();

  RETURN v_rapor;
END $$;

-- 2g. Pintu masuk tunggal: memilih mesin sesuai kurikulum rombel
CREATE OR REPLACE FUNCTION sp_hitung_rapor_mapel(p_id_siswa uuid, p_id_pengampu uuid, p_jenis_rapor varchar DEFAULT 'SAS')
RETURNS rapor_intrakurikuler
LANGUAGE plpgsql SECURITY DEFINER SET search_path FROM CURRENT AS $$
DECLARE
  v_pm pengampu_mapel; v_rombel rombel; v_kelas kelas; v_siswa siswa; v_mapel mata_pelajaran;
  v_jenis varchar;
BEGIN
  IF p_jenis_rapor IS NULL OR p_jenis_rapor NOT IN ('STS', 'SAS') THEN
    RAISE EXCEPTION 'Jenis rapor tidak dikenal' USING ERRCODE = 'BT422';
  END IF;
  SELECT * INTO v_pm FROM pengampu_mapel WHERE id = p_id_pengampu;
  IF NOT FOUND THEN RAISE EXCEPTION 'Pengampu tidak ditemukan' USING ERRCODE = 'BT404'; END IF;
  SELECT * INTO v_rombel FROM rombel WHERE id = v_pm.id_rombel;
  SELECT * INTO v_kelas FROM kelas WHERE id = v_rombel.id_kelas;
  SELECT * INTO v_mapel FROM mata_pelajaran WHERE id = v_pm.id_mata_pelajaran;
  SELECT * INTO v_siswa FROM siswa WHERE id = p_id_siswa;
  IF NOT FOUND THEN RAISE EXCEPTION 'Siswa tidak ditemukan' USING ERRCODE = 'BT404'; END IF;

  IF v_mapel.untuk_agama IS NOT NULL AND v_mapel.untuk_agama IS DISTINCT FROM v_siswa.agama THEN
    RAISE EXCEPTION 'Mapel % hanya untuk siswa beragama %', v_mapel.nama_mapel, v_mapel.untuk_agama USING ERRCODE = 'BT422';
  END IF;

  -- BUG-117 (K-13): hitung rapor mengikuti penutupan periode input STS/SAS yang sama (admin wajib alasan koreksi).
  PERFORM fn_cek_periode_input(v_pm.id_semester, v_pm.id_rombel, p_jenis_rapor, 'rapor_intrakurikuler', v_pm.id);

  -- BUG-055: rapor SAS yang sudah diajukan atau disetujui tidak boleh dihitung ulang sebelum dikembalikan ke DRAFT.
  IF p_jenis_rapor = 'SAS' AND EXISTS (
    SELECT 1 FROM rapor_catatan
    WHERE id_siswa = p_id_siswa AND id_semester = v_pm.id_semester AND status_rapor <> 'DRAFT'
  ) THEN
    RAISE EXCEPTION 'Rapor siswa sedang diajukan atau sudah disetujui; kembalikan ke DRAFT sebelum menghitung ulang' USING ERRCODE = 'BT423';
  END IF;

  SELECT k.jenis_penilaian INTO v_jenis FROM schema_yayasan.kurikulum k WHERE k.id = v_rombel.id_kurikulum;
  IF v_jenis IS NULL OR v_jenis NOT IN ('MERDEKA', 'K13') THEN
    RAISE EXCEPTION 'Kurikulum rombel % belum diatur', v_rombel.nama_rombel USING ERRCODE = 'BT422';
  END IF;
  RETURN CASE v_jenis
    WHEN 'MERDEKA' THEN fn_hitung_rapor_merdeka(v_pm, v_kelas, v_siswa, p_jenis_rapor)
    WHEN 'K13'     THEN fn_hitung_rapor_k13(v_pm, v_kelas, v_siswa, p_jenis_rapor)
  END;
END $$;

-- 2h. Satu rombel. Advisory lock mencegah dua guru/tab menghitung pengampu yang sama bersamaan.
CREATE OR REPLACE FUNCTION sp_hitung_rapor_rombel(p_id_pengampu uuid, p_jenis_rapor varchar DEFAULT 'SAS') RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path FROM CURRENT AS $$
DECLARE
  v_pm pengampu_mapel; v_rombel rombel; v_kelas kelas; v_mapel mata_pelajaran;
  v_jenis varchar;
  v_rec record; v_r rapor_intrakurikuler;
  v_dihitung int := 0; v_belum int := 0; v_terkunci int := 0; v_dilewati int := 0;
BEGIN
  IF NOT pg_try_advisory_xact_lock(hashtextextended('rapor:' || current_schema() || ':' || p_id_pengampu::text, 0)) THEN
    RAISE EXCEPTION 'Rapor mapel ini sedang dihitung pengguna lain' USING ERRCODE = 'BT409';
  END IF;
  SELECT * INTO v_pm FROM pengampu_mapel WHERE id = p_id_pengampu;
  IF NOT FOUND THEN RAISE EXCEPTION 'Pengampu tidak ditemukan' USING ERRCODE = 'BT404'; END IF;
  IF p_jenis_rapor IS NULL OR p_jenis_rapor NOT IN ('STS', 'SAS') THEN
    RAISE EXCEPTION 'Jenis rapor tidak dikenal' USING ERRCODE = 'BT422';
  END IF;
  -- BUG-117 (K-13): periksa penutupan periode sekali di awal sebelum memproses rombel.
  PERFORM fn_cek_periode_input(v_pm.id_semester, v_pm.id_rombel, p_jenis_rapor, 'rapor_intrakurikuler', v_pm.id);

  -- Hoist metadata rombel/kelas/mapel/kurikulum sekali sebelum loop agar tidak diulang per siswa.
  SELECT * INTO v_rombel FROM rombel WHERE id = v_pm.id_rombel;
  SELECT * INTO v_kelas FROM kelas WHERE id = v_rombel.id_kelas;
  SELECT * INTO v_mapel FROM mata_pelajaran WHERE id = v_pm.id_mata_pelajaran;
  SELECT k.jenis_penilaian INTO v_jenis FROM schema_yayasan.kurikulum k WHERE k.id = v_rombel.id_kurikulum;

  FOR v_rec IN
    SELECT s AS sw,
           (EXISTS (
             SELECT 1 FROM rapor_intrakurikuler ri
             WHERE ri.id_siswa = ps.id_siswa AND ri.id_mata_pelajaran = v_pm.id_mata_pelajaran
               AND ri.id_semester = v_pm.id_semester AND ri.jenis_rapor = p_jenis_rapor AND ri.is_locked
           ) OR (p_jenis_rapor = 'SAS' AND EXISTS (
             SELECT 1 FROM rapor_catatan rc
             WHERE rc.id_siswa = ps.id_siswa AND rc.id_semester = v_pm.id_semester AND rc.status_rapor <> 'DRAFT'
           ))) AS is_terkunci
    FROM penempatan_siswa ps
    JOIN siswa s ON s.id = ps.id_siswa
    WHERE ps.id_rombel = v_pm.id_rombel AND ps.status = 'AKTIF'
    ORDER BY ps.id_siswa
  LOOP
    IF v_mapel.untuk_agama IS NOT NULL AND v_mapel.untuk_agama IS DISTINCT FROM (v_rec.sw).agama THEN
      v_dilewati := v_dilewati + 1; CONTINUE;
    END IF;
    IF v_rec.is_terkunci THEN
      v_terkunci := v_terkunci + 1; CONTINUE;
    END IF;
    IF v_jenis IS NULL OR v_jenis NOT IN ('MERDEKA', 'K13') THEN
      RAISE EXCEPTION 'Kurikulum rombel % belum diatur', v_rombel.nama_rombel USING ERRCODE = 'BT422';
    END IF;
    v_r := CASE v_jenis
      WHEN 'MERDEKA' THEN fn_hitung_rapor_merdeka(v_pm, v_kelas, v_rec.sw, p_jenis_rapor)
      WHEN 'K13'     THEN fn_hitung_rapor_k13(v_pm, v_kelas, v_rec.sw, p_jenis_rapor)
    END;
    IF v_r.nilai_akhir_angka IS NULL THEN v_belum := v_belum + 1; ELSE v_dihitung := v_dihitung + 1; END IF;
  END LOOP;

  RETURN jsonb_build_object('dihitung', v_dihitung, 'belum_lengkap', v_belum,
                            'terkunci', v_terkunci, 'dilewati_agama', v_dilewati);
END $$;

-- 2i. Sumber tunggal untuk layar dan PDF (KEP-12). Kolom K13 tambahan ditaruh di akhir agar CREATE OR REPLACE VIEW idempoten.
CREATE OR REPLACE VIEW v_rapor_intrakurikuler AS
SELECT r.id, r.id_siswa, r.id_mata_pelajaran, r.id_semester, r.id_rombel, r.jenis_kurikulum, r.jenis_rapor,
       r.nilai_akhir_angka, r.predikat,
       COALESCE(NULLIF(btrim(r.deskripsi_capaian_custom), ''), r.deskripsi_capaian_otomatis) AS deskripsi_capaian,
       m.rata_lm, m.nilai_sas, k.nilai_pengetahuan, k.predikat_pengetahuan, k.nilai_keterampilan, k.predikat_keterampilan,
       COALESCE(mp.nama_rapor, mp.nama_mapel) AS nama_mapel_rapor, mp.kelompok_mapel, mp.urutan_rapor, mp.id_induk,
       r.is_locked, r.id_storage_object_pdf,
       k.kkm,
       COALESCE(NULLIF(btrim(k.deskripsi_pengetahuan_custom), ''), k.deskripsi_pengetahuan) AS deskripsi_pengetahuan,
       COALESCE(NULLIF(btrim(k.deskripsi_keterampilan_custom), ''), k.deskripsi_keterampilan) AS deskripsi_keterampilan
FROM rapor_intrakurikuler r
JOIN mata_pelajaran mp ON mp.id = r.id_mata_pelajaran
LEFT JOIN rapor_detail_merdeka m ON m.id_rapor = r.id
LEFT JOIN rapor_detail_k13 k ON k.id_rapor = r.id;

-- Fungsi tulis tidak boleh dipanggil PUBLIC (default privilege hanya berlaku untuk fungsi baru; ini menjaga deploy ulang).
REVOKE ALL ON FUNCTION fn_hitung_rapor_merdeka(pengampu_mapel, kelas, siswa, varchar) FROM PUBLIC;
REVOKE ALL ON FUNCTION fn_hitung_rapor_k13(pengampu_mapel, kelas, siswa, varchar) FROM PUBLIC;
REVOKE ALL ON FUNCTION sp_hitung_rapor_mapel(uuid, uuid, varchar) FROM PUBLIC;
REVOKE ALL ON FUNCTION sp_hitung_rapor_rombel(uuid, varchar) FROM PUBLIC;

-- Deskripsi capaian rapor tanpa sapaan nama siswa agar tidak ambigu pada nama depan sama (mis. "Muhammad ...").
UPDATE template_deskripsi SET pakai_sapaan = false
WHERE id_mata_pelajaran IS NULL AND jenis IN ('INTRA', 'KOKURIKULER') AND pakai_sapaan;
