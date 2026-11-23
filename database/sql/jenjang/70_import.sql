-- database/sql/jenjang/70_import.sql (F2-07, Bayu). Rancangan: docs/02_arsitektur/spesifikasi-msbd/11-INTEGRASI-WEB.md §5, erd.md §8.4 D32.
-- Dijalankan `pnpm db:deploy` untuk tiap schema jenjang (nama objek tanpa prefiks; search_path dari ?schema=). IDEMPOTEN.
-- Alur ETL: unggah CSV -> import_baris (data jsonb) -> sp_validasi_import (set-based, galat per baris) -> sp_terapkan_import (MERGE).
-- Jenis yang didukung sekarang: SISWA (CSV) dan SISWA_DAPODIK (xlsx Dapodik, 71_import_dapodik.sql). Jenis lain (GURU, nilai, rapor historis) menambah pasangan fungsi sp_validasi_import_<jenis>
-- dan sp_terapkan_import_<jenis> lalu satu cabang di dua pemilih di bawah; tanpa itu pemilih menjawab BT422.
--
-- Semua fungsi SECURITY INVOKER dan memakai SET search_path FROM CURRENT: berjalan dengan hak siakad_app (DML tabel biasa dan
-- tabel yayasan), terkunci ke schema tempat dibuat. Kode galat BT409/BT422 diterjemahkan AllExceptionsFilter menjadi HTTP 409/422.
-- Catatan KEP-10 dan CLAUDE.md §4: fungsi ini tidak menyentuh tabel uang, status kartu, lock, atau nilai rapor.

-- ─── Tanggal teks dari Excel ────────────────────────────────────────────────────────────────────────────────────
-- '2013-09-16', '16/09/2013', ' 16 SEPTEMBER 2013'. NULL bila tidak terbaca (mis. 31-02-2013).
CREATE OR REPLACE FUNCTION fn_coba_tanggal(p text) RETURNS date
LANGUAGE plpgsql IMMUTABLE SET search_path FROM CURRENT AS $$
DECLARE
  s text := upper(btrim(p));
  bulan text[] := ARRAY['JANUARI', 'FEBRUARI', 'MARET', 'APRIL', 'MEI', 'JUNI', 'JULI', 'AGUSTUS',
                        'SEPTEMBER', 'OKTOBER', 'NOVEMBER', 'DESEMBER'];
  i int;
BEGIN
  IF s IS NULL OR s = '' THEN RETURN NULL; END IF;
  FOR i IN 1..12 LOOP s := replace(s, bulan[i], lpad(i::text, 2, '0')); END LOOP;
  s := btrim(regexp_replace(s, '[^0-9]+', '-', 'g'), '-');
  -- make_date menolak tanggal mustahil (31-02) dengan galat, yang ditangkap di bawah menjadi NULL.
  IF s ~ '^[0-9]{4}-[0-9]{1,2}-[0-9]{1,2}$' THEN
    RETURN make_date(split_part(s, '-', 1)::int, split_part(s, '-', 2)::int, split_part(s, '-', 3)::int);
  ELSIF s ~ '^[0-9]{1,2}-[0-9]{1,2}-[0-9]{4}$' THEN
    RETURN make_date(split_part(s, '-', 3)::int, split_part(s, '-', 2)::int, split_part(s, '-', 1)::int);
  END IF;
  RETURN NULL;
EXCEPTION WHEN others THEN
  RETURN NULL;
END $$;

