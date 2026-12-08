-- database/sql/jenjang/24_kenaikan.sql (F5-01 bagian kenaikan, Vasha; sprint MVP). Rancangan: API_AND_DB_LOGIC.md §3.5,
-- spesifikasi-msbd/04 §4. Dijalankan `pnpm db:deploy` setelah 06_kurikulum.sql untuk tiap schema jenjang. IDEMPOTEN.
--
-- Isi:
--   a) sp_kenaikan_kelas, sp_salin_rombel_semester  : sesuai blueprint (POST /kelas/kenaikan, POST /kelas/salin-semester).
--   b) Penjaga data penempatan                       : UNIQUE (id_rombel, nomor_urut); rombel.jumlah_siswa dijaga trigger.
--   c) KENAIKAN SERENTAK SAAT NAIK SEMESTER (K-14 / BUG-053 Opsi 1, PR #280; menggantikan pemicu instan KEP-21):
--      Saat rapor siswa DISETUJUI, rapor terkunci & PDF terbit tetapi siswa tetap AKTIF di rombel semester berjalan sehingga guru/wali
--      masih dapat menyelesaikan nilai, absensi, dan tagihan semester berjalan. Begitu seluruh rapor selesai dan Admin menjalankan
--      Naik Semester (sp_naik_semester / PRM-16 / BUG-112), seluruh siswa dipindahkan serentak dalam satu transaksi:
--        semester ganjil -> rombel semester genap tahun ajaran yang sama (kelas sama, rombel & jadwal disalin bila belum ada);
--        semester genap  -> NAIK: kelas tingkat+1 di semester ganjil tahun ajaran berikutnya; TINGGAL: kelas yang sama;
--                           LULUS: siswa.status_siswa = 'LULUS'.
--      Kelas dan rombel tujuan dibuat otomatis bila belum ada. Semester lama otomatis terkunci baca saja (30_lock_guard.sql, BUG-114).
--      Fungsi manual blueprint (a) tetap ada untuk koreksi atau proses massal.
-- Semua fungsi SECURITY INVOKER (tabel yang disentuh tidak termasuk kolom terlindungi, CLAUDE.md §7.3 no. 8). EXECUTE untuk
-- siakad_app di 95_grants.sql (daftar sprint MVP), termasuk helper yang dipanggil dari trigger.
-- Uji: database/tests/24_kenaikan.sql.

-- ═══ b) Penjaga data penempatan ════════════════════════════════════════════════════════════════════════════════════════
-- spesifikasi-msbd/04 §4: nomor urut unik per rombel.
CREATE UNIQUE INDEX IF NOT EXISTS ux_penempatan_nomor_urut ON penempatan_siswa (id_rombel, nomor_urut) WHERE nomor_urut IS NOT NULL;

-- rombel.jumlah_siswa = jumlah penempatan AKTIF, apa pun jalur penulisnya (API, fungsi kenaikan, seed). Service yang sudah
-- menghitung ulang dengan count tetap aman: hasilnya sama. Statement-level + transition table: satu UPDATE per pernyataan.
-- Cabang per TG_OP: PL/pgSQL baru menyiapkan kueri saat cabangnya dijalankan, jadi tabel_lama tidak dirujuk pada INSERT.
CREATE OR REPLACE FUNCTION trg_penempatan_jumlah_siswa() RETURNS trigger
LANGUAGE plpgsql SET search_path FROM CURRENT AS $$
BEGIN
  IF current_setting('app.tunda_jumlah_siswa', true) = 'on' THEN
    RETURN NULL;
  END IF;
  IF TG_OP = 'INSERT' THEN
    UPDATE rombel r SET jumlah_siswa = (SELECT count(*) FROM penempatan_siswa p WHERE p.id_rombel = r.id AND p.status = 'AKTIF')
    WHERE r.id IN (SELECT id_rombel FROM tabel_baru);
  ELSIF TG_OP = 'DELETE' THEN
    UPDATE rombel r SET jumlah_siswa = (SELECT count(*) FROM penempatan_siswa p WHERE p.id_rombel = r.id AND p.status = 'AKTIF')
    WHERE r.id IN (SELECT id_rombel FROM tabel_lama);
  ELSE
    UPDATE rombel r SET jumlah_siswa = (SELECT count(*) FROM penempatan_siswa p WHERE p.id_rombel = r.id AND p.status = 'AKTIF')
    WHERE r.id IN (SELECT id_rombel FROM tabel_baru UNION SELECT id_rombel FROM tabel_lama);
  END IF;
  RETURN NULL;
END $$;

CREATE OR REPLACE TRIGGER trg_penempatan_jumlah_siswa_ins AFTER INSERT ON penempatan_siswa
REFERENCING NEW TABLE AS tabel_baru FOR EACH STATEMENT EXECUTE FUNCTION trg_penempatan_jumlah_siswa();
CREATE OR REPLACE TRIGGER trg_penempatan_jumlah_siswa_upd AFTER UPDATE ON penempatan_siswa
REFERENCING OLD TABLE AS tabel_lama NEW TABLE AS tabel_baru FOR EACH STATEMENT EXECUTE FUNCTION trg_penempatan_jumlah_siswa();
CREATE OR REPLACE TRIGGER trg_penempatan_jumlah_siswa_del AFTER DELETE ON penempatan_siswa
REFERENCING OLD TABLE AS tabel_lama FOR EACH STATEMENT EXECUTE FUNCTION trg_penempatan_jumlah_siswa();

-- ═══ a) Blueprint: kenaikan manual per rombel dan salin rombel semester ════════════════════════════════════════════════
-- Dipanggil service dalam transaksi SERIALIZABLE + retry (spesifikasi-msbd/06 §2).
CREATE OR REPLACE FUNCTION sp_kenaikan_kelas(p_id_rombel_asal uuid, p_id_rombel_naik uuid, p_id_rombel_tinggal uuid)
RETURNS jsonb
LANGUAGE plpgsql SET search_path FROM CURRENT AS $$
DECLARE
  v_asal rombel; v_row record; v_tujuan uuid;
  v_ok int := 0; v_gagal jsonb := '[]'::jsonb;
