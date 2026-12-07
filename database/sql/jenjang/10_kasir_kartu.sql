-- database/sql/jenjang/10_kasir_kartu.sql (F4-01; Vasha; sprint MVP Putaran 5). Rancangan: API_AND_DB_LOGIC.md §3.1 (pembayaran dan
-- transisi kartu ujian) dan usulan.md USL-023 / KEP-10 (diskon, idempotensi tagihan). Dijalankan `pnpm db:deploy` untuk tiap schema
-- jenjang. IDEMPOTEN. Uji: database/tests/10_kasir_kartu.sql.
--
-- Fungsi:
--   fn_tunggakan_spp       sisa tagihan SPP yang jatuh tempo sampai tgl_mulai ujian (INVOKER, hanya membaca)
--   fn_evaluasi_kartu      SATU-SATUNYA tempat transisi status kartu; dipanggil trigger, kasir, dan endpoint cetak
--   trg_tagihan_evaluasi_kartu  evaluasi ulang kartu tiap kali saldo/status tagihan berubah (periode ujian aktif)
--   sp_bayar_tagihan       bayar satu tagihan dalam shift kasir yang BUKA milik petugas itu
--   sp_override_kartu      dispensasi kartu sementara (bila sempat di MVP; butuh unit_jenjang.atribut_spesifik.maks_hari_dispensasi)
--   fn_expire_kartu_override  job berkala: dispensasi lewat batas menjadi EXPIRED_OVERRIDE
--   sp_generate_hak_akses  evaluasi kartu semua siswa aktif saat periode ujian diaktifkan
--   sp_generate_tagihan    buat tagihan per siswa (idempoten lewat ux_tagihan_periode), hasil {dibuat, dilewati}
--   sp_ubah_diskon         ubah diskon sebelum ada pembayaran (USL-023 butir 1)
--
-- Urutan lock wajib (§3.1): shift_kasir -> tagihan_spp (urut id) -> hak_akses_kartu_ujian. Pembayaran banyak bulan: service
-- memanggil sp_bayar_tagihan berurutan menurut id tagihan dalam satu transaksi.
--
-- Penyimpangan dari rancangan (alasan di tiap butir):
--   1. Semua fungsi yang menulis tagihan_spp, pembayaran, hak_akses_kartu_ujian, atau riwayat_override_kasir dijadikan
--      SECURITY DEFINER: siakad_app tidak punya hak tulis pada tabel itu (95_grants.sql tahap 1b; INSTRUKSI_PUTARAN.md §4.1).
--      Rancangan §3.1 menulisnya tanpa DEFINER karena ditulis sebelum tahap 1b.
--   2. sp_bayar_tagihan dan sp_override_kartu memeriksa aktor transaksi (CLAUDE.md §4: fungsi definer wajib memeriksa fn_actor_*):
--      role KASIR atau SUPER_ADMIN (BT403), dan p_id_petugas harus staf milik aktor itu kecuali SUPER_ADMIN (BT403). Tanpa ini
--      siakad_app bisa membayar atas nama shift kasir lain hanya dengan mengetahui id staf dan id shift.
--   3. sp_generate_tagihan tidak ada isinya di rancangan; dibuat dari kontrak §1.2 (`id_jenis_tagihan, id_semester, bulan,
--      tgl_jatuh_tempo, id_rombel?`) dan USL-023 butir 2. Nominal dari jenis_tagihan.nominal_default, diskon 0 (diskon per siswa
--      diatur lewat sp_ubah_diskon). Sasaran: siswa AKTIF dengan penempatan AKTIF di rombel semester itu (atau satu rombel).
--   4. CHECK diskon ditulis persis USL-023; batas atas diskon (<= nominal) dijaga sp_ubah_diskon (BT422).

-- ─── 0. Constraint tagihan (USL-023 butir 1 dan 2) ──────────────────────────────────────────────────────────────────
ALTER TABLE tagihan_spp DROP CONSTRAINT IF EXISTS ck_tagihan_diskon;
ALTER TABLE tagihan_spp ADD  CONSTRAINT ck_tagihan_diskon
  CHECK (total_tagihan = nominal_tagihan - nominal_diskon AND nominal_diskon >= 0);