-- Validasi usia masuk sekolah per jenjang terhadap 1 Juli tahun masuk (atau 1 Juli tahun berjalan bila kosong), BUG-076 / K-07.
-- Parameter sama dengan BATAS_USIA_JENJANG di packages/shared-types/src/siswa.ts: SD 5,5-12, SMP/MTS 11-15, SMA/SMK 14-21 tahun.
CREATE OR REPLACE FUNCTION fn_validasi_usia_siswa(p_tgl_lahir date, p_tahun_masuk text) RETURNS text
LANGUAGE plpgsql STABLE SET search_path FROM CURRENT AS $$
DECLARE
  v_schema text := current_schema();
  v_jenjang text := upper(replace(v_schema, 'schema_', ''));
  v_tm_teks text := btrim(COALESCE(p_tahun_masuk, ''));
  v_pakai_tm boolean := v_tm_teks ~ '^[0-9]{4}$';
  v_tahun_skrg int := extract(year FROM current_date)::int;
  v_tahun int := CASE WHEN v_pakai_tm THEN v_tm_teks::int ELSE v_tahun_skrg END;
  v_min_bulan int;
  v_maks_tahun int;
  v_label text;
  v_acuan date;
BEGIN
  IF p_tgl_lahir IS NULL THEN RETURN NULL; END IF;
  IF v_pakai_tm AND (v_tahun < 1990 OR v_tahun > v_tahun_skrg) THEN RETURN NULL; END IF;
  IF v_pakai_tm AND v_tahun < extract(year FROM p_tgl_lahir)::int THEN
    RETURN 'tanggal_lahir: tidak boleh sesudah tahun masuk (' || v_tahun || ')';
  END IF;
  IF v_schema = 'schema_sd' THEN
    v_min_bulan := 66; v_maks_tahun := 12; v_label := '5,5-12 tahun';
  ELSIF v_schema IN ('schema_smp', 'schema_mts') THEN
    v_min_bulan := 132; v_maks_tahun := 15; v_label := '11-15 tahun';
  ELSE
    v_min_bulan := 168; v_maks_tahun := 21; v_label := '14-21 tahun';
  END IF;
  v_acuan := make_date(v_tahun, 7, 1);
  IF p_tgl_lahir > (v_acuan - make_interval(months => v_min_bulan))::date THEN
    RETURN 'tanggal_lahir: usia terlalu muda untuk jenjang ' || v_jenjang || ' pada 1 Juli ' || v_tahun || ' (wajar ' || v_label || ')';
  END IF;
  IF p_tgl_lahir < (v_acuan - make_interval(years => v_maks_tahun))::date THEN
    RETURN 'tanggal_lahir: usia melampaui batas wajar jenjang ' || v_jenjang || ' pada 1 Juli ' || v_tahun || ' (wajar ' || v_label || ')';
  END IF;
  RETURN NULL;
END $$;

