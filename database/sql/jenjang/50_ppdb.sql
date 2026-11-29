-- database/sql/jenjang/50_ppdb.sql (F3-05, Yosua; fungsi definer baru diusulkan di USL-015). Dijalankan untuk tiap schema jenjang oleh
-- deploy.mjs (search_path dari ?schema=). IDEMPOTEN. Hak EXECUTE diberikan 95_grants.sql.
--
-- sp_finalisasi_ppdb: pendaftar DITERIMA menjadi siswa dalam SATU transaksi: users (+ role SISWA + akses jenjang), siswa, orang_tua,
-- siswa_ortu, lalu status pendaftar -> DAFTAR_ULANG dan satu baris audit. Dua client Prisma tidak bisa berbagi transaksi
-- (CLAUDE.md §2.4), jadi atomisitas lintas schema_yayasan dan schema jenjang hanya bisa dijamin di sini.
--
-- SECURITY DEFINER: aktor dibatasi ke SUPER_ADMIN/ADMIN_JENJANG lewat fn_actor_punya_role (diisi TenantPrisma.transaksi); BT403 jika
-- bukan. Jenjang diambil dari nama schema (schema_smktr -> SMKTR), tidak dari argumen, jadi pendaftar jenjang lain ditolak.
-- Akun dibuat TANPA kata sandi (username = NISN, USL-010): sandi awal dan aktivasi menunggu USL-012, seperti AkunSiswaService.
CREATE UNIQUE INDEX IF NOT EXISTS ux_siswa_ppdb_pendaftar
  ON siswa (id_ppdb_pendaftar) WHERE deleted_at IS NULL AND id_ppdb_pendaftar IS NOT NULL;

CREATE OR REPLACE FUNCTION sp_finalisasi_ppdb(p_id_pendaftar uuid, p_nis text, p_nisn text DEFAULT NULL)
RETURNS TABLE (id_siswa uuid, id_user uuid, nis text, nisn text, jumlah_orang_tua integer)
LANGUAGE plpgsql SECURITY DEFINER SET search_path FROM CURRENT AS $$
DECLARE
  v_jenjang text := upper(substr(current_schema(), 8));
  p record;
  v_nis text := btrim(COALESCE(p_nis, ''));
  v_nisn text;
  v_user uuid;
  v_siswa uuid;
  v_ortu uuid;
  v_n integer := 0;
  v_utama boolean := true;
  o record;