-- NULLS NOT DISTINCT: bulan boleh NULL (tagihan sekali bayar). Tagihan BATAL boleh dibuat ulang. Prisma tidak bisa menulis indeks
-- parsial NULLS NOT DISTINCT, jadi indeks ini hanya ada di sini.
CREATE UNIQUE INDEX IF NOT EXISTS ux_tagihan_periode
  ON tagihan_spp (id_siswa, id_jenis_tagihan, id_semester, bulan) NULLS NOT DISTINCT
  WHERE status_tagihan <> 'BATAL';

-- ─── 1. Tunggakan SPP ───────────────────────────────────────────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION fn_tunggakan_spp(p_id_siswa uuid, p_id_periode uuid) RETURNS numeric
LANGUAGE sql STABLE SET search_path FROM CURRENT AS $$
  SELECT COALESCE(SUM(t.sisa_tagihan), 0)
  FROM tagihan_spp t
  JOIN jenis_tagihan j ON j.id = t.id_jenis_tagihan AND j.kategori = 'SPP'
  JOIN periode_ujian p ON p.id = p_id_periode
  WHERE t.id_siswa = p_id_siswa
    AND t.status_tagihan IN ('BELUM_BAYAR','SEBAGIAN')
    AND t.tgl_jatuh_tempo <= p.tgl_mulai
$$;

-- ─── 2. Evaluasi kartu (satu-satunya tempat transisi status) ────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION fn_evaluasi_kartu(p_id_siswa uuid, p_id_periode uuid) RETURNS hak_akses_kartu_ujian
LANGUAGE plpgsql SECURITY DEFINER SET search_path FROM CURRENT AS $$
DECLARE
  v hak_akses_kartu_ujian;
  v_tunggakan numeric;
  v_status varchar;
BEGIN
  INSERT INTO hak_akses_kartu_ujian (id_siswa, id_periode_ujian, status_akses, jenis_desain_kartu)
  VALUES (p_id_siswa, p_id_periode, 'BLOCKED', 'NONE')
  ON CONFLICT (id_siswa, id_periode_ujian) DO NOTHING;

  SELECT * INTO v FROM hak_akses_kartu_ujian
  WHERE id_siswa = p_id_siswa AND id_periode_ujian = p_id_periode FOR UPDATE;

  v_tunggakan := fn_tunggakan_spp(p_id_siswa, p_id_periode);
  v_status := CASE
    WHEN v_tunggakan = 0 THEN 'REGULAR_UNLOCKED'
    WHEN v.status_akses = 'TEMPORARY_OVERRIDE' AND v.batas_waktu_sementara > now() THEN 'TEMPORARY_OVERRIDE'
    WHEN v.status_akses IN ('TEMPORARY_OVERRIDE','EXPIRED_OVERRIDE') THEN 'EXPIRED_OVERRIDE'
    ELSE 'BLOCKED'
  END;

  IF v_status IS DISTINCT FROM v.status_akses THEN
    UPDATE hak_akses_kartu_ujian SET
      status_akses = v_status,
      jenis_desain_kartu = CASE v_status
        WHEN 'REGULAR_UNLOCKED' THEN 'KARTU_REGULER'
        WHEN 'TEMPORARY_OVERRIDE' THEN 'KARTU_SEMENTARA'
        ELSE 'NONE' END,
      batas_waktu_sementara = CASE WHEN v_status = 'REGULAR_UNLOCKED' THEN NULL ELSE batas_waktu_sementara END,
      updated_at = now()
    WHERE id = v.id
    RETURNING * INTO v;
  END IF;
  RETURN v;
END $$;