-- ─── SISWA: validasi set-based ──────────────────────────────────────────────────────────────────────────────────
-- Template baku (header tetap): nisn, nis, nama_lengkap, nama_panggilan, jenis_kelamin, tempat_lahir, tanggal_lahir, agama, tahun_masuk.
-- Wajib: nisn, nama_lengkap, jenis_kelamin, tanggal_lahir; nis wajib untuk siswa baru (kolom siswa.nis NOT NULL dan unik).
-- Siswa dikenali lewat NISN (unik di antara yang belum dihapus, KEP-04). Siswa baru mendapat akun SISWA dengan username = NISN
-- tanpa kata sandi (tidak bisa login sampai kata sandi diatur admin).
CREATE OR REPLACE FUNCTION sp_validasi_import_siswa(p_id_batch uuid) RETURNS jsonb
LANGUAGE plpgsql SET search_path FROM CURRENT AS $$
DECLARE v_total int; v_gagal int;
BEGIN
  UPDATE import_baris b SET galat = array_remove(ARRAY[
      CASE WHEN COALESCE(b.data ->> 'nisn', '') !~ '^[0-9]{10}$' THEN 'nisn: harus 10 digit angka' END,
      CASE WHEN btrim(COALESCE(b.data ->> 'nama_lengkap', '')) = '' THEN 'nama_lengkap: wajib diisi'
           WHEN length(btrim(b.data ->> 'nama_lengkap')) > 150 THEN 'nama_lengkap: maksimal 150 karakter' END,
      CASE WHEN upper(btrim(COALESCE(b.data ->> 'jenis_kelamin', ''))) NOT IN ('L', 'P') THEN 'jenis_kelamin: isi L atau P' END,
      CASE WHEN fn_coba_tanggal(b.data ->> 'tanggal_lahir') IS NULL THEN 'tanggal_lahir: format tidak dikenali'
           WHEN fn_coba_tanggal(b.data ->> 'tanggal_lahir') > current_date THEN 'tanggal_lahir: tidak boleh di masa depan'
           ELSE fn_validasi_usia_siswa(fn_coba_tanggal(b.data ->> 'tanggal_lahir'), b.data ->> 'tahun_masuk') END,
      CASE WHEN length(btrim(COALESCE(b.data ->> 'nama_panggilan', ''))) > 30 THEN 'nama_panggilan: maksimal 30 karakter' END,
      CASE WHEN length(btrim(COALESCE(b.data ->> 'tempat_lahir', ''))) > 100 THEN 'tempat_lahir: maksimal 100 karakter' END,
      CASE WHEN length(btrim(COALESCE(b.data ->> 'agama', ''))) > 20 THEN 'agama: maksimal 20 karakter' END,
      CASE WHEN btrim(COALESCE(b.data ->> 'tahun_masuk', '')) <> '' AND btrim(b.data ->> 'tahun_masuk') !~ '^[0-9]{4}$'
           THEN 'tahun_masuk: harus 4 digit angka'
           WHEN btrim(COALESCE(b.data ->> 'tahun_masuk', '')) ~ '^[0-9]{4}$'
                AND (btrim(b.data ->> 'tahun_masuk')::int < 1990 OR btrim(b.data ->> 'tahun_masuk')::int > extract(year FROM current_date)::int)
           THEN 'tahun_masuk: harus antara 1990 s.d. tahun ini' END,
      CASE WHEN length(btrim(COALESCE(b.data ->> 'nis', ''))) > 20 THEN 'nis: maksimal 20 karakter' END,
      -- NIS wajib untuk siswa baru (NISN belum ada di tabel siswa).
      CASE WHEN btrim(COALESCE(b.data ->> 'nis', '')) = ''
                AND NOT EXISTS (SELECT 1 FROM siswa t WHERE t.nisn = btrim(b.data ->> 'nisn') AND t.deleted_at IS NULL)
           THEN 'nis: wajib diisi untuk siswa baru' END,
      CASE WHEN d.kembar_nisn > 1 THEN 'nisn: muncul ' || d.kembar_nisn || ' kali di berkas ini' END,
      CASE WHEN d.kembar_nis > 1 THEN 'nis: muncul ' || d.kembar_nis || ' kali di berkas ini' END,
      -- NIS milik siswa lain (NISN berbeda) menabrak ux_siswa_nis saat diterapkan.
      CASE WHEN btrim(COALESCE(b.data ->> 'nis', '')) <> '' AND EXISTS (
             SELECT 1 FROM siswa t WHERE t.nis = btrim(b.data ->> 'nis') AND t.deleted_at IS NULL
               AND t.nisn IS DISTINCT FROM btrim(b.data ->> 'nisn'))
           THEN 'nis: sudah dipakai siswa lain' END,
      -- Siswa baru memakai NISN sebagai username: tidak boleh sudah dipakai akun aktif mana pun.
      CASE WHEN NOT EXISTS (SELECT 1 FROM siswa t WHERE t.nisn = btrim(b.data ->> 'nisn') AND t.deleted_at IS NULL)
                AND EXISTS (SELECT 1 FROM schema_yayasan.users u WHERE u.username = btrim(b.data ->> 'nisn') AND u.deleted_at IS NULL)
           THEN 'nisn: sudah dipakai sebagai username akun lain' END
    ], NULL)
  FROM (SELECT id,
               COUNT(*) OVER (PARTITION BY btrim(data ->> 'nisn')) AS kembar_nisn,
               CASE WHEN btrim(COALESCE(data ->> 'nis', '')) = '' THEN 0
                    ELSE COUNT(*) OVER (PARTITION BY btrim(data ->> 'nis')) END AS kembar_nis
        FROM import_baris WHERE id_batch = p_id_batch) d
  WHERE b.id = d.id;

  SELECT COUNT(*), COUNT(*) FILTER (WHERE cardinality(galat) > 0) INTO v_total, v_gagal
  FROM import_baris WHERE id_batch = p_id_batch;
  RETURN jsonb_build_object('total', v_total, 'gagal', v_gagal);