BEGIN
  SELECT * INTO v_asal FROM rombel WHERE id = p_id_rombel_asal FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Rombel asal tidak ditemukan' USING ERRCODE = 'BT404'; END IF;

  IF EXISTS (
    SELECT 1 FROM penempatan_siswa ps
    LEFT JOIN rapor_catatan rc ON rc.id_siswa = ps.id_siswa AND rc.id_semester = v_asal.id_semester
    WHERE ps.id_rombel = p_id_rombel_asal AND ps.status = 'AKTIF'
      AND (rc.status_rapor IS DISTINCT FROM 'DISETUJUI' OR rc.keputusan IS NULL)
  ) THEN
    RAISE EXCEPTION 'Masih ada rapor yang belum disetujui atau belum berisi keputusan kenaikan' USING ERRCODE = 'BT422';
  END IF;

  -- Kunci rombel tujuan berurutan id agar dua wali kelas yang menaikkan ke rombel sama tidak deadlock.
  PERFORM 1 FROM rombel WHERE id IN (p_id_rombel_naik, p_id_rombel_tinggal) ORDER BY id FOR UPDATE;

  -- Tunda trigger per-baris agar penghitungan rombel.jumlah_siswa cukup sekali sesudah loop selesai.
  PERFORM set_config('app.tunda_jumlah_siswa', 'on', true);
  FOR v_row IN
    SELECT ps.id AS id_penempatan, ps.id_siswa, rc.keputusan
    FROM penempatan_siswa ps
    JOIN rapor_catatan rc ON rc.id_siswa = ps.id_siswa AND rc.id_semester = v_asal.id_semester
    WHERE ps.id_rombel = p_id_rombel_asal AND ps.status = 'AKTIF'
    ORDER BY ps.nomor_urut
  LOOP
    BEGIN  -- blok EXCEPTION = savepoint: satu siswa gagal tidak membatalkan yang lain
      IF v_row.keputusan = 'LULUS' THEN
        UPDATE siswa SET status_siswa = 'LULUS', updated_at = now() WHERE id = v_row.id_siswa;
      ELSE
        v_tujuan := CASE v_row.keputusan WHEN 'NAIK' THEN p_id_rombel_naik WHEN 'TINGGAL' THEN p_id_rombel_tinggal END;
        IF v_tujuan IS NULL THEN
          RAISE EXCEPTION 'Rombel tujuan untuk keputusan % tidak diisi', v_row.keputusan USING ERRCODE = 'BT422';
        END IF;
        INSERT INTO penempatan_siswa (id_siswa, id_rombel, nomor_urut, status)
        VALUES (v_row.id_siswa, v_tujuan,
                (SELECT COALESCE(MAX(nomor_urut), 0) + 1 FROM penempatan_siswa WHERE id_rombel = v_tujuan), 'AKTIF');
      END IF;
      UPDATE penempatan_siswa SET status = 'SELESAI', updated_at = now() WHERE id = v_row.id_penempatan;
      v_ok := v_ok + 1;
    EXCEPTION
      -- Galat konkurensi harus naik ke service supaya seluruh transaksi diulang, bukan ditelan.
      WHEN serialization_failure OR deadlock_detected THEN
        PERFORM set_config('app.tunda_jumlah_siswa', '', true);
        RAISE;
      WHEN OTHERS THEN
        v_gagal := v_gagal || jsonb_build_object('id_siswa', v_row.id_siswa, 'alasan', SQLERRM);
    END;
  END LOOP;
  PERFORM set_config('app.tunda_jumlah_siswa', '', true);

  UPDATE rombel r
  SET jumlah_siswa = agg.jml
  FROM (
    SELECT r2.id, COALESCE((SELECT count(*) FROM penempatan_siswa p WHERE p.id_rombel = r2.id AND p.status = 'AKTIF'), 0)::int AS jml
    FROM rombel r2
    WHERE r2.id IN (p_id_rombel_asal, p_id_rombel_naik, p_id_rombel_tinggal)
  ) agg
  WHERE r.id = agg.id AND r.jumlah_siswa IS DISTINCT FROM agg.jml;

  RETURN jsonb_build_object('diproses', v_ok, 'gagal', v_gagal);
END $$;

-- BUG-082 (ACC-3): salin jadwal pelajaran satu rombel ke rombel padanannya di semester lain. Pengampu dicocokkan per (guru, mapel) pada
-- rombel tujuan; slot jam dan ruang mengikuti jadwal asal. Idempoten: baris yang bentrok dengan jadwal yang sudah ada (unique guru, rombel,
-- ruang per slot) dilewati, jadi aman dipanggil ulang. Mengembalikan jumlah baris jadwal yang tersalin.
CREATE OR REPLACE FUNCTION sp_salin_jadwal_rombel(p_id_rombel_asal uuid, p_id_rombel_tujuan uuid) RETURNS integer
LANGUAGE plpgsql SET search_path FROM CURRENT AS $$
DECLARE v_n integer;
BEGIN
  IF COALESCE(current_setting('app.slot_sudah_disalin', true), '') <> 'on' THEN
    PERFORM sp_salin_slot_semester((SELECT id_semester FROM rombel WHERE id = p_id_rombel_asal), (SELECT id_semester FROM rombel WHERE id = p_id_rombel_tujuan));
  END IF;
  INSERT INTO jadwal_pelajaran (id_semester, id_pengampu, id_guru, id_rombel, id_slot_jam, id_ruangan)
  SELECT rt.id_semester, pt.id, pt.id_guru, rt.id, st.id, j.id_ruangan
  FROM jadwal_pelajaran j
  JOIN slot_jam sa ON sa.id = j.id_slot_jam
  JOIN pengampu_mapel pa ON pa.id = j.id_pengampu
  JOIN rombel rt ON rt.id = p_id_rombel_tujuan
  -- BUG-098: jam bel per semester, jadi slot dipadankan menurut (hari, jam_ke) di semester tujuan.
  JOIN slot_jam st ON st.id_semester = rt.id_semester AND st.hari = sa.hari AND st.jam_ke = sa.jam_ke AND st.jenis = 'PELAJARAN'
  JOIN pengampu_mapel pt ON pt.id_rombel = rt.id AND pt.id_mata_pelajaran = pa.id_mata_pelajaran AND pt.id_guru = pa.id_guru AND pt.is_active
  WHERE j.id_rombel = p_id_rombel_asal
    -- Bentrok dengan jadwal yang sudah ada dilewati lewat NOT EXISTS, bukan ON CONFLICT: unique guru dan rombel DEFERRABLE (BUG-096)
    -- tidak boleh menjadi arbiter ON CONFLICT.
    AND NOT EXISTS (
      SELECT 1 FROM jadwal_pelajaran x
      WHERE x.id_semester = rt.id_semester AND x.id_slot_jam = st.id
        AND (x.id_guru = pt.id_guru OR x.id_rombel = rt.id OR (j.id_ruangan IS NOT NULL AND x.id_ruangan = j.id_ruangan))
    );
  GET DIAGNOSTICS v_n = ROW_COUNT;
  RETURN v_n;
END $$;

-- Salin jadwal semua rombel dari satu semester ke semester lain. Rombel dipadankan menurut (kelas, nama rombel). Dipanggil otomatis oleh
-- sp_salin_rombel_semester, dan manual lewat `POST /jadwal/salin` untuk rombel yang dibuat dengan cara lain (BUG-053).
CREATE OR REPLACE FUNCTION sp_salin_jadwal_semester(p_id_semester_asal uuid, p_id_semester_tujuan uuid) RETURNS jsonb
LANGUAGE plpgsql SET search_path FROM CURRENT AS $$
DECLARE v_rombel integer := 0; v_jadwal integer := 0; v_n integer; r record;
BEGIN
  IF p_id_semester_asal = p_id_semester_tujuan THEN
    RAISE EXCEPTION 'Semester asal dan tujuan tidak boleh sama' USING ERRCODE = 'BT422';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM semester WHERE id = p_id_semester_asal) OR NOT EXISTS (SELECT 1 FROM semester WHERE id = p_id_semester_tujuan) THEN
    RAISE EXCEPTION 'Semester tidak ditemukan' USING ERRCODE = 'BT404';
  END IF;
  -- BUG-098: jam bel semester tujuan disalin sekali di awal, lalu tandai agar sp_salin_jadwal_rombel tidak mengulang.
  PERFORM sp_salin_slot_semester(p_id_semester_asal, p_id_semester_tujuan);
  PERFORM set_config('app.slot_sudah_disalin', 'on', true);
  BEGIN
    FOR r IN
      SELECT ra.id AS asal, rt.id AS tujuan
      FROM rombel ra JOIN rombel rt ON rt.id_kelas = ra.id_kelas AND rt.nama_rombel = ra.nama_rombel AND rt.id_semester = p_id_semester_tujuan
      WHERE ra.id_semester = p_id_semester_asal
      ORDER BY ra.nama_rombel
    LOOP
      v_n := sp_salin_jadwal_rombel(r.asal, r.tujuan);
      v_rombel := v_rombel + 1;
      v_jadwal := v_jadwal + v_n;
    END LOOP;
  EXCEPTION WHEN OTHERS THEN
    PERFORM set_config('app.slot_sudah_disalin', '', true);
    RAISE;
  END;
  PERFORM set_config('app.slot_sudah_disalin', '', true);
  RETURN jsonb_build_object('rombel', v_rombel, 'jadwal', v_jadwal);
END $$;