-- Trigger berjalan atas nama pemanggil statement; fn_evaluasi_kartu (DEFINER) yang menulis hak_akses_kartu_ujian.
CREATE OR REPLACE FUNCTION trg_tagihan_evaluasi_kartu() RETURNS trigger
LANGUAGE plpgsql SET search_path FROM CURRENT AS $$
BEGIN
  IF current_setting('app.skip_kartu_trigger', true) = 'on' THEN
    RETURN NULL;
  END IF;
  PERFORM fn_evaluasi_kartu(NEW.id_siswa, p.id) FROM periode_ujian p WHERE p.is_active;
  RETURN NULL;
END $$;

CREATE OR REPLACE TRIGGER trg_tagihan_evaluasi_kartu
AFTER INSERT OR UPDATE OF sisa_tagihan, status_tagihan ON tagihan_spp
FOR EACH ROW EXECUTE FUNCTION trg_tagihan_evaluasi_kartu();

-- ─── 3. Pembayaran ──────────────────────────────────────────────────────────────────────────────────────────────────
-- Penyimpangan 2: aktor harus KASIR (atau SUPER_ADMIN) dan p_id_petugas harus staf miliknya.
CREATE OR REPLACE FUNCTION fn_petugas_milik_aktor(p_id_petugas uuid) RETURNS boolean
LANGUAGE sql STABLE SET search_path FROM CURRENT AS $$
  SELECT schema_yayasan.fn_actor_punya_role('SUPER_ADMIN')
      OR EXISTS (SELECT 1 FROM staf st WHERE st.id = p_id_petugas AND st.id_user = schema_yayasan.fn_actor_id()
                 AND st.deleted_at IS NULL AND st.is_active)  -- staf nonaktif tidak boleh menerima uang walau role dan tokennya masih beredar (BUG-101)
$$;

CREATE OR REPLACE FUNCTION sp_bayar_tagihan(
  p_id_tagihan uuid, p_id_shift uuid, p_id_petugas uuid, p_nominal numeric, p_metode varchar,
  p_no_referensi varchar DEFAULT NULL, p_catatan text DEFAULT NULL, p_id_bukti uuid DEFAULT NULL
) RETURNS pembayaran
LANGUAGE plpgsql SECURITY DEFINER SET search_path FROM CURRENT AS $$
DECLARE
  v_shift shift_kasir;
  v_tagihan tagihan_spp;
  v_bayar pembayaran;
  v_sisa numeric;
BEGIN
  IF NOT schema_yayasan.fn_actor_punya_role('KASIR', 'SUPER_ADMIN') OR NOT fn_petugas_milik_aktor(p_id_petugas) THEN
    RAISE EXCEPTION 'Hanya kasir pemilik shift yang boleh mencatat pembayaran' USING ERRCODE = 'BT403';
  END IF;
  IF p_nominal IS NULL OR p_nominal <= 0 THEN
    RAISE EXCEPTION 'Nominal pembayaran harus lebih dari 0' USING ERRCODE = 'BT422';
  END IF;

  SELECT * INTO v_shift FROM shift_kasir WHERE id = p_id_shift FOR NO KEY UPDATE;
  IF NOT FOUND OR v_shift.status_shift <> 'BUKA' OR v_shift.id_petugas <> p_id_petugas THEN
    RAISE EXCEPTION 'Shift kasir tidak aktif atau bukan milik petugas ini' USING ERRCODE = 'BT409';
  END IF;

  SELECT * INTO v_tagihan FROM tagihan_spp WHERE id = p_id_tagihan FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Tagihan tidak ditemukan' USING ERRCODE = 'BT404';
  END IF;
  IF v_tagihan.status_tagihan NOT IN ('BELUM_BAYAR','SEBAGIAN') THEN
    RAISE EXCEPTION 'Tagihan berstatus % tidak dapat dibayar', v_tagihan.status_tagihan USING ERRCODE = 'BT409';
  END IF;
  IF p_nominal > v_tagihan.sisa_tagihan THEN
    RAISE EXCEPTION 'Nominal % melebihi sisa tagihan %', p_nominal, v_tagihan.sisa_tagihan USING ERRCODE = 'BT409';
  END IF;

  INSERT INTO pembayaran (id_tagihan, id_shift_kasir, no_kwitansi, nominal_bayar, metode_pembayaran,
                          no_referensi, catatan, id_storage_object_bukti)
  VALUES (p_id_tagihan, p_id_shift,
          format('KW/%s/%s/%s', upper(replace(current_schema(), 'schema_', '')),
                 to_char(now() AT TIME ZONE 'Asia/Jakarta', 'YYYY'),
                 lpad(nextval('seq_no_kwitansi')::text, 6, '0')),
          p_nominal, p_metode, p_no_referensi, p_catatan, p_id_bukti)
  RETURNING * INTO v_bayar;

  v_sisa := v_tagihan.sisa_tagihan - p_nominal;
  -- Trigger trg_tagihan_evaluasi_kartu berjalan dari UPDATE ini, dalam transaksi yang sama.
  UPDATE tagihan_spp SET
    total_dibayar = total_dibayar + p_nominal,
    sisa_tagihan = v_sisa,
    status_tagihan = CASE WHEN v_sisa = 0 THEN 'LUNAS' ELSE 'SEBAGIAN' END,
    updated_at = now()
  WHERE id = p_id_tagihan;

  UPDATE shift_kasir SET total_penerimaan = total_penerimaan + p_nominal WHERE id = p_id_shift;
  RETURN v_bayar;
