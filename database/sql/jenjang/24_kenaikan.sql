-- database/sql/jenjang/24_kenaikan.sql (F5-01 bagian kenaikan, Vasha; sprint MVP). Rancangan: API_AND_DB_LOGIC.md §3.5,
-- spesifikasi-msbd/04 §4. Dijalankan `pnpm db:deploy` setelah 06_kurikulum.sql untuk tiap schema jenjang. IDEMPOTEN.
--
-- Isi:
--   a) sp_kenaikan_kelas, sp_salin_rombel_semester  : sesuai blueprint (POST /kelas/kenaikan, POST /kelas/salin-semester).
--   b) Penjaga data penempatan                       : UNIQUE (id_rombel, nomor_urut); rombel.jumlah_siswa dijaga trigger.
--   c) KENAIKAN OTOMATIS (KEP-21, Yosua 2026-11-13): begitu rapor siswa DISETUJUI, siswa langsung dipindah tanpa langkah
--      manual:
--        semester ganjil -> rombel semester genap tahun ajaran yang sama (kelas sama, rombel dibuat bila belum ada);
--        semester genap  -> NAIK: kelas tingkat+1 di semester ganjil tahun ajaran berikutnya; TINGGAL: kelas yang sama;
--                           LULUS (atau NAIK di tingkat akhir): siswa.status_siswa = 'LULUS'.
--      Kelas dan rombel tujuan dibuat otomatis bila belum ada. Bila semester tujuan belum dibuat admin, siswa tetap di
--      rombelnya (status MENUNGGU_SEMESTER) dan diproses otomatis saat semester itu dibuat (trigger pada tabel semester).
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
      WHEN serialization_failure OR deadlock_detected THEN RAISE;
      WHEN OTHERS THEN
        v_gagal := v_gagal || jsonb_build_object('id_siswa', v_row.id_siswa, 'alasan', SQLERRM);
    END;
  END LOOP;

  RETURN jsonb_build_object('diproses', v_ok, 'gagal', v_gagal);
END $$;

-- BUG-082 (ACC-3): salin jadwal pelajaran satu rombel ke rombel padanannya di semester lain. Pengampu dicocokkan per (guru, mapel) pada
-- rombel tujuan; slot jam dan ruang mengikuti jadwal asal. Idempoten: baris yang bentrok dengan jadwal yang sudah ada (unique guru, rombel,
-- ruang per slot) dilewati, jadi aman dipanggil ulang. Mengembalikan jumlah baris jadwal yang tersalin.
CREATE OR REPLACE FUNCTION sp_salin_jadwal_rombel(p_id_rombel_asal uuid, p_id_rombel_tujuan uuid) RETURNS integer
LANGUAGE plpgsql SET search_path FROM CURRENT AS $$
DECLARE v_n integer;
BEGIN
  PERFORM sp_salin_slot_semester((SELECT id_semester FROM rombel WHERE id = p_id_rombel_asal), (SELECT id_semester FROM rombel WHERE id = p_id_rombel_tujuan));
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
  -- BUG-098: jam bel semester tujuan disalin dulu bila belum ada.
  PERFORM sp_salin_slot_semester(p_id_semester_asal, p_id_semester_tujuan);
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
  RETURN v_rekap;
END $$;

-- Pemicu 1: rapor siswa disetujui (atau keputusan diisi setelah disetujui) -> siswa langsung dipindah.
CREATE OR REPLACE FUNCTION trg_rapor_kenaikan_otomatis() RETURNS trigger
LANGUAGE plpgsql SET search_path FROM CURRENT AS $$
BEGIN
  PERFORM sp_naikkan_siswa(NEW.id_siswa, NEW.id_semester);
  RETURN NULL;
END $$;

CREATE OR REPLACE TRIGGER trg_rapor_kenaikan_otomatis
AFTER INSERT OR UPDATE OF status_rapor, keputusan ON rapor_catatan
FOR EACH ROW WHEN (NEW.status_rapor = 'DISETUJUI')
EXECUTE FUNCTION trg_rapor_kenaikan_otomatis();

-- Pemicu 2: semester baru dibuat -> siswa yang MENUNGGU_SEMESTER dari semester sebelumnya langsung diproses.
CREATE OR REPLACE FUNCTION trg_semester_kenaikan_otomatis() RETURNS trigger
LANGUAGE plpgsql SET search_path FROM CURRENT AS $$
DECLARE v_sebelum uuid;
BEGIN
  IF NEW.semester_ke = 2 THEN
    SELECT id INTO v_sebelum FROM semester WHERE id_tahun_ajaran = NEW.id_tahun_ajaran AND semester_ke = 1;
  ELSE
    SELECT s.id INTO v_sebelum
    FROM semester s JOIN tahun_ajaran ta ON ta.id = s.id_tahun_ajaran
    WHERE s.semester_ke = 2 AND ta.tgl_mulai < (SELECT tgl_mulai FROM tahun_ajaran WHERE id = NEW.id_tahun_ajaran)
    ORDER BY ta.tgl_mulai DESC LIMIT 1;
  END IF;
  IF v_sebelum IS NOT NULL THEN PERFORM sp_kenaikan_otomatis(v_sebelum); END IF;
  RETURN NULL;
END $$;

CREATE OR REPLACE TRIGGER trg_semester_kenaikan_otomatis
AFTER INSERT ON semester
FOR EACH ROW EXECUTE FUNCTION trg_semester_kenaikan_otomatis();
