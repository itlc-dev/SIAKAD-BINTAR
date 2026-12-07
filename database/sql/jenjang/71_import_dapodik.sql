-- database/sql/jenjang/71_import_dapodik.sql. Impor "Daftar Peserta Didik" hasil unduhan Dapodik (xlsx) untuk SEMUA unit jenjang
-- (SD, SMP, MTS, SMA, SMKTR, SMKBM). Dijalankan `pnpm db:deploy` pada tiap schema jenjang SETELAH 70_import.sql dan 24_kenaikan.sql.
-- IDEMPOTEN. Memakai tabel staging dan pemilih jenis di 70_import.sql (jenis `SISWA_DAPODIK`).
--
-- Alur: backend membaca xlsx -> memetakan kolom Dapodik ke kunci baku (apps/backend/src/modules/import/dapodik.ts) -> `import_baris.data`
-- -> sp_validasi_import_siswa_dapodik (set-based, galat per baris) -> sp_terapkan_import_siswa_dapodik (satu transaksi).
--
-- Kunci data baku per baris (semua teks): nisn, nipd, nama, jk, tempat_lahir, tanggal_lahir, agama, alamat, no_hp, email, jenis_tinggal,
-- sekolah_asal, anak_ke, kelas (teks asli), tingkat, peminatan, nama_rombel, serta ayah_/ibu_/wali_ + nama, tahun_lahir,
-- jenjang_pendidikan, pekerjaan, penghasilan. NIK (siswa dan orang tua) SENGAJA tidak dibaca: Dapodik menyamarkannya ("RAHASIA") dan
-- penyimpanannya hanya boleh lewat jalur terenkripsi (CLAUDE.md §4).
--
-- Yang dilakukan saat diterapkan:
--   * Siswa dikenali lewat NISN. Baru: akun SISWA (username = NISN, tanpa kata sandi) dibuat. Lama: data identitas diperbarui.
--   * NIS = NIPD Dapodik. SEMENTARA: NIPD kosong (sekolah belum menerbitkan) -> NIS siswa baru diisi NISN supaya unik dan tidak kosong;
--     siswa lama tidak diubah NIS-nya. Ganti lewat PATCH /siswa/:id begitu NIS resmi ada.
--   * Ayah, ibu, dan wali dibuat sebagai orang_tua (tanpa NIK) dan ditautkan; satu AYAH dan satu IBU per siswa, diperbarui bila sudah ada.
--     Tahun lahir dan penghasilan orang tua, jenis tinggal, sekolah asal, dan anak ke-berapa disimpan di siswa.atribut_spesifik.dapodik.
--   * Penempatan: bila ada semester aktif dan kolom kelas terbaca, kelas dan rombel (semester aktif) dibuat bila belum ada, lalu siswa
--     ditempatkan (status AKTIF). Siswa yang sudah punya penempatan AKTIF di semester itu TIDAK dipindahkan (dihitung `penempatan_dilewati`).
-- Semua fungsi SECURITY INVOKER dengan SET search_path FROM CURRENT (sama dengan 70_import.sql).

CREATE OR REPLACE FUNCTION fn_import_hp_sah(p text) RETURNS boolean
LANGUAGE sql IMMUTABLE SET search_path FROM CURRENT AS $$
  -- Sama dengan POLA_NO_HP di packages/shared-types/src/siswa.ts.
  SELECT COALESCE(p ~ '^(?=(?:\D*\d){6})[0-9+\-\s]{6,20}$', false)
$$;

-- Tingkat yang sah di unit ini (nama schema = schema_<kode jenjang>). Sama dengan TINGKAT_JENJANG di shared-types/src/kelas.ts.
CREATE OR REPLACE FUNCTION fn_tingkat_sah() RETURNS text[]
LANGUAGE sql STABLE SET search_path FROM CURRENT AS $$
  SELECT CASE current_schema()
           WHEN 'schema_sd'  THEN ARRAY['1', '2', '3', '4', '5', '6']
           WHEN 'schema_smp' THEN ARRAY['7', '8', '9']
           WHEN 'schema_mts' THEN ARRAY['7', '8', '9']
           ELSE ARRAY['10', '11', '12']
         END