END $$;

-- ─── 4. Dispensasi kartu ────────────────────────────────────────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION sp_override_kartu(
  p_id_siswa uuid, p_id_periode uuid, p_id_shift uuid, p_id_petugas uuid,
  p_alasan text, p_berlaku_sampai timestamptz
) RETURNS hak_akses_kartu_ujian
LANGUAGE plpgsql SECURITY DEFINER SET search_path FROM CURRENT AS $$
DECLARE
  v hak_akses_kartu_ujian;
  v_shift shift_kasir;
  v_maks_hari int;
  v_akhir_periode timestamptz;
BEGIN
  IF NOT schema_yayasan.fn_actor_punya_role('KASIR', 'SUPER_ADMIN') OR NOT fn_petugas_milik_aktor(p_id_petugas) THEN
    RAISE EXCEPTION 'Hanya kasir pemilik shift yang boleh memberi dispensasi' USING ERRCODE = 'BT403';
  END IF;
  IF COALESCE(btrim(p_alasan), '') = '' THEN
    RAISE EXCEPTION 'Alasan dispensasi wajib diisi' USING ERRCODE = 'BT422';
  END IF;

  SELECT * INTO v_shift FROM shift_kasir WHERE id = p_id_shift FOR SHARE;
  IF NOT FOUND OR v_shift.status_shift <> 'BUKA' OR v_shift.id_petugas <> p_id_petugas THEN
    RAISE EXCEPTION 'Shift kasir tidak aktif atau bukan milik petugas ini' USING ERRCODE = 'BT409';
  END IF;

  SELECT * INTO v FROM fn_evaluasi_kartu(p_id_siswa, p_id_periode); -- mengunci baris + menormalkan status
  IF v.status_akses = 'REGULAR_UNLOCKED' THEN
    RAISE EXCEPTION 'Siswa tidak menunggak, dispensasi tidak diperlukan' USING ERRCODE = 'BT409';
  ELSIF v.status_akses = 'TEMPORARY_OVERRIDE' THEN
    RAISE EXCEPTION 'Dispensasi masih aktif sampai %', v.batas_waktu_sementara USING ERRCODE = 'BT409';
  END IF;

  SELECT (atribut_spesifik ->> 'maks_hari_dispensasi')::int INTO v_maks_hari
  FROM schema_yayasan.unit_jenjang
  WHERE kode_jenjang = upper(replace(current_schema(), 'schema_', ''));
  IF v_maks_hari IS NULL THEN
    RAISE EXCEPTION 'maks_hari_dispensasi belum dikonfigurasi di unit_jenjang' USING ERRCODE = 'BT422';
  END IF;

  SELECT ((tgl_selesai + 1)::timestamp AT TIME ZONE 'Asia/Jakarta') INTO v_akhir_periode
  FROM periode_ujian WHERE id = p_id_periode;
  IF p_berlaku_sampai <= now()
     OR p_berlaku_sampai > now() + make_interval(days => v_maks_hari)
     OR p_berlaku_sampai > v_akhir_periode THEN
    RAISE EXCEPTION 'Batas dispensasi di luar rentang (maks % hari, tidak melewati akhir periode ujian)', v_maks_hari
      USING ERRCODE = 'BT422';
  END IF;

  UPDATE hak_akses_kartu_ujian SET
    status_akses = 'TEMPORARY_OVERRIDE',
    jenis_desain_kartu = 'KARTU_SEMENTARA',
    batas_waktu_sementara = p_berlaku_sampai,
    kali_pengajuan_override = kali_pengajuan_override + 1,
    updated_at = now()
  WHERE id = v.id
  RETURNING * INTO v;

  INSERT INTO riwayat_override_kasir (id_hak_akses, id_shift_kasir, id_petugas_kasir, alasan_dispensasi,
                                      nominal_tunggakan_saat_itu, berlaku_mulai, berlaku_sampai)
  VALUES (v.id, p_id_shift, p_id_petugas, p_alasan,
          fn_tunggakan_spp(p_id_siswa, p_id_periode), now(), p_berlaku_sampai);
  RETURN v;