END $$;

-- ─── SISWA: baris valid dalam bentuk siap pakai ──────────────────────────────────────────────────────────────────
-- Dipakai beberapa pernyataan di sp_terapkan_import_siswa. Tidak memakai tabel TEMP: siakad_app tidak punya hak TEMP
-- (dicabut oleh REVOKE ALL ON DATABASE ... FROM PUBLIC di database/bootstrap/00_bootstrap.sql:81, lalu hanya CONNECT
-- yang diberikan ke role aplikasi). id_user_baru diturunkan dari (schema, batch, NISN), jadi sama di setiap pemanggilan.
CREATE OR REPLACE FUNCTION fn_import_siswa_sumber(p_id_batch uuid)
RETURNS TABLE (nisn text, nis text, nama_lengkap text, nama_panggilan text, jenis_kelamin text, tempat_lahir text,
               tanggal_lahir date, agama text, tahun_masuk text, id_user_baru uuid)
LANGUAGE sql STABLE SET search_path FROM CURRENT AS $$
  SELECT btrim(b.data ->> 'nisn'), NULLIF(btrim(b.data ->> 'nis'), ''),
         initcap(btrim(b.data ->> 'nama_lengkap')),
         NULLIF(initcap(btrim(b.data ->> 'nama_panggilan')), ''),
         upper(btrim(b.data ->> 'jenis_kelamin')),
         NULLIF(btrim(b.data ->> 'tempat_lahir'), ''),
         fn_coba_tanggal(b.data ->> 'tanggal_lahir'),
         NULLIF(upper(btrim(b.data ->> 'agama')), ''),
         NULLIF(btrim(b.data ->> 'tahun_masuk'), ''),
         -- UUID RFC 4122 (bit versi 4 dan varian 8) agar lolos ParseUUIDPipe di /users/:id; tetap deterministik.
         overlay(overlay(md5('siakad-import:' || current_schema() || ':' || p_id_batch || ':' || btrim(b.data ->> 'nisn'))
                 placing '4' from 13) placing '8' from 17)::uuid
  FROM import_baris b WHERE b.id_batch = p_id_batch AND cardinality(b.galat) = 0
$$;