-- Semester ganjil -> genap pada tahun ajaran yang sama: salin rombel, anggota, dan pengampu secara set-based.
-- PENYIMPANGAN dari spesifikasi-msbd/04 §4 (disengaja): rancangan memakai CREATE TEMP TABLE, padahal siakad_app tidak punya
-- hak TEMP (00_bootstrap.sql mencabut semua hak database dari PUBLIC), jadi fungsi itu gagal saat dipanggil aplikasi.
-- Diganti satu pernyataan dengan CTE pengubah data: peta id lama -> id baru dihitung sekali, keempat penulisan berbagi
-- snapshot yang sama, dan FK penempatan/pengampu ke rombel baru diperiksa di akhir pernyataan.
CREATE OR REPLACE FUNCTION sp_salin_rombel_semester(p_id_semester_asal uuid, p_id_semester_tujuan uuid) RETURNS jsonb
LANGUAGE plpgsql SET search_path FROM CURRENT AS $$
DECLARE v_rombel bigint; v_siswa bigint; v_pengampu bigint; v_jadwal bigint;
BEGIN
  IF EXISTS (SELECT 1 FROM rombel WHERE id_semester = p_id_semester_tujuan) THEN
    RAISE EXCEPTION 'Semester tujuan sudah punya rombel' USING ERRCODE = 'BT409';
  END IF;

  WITH peta AS (
    SELECT r.id AS id_lama, gen_random_uuid() AS id_baru FROM rombel r WHERE r.id_semester = p_id_semester_asal AND r.is_active
  ), ins_rombel AS (
    INSERT INTO rombel (id, id_kelas, id_semester, id_wali_kelas, id_ruangan, id_kurikulum, nama_rombel, is_active)
    SELECT p.id_baru, r.id_kelas, p_id_semester_tujuan, r.id_wali_kelas, r.id_ruangan, r.id_kurikulum, r.nama_rombel, true
    FROM rombel r JOIN peta p ON p.id_lama = r.id
    RETURNING 1
  ), ins_siswa AS (
    INSERT INTO penempatan_siswa (id_siswa, id_rombel, nomor_urut, status)
    SELECT ps.id_siswa, p.id_baru, ps.nomor_urut, 'AKTIF'
    FROM penempatan_siswa ps JOIN peta p ON p.id_lama = ps.id_rombel
    WHERE ps.status = 'AKTIF'
    RETURNING 1
  ), ins_pengampu AS (
    INSERT INTO pengampu_mapel (id_guru, id_mata_pelajaran, id_rombel, id_semester, is_active)
    SELECT pm.id_guru, pm.id_mata_pelajaran, p.id_baru, p_id_semester_tujuan, true
    FROM pengampu_mapel pm JOIN peta p ON p.id_lama = pm.id_rombel
    WHERE pm.is_active
    RETURNING 1
  ), selesai AS (
    UPDATE penempatan_siswa SET status = 'SELESAI', updated_at = now()
    WHERE id_rombel IN (SELECT id_lama FROM peta) AND status = 'AKTIF'
    RETURNING 1
  )
  SELECT (SELECT count(*) FROM ins_rombel), (SELECT count(*) FROM ins_siswa), (SELECT count(*) FROM ins_pengampu)
  INTO v_rombel, v_siswa, v_pengampu
  FROM (SELECT count(*) FROM selesai) x;

  -- BUG-082: jadwal pelajaran ikut tersalin (rombel dan pengampu baru sudah ada di snapshot ini).
  v_jadwal := (sp_salin_jadwal_semester(p_id_semester_asal, p_id_semester_tujuan) ->> 'jadwal')::bigint;

  RETURN jsonb_build_object('rombel', v_rombel, 'siswa', v_siswa, 'pengampu', v_pengampu, 'jadwal', v_jadwal);
END $$;

-- ═══ c) Kenaikan otomatis (KEP-21) ═════════════════════════════════════════════════════════════════════════════════════

-- Tingkat terakhir jenjang: siswa NAIK di tingkat ini dianggap LULUS.
CREATE OR REPLACE FUNCTION fn_tingkat_akhir() RETURNS int
LANGUAGE sql STABLE SET search_path FROM CURRENT AS $$
  SELECT CASE current_schema() WHEN 'schema_sd' THEN 6 WHEN 'schema_smp' THEN 9 WHEN 'schema_mts' THEN 9 ELSE 12 END
$$;

-- ACC-2 (BUG-083, BUG-084): keputusan kenaikan menurut semester dan tingkat kelas.
--   Semester Ganjil : tanpa keputusan (NULL).
--   Genap, bukan kelas akhir : NAIK atau TINGGAL.
--   Genap, kelas akhir (fn_tingkat_akhir()) : LULUS atau TINGGAL.
-- NULL selalu boleh di sini (belum diisi); wajibnya keputusan di semester Genap dijaga sp_ajukan_rapor dan sp_setujui_rapor.
CREATE OR REPLACE FUNCTION fn_cek_keputusan(p_id_rombel uuid, p_id_semester uuid, p_keputusan varchar) RETURNS void
LANGUAGE plpgsql STABLE SET search_path FROM CURRENT AS $$
DECLARE v_ke smallint; v_tingkat int;
BEGIN
  IF p_keputusan IS NULL THEN RETURN; END IF;
  SELECT semester_ke INTO v_ke FROM semester WHERE id = p_id_semester;
  IF v_ke = 1 THEN
    RAISE EXCEPTION 'Keputusan kenaikan hanya diisi pada semester Genap. Kosongkan keputusan untuk semester Ganjil' USING ERRCODE = 'BT422';
  END IF;
  SELECT k.tingkat::int INTO v_tingkat FROM rombel r JOIN kelas k ON k.id = r.id_kelas WHERE r.id = p_id_rombel;
  IF v_tingkat IS NULL THEN RETURN; END IF;
  IF v_tingkat >= fn_tingkat_akhir() THEN
    IF p_keputusan = 'NAIK' THEN
      RAISE EXCEPTION 'Kelas % adalah kelas akhir: pilih LULUS atau TINGGAL, bukan NAIK', v_tingkat USING ERRCODE = 'BT422';
    END IF;
  ELSIF p_keputusan = 'LULUS' THEN
    RAISE EXCEPTION 'LULUS hanya untuk kelas akhir (kelas %). Pilih NAIK atau TINGGAL', fn_tingkat_akhir() USING ERRCODE = 'BT422';
  END IF;
END $$;

CREATE OR REPLACE FUNCTION trg_rapor_catatan_keputusan() RETURNS trigger
LANGUAGE plpgsql SET search_path FROM CURRENT AS $$
BEGIN
  IF NEW.keputusan IS NOT NULL AND (TG_OP = 'INSERT' OR NEW.keputusan IS DISTINCT FROM OLD.keputusan) THEN
    PERFORM fn_cek_keputusan(NEW.id_rombel, NEW.id_semester, NEW.keputusan);
  END IF;
  RETURN NEW;
END $$;

CREATE OR REPLACE TRIGGER trg_rapor_catatan_keputusan
BEFORE INSERT OR UPDATE OF keputusan ON rapor_catatan
FOR EACH ROW EXECUTE FUNCTION trg_rapor_catatan_keputusan();

-- Fase Kurikulum Merdeka per tingkat (sama dengan aturan ADM-11).
CREATE OR REPLACE FUNCTION fn_fase_tingkat(p_tingkat int) RETURNS varchar
LANGUAGE sql IMMUTABLE AS $$
  SELECT CASE WHEN p_tingkat <= 2 THEN 'A' WHEN p_tingkat <= 4 THEN 'B' WHEN p_tingkat <= 6 THEN 'C'
              WHEN p_tingkat <= 9 THEN 'D' WHEN p_tingkat = 10 THEN 'E' ELSE 'F' END
$$;

-- Kelas tingkat+1 dengan program keahlian yang sama. Dibuat bila belum ada (nama mengikuti pola kelas asal).
CREATE OR REPLACE FUNCTION fn_kelas_naik(p_id_kelas uuid) RETURNS uuid
LANGUAGE plpgsql SET search_path FROM CURRENT AS $$
DECLARE v_asal kelas; v_t int; v_id uuid; v_nama varchar;
BEGIN
  SELECT * INTO v_asal FROM kelas WHERE id = p_id_kelas;
  IF NOT FOUND THEN RAISE EXCEPTION 'Kelas asal tidak ditemukan' USING ERRCODE = 'BT404'; END IF;
  v_t := v_asal.tingkat::int + 1;
  v_nama := regexp_replace(v_asal.nama_kelas, '\d+', v_t::text);
  -- Satu kunci per (tingkat, program): dua siswa yang naik bersamaan tidak membuat kelas ganda.
  PERFORM pg_advisory_xact_lock(hashtextextended(format('kelas|%s|%s|%s', current_schema(), v_t, coalesce(v_asal.program_keahlian, '')), 0));
  SELECT id INTO v_id FROM kelas
  WHERE tingkat = v_t::text AND program_keahlian IS NOT DISTINCT FROM v_asal.program_keahlian AND is_active
  ORDER BY (nama_kelas = v_nama) DESC, nama_kelas
  LIMIT 1;
  IF v_id IS NULL THEN
    INSERT INTO kelas (nama_kelas, tingkat, fase, program_keahlian, kapasitas, is_active)
    VALUES (v_nama, v_t::text, fn_fase_tingkat(v_t), v_asal.program_keahlian, v_asal.kapasitas, true)
    RETURNING id INTO v_id;
  END IF;
  RETURN v_id;