$$;

CREATE OR REPLACE FUNCTION fn_unit_smk() RETURNS boolean
LANGUAGE sql STABLE SET search_path FROM CURRENT AS $$
  SELECT current_schema() IN ('schema_smktr', 'schema_smkbm')
$$;

-- ─── Baris valid dalam bentuk siap pakai ─────────────────────────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION fn_import_dapodik_sumber(p_id_batch uuid)
RETURNS TABLE (no_baris int, nisn text, nipd text, nama_lengkap text, jenis_kelamin text, tempat_lahir text, tanggal_lahir date,
               agama text, alamat text, no_hp text, email text, atribut jsonb, tingkat text, peminatan text, nama_rombel text,
               id_user_baru uuid)
LANGUAGE sql STABLE SET search_path FROM CURRENT AS $$
  SELECT b.no_baris, btrim(b.data ->> 'nisn'), NULLIF(btrim(b.data ->> 'nipd'), ''),
         initcap(btrim(b.data ->> 'nama')), upper(btrim(b.data ->> 'jk')),
         NULLIF(btrim(b.data ->> 'tempat_lahir'), ''), fn_coba_tanggal(b.data ->> 'tanggal_lahir'),
         NULLIF(CASE upper(btrim(b.data ->> 'agama')) WHEN 'KATHOLIK' THEN 'KATOLIK' ELSE upper(btrim(b.data ->> 'agama')) END, ''),
         NULLIF(btrim(b.data ->> 'alamat'), ''),
         -- Nomor HP yang tidak lolos pola (mis. "0" atau "-") dibuang, bukan membuat satu siswa gagal diimpor.
         CASE WHEN fn_import_hp_sah(btrim(b.data ->> 'no_hp')) THEN btrim(b.data ->> 'no_hp') END,
         CASE WHEN btrim(b.data ->> 'email') ~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$' THEN btrim(b.data ->> 'email') END,
         jsonb_strip_nulls(jsonb_build_object(
           'sumber', 'dapodik',
           'rombel_dapodik', NULLIF(btrim(b.data ->> 'kelas'), ''),
           'jenis_tinggal', NULLIF(btrim(b.data ->> 'jenis_tinggal'), ''),
           'sekolah_asal', NULLIF(btrim(b.data ->> 'sekolah_asal'), ''),
           'anak_ke', NULLIF(btrim(b.data ->> 'anak_ke'), ''),
           'ayah_tahun_lahir', NULLIF(btrim(b.data ->> 'ayah_tahun_lahir'), ''),
           'ayah_penghasilan', NULLIF(btrim(b.data ->> 'ayah_penghasilan'), ''),
           'ibu_tahun_lahir', NULLIF(btrim(b.data ->> 'ibu_tahun_lahir'), ''),
           'ibu_penghasilan', NULLIF(btrim(b.data ->> 'ibu_penghasilan'), ''),
           'wali_tahun_lahir', NULLIF(btrim(b.data ->> 'wali_tahun_lahir'), ''),
           'wali_penghasilan', NULLIF(btrim(b.data ->> 'wali_penghasilan'), ''))),
         NULLIF(btrim(b.data ->> 'tingkat'), ''), NULLIF(btrim(b.data ->> 'peminatan'), ''), NULLIF(btrim(b.data ->> 'nama_rombel'), ''),
         -- UUID RFC 4122 deterministik dari (schema, batch, NISN), sama polanya dengan fn_import_siswa_sumber.
         overlay(overlay(md5('siakad-import:' || current_schema() || ':' || p_id_batch || ':' || btrim(b.data ->> 'nisn'))
                 placing '4' from 13) placing '8' from 17)::uuid
  FROM import_baris b WHERE b.id_batch = p_id_batch AND cardinality(b.galat) = 0
$$;