-- ─── SISWA: terapkan baris valid dengan MERGE (PostgreSQL 15+) ───────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION sp_terapkan_import_siswa(p_id_batch uuid) RETURNS jsonb
LANGUAGE plpgsql SET search_path FROM CURRENT AS $$
DECLARE v_baru int; v_total int; v_lewati int; v_jenjang text := upper(replace(current_schema(), 'schema_', ''));
BEGIN
  SELECT COUNT(*) INTO v_baru FROM fn_import_siswa_sumber(p_id_batch) s
  WHERE NOT EXISTS (SELECT 1 FROM siswa t WHERE t.nisn = s.nisn AND t.deleted_at IS NULL);
  SELECT COUNT(*) INTO v_lewati FROM import_baris WHERE id_batch = p_id_batch AND cardinality(galat) > 0;

  -- Akun untuk siswa baru: users (tanpa kata sandi), role SISWA di jenjang ini, akses jenjang utama.
  INSERT INTO schema_yayasan.users (id, username, nama_lengkap, auth_provider, is_active)
  SELECT s.id_user_baru, s.nisn, s.nama_lengkap, 'LOCAL', true FROM fn_import_siswa_sumber(p_id_batch) s
  WHERE NOT EXISTS (SELECT 1 FROM siswa t WHERE t.nisn = s.nisn AND t.deleted_at IS NULL);
  INSERT INTO schema_yayasan.user_roles (id_user, id_role, id_unit_jenjang)
  SELECT s.id_user_baru, r.id, un.id
  FROM fn_import_siswa_sumber(p_id_batch) s
  JOIN schema_yayasan.roles r ON r.nama_role = 'SISWA'
  JOIN schema_yayasan.unit_jenjang un ON un.kode_jenjang = v_jenjang
  WHERE NOT EXISTS (SELECT 1 FROM siswa t WHERE t.nisn = s.nisn AND t.deleted_at IS NULL);
  INSERT INTO schema_yayasan.user_jenjang_access (id_user, id_unit_jenjang, is_primary)
  SELECT s.id_user_baru, un.id, true
  FROM fn_import_siswa_sumber(p_id_batch) s
  JOIN schema_yayasan.unit_jenjang un ON un.kode_jenjang = v_jenjang
  WHERE NOT EXISTS (SELECT 1 FROM siswa t WHERE t.nisn = s.nisn AND t.deleted_at IS NULL);

  -- BUG-021: koreksi nama siswa yang sudah ada ikut ke akunnya, sama seperti PATCH /siswa/:id (akun-siswa.service.ts
  -- ubahProfil). Dijalankan sebelum MERGE, jadi hanya mengenai siswa lama; akun siswa baru sudah dibuat dengan nama dari berkas.
  UPDATE schema_yayasan.users u SET nama_lengkap = s.nama_lengkap, updated_at = now()
  FROM fn_import_siswa_sumber(p_id_batch) s
  JOIN siswa t ON t.nisn = s.nisn AND t.deleted_at IS NULL
  WHERE u.id = t.id_user AND u.deleted_at IS NULL AND u.nama_lengkap IS DISTINCT FROM s.nama_lengkap;

  MERGE INTO siswa t
  USING fn_import_siswa_sumber(p_id_batch) s ON t.nisn = s.nisn AND t.deleted_at IS NULL
  WHEN MATCHED THEN UPDATE SET
    nis = COALESCE(s.nis, t.nis), nama_lengkap = s.nama_lengkap,
    nama_panggilan = COALESCE(s.nama_panggilan, t.nama_panggilan), jenis_kelamin = s.jenis_kelamin,
    tempat_lahir = COALESCE(s.tempat_lahir, t.tempat_lahir), tanggal_lahir = s.tanggal_lahir,
    agama = COALESCE(s.agama, t.agama), tahun_masuk = COALESCE(s.tahun_masuk, t.tahun_masuk), updated_at = now()
  WHEN NOT MATCHED THEN INSERT (id_user, nisn, nis, nama_lengkap, nama_panggilan, jenis_kelamin, tempat_lahir, tanggal_lahir,
                                agama, status_siswa, tahun_masuk)
    VALUES (s.id_user_baru, s.nisn, s.nis, s.nama_lengkap, s.nama_panggilan, s.jenis_kelamin, s.tempat_lahir, s.tanggal_lahir,
            s.agama, 'AKTIF', s.tahun_masuk);
  GET DIAGNOSTICS v_total = ROW_COUNT;

  RETURN jsonb_build_object('ditambah', v_baru, 'diperbarui', v_total - v_baru, 'dilewati', v_lewati);
END $$;