END $$;

-- Rombel tujuan di semester tujuan untuk kelas tujuan. Nama mengikuti rombel asal (tingkat di depan diganti: 10-TR-A -> 11-TR-A).
-- Dibuat bila belum ada: semester berikutnya di tahun ajaran yang sama menyalin wali, ruang, kurikulum, dan pengampu;
-- tahun ajaran baru memakai kurikulum_berlaku (cadangan: kurikulum rombel asal) dan wali kelas disalin dari rombel asal bila gurunya masih aktif (kosong bila tidak).
CREATE OR REPLACE FUNCTION fn_rombel_tujuan(p_id_rombel_asal uuid, p_id_semester_tujuan uuid, p_id_kelas_tujuan uuid) RETURNS uuid
LANGUAGE plpgsql SET search_path FROM CURRENT AS $$
DECLARE
  v_asal rombel; v_kelas kelas; v_nama varchar; v_id uuid; v_ta_sama boolean; v_kurikulum uuid;
BEGIN
  SELECT * INTO v_asal FROM rombel WHERE id = p_id_rombel_asal;
  SELECT * INTO v_kelas FROM kelas WHERE id = p_id_kelas_tujuan;
  v_nama := CASE WHEN v_asal.id_kelas = p_id_kelas_tujuan THEN v_asal.nama_rombel
                 ELSE regexp_replace(v_asal.nama_rombel, '^\d+', v_kelas.tingkat) END;
  PERFORM pg_advisory_xact_lock(hashtextextended(format('rombel|%s|%s|%s', p_id_semester_tujuan, p_id_kelas_tujuan, v_nama), 0));

  SELECT s1.id_tahun_ajaran = s2.id_tahun_ajaran INTO v_ta_sama
  FROM semester s1, semester s2 WHERE s1.id = v_asal.id_semester AND s2.id = p_id_semester_tujuan;

  SELECT id INTO v_id FROM rombel
  WHERE id_semester = p_id_semester_tujuan AND id_kelas = p_id_kelas_tujuan AND nama_rombel = v_nama;
  IF v_id IS NOT NULL THEN
    -- BUG-082: rombel tujuan yang sudah ada (mis. dibuat seed atau admin) tetapi belum berjadwal ikut mendapat jadwal semester asal.
    IF v_ta_sama AND p_id_kelas_tujuan = v_asal.id_kelas AND NOT EXISTS (SELECT 1 FROM jadwal_pelajaran WHERE id_rombel = v_id) THEN
      PERFORM sp_salin_jadwal_rombel(p_id_rombel_asal, v_id);
    END IF;
    RETURN v_id;
  END IF;

  IF v_ta_sama THEN
    INSERT INTO rombel (id_kelas, id_semester, id_wali_kelas, id_ruangan, id_kurikulum, nama_rombel, is_active)
    VALUES (p_id_kelas_tujuan, p_id_semester_tujuan, v_asal.id_wali_kelas, v_asal.id_ruangan, v_asal.id_kurikulum, v_nama, true)
    RETURNING id INTO v_id;
    INSERT INTO pengampu_mapel (id_guru, id_mata_pelajaran, id_rombel, id_semester, is_active)
    SELECT pm.id_guru, pm.id_mata_pelajaran, v_id, p_id_semester_tujuan, true
    FROM pengampu_mapel pm WHERE pm.id_rombel = p_id_rombel_asal AND pm.is_active
    ON CONFLICT DO NOTHING;
    -- BUG-082: rombel genap dari kenaikan otomatis ikut mendapat jadwal semester ganjil (kelas yang sama).
    IF p_id_kelas_tujuan = v_asal.id_kelas THEN PERFORM sp_salin_jadwal_rombel(p_id_rombel_asal, v_id); END IF;
  ELSE
    SELECT kb.id_kurikulum INTO v_kurikulum
    FROM kurikulum_berlaku kb JOIN semester s ON s.id = p_id_semester_tujuan AND s.id_tahun_ajaran = kb.id_tahun_ajaran
    WHERE kb.tingkat = v_kelas.tingkat AND (kb.program_keahlian IS NULL OR kb.program_keahlian = v_kelas.program_keahlian)
    ORDER BY (kb.program_keahlian IS NOT NULL) DESC LIMIT 1;
    -- Wali kelas asal disalin sebagai nilai awal bila gurunya masih aktif (disetujui Yosua 2026-11-23); admin tetap bisa menggantinya.
    INSERT INTO rombel (id_kelas, id_semester, id_wali_kelas, id_ruangan, id_kurikulum, nama_rombel, is_active)
    VALUES (p_id_kelas_tujuan, p_id_semester_tujuan,
            (SELECT g.id FROM guru g WHERE g.id = v_asal.id_wali_kelas AND g.is_active AND g.deleted_at IS NULL),
            v_kelas.id_ruangan, coalesce(v_kurikulum, v_asal.id_kurikulum), v_nama, true)
    RETURNING id INTO v_id;
  END IF;
  RETURN v_id;
END $$;

-- Proses satu siswa untuk satu semester. Idempoten: siswa yang sudah dipindah (penempatan asal bukan AKTIF) dilewati.
-- Hasil: {status: DIPINDAH | LULUS | MENUNGGU_SEMESTER | DILEWATI | SUDAH, ...}.
CREATE OR REPLACE FUNCTION sp_naikkan_siswa(p_id_siswa uuid, p_id_semester uuid) RETURNS jsonb
LANGUAGE plpgsql SET search_path FROM CURRENT AS $$
DECLARE
  v_rc rapor_catatan; v_ps penempatan_siswa; v_asal rombel; v_kelas kelas; v_sem semester;
  v_tujuan uuid; v_kelas_tujuan uuid; v_rombel_tujuan uuid; v_keputusan varchar;