-- Orang tua per baris valid: satu baris per (siswa, hubungan) yang namanya terisi.
CREATE OR REPLACE FUNCTION fn_import_dapodik_ortu(p_id_batch uuid)
RETURNS TABLE (nisn text, hubungan text, nama text, pekerjaan text, pendidikan text)
LANGUAGE sql STABLE SET search_path FROM CURRENT AS $$
  SELECT btrim(b.data ->> 'nisn'), h.hubungan, initcap(btrim(b.data ->> (h.kunci || '_nama'))),
         NULLIF(btrim(b.data ->> (h.kunci || '_pekerjaan')), ''), NULLIF(btrim(b.data ->> (h.kunci || '_jenjang_pendidikan')), '')
  FROM import_baris b
  CROSS JOIN (VALUES ('ayah', 'AYAH'), ('ibu', 'IBU'), ('wali', 'WALI')) AS h(kunci, hubungan)
  WHERE b.id_batch = p_id_batch AND cardinality(b.galat) = 0
    AND btrim(COALESCE(b.data ->> (h.kunci || '_nama'), '')) <> ''
$$;

-- Siswa (yang sudah ada di tabel siswa) beserta rombel semester ini yang cocok dengan kelas di berkas. Dipakai setelah kelas dan
-- rombel dibuat, jadi hanya baris yang rombelnya ditemukan yang muncul.
CREATE OR REPLACE FUNCTION fn_import_dapodik_calon(p_id_batch uuid, p_id_semester uuid)
RETURNS TABLE (id_siswa uuid, id_rombel uuid, nama_lengkap text)
LANGUAGE sql STABLE SET search_path FROM CURRENT AS $$
  SELECT sw.id, r.id, s.nama_lengkap
  FROM fn_import_dapodik_sumber(p_id_batch) s
  JOIN siswa sw ON sw.nisn = s.nisn AND sw.deleted_at IS NULL
  JOIN LATERAL (SELECT kk.id FROM kelas kk WHERE kk.tingkat = s.tingkat
                  AND kk.program_keahlian IS NOT DISTINCT FROM (CASE WHEN fn_unit_smk() THEN s.peminatan END)
                ORDER BY kk.created_at, kk.id LIMIT 1) k ON true
  JOIN rombel r ON r.id_semester = p_id_semester AND r.id_kelas = k.id AND r.nama_rombel = s.nama_rombel
  WHERE s.tingkat IS NOT NULL AND s.nama_rombel IS NOT NULL
$$;

-- ─── Validasi set-based ──────────────────────────────────────────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION sp_validasi_import_siswa_dapodik(p_id_batch uuid) RETURNS jsonb
LANGUAGE plpgsql SET search_path FROM CURRENT AS $$
DECLARE
  v_total int; v_gagal int;
  v_smk boolean := fn_unit_smk();
  v_tingkat_sah text[] := fn_tingkat_sah();
  v_ta uuid; v_sem uuid;