-- ─── Pemilih per jenis ──────────────────────────────────────────────────────────────────────────────────────────
-- Validasi boleh diulang selama batch belum diterapkan. Status dan jumlah baris diperbarui di sini, bukan di fungsi per jenis.
CREATE OR REPLACE FUNCTION sp_validasi_import(p_id_batch uuid) RETURNS jsonb
LANGUAGE plpgsql SET search_path FROM CURRENT AS $$
DECLARE v_jenis varchar; v_status varchar; v_hasil jsonb;
BEGIN
  SELECT jenis, status INTO v_jenis, v_status FROM import_batch WHERE id = p_id_batch FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Batch impor tidak ditemukan' USING ERRCODE = 'BT404';
  END IF;
  IF v_status NOT IN ('DIUNGGAH', 'DIVALIDASI') THEN
    RAISE EXCEPTION 'Batch berstatus % tidak dapat divalidasi', v_status USING ERRCODE = 'BT409';
  END IF;
  CASE v_jenis
    WHEN 'SISWA' THEN v_hasil := sp_validasi_import_siswa(p_id_batch);
    WHEN 'SISWA_DAPODIK' THEN v_hasil := sp_validasi_import_siswa_dapodik(p_id_batch);  -- 71_import_dapodik.sql
    ELSE RAISE EXCEPTION 'Jenis impor % belum didukung', v_jenis USING ERRCODE = 'BT422';
  END CASE;
  UPDATE import_batch SET status = 'DIVALIDASI', total_baris = (v_hasil ->> 'total')::int,
         baris_gagal = (v_hasil ->> 'gagal')::int, updated_at = now()
  WHERE id = p_id_batch;
  RETURN v_hasil;
END $$;

-- Satu impor per jenjang pada satu waktu: MERGE di READ COMMITTED bisa bentrok unik bila dua impor berjalan paralel.
-- Seluruh penerapan satu transaksi: gagal di tengah = tidak ada yang masuk, status tetap DIVALIDASI.
CREATE OR REPLACE FUNCTION sp_terapkan_import(p_id_batch uuid) RETURNS jsonb
LANGUAGE plpgsql SET search_path FROM CURRENT AS $$
DECLARE v_jenis varchar; v_status varchar; v_hasil jsonb;
BEGIN
  PERFORM pg_advisory_xact_lock(hashtextextended('import:' || current_schema(), 0));
  SELECT jenis, status INTO v_jenis, v_status FROM import_batch WHERE id = p_id_batch FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Batch impor tidak ditemukan' USING ERRCODE = 'BT404';
  END IF;
  IF v_status IS DISTINCT FROM 'DIVALIDASI' THEN
    RAISE EXCEPTION 'Batch belum divalidasi atau sudah diterapkan' USING ERRCODE = 'BT409';
  END IF;
  BEGIN
    CASE v_jenis
      WHEN 'SISWA' THEN v_hasil := sp_terapkan_import_siswa(p_id_batch);
      WHEN 'SISWA_DAPODIK' THEN v_hasil := sp_terapkan_import_siswa_dapodik(p_id_batch);  -- 71_import_dapodik.sql
      ELSE RAISE EXCEPTION 'Jenis impor % belum didukung', v_jenis USING ERRCODE = 'BT422';
    END CASE;
  EXCEPTION WHEN unique_violation THEN
    -- Data berubah antara validasi dan penerapan (mis. NIS atau username dipakai pihak lain). Validasi ulang lalu coba lagi.
    RAISE EXCEPTION 'Data berubah sejak divalidasi (nilai unik bentrok). Validasi ulang batch lalu terapkan lagi' USING ERRCODE = 'BT409';
  END;
  UPDATE import_batch SET status = 'DITERAPKAN', updated_at = now() WHERE id = p_id_batch;
  RETURN v_hasil;
END $$;

-- siakad_app tidak mendapat EXECUTE otomatis (default privileges mencabut dari PUBLIC, 95_grants.sql). Fungsi per jenis ikut
-- diberi hak karena dipanggil pemilih sebagai siakad_app (SECURITY INVOKER).
DO $grant$
DECLARE s text := current_schema();
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'siakad_app') THEN
    EXECUTE format('GRANT EXECUTE ON FUNCTION %1$I.fn_coba_tanggal(text), %1$I.fn_validasi_usia_siswa(date, text), %1$I.sp_validasi_import(uuid), %1$I.sp_terapkan_import(uuid), '
                   '%1$I.sp_validasi_import_siswa(uuid), %1$I.sp_terapkan_import_siswa(uuid), %1$I.fn_import_siswa_sumber(uuid) TO siakad_app', s);
  END IF;
END
$grant$;