BEGIN
  SELECT * INTO v_rc FROM rapor_catatan WHERE id_siswa = p_id_siswa AND id_semester = p_id_semester;
  IF NOT FOUND OR v_rc.status_rapor <> 'DISETUJUI' THEN
    RETURN jsonb_build_object('status', 'DILEWATI', 'alasan', 'Rapor belum disetujui');
  END IF;
  SELECT * INTO v_ps FROM penempatan_siswa WHERE id_siswa = p_id_siswa AND id_rombel = v_rc.id_rombel FOR UPDATE;
  IF NOT FOUND OR v_ps.status <> 'AKTIF' THEN RETURN jsonb_build_object('status', 'SUDAH'); END IF;

  SELECT * INTO v_asal FROM rombel WHERE id = v_rc.id_rombel;
  SELECT * INTO v_kelas FROM kelas WHERE id = v_asal.id_kelas;
  SELECT * INTO v_sem FROM semester WHERE id = p_id_semester;

  IF v_sem.semester_ke = 1 THEN
    -- Ganjil -> genap: lanjut di kelas yang sama, keputusan kenaikan tidak dipakai.
    v_keputusan := 'LANJUT';
    v_kelas_tujuan := v_kelas.id;
    SELECT id INTO v_tujuan FROM semester WHERE id_tahun_ajaran = v_sem.id_tahun_ajaran AND semester_ke = 2;
  ELSE
    v_keputusan := v_rc.keputusan;
    IF v_keputusan IS NULL THEN
      RETURN jsonb_build_object('status', 'DILEWATI', 'alasan', 'Keputusan kenaikan belum diisi');
    END IF;
    -- BUG-083/084: NAIK di kelas akhir tidak lagi diubah diam-diam menjadi LULUS, dan LULUS di bukan kelas akhir tidak diproses.
    PERFORM fn_cek_keputusan(v_rc.id_rombel, p_id_semester, v_keputusan);
    IF v_keputusan = 'LULUS' THEN
      UPDATE siswa SET status_siswa = 'LULUS', updated_at = now() WHERE id = p_id_siswa;
      UPDATE penempatan_siswa SET status = 'SELESAI', updated_at = now() WHERE id = v_ps.id;
      RETURN jsonb_build_object('status', 'LULUS');
    END IF;
    v_kelas_tujuan := CASE v_keputusan WHEN 'NAIK' THEN fn_kelas_naik(v_kelas.id) ELSE v_kelas.id END;
    SELECT s.id INTO v_tujuan
    FROM semester s JOIN tahun_ajaran ta ON ta.id = s.id_tahun_ajaran
    WHERE s.semester_ke = 1 AND ta.tgl_mulai > (SELECT tgl_mulai FROM tahun_ajaran WHERE id = v_sem.id_tahun_ajaran)
    ORDER BY ta.tgl_mulai LIMIT 1;
  END IF;

  IF v_tujuan IS NULL THEN
    RETURN jsonb_build_object('status', 'MENUNGGU_SEMESTER', 'keputusan', v_keputusan,
                              'alasan', 'Semester tujuan belum dibuat; diproses otomatis saat semester itu dibuat');
  END IF;

  v_rombel_tujuan := fn_rombel_tujuan(v_asal.id, v_tujuan, v_kelas_tujuan);
  PERFORM pg_advisory_xact_lock(hashtextextended('nomor_urut|' || v_rombel_tujuan, 0));  -- nomor urut berikutnya tanpa balapan
  INSERT INTO penempatan_siswa (id_siswa, id_rombel, nomor_urut, status)
  VALUES (p_id_siswa, v_rombel_tujuan,
          (SELECT coalesce(max(nomor_urut), 0) + 1 FROM penempatan_siswa WHERE id_rombel = v_rombel_tujuan), 'AKTIF')
  ON CONFLICT (id_siswa, id_rombel) DO UPDATE SET status = 'AKTIF', updated_at = now();
  UPDATE penempatan_siswa SET status = 'SELESAI', updated_at = now() WHERE id = v_ps.id;
  RETURN jsonb_build_object('status', 'DIPINDAH', 'keputusan', v_keputusan, 'id_rombel_tujuan', v_rombel_tujuan);
END $$;

-- Proses semua rapor DISETUJUI dalam satu semester yang siswanya belum dipindah. Dipakai trigger semester baru, dan bisa
-- dipanggil manual (koreksi). Hasil: jumlah per status.
CREATE OR REPLACE FUNCTION sp_kenaikan_otomatis(p_id_semester uuid) RETURNS jsonb
LANGUAGE plpgsql SET search_path FROM CURRENT AS $$
DECLARE v_row record; v_hasil jsonb; v_rekap jsonb := '{}'::jsonb; v_status text;
BEGIN
  PERFORM set_config('app.tunda_jumlah_siswa', 'on', true);
  BEGIN
    FOR v_row IN
      SELECT rc.id_siswa FROM rapor_catatan rc
      JOIN penempatan_siswa ps ON ps.id_siswa = rc.id_siswa AND ps.id_rombel = rc.id_rombel AND ps.status = 'AKTIF'
      WHERE rc.id_semester = p_id_semester AND rc.status_rapor = 'DISETUJUI'
      ORDER BY rc.id_rombel, ps.nomor_urut NULLS LAST, rc.id_siswa
    LOOP
      v_hasil := sp_naikkan_siswa(v_row.id_siswa, p_id_semester);
      v_status := v_hasil ->> 'status';
      v_rekap := jsonb_set(v_rekap, ARRAY[v_status], to_jsonb(coalesce((v_rekap ->> v_status)::int, 0) + 1));
    END LOOP;
  EXCEPTION WHEN OTHERS THEN
    PERFORM set_config('app.tunda_jumlah_siswa', '', true);
    RAISE;
  END;
  PERFORM set_config('app.tunda_jumlah_siswa', '', true);

  UPDATE rombel r
  SET jumlah_siswa = agg.jml
  FROM (
    SELECT r2.id, COALESCE((SELECT count(*) FROM penempatan_siswa p WHERE p.id_rombel = r2.id AND p.status = 'AKTIF'), 0)::int AS jml
    FROM rombel r2
    JOIN semester s ON s.id = r2.id_semester
    WHERE s.tgl_mulai >= (SELECT tgl_mulai FROM semester WHERE id = p_id_semester)
  ) agg
  WHERE r.id = agg.id AND r.jumlah_siswa IS DISTINCT FROM agg.jml;

  RETURN v_rekap;
END $$;

-- K-14 Opsi 1 (BUG-053): pemicu instan pada rapor_catatan dan semester dicabut; siswa tetap AKTIF di rombel semester berjalan
-- sampai Admin menjalankan sp_naik_semester. DROP IF EXISTS bersifat idempoten untuk database yang sudah ter-deploy sebelumnya.
DROP TRIGGER IF EXISTS trg_rapor_kenaikan_otomatis ON rapor_catatan;
DROP TRIGGER IF EXISTS trg_semester_kenaikan_otomatis ON semester;

-- ═══ d) Kesiapan & Naik Semester Satu Arah (K-14: BUG-053, BUG-112, BUG-114, PRM-16) ═══════════════════════════════════

-- Daftar periksa kesiapan naik semester untuk layar Tahun Ajaran (ADM-10 / PRM-16). SECURITY DEFINER agar hitungan lintas tabel lengkap.
CREATE OR REPLACE FUNCTION fn_kesiapan_naik_semester() RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path FROM CURRENT AS $$
DECLARE
  v_aktif record; v_next_id uuid; v_next record;
  v_total int := 0; v_setuju int := 0; v_belum int := 0;
  v_kur boolean := false; v_int boolean := false;
  v_rombel_tujuan int := 0; v_jadwal_tujuan int := 0;