BEGIN
  IF NOT schema_yayasan.fn_actor_punya_role('SUPER_ADMIN', 'ADMIN_JENJANG') THEN
    RAISE EXCEPTION 'Hanya SUPER_ADMIN atau ADMIN_JENJANG yang dapat memfinalisasi pendaftar' USING ERRCODE = 'BT403';
  END IF;

  -- Kunci baris pendaftar: dua finalisasi bersamaan menunggu, lalu yang kedua melihat status DAFTAR_ULANG.
  SELECT pd.*, per.tahun_ajaran, un.kode_jenjang INTO p
  FROM schema_yayasan.ppdb_pendaftar pd
  JOIN schema_yayasan.ppdb_periode per ON per.id = pd.id_ppdb_periode
  JOIN schema_yayasan.unit_jenjang un ON un.id = per.id_unit_jenjang
  WHERE pd.id = p_id_pendaftar
  FOR UPDATE OF pd;

  IF NOT FOUND OR p.kode_jenjang <> v_jenjang THEN
    RAISE EXCEPTION 'Pendaftar tidak ditemukan di jenjang ini' USING ERRCODE = 'BT404';
  END IF;
  IF EXISTS (SELECT 1 FROM siswa s WHERE s.id_ppdb_pendaftar = p.id) THEN
    RAISE EXCEPTION 'Pendaftar ini sudah difinalisasi menjadi siswa' USING ERRCODE = 'BT409';
  END IF;
  IF p.status_pendaftaran <> 'DITERIMA' THEN
    RAISE EXCEPTION 'Hanya pendaftar berstatus DITERIMA yang dapat difinalisasi (status saat ini: %)', p.status_pendaftaran
      USING ERRCODE = 'BT409';
  END IF;

  IF p.jenis_kelamin IS NULL THEN
    RAISE EXCEPTION 'Jenis kelamin pendaftar belum diisi' USING ERRCODE = 'BT422';
  END IF;
  IF v_nis = '' OR length(v_nis) > 20 THEN
    RAISE EXCEPTION 'NIS wajib diisi (maksimal 20 karakter)' USING ERRCODE = 'BT422';
  END IF;
  v_nisn := COALESCE(NULLIF(btrim(COALESCE(p_nisn, '')), ''), p.nisn);
  IF v_nisn IS NULL OR v_nisn !~ '^[0-9]{10}$' THEN
    RAISE EXCEPTION 'NISN 10 digit wajib ada: menjadi username akun siswa (USL-010). Isi NISN saat finalisasi' USING ERRCODE = 'BT422';
  END IF;

  IF EXISTS (SELECT 1 FROM siswa s WHERE s.nisn = v_nisn AND s.deleted_at IS NULL) THEN
    RAISE EXCEPTION 'NISN % sudah terdaftar sebagai siswa', v_nisn USING ERRCODE = 'BT409';
  END IF;
  IF EXISTS (SELECT 1 FROM siswa s WHERE s.nis = v_nis AND s.deleted_at IS NULL) THEN
    RAISE EXCEPTION 'NIS % sudah dipakai siswa lain', v_nis USING ERRCODE = 'BT409';
  END IF;
  IF EXISTS (SELECT 1 FROM schema_yayasan.users u WHERE u.username = v_nisn AND u.deleted_at IS NULL) THEN
    RAISE EXCEPTION 'NISN % sudah memiliki akun (mungkin siswa di jenjang lain)', v_nisn USING ERRCODE = 'BT409';
  END IF;

  INSERT INTO schema_yayasan.users (username, nama_lengkap, auth_provider, is_active)
  VALUES (v_nisn, p.nama_lengkap, 'LOCAL', true)
  RETURNING id INTO v_user;

  INSERT INTO schema_yayasan.user_roles (id_user, id_role, id_unit_jenjang)
  SELECT v_user, r.id, un.id
  FROM schema_yayasan.roles r JOIN schema_yayasan.unit_jenjang un ON un.kode_jenjang = v_jenjang
  WHERE r.nama_role = 'SISWA';
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Role SISWA atau unit jenjang % belum ada di schema_yayasan', v_jenjang USING ERRCODE = 'BT422';
  END IF;
  INSERT INTO schema_yayasan.user_jenjang_access (id_user, id_unit_jenjang, is_primary)
  SELECT v_user, un.id, true FROM schema_yayasan.unit_jenjang un WHERE un.kode_jenjang = v_jenjang;

  INSERT INTO siswa (id_user, nisn, nis, nama_lengkap, tempat_lahir, tanggal_lahir, jenis_kelamin, agama, alamat,
                     status_siswa, tahun_masuk, id_ppdb_pendaftar)
  VALUES (v_user, v_nisn, v_nis, p.nama_lengkap, p.tempat_lahir, p.tanggal_lahir, p.jenis_kelamin, p.agama, p.alamat,
          'AKTIF', left(p.tahun_ajaran, 4), p.id)
  RETURNING id INTO v_siswa;

  -- Formulir PPDB hanya memuat ayah dan ibu, dengan satu nomor HP bersama. Wali utama = ayah bila ada, selain itu ibu
  -- (aturan tepat satu wali utama dijaga aplikasi, bukan indeks). Admin bisa mengganti lewat PUT /siswa/:id/orang-tua.
  FOR o IN
    SELECT * FROM (VALUES
      (1, 'AYAH', p.nama_ayah, p.pekerjaan_ayah),
      (2, 'IBU',  p.nama_ibu,  p.pekerjaan_ibu)
    ) AS t(urut, hubungan, nama, pekerjaan)
    WHERE NULLIF(btrim(COALESCE(t.nama, '')), '') IS NOT NULL
    ORDER BY urut
  LOOP
    INSERT INTO orang_tua (nama_lengkap, hubungan, pekerjaan, no_hp, alamat)
    VALUES (btrim(o.nama), o.hubungan, o.pekerjaan, p.no_hp_ortu, p.alamat)
    RETURNING id INTO v_ortu;
    INSERT INTO siswa_ortu (id_siswa, id_orang_tua, hubungan, is_wali_utama)
    VALUES (v_siswa, v_ortu, o.hubungan, v_utama);
    v_utama := false;
    v_n := v_n + 1;
  END LOOP;

  UPDATE schema_yayasan.ppdb_pendaftar SET status_pendaftaran = 'DAFTAR_ULANG', updated_at = now() WHERE id = p.id;

  -- Audit eksplisit agar transaksi finalisasi lintas schema punya jejak FINALISASI berikut aktor, ip, dan id target.
  INSERT INTO schema_yayasan.audit_log (id_user, aksi, modul, tabel_target, id_record_target, data_sesudah, ip_address)
  VALUES (schema_yayasan.fn_actor_id(), 'FINALISASI', 'ppdb', 'ppdb_pendaftar', p.id,
          jsonb_build_object('id_siswa', v_siswa, 'id_user', v_user, 'jenjang', v_jenjang),
          NULLIF(current_setting('app.actor_ip', true), ''));

  RETURN QUERY SELECT v_siswa, v_user, v_nis, v_nisn, v_n;
END
$$;