BEGIN
  SELECT s.id, s.id_tahun_ajaran INTO v_sem, v_ta FROM semester s WHERE s.is_active ORDER BY s.tgl_mulai DESC LIMIT 1;

  UPDATE import_baris b SET galat = array_remove(ARRAY[
      CASE WHEN COALESCE(d.nisn, '') !~ '^[0-9]{10}$' THEN 'nisn: harus 10 digit angka' END,
      CASE WHEN d.kembar_nisn > 1 THEN 'nisn: sama dengan baris ' || array_to_string(array_remove(d.baris_kembar, b.no_baris), ', ') END,
      CASE WHEN btrim(COALESCE(b.data ->> 'nama', '')) = '' THEN 'nama: wajib diisi'
           WHEN length(btrim(b.data ->> 'nama')) > 150 THEN 'nama: maksimal 150 karakter' END,
      CASE WHEN upper(btrim(COALESCE(b.data ->> 'jk', ''))) NOT IN ('L', 'P') THEN 'jk: isi L atau P' END,
      CASE WHEN d.tgl_lahir IS NULL THEN 'tanggal_lahir: format tidak dikenali'
           WHEN d.tgl_lahir > current_date THEN 'tanggal_lahir: tidak boleh di masa depan' END,
      CASE WHEN length(COALESCE(d.nipd, '')) > 20 THEN 'nipd: maksimal 20 karakter' END,
      CASE WHEN d.kembar_nis > 1 THEN 'nipd: nilai NIS yang sama muncul ' || d.kembar_nis || ' kali di berkas ini' END,
      -- NIS (NIPD, atau NISN bila NIPD kosong pada siswa baru) milik siswa lain menabrak ux_siswa_nis saat diterapkan.
      CASE WHEN d.nis_efektif IS NOT NULL AND EXISTS (
             SELECT 1 FROM siswa t WHERE t.nis = d.nis_efektif AND t.deleted_at IS NULL AND t.nisn IS DISTINCT FROM d.nisn)
           THEN 'nipd: NIS ' || d.nis_efektif || ' sudah dipakai siswa lain' END,
      -- Siswa baru memakai NISN sebagai username: tidak boleh sudah dipakai akun aktif mana pun.
      CASE WHEN d.nisn ~ '^[0-9]{10}$' AND NOT EXISTS (SELECT 1 FROM siswa t WHERE t.nisn = d.nisn AND t.deleted_at IS NULL)
                AND EXISTS (SELECT 1 FROM schema_yayasan.users u WHERE u.username = d.nisn AND u.deleted_at IS NULL)
           THEN 'nisn: sudah dipakai sebagai username akun lain' END,
      CASE WHEN length(btrim(COALESCE(b.data ->> 'tempat_lahir', ''))) > 100 THEN 'tempat_lahir: maksimal 100 karakter' END,
      CASE WHEN length(btrim(COALESCE(b.data ->> 'agama', ''))) > 20 THEN 'agama: maksimal 20 karakter' END,
      CASE WHEN length(btrim(COALESCE(b.data ->> 'ayah_nama', ''))) > 150 OR length(btrim(COALESCE(b.data ->> 'ibu_nama', ''))) > 150
                OR length(btrim(COALESCE(b.data ->> 'wali_nama', ''))) > 150 THEN 'nama orang tua: maksimal 150 karakter' END,
      CASE WHEN length(btrim(COALESCE(b.data ->> 'ayah_pekerjaan', ''))) > 100 OR length(btrim(COALESCE(b.data ->> 'ibu_pekerjaan', ''))) > 100
                OR length(btrim(COALESCE(b.data ->> 'wali_pekerjaan', ''))) > 100 THEN 'pekerjaan orang tua: maksimal 100 karakter' END,
      -- Kelas: kosong = siswa diimpor tanpa penempatan. Terisi tetapi tidak terbaca = galat, supaya tidak ada siswa "hilang" dari rombel.
      CASE WHEN d.kelas IS NOT NULL AND d.tingkat IS NULL THEN 'kelas: tingkat tidak terbaca dari "' || left(d.kelas, 60) || '"'
           WHEN d.tingkat IS NOT NULL AND NOT (d.tingkat = ANY (v_tingkat_sah))
             THEN 'kelas: tingkat ' || d.tingkat || ' tidak berlaku di unit ini (' || array_to_string(v_tingkat_sah, ', ') || ')' END,
      CASE WHEN d.tingkat IS NOT NULL AND v_smk AND COALESCE(d.peminatan, '') !~ '^[A-Z0-9]{2,20}$'
           THEN 'kelas: peminatan tidak terbaca dari nama kelas (contoh: KELAS XI TKR 1)' END,
      CASE WHEN d.nama_rombel IS NOT NULL AND length(d.nama_rombel) > 50 THEN 'kelas: nama rombel maksimal 50 karakter' END,
      -- Rombel baru butuh kurikulum berlaku (trigger trg_rombel_kurikulum_default). Dicek di sini supaya terbaca per baris, bukan
      -- membatalkan seluruh penerapan.
      CASE WHEN v_sem IS NOT NULL AND d.tingkat = ANY (v_tingkat_sah) AND d.nama_rombel IS NOT NULL
                AND NOT EXISTS (
                  SELECT 1 FROM rombel r JOIN kelas k ON k.id = r.id_kelas
                  WHERE r.id_semester = v_sem AND r.nama_rombel = d.nama_rombel AND k.tingkat = d.tingkat
                    AND k.program_keahlian IS NOT DISTINCT FROM (CASE WHEN v_smk THEN d.peminatan END))
                AND NOT EXISTS (
                  SELECT 1 FROM kurikulum_berlaku kb
                  WHERE kb.id_tahun_ajaran = v_ta AND kb.tingkat = d.tingkat
                    AND (kb.program_keahlian IS NULL OR kb.program_keahlian IS NOT DISTINCT FROM (CASE WHEN v_smk THEN d.peminatan END)))
           THEN 'kelas: kurikulum tingkat ' || d.tingkat || ' belum diatur pada tahun ajaran aktif' END
    ], NULL)
  FROM (
    SELECT x.id, x.no_baris,
           btrim(x.data ->> 'nisn') AS nisn,
           NULLIF(btrim(COALESCE(x.data ->> 'nipd', '')), '') AS nipd,
           -- NIS yang akan dipakai: NIPD; bila kosong dan siswa BARU, NISN. Siswa lama tanpa NIPD tidak diubah NIS-nya.
           COALESCE(NULLIF(btrim(COALESCE(x.data ->> 'nipd', '')), ''),
                    CASE WHEN NOT EXISTS (SELECT 1 FROM siswa t WHERE t.nisn = btrim(x.data ->> 'nisn') AND t.deleted_at IS NULL)
                         THEN btrim(x.data ->> 'nisn') END) AS nis_efektif,
           NULLIF(btrim(COALESCE(x.data ->> 'kelas', '')), '') AS kelas,
           NULLIF(btrim(COALESCE(x.data ->> 'tingkat', '')), '') AS tingkat,
           NULLIF(btrim(COALESCE(x.data ->> 'peminatan', '')), '') AS peminatan,
           NULLIF(btrim(COALESCE(x.data ->> 'nama_rombel', '')), '') AS nama_rombel,
           fn_coba_tanggal(x.data ->> 'tanggal_lahir') AS tgl_lahir,
           COUNT(*) OVER (PARTITION BY btrim(x.data ->> 'nisn')) AS kembar_nisn,
           array_agg(x.no_baris) OVER (PARTITION BY btrim(x.data ->> 'nisn')) AS baris_kembar,
           -- Hanya NIPD yang terisi: NIS cadangan (NISN) yang sama sudah dilaporkan sebagai NISN ganda.
           CASE WHEN NULLIF(btrim(COALESCE(x.data ->> 'nipd', '')), '') IS NULL THEN 0
                ELSE COUNT(*) OVER (PARTITION BY NULLIF(btrim(COALESCE(x.data ->> 'nipd', '')), '')) END AS kembar_nis
    FROM import_baris x WHERE x.id_batch = p_id_batch) d
  WHERE b.id = d.id;

  SELECT COUNT(*), COUNT(*) FILTER (WHERE cardinality(galat) > 0) INTO v_total, v_gagal FROM import_baris WHERE id_batch = p_id_batch;
  RETURN jsonb_build_object('total', v_total, 'gagal', v_gagal);