BEGIN
  SELECT s.id, s.id_tahun_ajaran, ta.kode AS kode_tahun_ajaran, s.semester_ke, s.nama, s.tgl_mulai, s.tgl_selesai, s.is_active, s.created_at
  INTO v_aktif
  FROM semester s JOIN tahun_ajaran ta ON ta.id = s.id_tahun_ajaran
  WHERE s.is_active LIMIT 1;

  IF NOT FOUND THEN
    RETURN jsonb_build_object(
      'semester_aktif', NULL, 'semester_berikutnya', NULL,
      'siswa_aktif_berrombel', 0, 'rapor_disetujui', 0, 'rapor_belum_selesai', 0,
      'kurikulum_siap', false, 'interval_predikat_siap', false, 'rombel_tujuan', 0, 'jadwal_tujuan', 0, 'siap', false);
  END IF;

  SELECT count(*)::int,
         count(*) FILTER (WHERE rc.status_rapor = 'DISETUJUI' AND (v_aktif.semester_ke = 1 OR rc.keputusan IS NOT NULL))::int
  INTO v_total, v_setuju
  FROM penempatan_siswa ps
  JOIN rombel r ON r.id = ps.id_rombel AND r.id_semester = v_aktif.id
  JOIN siswa s ON s.id = ps.id_siswa AND s.deleted_at IS NULL AND s.status_siswa = 'AKTIF'
  LEFT JOIN rapor_catatan rc ON rc.id_siswa = ps.id_siswa AND rc.id_semester = v_aktif.id
  WHERE ps.status = 'AKTIF';
  v_belum := v_total - v_setuju;

  v_next_id := fn_semester_berikutnya(v_aktif.id);
  IF v_next_id IS NOT NULL THEN
    SELECT s.id, s.id_tahun_ajaran, ta.kode AS kode_tahun_ajaran, s.semester_ke, s.nama, s.tgl_mulai, s.tgl_selesai, s.is_active, s.created_at
    INTO v_next
    FROM semester s JOIN tahun_ajaran ta ON ta.id = s.id_tahun_ajaran
    WHERE s.id = v_next_id;

    SELECT EXISTS (SELECT 1 FROM kurikulum_berlaku WHERE id_tahun_ajaran = v_next.id_tahun_ajaran) INTO v_kur;
    SELECT EXISTS (SELECT 1 FROM interval_predikat WHERE id_semester = v_next.id) INTO v_int;
    SELECT count(*)::int INTO v_rombel_tujuan FROM rombel WHERE id_semester = v_next.id AND is_active;
    SELECT count(*)::int INTO v_jadwal_tujuan FROM jadwal_pelajaran WHERE id_semester = v_next.id;
  END IF;

  RETURN jsonb_build_object(
    'semester_aktif', jsonb_build_object(
      'id', v_aktif.id, 'id_tahun_ajaran', v_aktif.id_tahun_ajaran, 'kode_tahun_ajaran', v_aktif.kode_tahun_ajaran,
      'semester_ke', v_aktif.semester_ke, 'nama', v_aktif.nama, 'tgl_mulai', v_aktif.tgl_mulai, 'tgl_selesai', v_aktif.tgl_selesai,
      'is_active', v_aktif.is_active, 'created_at', v_aktif.created_at),
    'semester_berikutnya', CASE WHEN v_next_id IS NULL THEN NULL ELSE jsonb_build_object(
      'id', v_next.id, 'id_tahun_ajaran', v_next.id_tahun_ajaran, 'kode_tahun_ajaran', v_next.kode_tahun_ajaran,
      'semester_ke', v_next.semester_ke, 'nama', v_next.nama, 'tgl_mulai', v_next.tgl_mulai, 'tgl_selesai', v_next.tgl_selesai,
      'is_active', v_next.is_active, 'created_at', v_next.created_at) END,
    'siswa_aktif_berrombel', v_total,
    'rapor_disetujui', v_setuju,
    'rapor_belum_selesai', v_belum,
    'kurikulum_siap', v_kur,
    'interval_predikat_siap', v_int,
    'rombel_tujuan', v_rombel_tujuan,
    'jadwal_tujuan', v_jadwal_tujuan,
    'siap', (v_next_id IS NOT NULL AND v_belum = 0));
END $$;

REVOKE ALL ON FUNCTION fn_kesiapan_naik_semester() FROM PUBLIC;

-- Satu transaksi atomik untuk Naik Semester (K-14: BUG-053 + BUG-112 + BUG-114 + PRM-16):
--   1. Memastikan aktor ADMIN_JENJANG / SUPER_ADMIN dan mengunci aktivasi akademik per schema.
--   2. Memastikan tujuan adalah semester tepat berikutnya (satu arah; tidak boleh mundur atau lompat).
--   3. Memastikan seluruh siswa aktif di rombel semester berjalan rapornya sudah DISETUJUI (dan berkeputusan bila Genap).
--   4. Memindahkan seluruh siswa serentak lewat sp_kenaikan_otomatis (Opsi 1 BUG-053) SEBELUM is_active dialihkan.
--   5. Mengalihkan is_active semester (dan tahun_ajaran bila ganti TA), lalu mencatat audit NAIK_SEMESTER.
--      Segera sesudahnya, semester lama berstatus lampau dan terkunci baca saja oleh 30_lock_guard.sql (BUG-114).
CREATE OR REPLACE FUNCTION sp_naik_semester(p_id_semester_tujuan uuid) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path FROM CURRENT AS $$
DECLARE
  v_tujuan semester; v_aktif semester; v_next uuid; v_belum int; v_kenaikan jsonb := '{}'::jsonb;
  v_ta_lama varchar; v_ta_baru varchar;
BEGIN
  IF NOT schema_yayasan.fn_actor_punya_role('SUPER_ADMIN', 'ADMIN_JENJANG') THEN
    RAISE EXCEPTION 'Hanya admin jenjang atau super admin yang dapat menaikkan semester' USING ERRCODE = 'BT403';
  END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('aktivasi-akademik:' || current_schema(), 0));

  SELECT * INTO v_tujuan FROM semester WHERE id = p_id_semester_tujuan FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Semester tujuan tidak ditemukan' USING ERRCODE = 'BT404';
  END IF;

  SELECT * INTO v_aktif FROM semester WHERE is_active FOR UPDATE;
  IF NOT FOUND THEN
    -- Aktivasi awal bila belum ada semester aktif sama sekali (setup perdana).
    PERFORM set_config('app.naik_semester', 'on', true);
    UPDATE tahun_ajaran SET is_active = false WHERE is_active AND id <> v_tujuan.id_tahun_ajaran;
    UPDATE tahun_ajaran SET is_active = true WHERE id = v_tujuan.id_tahun_ajaran;
    UPDATE semester SET is_active = true WHERE id = v_tujuan.id;
    PERFORM set_config('app.naik_semester', '', true);
    SELECT kode INTO v_ta_baru FROM tahun_ajaran WHERE id = v_tujuan.id_tahun_ajaran;
    INSERT INTO schema_yayasan.audit_log (id_user, aksi, modul, tabel_target, id_record_target, data_sesudah, ip_address)
    VALUES (schema_yayasan.fn_actor_id(), 'NAIK_SEMESTER', current_schema(), 'semester', v_tujuan.id,
            jsonb_build_object('awal', true, 'id_semester_baru', v_tujuan.id, 'semester_baru', v_ta_baru || ' · ' || v_tujuan.nama),
            NULLIF(current_setting('app.actor_ip', true), ''));
    RETURN jsonb_build_object('id_semester_lama', NULL, 'id_semester_baru', v_tujuan.id, 'kenaikan', '{}'::jsonb);
  END IF;

  IF v_tujuan.id = v_aktif.id THEN
    RAISE EXCEPTION 'Semester ini sudah aktif' USING ERRCODE = 'BT409';
  END IF;
  IF v_tujuan.tgl_mulai < v_aktif.tgl_mulai THEN
    RAISE EXCEPTION 'Tidak dapat mundur ke semester sebelumnya; perpindahan semester bersifat satu arah' USING ERRCODE = 'BT409';
  END IF;
  v_next := fn_semester_berikutnya(v_aktif.id);
  IF v_next IS NULL OR v_tujuan.id <> v_next THEN
    RAISE EXCEPTION 'Hanya dapat naik ke semester tepat berikutnya secara berurutan' USING ERRCODE = 'BT409';
  END IF;

  SELECT count(*)::int INTO v_belum
  FROM penempatan_siswa ps
  JOIN rombel r ON r.id = ps.id_rombel AND r.id_semester = v_aktif.id
  JOIN siswa s ON s.id = ps.id_siswa AND s.deleted_at IS NULL AND s.status_siswa = 'AKTIF'
  LEFT JOIN rapor_catatan rc ON rc.id_siswa = ps.id_siswa AND rc.id_semester = v_aktif.id
  WHERE ps.status = 'AKTIF'
    AND (rc.status_rapor IS DISTINCT FROM 'DISETUJUI' OR (v_aktif.semester_ke = 2 AND rc.keputusan IS NULL));
  IF v_belum > 0 THEN
    RAISE EXCEPTION 'Masih ada % siswa yang rapornya belum disetujui pada semester aktif; selesaikan seluruh rapor sebelum naik semester', v_belum
      USING ERRCODE = 'BT422';
  END IF;

  -- K-14 Opsi 1 (BUG-053): pindahkan seluruh siswa serentak SEBELUM is_active berpindah agar semester lama belum terkunci.
  v_kenaikan := sp_kenaikan_otomatis(v_aktif.id);

  PERFORM set_config('app.naik_semester', 'on', true);
  -- Nonaktifkan semester lama lebih dulu (memicu trg_semester_nonaktifkan_periode saat belum ada semester lebih baru yang aktif).
  UPDATE semester SET is_active = false WHERE id = v_aktif.id;
  IF v_tujuan.id_tahun_ajaran <> v_aktif.id_tahun_ajaran THEN
    UPDATE tahun_ajaran SET is_active = false WHERE id = v_aktif.id_tahun_ajaran;
    UPDATE tahun_ajaran SET is_active = true WHERE id = v_tujuan.id_tahun_ajaran;
  END IF;
  UPDATE semester SET is_active = true WHERE id = v_tujuan.id;
  PERFORM set_config('app.naik_semester', '', true);

  SELECT kode INTO v_ta_lama FROM tahun_ajaran WHERE id = v_aktif.id_tahun_ajaran;
  SELECT kode INTO v_ta_baru FROM tahun_ajaran WHERE id = v_tujuan.id_tahun_ajaran;
  INSERT INTO schema_yayasan.audit_log (id_user, aksi, modul, tabel_target, id_record_target, data_sebelum, data_sesudah, ip_address)
  VALUES (schema_yayasan.fn_actor_id(), 'NAIK_SEMESTER', current_schema(), 'semester', v_tujuan.id,
          jsonb_build_object('id_semester_lama', v_aktif.id, 'semester_lama', v_ta_lama || ' · ' || v_aktif.nama),
          jsonb_build_object('id_semester_baru', v_tujuan.id, 'semester_baru', v_ta_baru || ' · ' || v_tujuan.nama, 'kenaikan', v_kenaikan),
          NULLIF(current_setting('app.actor_ip', true), ''));

  RETURN jsonb_build_object('id_semester_lama', v_aktif.id, 'id_semester_baru', v_tujuan.id, 'kenaikan', v_kenaikan);