END $$;

-- Dijalankan scheduler tiap 15 menit agar dashboard akurat. Endpoint cetak tetap memanggil fn_evaluasi_kartu.
CREATE OR REPLACE FUNCTION fn_expire_kartu_override() RETURNS integer
LANGUAGE sql SECURITY DEFINER SET search_path FROM CURRENT AS $$
  WITH e AS (
    UPDATE hak_akses_kartu_ujian
    SET status_akses = 'EXPIRED_OVERRIDE', jenis_desain_kartu = 'NONE', updated_at = now()
    WHERE status_akses = 'TEMPORARY_OVERRIDE' AND batas_waktu_sementara <= now()
    RETURNING 1
  ) SELECT count(*)::int FROM e
$$;

-- Dipanggil saat periode ujian diaktifkan maupun sesudah generate tagihan massal. Set-based: satu query untuk semua siswa aktif.
CREATE OR REPLACE FUNCTION sp_generate_hak_akses(p_id_periode uuid) RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER SET search_path FROM CURRENT AS $$
DECLARE v_n integer;
BEGIN
  WITH sasaran AS MATERIALIZED (
    SELECT s.id AS id_siswa
    FROM siswa s
    WHERE s.status_siswa = 'AKTIF' AND s.deleted_at IS NULL
  ), tunggakan AS (
    SELECT t.id_siswa, COALESCE(SUM(t.sisa_tagihan), 0) AS total
    FROM tagihan_spp t
    JOIN sasaran sa ON sa.id_siswa = t.id_siswa
    JOIN periode_ujian p ON p.id = p_id_periode
    WHERE t.status_tagihan IN ('BELUM_BAYAR', 'SEBAGIAN')
      AND t.tgl_jatuh_tempo <= p.tgl_mulai
    GROUP BY t.id_siswa
  ), status_baru AS (
    SELECT sa.id_siswa,
           CASE
             WHEN COALESCE(tu.total, 0) = 0 THEN 'REGULAR_UNLOCKED'
             WHEN hk.status_akses = 'TEMPORARY_OVERRIDE' AND hk.batas_waktu_sementara > now() THEN 'TEMPORARY_OVERRIDE'
             WHEN hk.status_akses IN ('TEMPORARY_OVERRIDE', 'EXPIRED_OVERRIDE') THEN 'EXPIRED_OVERRIDE'
             ELSE 'BLOCKED'
           END AS st
    FROM sasaran sa
    LEFT JOIN tunggakan tu ON tu.id_siswa = sa.id_siswa
    LEFT JOIN hak_akses_kartu_ujian hk ON hk.id_siswa = sa.id_siswa AND hk.id_periode_ujian = p_id_periode
  ), upsert AS (
    INSERT INTO hak_akses_kartu_ujian (id_siswa, id_periode_ujian, status_akses, jenis_desain_kartu)
    SELECT sb.id_siswa, p_id_periode, sb.st,
           CASE sb.st
             WHEN 'REGULAR_UNLOCKED' THEN 'KARTU_REGULER'
             WHEN 'TEMPORARY_OVERRIDE' THEN 'KARTU_SEMENTARA'
             ELSE 'NONE'
           END
    FROM status_baru sb
    ORDER BY sb.id_siswa
    ON CONFLICT (id_siswa, id_periode_ujian) DO UPDATE SET
      status_akses = EXCLUDED.status_akses,
      jenis_desain_kartu = EXCLUDED.jenis_desain_kartu,
      batas_waktu_sementara = CASE WHEN EXCLUDED.status_akses = 'REGULAR_UNLOCKED' THEN NULL ELSE hak_akses_kartu_ujian.batas_waktu_sementara END,
      updated_at = now()
    WHERE hak_akses_kartu_ujian.status_akses IS DISTINCT FROM EXCLUDED.status_akses
  )
  SELECT count(*)::int INTO v_n FROM sasaran;
  RETURN v_n;