END $$;

-- ─── Penerapan ───────────────────────────────────────────────────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION sp_terapkan_import_siswa_dapodik(p_id_batch uuid) RETURNS jsonb
LANGUAGE plpgsql SET search_path FROM CURRENT AS $$
DECLARE
  v_jenjang text := upper(replace(current_schema(), 'schema_', ''));
  v_smk boolean := fn_unit_smk();
  v_sem uuid;
  v_baru int; v_total int; v_lewati int;
  v_ortu_baru int := 0; v_ortu_lama int := 0;
  v_kelas_baru int := 0; v_rombel_baru int := 0; v_ditempatkan int := 0; v_tanpa_kelas int := 0; v_tanpa_semester int := 0; v_dilewati_tempat int := 0;
BEGIN
  SELECT s.id INTO v_sem FROM semester s WHERE s.is_active ORDER BY s.tgl_mulai DESC LIMIT 1;

  SELECT COUNT(*) INTO v_lewati FROM import_baris WHERE id_batch = p_id_batch AND cardinality(galat) > 0;

  -- Akun untuk siswa baru: users (tanpa kata sandi), role SISWA di unit ini, akses unit utama.
  INSERT INTO schema_yayasan.users (id, username, nama_lengkap, auth_provider, is_active)
  SELECT s.id_user_baru, s.nisn, s.nama_lengkap, 'LOCAL', true FROM fn_import_dapodik_sumber(p_id_batch) s
  WHERE NOT EXISTS (SELECT 1 FROM siswa t WHERE t.nisn = s.nisn AND t.deleted_at IS NULL);
  GET DIAGNOSTICS v_baru = ROW_COUNT;

  WITH baru AS MATERIALIZED (
    SELECT s.id_user_baru FROM fn_import_dapodik_sumber(p_id_batch) s
    WHERE NOT EXISTS (SELECT 1 FROM siswa t WHERE t.nisn = s.nisn AND t.deleted_at IS NULL)
  ), ins_roles AS (
    INSERT INTO schema_yayasan.user_roles (id_user, id_role, id_unit_jenjang)
    SELECT b.id_user_baru, r.id, un.id
    FROM baru b
    JOIN schema_yayasan.roles r ON r.nama_role = 'SISWA'
    JOIN schema_yayasan.unit_jenjang un ON un.kode_jenjang = v_jenjang
  )
  INSERT INTO schema_yayasan.user_jenjang_access (id_user, id_unit_jenjang, is_primary)
  SELECT b.id_user_baru, un.id, true
  FROM baru b
  JOIN schema_yayasan.unit_jenjang un ON un.kode_jenjang = v_jenjang;

  -- Koreksi nama siswa lama ikut ke akunnya (sama dengan PATCH /siswa/:id dan impor CSV, BUG-021).
  UPDATE schema_yayasan.users u SET nama_lengkap = s.nama_lengkap, updated_at = now()
  FROM fn_import_dapodik_sumber(p_id_batch) s
  JOIN siswa t ON t.nisn = s.nisn AND t.deleted_at IS NULL
  WHERE u.id = t.id_user AND u.deleted_at IS NULL AND u.nama_lengkap IS DISTINCT FROM s.nama_lengkap;

  MERGE INTO siswa t
  USING fn_import_dapodik_sumber(p_id_batch) s ON t.nisn = s.nisn AND t.deleted_at IS NULL
  WHEN MATCHED THEN UPDATE SET
    nis = COALESCE(s.nipd, t.nis), nama_lengkap = s.nama_lengkap, jenis_kelamin = s.jenis_kelamin,
    tempat_lahir = COALESCE(s.tempat_lahir, t.tempat_lahir), tanggal_lahir = s.tanggal_lahir,
    agama = COALESCE(s.agama, t.agama), alamat = COALESCE(s.alamat, t.alamat),
    no_hp = COALESCE(s.no_hp, t.no_hp), email = COALESCE(s.email, t.email),
    atribut_spesifik = COALESCE(t.atribut_spesifik, '{}'::jsonb) || jsonb_build_object('dapodik', s.atribut), updated_at = now()
  WHEN NOT MATCHED THEN INSERT (id_user, nisn, nis, nama_lengkap, tempat_lahir, tanggal_lahir, jenis_kelamin, agama, alamat, no_hp, email,
                                status_siswa, atribut_spesifik)
    VALUES (s.id_user_baru, s.nisn, COALESCE(s.nipd, s.nisn), s.nama_lengkap, s.tempat_lahir, s.tanggal_lahir, s.jenis_kelamin, s.agama,
            s.alamat, s.no_hp, s.email, 'AKTIF', jsonb_build_object('dapodik', s.atribut));
  GET DIAGNOSTICS v_total = ROW_COUNT;

  -- Orang tua: perbarui yang sudah tertaut dengan hubungan sama, tambah yang belum ada.
  UPDATE orang_tua o SET nama_lengkap = x.nama, pekerjaan = COALESCE(x.pekerjaan, o.pekerjaan),
         pendidikan_terakhir = COALESCE(x.pendidikan, o.pendidikan_terakhir), updated_at = now()
  FROM fn_import_dapodik_ortu(p_id_batch) x
  JOIN siswa sw ON sw.nisn = x.nisn AND sw.deleted_at IS NULL
  JOIN siswa_ortu so ON so.id_siswa = sw.id AND so.hubungan = x.hubungan
  WHERE o.id = so.id_orang_tua;
  GET DIAGNOSTICS v_ortu_lama = ROW_COUNT;

  WITH baru AS (
    SELECT sw.id AS id_siswa, x.hubungan, x.nama, x.pekerjaan, x.pendidikan, gen_random_uuid() AS id_ortu
    FROM fn_import_dapodik_ortu(p_id_batch) x
    JOIN siswa sw ON sw.nisn = x.nisn AND sw.deleted_at IS NULL
    WHERE NOT EXISTS (SELECT 1 FROM siswa_ortu so WHERE so.id_siswa = sw.id AND so.hubungan = x.hubungan)
  ), tambah AS (
    INSERT INTO orang_tua (id, nama_lengkap, hubungan, pekerjaan, pendidikan_terakhir)
    SELECT id_ortu, nama, hubungan, pekerjaan, pendidikan FROM baru
    RETURNING id
  )
  INSERT INTO siswa_ortu (id_siswa, id_orang_tua, hubungan)
  SELECT id_siswa, id_ortu, hubungan FROM baru;
  GET DIAGNOSTICS v_ortu_baru = ROW_COUNT;

  -- Penempatan. Tanpa semester aktif, siswa tetap masuk (tanpa rombel) dan jumlahnya dilaporkan.
  SELECT COUNT(*) FILTER (WHERE NULLIF(btrim(b.data ->> 'tingkat'), '') IS NULL),
         CASE WHEN v_sem IS NULL THEN COUNT(*) FILTER (WHERE NULLIF(btrim(b.data ->> 'tingkat'), '') IS NOT NULL) ELSE 0 END
  INTO v_tanpa_kelas, v_tanpa_semester
  FROM import_baris b
  WHERE b.id_batch = p_id_batch AND cardinality(b.galat) = 0;

  IF v_sem IS NOT NULL THEN
    WITH sumber AS MATERIALIZED (
      SELECT DISTINCT tingkat, CASE WHEN v_smk THEN peminatan END AS program, nama_rombel
      FROM fn_import_dapodik_sumber(p_id_batch)
      WHERE tingkat IS NOT NULL
    )
    INSERT INTO kelas (nama_kelas, tingkat, fase, program_keahlian)
    SELECT 'Kelas ' || p.tingkat || COALESCE(' ' || p.program, ''), p.tingkat, fn_fase_tingkat(p.tingkat::int), p.program
    FROM (SELECT DISTINCT tingkat, program FROM sumber) p
    WHERE NOT EXISTS (SELECT 1 FROM kelas k WHERE k.tingkat = p.tingkat AND k.program_keahlian IS NOT DISTINCT FROM p.program);
    GET DIAGNOSTICS v_kelas_baru = ROW_COUNT;

    INSERT INTO rombel (id_kelas, id_semester, nama_rombel, is_active)
    SELECT p.id_kelas, v_sem, p.nama_rombel, true
    FROM (SELECT DISTINCT k.id AS id_kelas, s.nama_rombel
          FROM fn_import_dapodik_sumber(p_id_batch) s
          JOIN LATERAL (SELECT kk.id FROM kelas kk WHERE kk.tingkat = s.tingkat
                          AND kk.program_keahlian IS NOT DISTINCT FROM (CASE WHEN v_smk THEN s.peminatan END)
                        ORDER BY kk.created_at, kk.id LIMIT 1) k ON true
          WHERE s.tingkat IS NOT NULL AND s.nama_rombel IS NOT NULL) p
    WHERE NOT EXISTS (SELECT 1 FROM rombel r WHERE r.id_semester = v_sem AND r.id_kelas = p.id_kelas AND r.nama_rombel = p.nama_rombel);
    GET DIAGNOSTICS v_rombel_baru = ROW_COUNT;

    WITH calon AS MATERIALIZED (
      SELECT c.id_siswa, c.id_rombel, c.nama_lengkap
      FROM fn_import_dapodik_calon(p_id_batch, v_sem) c
    ),
    ditempati AS MATERIALIZED (
      SELECT ps.id_siswa, ps.id_rombel
      FROM penempatan_siswa ps
      JOIN rombel r2 ON r2.id = ps.id_rombel
      WHERE r2.id_semester = v_sem AND ps.status = 'AKTIF'
    ),
    maks_urut AS (
      SELECT p.id_rombel, COALESCE(MAX(p.nomor_urut), 0) AS maks
      FROM penempatan_siswa p
      WHERE p.id_rombel IN (SELECT DISTINCT id_rombel FROM calon)
      GROUP BY p.id_rombel
    ),
    ins AS (
      INSERT INTO penempatan_siswa (id_siswa, id_rombel, nomor_urut, status)
      SELECT c.id_siswa, c.id_rombel,
             COALESCE(m.maks, 0) + ROW_NUMBER() OVER (PARTITION BY c.id_rombel ORDER BY c.nama_lengkap, c.id_siswa),
             'AKTIF'
      FROM calon c
      LEFT JOIN maks_urut m ON m.id_rombel = c.id_rombel
      WHERE NOT EXISTS (SELECT 1 FROM ditempati d WHERE d.id_siswa = c.id_siswa)
      ON CONFLICT (id_siswa, id_rombel) DO NOTHING
      RETURNING 1
    )
    SELECT (SELECT COUNT(*)::int FROM calon c WHERE EXISTS (SELECT 1 FROM ditempati d WHERE d.id_siswa = c.id_siswa AND d.id_rombel <> c.id_rombel)),
           (SELECT COUNT(*)::int FROM ins)
    INTO v_dilewati_tempat, v_ditempatkan;
  END IF;

  RETURN jsonb_build_object('ditambah', v_baru, 'diperbarui', v_total - v_baru, 'dilewati', v_lewati,
                            'ortu_ditambah', v_ortu_baru, 'ortu_diperbarui', v_ortu_lama,
                            'kelas_baru', v_kelas_baru, 'rombel_baru', v_rombel_baru,
                            'ditempatkan', v_ditempatkan, 'penempatan_dilewati', v_dilewati_tempat,
                            'tanpa_kelas', v_tanpa_kelas, 'tanpa_semester_aktif', v_tanpa_semester);
END $$;

-- ─── Hak eksekusi ────────────────────────────────────────────────────────────────────────────────────────────────────
-- Sama dengan 70_import.sql: siakad_app memanggil fungsi ini sebagai SECURITY INVOKER lewat sp_validasi_import / sp_terapkan_import.
DO $grant$
DECLARE s text := current_schema();
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'siakad_app') THEN
    EXECUTE format('GRANT EXECUTE ON FUNCTION %1$I.fn_import_hp_sah(text), %1$I.fn_tingkat_sah(), %1$I.fn_unit_smk(), '
                   '%1$I.fn_import_dapodik_sumber(uuid), %1$I.fn_import_dapodik_ortu(uuid), %1$I.fn_import_dapodik_calon(uuid, uuid), '
                   '%1$I.sp_validasi_import_siswa_dapodik(uuid), %1$I.sp_terapkan_import_siswa_dapodik(uuid) TO siakad_app', s);
  END IF;
END
$grant$;