END $$;

REVOKE ALL ON FUNCTION sp_naik_semester(uuid) FROM PUBLIC;

-- BUG-01 + AUD-02: Aktivasi / pergantian tahun ajaran dua arah terkontrol.
-- Tetap mempertahankan sp_naik_semester untuk kenaikan kelas resmi serentak; fungsi ini dipakai untuk:
--   (a) aktivasi awal saat belum ada tahun ajaran aktif, atau
--   (b) pergantian tahun ajaran maju/mundur oleh ADMIN_JENJANG / SUPER_ADMIN dengan verifikasi sandi (di service) + alasan (10-500 char).
-- Rapor yang sudah DISETUJUI tetap is_locked = true (tidak dibuka otomatis).
CREATE OR REPLACE FUNCTION sp_aktifkan_tahun_ajaran(
  p_id_tahun_ajaran uuid,
  p_id_semester uuid DEFAULT NULL,
  p_alasan text DEFAULT NULL
) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path FROM CURRENT AS $$
DECLARE
  v_ta_tujuan tahun_ajaran;
  v_sem_tujuan semester;
  v_ta_aktif tahun_ajaran;
  v_sem_aktif semester;
  v_arah varchar(10);
  v_alasan text := btrim(coalesce(p_alasan, ''));
  v_ta_lama_kode varchar;
  v_sem_lama_label text;
  v_sem_baru_label text;
BEGIN
  IF NOT schema_yayasan.fn_actor_punya_role('SUPER_ADMIN', 'ADMIN_JENJANG') THEN
    RAISE EXCEPTION 'Hanya admin jenjang atau super admin yang dapat mengganti tahun ajaran aktif' USING ERRCODE = 'BT403';
  END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('aktivasi-akademik:' || current_schema(), 0));

  SELECT * INTO v_ta_tujuan FROM tahun_ajaran WHERE id = p_id_tahun_ajaran FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Tahun ajaran tujuan tidak ditemukan' USING ERRCODE = 'BT404';
  END IF;

  SELECT * INTO v_ta_aktif FROM tahun_ajaran WHERE is_active LIMIT 1 FOR UPDATE;
  SELECT * INTO v_sem_aktif FROM semester WHERE is_active LIMIT 1 FOR UPDATE;

  IF p_id_semester IS NOT NULL THEN
    SELECT * INTO v_sem_tujuan FROM semester
    WHERE id = p_id_semester AND id_tahun_ajaran = p_id_tahun_ajaran FOR UPDATE;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'Semester tujuan tidak ditemukan pada tahun ajaran yang dipilih' USING ERRCODE = 'BT404';
    END IF;
  ELSE
    -- Jika TA yang sama sudah aktif dan memiliki semester aktif, pertahankan semester aktif tersebut (idempoten).
    IF v_ta_aktif.id = v_ta_tujuan.id AND v_sem_aktif.id IS NOT NULL AND v_sem_aktif.id_tahun_ajaran = v_ta_tujuan.id THEN
      v_sem_tujuan := v_sem_aktif;
    ELSE
      SELECT * INTO v_sem_tujuan FROM semester
      WHERE id_tahun_ajaran = p_id_tahun_ajaran
      ORDER BY (semester_ke = 1) DESC, semester_ke ASC
      LIMIT 1 FOR UPDATE;
    END IF;
    IF v_sem_tujuan.id IS NULL THEN
      RAISE EXCEPTION 'Tahun ajaran tujuan belum memiliki semester; buat semester terlebih dahulu' USING ERRCODE = 'BT422';
    END IF;
  END IF;

  -- Idempoten: jika TA & semester tujuan sudah aktif, kembalikan tanpa menulis perubahan atau audit baru.
  IF v_ta_aktif.id = v_ta_tujuan.id AND v_sem_aktif.id = v_sem_tujuan.id THEN
    RETURN jsonb_build_object(
      'berubah', false,
      'arah', 'TETAP',
      'id_tahun_ajaran_lama', v_ta_aktif.id,
      'id_tahun_ajaran_baru', v_ta_tujuan.id,
      'id_semester_lama', v_sem_aktif.id,
      'id_semester_baru', v_sem_tujuan.id
    );
  END IF;

  IF v_ta_aktif.id IS NULL AND v_sem_aktif.id IS NULL THEN
    v_arah := 'AWAL';
  ELSE
    IF length(v_alasan) < 10 OR length(v_alasan) > 500 THEN
      RAISE EXCEPTION 'Alasan pergantian tahun ajaran wajib diisi (10-500 karakter)' USING ERRCODE = 'BT422';
    END IF;
    IF v_ta_aktif.id IS NOT NULL AND v_ta_tujuan.id <> v_ta_aktif.id THEN
      v_arah := CASE WHEN v_ta_tujuan.tgl_mulai < v_ta_aktif.tgl_mulai THEN 'MUNDUR' ELSE 'MAJU' END;
    ELSIF v_sem_aktif.id IS NOT NULL THEN
      v_arah := CASE WHEN v_sem_tujuan.tgl_mulai < v_sem_aktif.tgl_mulai THEN 'MUNDUR' ELSE 'MAJU' END;
    ELSE
      v_arah := 'MAJU';
    END IF;
  END IF;

  BEGIN
    PERFORM set_config('app.naik_semester', 'on', true);
    -- Nonaktifkan semester lama lebih dulu (memicu trg_semester_nonaktifkan_periode untuk periode ujian aktif).
    IF v_sem_aktif.id IS NOT NULL AND v_sem_aktif.id <> v_sem_tujuan.id THEN
      UPDATE semester SET is_active = false WHERE id = v_sem_aktif.id;
    END IF;
    UPDATE semester SET is_active = false WHERE is_active AND id <> v_sem_tujuan.id;
    IF v_ta_aktif.id IS NOT NULL AND v_ta_aktif.id <> v_ta_tujuan.id THEN
      UPDATE tahun_ajaran SET is_active = false WHERE id = v_ta_aktif.id;
    END IF;
    UPDATE tahun_ajaran SET is_active = false WHERE is_active AND id <> v_ta_tujuan.id;
    UPDATE tahun_ajaran SET is_active = true WHERE id = v_ta_tujuan.id;
    UPDATE semester SET is_active = true WHERE id = v_sem_tujuan.id;
    PERFORM set_config('app.naik_semester', '', true);
  EXCEPTION WHEN OTHERS THEN
    PERFORM set_config('app.naik_semester', '', true);
    RAISE;
  END;

  IF v_sem_aktif.id IS NOT NULL THEN
    SELECT kode INTO v_ta_lama_kode FROM tahun_ajaran WHERE id = v_sem_aktif.id_tahun_ajaran;
    v_sem_lama_label := coalesce(v_ta_lama_kode, '') || ' · ' || v_sem_aktif.nama;
  END IF;
  v_sem_baru_label := v_ta_tujuan.kode || ' · ' || v_sem_tujuan.nama;

  INSERT INTO schema_yayasan.audit_log (id_user, aksi, modul, tabel_target, id_record_target, data_sebelum, data_sesudah, ip_address)
  VALUES (
    schema_yayasan.fn_actor_id(),
    'GANTI_TAHUN_AJARAN',
    current_schema(),
    'tahun_ajaran',
    v_ta_tujuan.id,
    CASE WHEN v_ta_aktif.id IS NULL AND v_sem_aktif.id IS NULL THEN NULL ELSE jsonb_build_object(
      'id_tahun_ajaran', v_ta_aktif.id,
      'kode', v_ta_aktif.kode,
      'id_semester', v_sem_aktif.id,
      'semester', v_sem_lama_label
    ) END,
    jsonb_build_object(
      'arah', v_arah,
      'id_tahun_ajaran', v_ta_tujuan.id,
      'kode', v_ta_tujuan.kode,
      'id_semester', v_sem_tujuan.id,
      'semester', v_sem_baru_label,
      'alasan', NULLIF(v_alasan, '')
    ),
    NULLIF(current_setting('app.actor_ip', true), '')
  );

  RETURN jsonb_build_object(
    'berubah', true,
    'arah', v_arah,
    'id_tahun_ajaran_lama', v_ta_aktif.id,
    'id_tahun_ajaran_baru', v_ta_tujuan.id,
    'id_semester_lama', v_sem_aktif.id,
    'id_semester_baru', v_sem_tujuan.id
  );