END $$;

-- ─── 5. Generate tagihan (USL-023 butir 2; penyimpangan 3) ─────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION sp_generate_tagihan(
  p_id_jenis_tagihan uuid, p_id_semester uuid, p_bulan varchar, p_tgl_jatuh_tempo date, p_id_rombel uuid DEFAULT NULL
) RETURNS TABLE (dibuat integer, dilewati integer)
LANGUAGE plpgsql SECURITY DEFINER SET search_path FROM CURRENT AS $$
DECLARE
  v_jenis jenis_tagihan;
  v_sasaran integer;
  v_dibuat integer;
BEGIN
  IF NOT schema_yayasan.fn_actor_punya_role('BENDAHARA', 'ADMIN_JENJANG', 'SUPER_ADMIN', 'SYSTEM') THEN
    RAISE EXCEPTION 'Hanya bendahara atau admin jenjang yang boleh membuat tagihan' USING ERRCODE = 'BT403';
  END IF;
  SELECT * INTO v_jenis FROM jenis_tagihan WHERE id = p_id_jenis_tagihan AND is_active;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Jenis tagihan tidak ditemukan atau tidak aktif' USING ERRCODE = 'BT404';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM semester WHERE id = p_id_semester) THEN
    RAISE EXCEPTION 'Semester tidak ditemukan' USING ERRCODE = 'BT404';
  END IF;
  IF p_tgl_jatuh_tempo IS NULL THEN
    RAISE EXCEPTION 'Tanggal jatuh tempo wajib diisi' USING ERRCODE = 'BT422';
  END IF;
  IF p_id_rombel IS NOT NULL AND NOT EXISTS (SELECT 1 FROM rombel WHERE id = p_id_rombel AND id_semester = p_id_semester) THEN
    RAISE EXCEPTION 'Rombel tidak ada di semester itu' USING ERRCODE = 'BT422';
  END IF;

  -- Tunda trigger per-baris agar ribuan baris tidak memicu N x evaluasi kartu; sinkronkan set-based sekali sesudahnya.
  PERFORM set_config('app.skip_kartu_trigger', 'on', true);
  BEGIN
    -- Tanpa tabel TEMP (BUG-024: database ber-bootstrap mencabut TEMP dari PUBLIC).
    WITH sasaran AS (
      SELECT DISTINCT s.id AS id_siswa
      FROM siswa s
      JOIN penempatan_siswa ps ON ps.id_siswa = s.id AND ps.status = 'AKTIF'
      JOIN rombel r ON r.id = ps.id_rombel AND r.id_semester = p_id_semester
      WHERE s.status_siswa = 'AKTIF' AND s.deleted_at IS NULL
        AND (p_id_rombel IS NULL OR r.id = p_id_rombel)
    ), baru AS (
      INSERT INTO tagihan_spp (id_siswa, id_semester, id_jenis_tagihan, bulan, nominal_tagihan, nominal_diskon, total_tagihan,
                               total_dibayar, sisa_tagihan, tgl_jatuh_tempo, status_tagihan)
      SELECT t.id_siswa, p_id_semester, v_jenis.id, p_bulan, v_jenis.nominal_default, 0, v_jenis.nominal_default,
             0, v_jenis.nominal_default, p_tgl_jatuh_tempo,
             CASE WHEN v_jenis.nominal_default = 0 THEN 'LUNAS' ELSE 'BELUM_BAYAR' END
      FROM sasaran t
      ORDER BY t.id_siswa
      ON CONFLICT (id_siswa, id_jenis_tagihan, id_semester, bulan) WHERE status_tagihan <> 'BATAL' DO NOTHING
      RETURNING 1
    )
    SELECT (SELECT count(*) FROM baru)::integer, (SELECT count(*) FROM sasaran)::integer INTO v_dibuat, v_sasaran;
  EXCEPTION WHEN OTHERS THEN
    PERFORM set_config('app.skip_kartu_trigger', '', true);
    RAISE;
  END;
  PERFORM set_config('app.skip_kartu_trigger', '', true);

  IF v_dibuat > 0 THEN
    PERFORM sp_generate_hak_akses(p.id) FROM periode_ujian p WHERE p.is_active;
  END IF;

  RETURN QUERY SELECT v_dibuat, v_sasaran - v_dibuat;