END $$;

REVOKE ALL ON FUNCTION sp_aktifkan_tahun_ajaran(uuid, uuid, text) FROM PUBLIC;

-- BUG-01 + AUD-02: Aktivasi / pergantian semester dua arah terkontrol.
-- Mengaktifkan semester tujuan beserta tahun ajaran induknya dalam satu transaksi atomik.
CREATE OR REPLACE FUNCTION sp_aktifkan_semester(
  p_id_semester uuid,
  p_alasan text DEFAULT NULL
) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path FROM CURRENT AS $$
DECLARE
  v_sem_tujuan semester;
  v_ta_tujuan tahun_ajaran;
  v_sem_aktif semester;
  v_ta_aktif tahun_ajaran;
  v_arah varchar(10);
  v_alasan text := btrim(coalesce(p_alasan, ''));
  v_ta_lama_kode varchar;
  v_sem_lama_label text;
  v_sem_baru_label text;
BEGIN
  IF NOT schema_yayasan.fn_actor_punya_role('SUPER_ADMIN', 'ADMIN_JENJANG') THEN
    RAISE EXCEPTION 'Hanya admin jenjang atau super admin yang dapat mengganti semester aktif' USING ERRCODE = 'BT403';
  END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('aktivasi-akademik:' || current_schema(), 0));

  SELECT * INTO v_sem_tujuan FROM semester WHERE id = p_id_semester FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Semester tujuan tidak ditemukan' USING ERRCODE = 'BT404';
  END IF;
  SELECT * INTO v_ta_tujuan FROM tahun_ajaran WHERE id = v_sem_tujuan.id_tahun_ajaran FOR UPDATE;

  SELECT * INTO v_sem_aktif FROM semester WHERE is_active LIMIT 1 FOR UPDATE;
  SELECT * INTO v_ta_aktif FROM tahun_ajaran WHERE is_active LIMIT 1 FOR UPDATE;

  IF v_sem_aktif.id = v_sem_tujuan.id AND v_ta_aktif.id = v_ta_tujuan.id THEN
    RETURN jsonb_build_object(
      'berubah', false,
      'arah', 'TETAP',
      'id_tahun_ajaran_lama', v_ta_aktif.id,
      'id_tahun_ajaran_baru', v_ta_tujuan.id,
      'id_semester_lama', v_sem_aktif.id,
      'id_semester_baru', v_sem_tujuan.id
    );
  END IF;

  IF v_sem_aktif.id IS NULL AND v_ta_aktif.id IS NULL THEN
    v_arah := 'AWAL';
  ELSE
    IF length(v_alasan) < 10 OR length(v_alasan) > 500 THEN
      RAISE EXCEPTION 'Alasan pergantian semester wajib diisi (10-500 karakter)' USING ERRCODE = 'BT422';
    END IF;
    IF v_sem_aktif.id IS NOT NULL THEN
      v_arah := CASE WHEN v_sem_tujuan.tgl_mulai < v_sem_aktif.tgl_mulai THEN 'MUNDUR' ELSE 'MAJU' END;
    ELSE
      v_arah := CASE WHEN v_ta_aktif.id IS NOT NULL AND v_ta_tujuan.tgl_mulai < v_ta_aktif.tgl_mulai THEN 'MUNDUR' ELSE 'MAJU' END;
    END IF;
  END IF;

  BEGIN
    PERFORM set_config('app.naik_semester', 'on', true);
    IF v_sem_aktif.id IS NOT NULL AND v_sem_aktif.id <> v_sem_tujuan.id THEN
      UPDATE semester SET is_active = false WHERE id = v_sem_aktif.id;
    END IF;
    UPDATE semester SET is_active = false WHERE is_active AND id <> v_sem_tujuan.id;
    IF v_ta_aktif.id IS NOT NULL AND v_ta_aktif.id <> v_ta_tujuan.id THEN
      UPDATE tahun_ajaran SET is_active = false WHERE id = v_ta_aktif.id;
    END IF;
    UPDATE tahun_ajaran SET is_active = false WHERE is_active AND id <> v_ta_tujuan.id;
    UPDATE tahun_ajaran SET is_active = true WHERE id = v_ta_tujuan.id;
    UPDATE semester SET is_active = true WHERE id = v_sem_tujuan.id;
    PERFORM set_config('app.naik_semester', '', true);
  EXCEPTION WHEN OTHERS THEN
    PERFORM set_config('app.naik_semester', '', true);
    RAISE;
  END;

  IF v_sem_aktif.id IS NOT NULL THEN
    SELECT kode INTO v_ta_lama_kode FROM tahun_ajaran WHERE id = v_sem_aktif.id_tahun_ajaran;
    v_sem_lama_label := coalesce(v_ta_lama_kode, '') || ' · ' || v_sem_aktif.nama;
  END IF;
  v_sem_baru_label := v_ta_tujuan.kode || ' · ' || v_sem_tujuan.nama;

  INSERT INTO schema_yayasan.audit_log (id_user, aksi, modul, tabel_target, id_record_target, data_sebelum, data_sesudah, ip_address)
  VALUES (
    schema_yayasan.fn_actor_id(),
    'GANTI_SEMESTER',
    current_schema(),
    'semester',
    v_sem_tujuan.id,
    CASE WHEN v_sem_aktif.id IS NULL AND v_ta_aktif.id IS NULL THEN NULL ELSE jsonb_build_object(
      'id_tahun_ajaran', v_ta_aktif.id,
      'kode', v_ta_aktif.kode,
      'id_semester', v_sem_aktif.id,
      'semester', v_sem_lama_label
    ) END,
    jsonb_build_object(
      'arah', v_arah,
      'id_tahun_ajaran', v_ta_tujuan.id,
      'kode', v_ta_tujuan.kode,
      'id_semester', v_sem_tujuan.id,
      'semester', v_sem_baru_label,
      'alasan', NULLIF(v_alasan, '')
    ),
    NULLIF(current_setting('app.actor_ip', true), '')
  );

  RETURN jsonb_build_object(
    'berubah', true,
    'arah', v_arah,
    'id_tahun_ajaran_lama', v_ta_aktif.id,
    'id_tahun_ajaran_baru', v_ta_tujuan.id,
    'id_semester_lama', v_sem_aktif.id,
    'id_semester_baru', v_sem_tujuan.id
  );
END $$;

REVOKE ALL ON FUNCTION sp_aktifkan_semester(uuid, text) FROM PUBLIC;