END $$;

-- ─── 6. Diskon (USL-023 butir 1) ───────────────────────────────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION sp_ubah_diskon(p_id_tagihan uuid, p_diskon numeric, p_alasan text) RETURNS tagihan_spp
LANGUAGE plpgsql SECURITY DEFINER SET search_path FROM CURRENT AS $$
DECLARE
  v tagihan_spp;
  v_total numeric;
BEGIN
  IF NOT schema_yayasan.fn_actor_punya_role('BENDAHARA', 'ADMIN_JENJANG', 'SUPER_ADMIN') THEN
    RAISE EXCEPTION 'Hanya bendahara atau admin jenjang yang boleh mengubah diskon' USING ERRCODE = 'BT403';
  END IF;
  IF COALESCE(btrim(p_alasan), '') = '' THEN
    RAISE EXCEPTION 'Alasan perubahan diskon wajib diisi' USING ERRCODE = 'BT422';
  END IF;

  SELECT * INTO v FROM tagihan_spp WHERE id = p_id_tagihan FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Tagihan tidak ditemukan' USING ERRCODE = 'BT404';
  END IF;
  IF v.status_tagihan <> 'BELUM_BAYAR' OR v.total_dibayar <> 0 THEN
    RAISE EXCEPTION 'Diskon hanya bisa diubah sebelum ada pembayaran' USING ERRCODE = 'BT409';
  END IF;
  IF p_diskon IS NULL OR p_diskon < 0 OR p_diskon > v.nominal_tagihan THEN
    RAISE EXCEPTION 'Diskon harus antara 0 dan %', v.nominal_tagihan USING ERRCODE = 'BT422';
  END IF;

  v_total := v.nominal_tagihan - p_diskon;
  UPDATE tagihan_spp SET
    nominal_diskon = p_diskon,
    total_tagihan = v_total,
    sisa_tagihan = v_total,
    status_tagihan = CASE WHEN v_total = 0 THEN 'LUNAS' ELSE 'BELUM_BAYAR' END,
    catatan = p_alasan,
    updated_at = now()
  WHERE id = p_id_tagihan
  RETURNING * INTO v;
  RETURN v;
END $$;
