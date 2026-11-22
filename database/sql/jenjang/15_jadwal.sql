-- database/sql/jenjang/15_jadwal.sql (F3-01, Vasha). Rancangan: docs/02_arsitektur/API_AND_DB_LOGIC.md §3.3, erd.md §3.12 dan §6.1.
-- Dijalankan `pnpm db:deploy` SETELAH migrasi Prisma, 02_types.sql, 05_constraints.sql, dan 06_kurikulum.sql, untuk tiap schema jenjang
-- (nama objek tanpa prefiks). IDEMPOTEN. Isi: aturan bentrok jadwal pelajaran (guru, ruang, rombel) lewat unique index, CHECK slot dan
-- penempatan ujian, trigger pengaman, sp_simpan_jadwal, v_jadwal_beban, serta penempatan peserta ujian (sp_generate_penempatan,
-- sp_umumkan_penempatan, sp_pindah_peserta).
-- Setiap fungsi memakai SET search_path FROM CURRENT. Semua fungsi SECURITY INVOKER: tabel jadwal tidak termasuk kolom terlindungi
-- (CLAUDE.md §7.3 no. 8), jadi hak tulis siakad_app cukup. Hak EXECUTE fungsi sp_* belum diberikan siakad_app: default privilege
-- (95_grants.sql) mencabutnya dari PUBLIC, dan loop fungsi tahap 2 (F4-01, Yosua) yang menambahkannya.
-- Kode galat BT404/BT409/BT422/BT423 diterjemahkan AllExceptionsFilter menjadi HTTP 404/409/422/423 (CLAUDE.md §3.1).
-- Uji: database/tests/15_jadwal.sql (runner: database/tests/run-jadwal.mjs).

-- Unique index dibuat di sini karena Prisma tidak bisa menulis index parsial dan ekspresi.
CREATE UNIQUE INDEX IF NOT EXISTS uq_jadwal_guru   ON jadwal_pelajaran (id_semester, id_slot_jam, id_guru);
CREATE UNIQUE INDEX IF NOT EXISTS uq_jadwal_rombel ON jadwal_pelajaran (id_semester, id_slot_jam, id_rombel);
CREATE UNIQUE INDEX IF NOT EXISTS uq_jadwal_ruang  ON jadwal_pelajaran (id_semester, id_slot_jam, id_ruangan) WHERE id_ruangan IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS uq_jadwal_ujian_kohort
  ON jadwal_ujian (id_periode_ujian, tanggal, id_sesi_ujian, tingkat, COALESCE(program_keahlian, ''));

ALTER TABLE slot_jam
  DROP CONSTRAINT IF EXISTS ck_slot_hari, DROP CONSTRAINT IF EXISTS ck_slot_jenis, DROP CONSTRAINT IF EXISTS ck_slot_waktu,
  ADD CONSTRAINT ck_slot_hari  CHECK (hari BETWEEN 1 AND 6),
  ADD CONSTRAINT ck_slot_jenis CHECK (jenis IN ('PELAJARAN','ISTIRAHAT')),
  ADD CONSTRAINT ck_slot_waktu CHECK (jam_selesai > jam_mulai);
ALTER TABLE periode_ujian
  DROP CONSTRAINT IF EXISTS ck_periode_penempatan,
  ADD CONSTRAINT ck_periode_penempatan CHECK (status_penempatan IN ('BELUM','DRAFT','DIUMUMKAN'));
ALTER TABLE ruang_ujian
  DROP CONSTRAINT IF EXISTS ck_ruang_kapasitas,
  ADD CONSTRAINT ck_ruang_kapasitas CHECK (kapasitas_ujian > 0);
ALTER TABLE peserta_ujian
  DROP CONSTRAINT IF EXISTS ck_peserta_kursi,
  ADD CONSTRAINT ck_peserta_kursi CHECK ((id_ruang_ujian IS NULL) = (no_kursi IS NULL) AND (no_kursi IS NULL OR no_kursi > 0));

-- id_guru, id_rombel, id_semester selalu mengikuti pengampu_mapel, tidak bisa diisi klien.
CREATE OR REPLACE FUNCTION trg_jadwal_sinkron() RETURNS trigger
LANGUAGE plpgsql SET search_path FROM CURRENT AS $$
BEGIN
  SELECT id_guru, id_rombel, id_semester INTO NEW.id_guru, NEW.id_rombel, NEW.id_semester
  FROM pengampu_mapel WHERE id = NEW.id_pengampu;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Pengampu tidak ditemukan' USING ERRCODE = 'BT404';
  END IF;
  RETURN NEW;
END $$;

CREATE OR REPLACE TRIGGER trg_jadwal_sinkron
BEFORE INSERT OR UPDATE OF id_pengampu ON jadwal_pelajaran
FOR EACH ROW EXECUTE FUNCTION trg_jadwal_sinkron();

CREATE OR REPLACE FUNCTION trg_slot_tumpang_tindih() RETURNS trigger
LANGUAGE plpgsql SET search_path FROM CURRENT AS $$
BEGIN
  -- Serialisasi penulisan slot per schema dan hari agar dua simpan serentak yang beririsan tidak saling lolos (BUG-099).
  PERFORM pg_advisory_xact_lock(hashtext('slot_jam:' || current_schema()), NEW.hari);
  IF EXISTS (SELECT 1 FROM slot_jam s
             WHERE s.hari = NEW.hari AND s.id <> NEW.id
               AND s.jam_mulai < NEW.jam_selesai AND s.jam_selesai > NEW.jam_mulai) THEN
    RAISE EXCEPTION 'Rentang jam bertumpuk dengan slot lain pada hari yang sama' USING ERRCODE = 'BT409';
  END IF;
  RETURN NEW;
END $$;

CREATE OR REPLACE TRIGGER trg_slot_tumpang_tindih
BEFORE INSERT OR UPDATE OF hari, jam_mulai, jam_selesai ON slot_jam
FOR EACH ROW EXECUTE FUNCTION trg_slot_tumpang_tindih();

CREATE OR REPLACE FUNCTION trg_jadwal_ujian_valid() RETURNS trigger
LANGUAGE plpgsql SET search_path FROM CURRENT AS $$
DECLARE v_p periode_ujian;
BEGIN
  SELECT * INTO v_p FROM periode_ujian WHERE id = NEW.id_periode_ujian;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Periode ujian tidak ditemukan' USING ERRCODE = 'BT404';
  END IF;
  IF NEW.tanggal < v_p.tgl_mulai OR NEW.tanggal > v_p.tgl_selesai THEN
    RAISE EXCEPTION 'Tanggal di luar periode ujian (% s.d. %)', v_p.tgl_mulai, v_p.tgl_selesai USING ERRCODE = 'BT422';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM sesi_ujian WHERE id = NEW.id_sesi_ujian AND id_periode_ujian = NEW.id_periode_ujian) THEN
    RAISE EXCEPTION 'Sesi bukan milik periode ini' USING ERRCODE = 'BT422';
  END IF;
  IF EXISTS (SELECT 1 FROM jadwal_ujian j
             WHERE j.id_periode_ujian = NEW.id_periode_ujian AND j.tanggal = NEW.tanggal
               AND j.id_sesi_ujian = NEW.id_sesi_ujian AND j.tingkat = NEW.tingkat
               AND COALESCE(j.program_keahlian, '') = COALESCE(NEW.program_keahlian, '') AND j.id <> NEW.id) THEN
    RAISE EXCEPTION 'Kelompok ini sudah punya ujian pada tanggal dan sesi yang sama' USING ERRCODE = 'BT409';
  END IF;
  RETURN NEW;
END $$;

CREATE OR REPLACE TRIGGER trg_jadwal_ujian_valid
BEFORE INSERT OR UPDATE ON jadwal_ujian
FOR EACH ROW EXECUTE FUNCTION trg_jadwal_ujian_valid();

CREATE OR REPLACE FUNCTION trg_pengawas_valid() RETURNS trigger
LANGUAGE plpgsql SET search_path FROM CURRENT AS $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM ruang_ujian WHERE id = NEW.id_ruang_ujian AND id_periode_ujian = NEW.id_periode_ujian)
     OR NOT EXISTS (SELECT 1 FROM sesi_ujian WHERE id = NEW.id_sesi_ujian AND id_periode_ujian = NEW.id_periode_ujian) THEN
    RAISE EXCEPTION 'Ruang atau sesi bukan milik periode ini' USING ERRCODE = 'BT422';
  END IF;
  IF EXISTS (SELECT 1 FROM pengawas_ujian x
             WHERE x.id_periode_ujian = NEW.id_periode_ujian AND x.tanggal = NEW.tanggal
               AND x.id_sesi_ujian = NEW.id_sesi_ujian AND x.id_guru = NEW.id_guru AND x.id <> NEW.id) THEN
    RAISE EXCEPTION 'Guru sudah mengawasi ruang lain pada sesi ini' USING ERRCODE = 'BT409';
  END IF;
  RETURN NEW;
END $$;

CREATE OR REPLACE TRIGGER trg_pengawas_valid
BEFORE INSERT OR UPDATE ON pengawas_ujian
FOR EACH ROW EXECUTE FUNCTION trg_pengawas_valid();

CREATE OR REPLACE FUNCTION trg_ruang_ujian_valid() RETURNS trigger
LANGUAGE plpgsql SET search_path FROM CURRENT AS $$
DECLARE v_kapasitas integer;
BEGIN
  SELECT kapasitas INTO v_kapasitas FROM ruangan WHERE id = NEW.id_ruangan;
  IF v_kapasitas IS NOT NULL AND NEW.kapasitas_ujian > v_kapasitas THEN
    RAISE EXCEPTION 'Kapasitas ujian % melebihi kapasitas ruangan %', NEW.kapasitas_ujian, v_kapasitas USING ERRCODE = 'BT422';
  END IF;
  RETURN NEW;
END $$;

CREATE OR REPLACE TRIGGER trg_ruang_ujian_valid
BEFORE INSERT OR UPDATE OF id_ruangan, kapasitas_ujian ON ruang_ujian
FOR EACH ROW EXECUTE FUNCTION trg_ruang_ujian_valid();

-- Argumen trigger adalah konstanta dari DDL ini, bukan input user.
CREATE OR REPLACE FUNCTION trg_tolak_hapus_terpakai() RETURNS trigger
LANGUAGE plpgsql SET search_path FROM CURRENT AS $$
DECLARE v_ada boolean;
BEGIN
  EXECUTE format('SELECT EXISTS (SELECT 1 FROM %I WHERE %I = $1)', TG_ARGV[0], TG_ARGV[1]) INTO v_ada USING OLD.id;
  IF v_ada THEN
    RAISE EXCEPTION '%', TG_ARGV[2] USING ERRCODE = 'BT409';
  END IF;
  RETURN OLD;
END $$;

CREATE OR REPLACE TRIGGER trg_hapus_slot_jam BEFORE DELETE ON slot_jam FOR EACH ROW
EXECUTE FUNCTION trg_tolak_hapus_terpakai('jadwal_pelajaran', 'id_slot_jam', 'Slot jam masih dipakai jadwal pelajaran');
CREATE OR REPLACE TRIGGER trg_hapus_sesi_ujian BEFORE DELETE ON sesi_ujian FOR EACH ROW
EXECUTE FUNCTION trg_tolak_hapus_terpakai('jadwal_ujian', 'id_sesi_ujian', 'Sesi masih dipakai jadwal ujian');
CREATE OR REPLACE TRIGGER trg_hapus_ruang_ujian BEFORE DELETE ON ruang_ujian FOR EACH ROW
EXECUTE FUNCTION trg_tolak_hapus_terpakai('peserta_ujian', 'id_ruang_ujian', 'Ruang ujian masih berisi peserta');

-- Simpan atau pindahkan satu slot pelajaran. p_id_jadwal NULL = buat baru.
-- Saat mengubah, pengampu tidak bisa diganti (hapus lalu buat baru) dan id_ruangan kosong berarti ruang tetap.
CREATE OR REPLACE FUNCTION sp_simpan_jadwal(
  p_id_jadwal uuid, p_id_pengampu uuid, p_id_slot uuid, p_id_ruangan uuid DEFAULT NULL
) RETURNS jadwal_pelajaran
LANGUAGE plpgsql SET search_path FROM CURRENT AS $$
DECLARE
  v jadwal_pelajaran;
  v_pm pengampu_mapel;
  v_slot slot_jam;
  v_rombel rombel;
  v_ruang ruangan;
  v_id_ruangan uuid;
  v_index text;
BEGIN
  IF p_id_jadwal IS NOT NULL THEN
    SELECT * INTO v FROM jadwal_pelajaran WHERE id = p_id_jadwal FOR UPDATE;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'Jadwal tidak ditemukan' USING ERRCODE = 'BT404';
    END IF;
    p_id_pengampu := v.id_pengampu;
  END IF;

  SELECT * INTO v_pm FROM pengampu_mapel WHERE id = p_id_pengampu;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Pengampu tidak ditemukan' USING ERRCODE = 'BT404';
  END IF;
  IF NOT v_pm.is_active THEN
    RAISE EXCEPTION 'Pengampu tidak aktif' USING ERRCODE = 'BT409';
  END IF;

  SELECT * INTO v_slot FROM slot_jam WHERE id = p_id_slot;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Slot jam tidak ditemukan' USING ERRCODE = 'BT404';
  END IF;
  IF v_slot.jenis <> 'PELAJARAN' THEN
    RAISE EXCEPTION 'Slot istirahat tidak bisa diisi pelajaran' USING ERRCODE = 'BT422';
  END IF;

  SELECT * INTO v_rombel FROM rombel WHERE id = v_pm.id_rombel;
  v_id_ruangan := COALESCE(p_id_ruangan, v.id_ruangan, v_rombel.id_ruangan);
  IF v_id_ruangan IS NOT NULL THEN
    SELECT * INTO v_ruang FROM ruangan WHERE id = v_id_ruangan;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'Ruangan tidak ditemukan' USING ERRCODE = 'BT404';
    END IF;
    IF v_ruang.kapasitas IS NOT NULL AND v_rombel.jumlah_siswa > v_ruang.kapasitas THEN
      RAISE EXCEPTION 'Ruangan % (kapasitas %) tidak muat untuk % siswa',
        v_ruang.nama_ruangan, v_ruang.kapasitas, v_rombel.jumlah_siswa USING ERRCODE = 'BT422';
    END IF;
  END IF;

  BEGIN
    IF p_id_jadwal IS NULL THEN
      INSERT INTO jadwal_pelajaran (id_pengampu, id_slot_jam, id_ruangan)
      VALUES (p_id_pengampu, p_id_slot, v_id_ruangan)
      RETURNING * INTO v;
    ELSE
      UPDATE jadwal_pelajaran SET id_slot_jam = p_id_slot, id_ruangan = v_id_ruangan, updated_at = now()
      WHERE id = p_id_jadwal
      RETURNING * INTO v;
    END IF;
  EXCEPTION WHEN unique_violation THEN
    GET STACKED DIAGNOSTICS v_index = CONSTRAINT_NAME;
    RAISE EXCEPTION '%', CASE v_index
      WHEN 'uq_jadwal_guru'   THEN 'Guru sudah mengajar pada jam ini'
      WHEN 'uq_jadwal_rombel' THEN 'Rombel sudah punya pelajaran pada jam ini'
      WHEN 'uq_jadwal_ruang'  THEN 'Ruangan sudah dipakai pada jam ini'
      ELSE 'Jadwal bentrok' END USING ERRCODE = 'BT409';
  END;
  RETURN v;
END $$;

-- Perbandingan jam terpasang dengan mata_pelajaran.jam_per_minggu. Untuk peringatan, bukan penghalang.
CREATE OR REPLACE VIEW v_jadwal_beban AS
SELECT pm.id AS id_pengampu, pm.id_semester, pm.id_guru, pm.id_rombel, mp.jam_per_minggu, count(j.id) AS jam_terpasang
FROM pengampu_mapel pm
JOIN mata_pelajaran mp ON mp.id = pm.id_mata_pelajaran
LEFT JOIN jadwal_pelajaran j ON j.id_pengampu = pm.id
WHERE pm.is_active
GROUP BY pm.id, mp.jam_per_minggu;

-- Prefiks nomor peserta: SMP-2026-1-PAS
CREATE OR REPLACE FUNCTION fn_prefix_peserta(p_id_periode uuid) RETURNS text
LANGUAGE sql STABLE SET search_path FROM CURRENT AS $$
  SELECT format('%s-%s-%s-%s', upper(replace(current_schema(), 'schema_', '')), to_char(p.tgl_mulai, 'YYYY'),
                s.semester_ke, regexp_replace(upper(p.jenis_ujian), '[^A-Z0-9]', '', 'g'))
  FROM periode_ujian p JOIN semester s ON s.id = p.id_semester
  WHERE p.id = p_id_periode
$$;

-- Siswa aktif dengan rombel aktif pada semester periode itu.
CREATE OR REPLACE FUNCTION fn_kandidat_peserta(p_id_periode uuid)
RETURNS TABLE (id_siswa uuid, id_rombel uuid, urut_rombel bigint, isi_rombel bigint)
LANGUAGE sql STABLE SET search_path FROM CURRENT AS $$
  SELECT s.id, ps.id_rombel,
         row_number() OVER (PARTITION BY ps.id_rombel ORDER BY ps.nomor_urut, s.id),
         count(*)     OVER (PARTITION BY ps.id_rombel)
  FROM periode_ujian p
  JOIN rombel r ON r.id_semester = p.id_semester
  JOIN penempatan_siswa ps ON ps.id_rombel = r.id AND ps.status = 'AKTIF'
  JOIN siswa s ON s.id = ps.id_siswa AND s.status_siswa = 'AKTIF' AND s.deleted_at IS NULL
  WHERE p.id = p_id_periode
$$;

-- Membagi seluruh peserta ke ruang_ujian menurut urutan ruang, lalu memberi nomor peserta dan kursi.
CREATE OR REPLACE FUNCTION sp_generate_penempatan(p_id_periode uuid, p_strategi varchar DEFAULT 'CAMPUR') RETURNS integer
LANGUAGE plpgsql SET search_path FROM CURRENT AS $$
DECLARE
  v_periode periode_ujian;
  v_peserta integer;
  v_kursi integer;
  v_n integer;
  v_prefix text;
BEGIN
  IF p_strategi NOT IN ('CAMPUR','BERURUTAN') THEN
    RAISE EXCEPTION 'Strategi % tidak dikenal', p_strategi USING ERRCODE = 'BT422';
  END IF;

  SELECT * INTO v_periode FROM periode_ujian WHERE id = p_id_periode FOR UPDATE; -- serialisasi dengan pindah/umumkan
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Periode ujian tidak ditemukan' USING ERRCODE = 'BT404';
  END IF;
  IF v_periode.status_penempatan = 'DIUMUMKAN' THEN
    RAISE EXCEPTION 'Penempatan sudah diumumkan, gunakan pindah manual' USING ERRCODE = 'BT423';
  END IF;

  SELECT count(*) INTO v_peserta FROM fn_kandidat_peserta(p_id_periode);
  SELECT COALESCE(sum(kapasitas_ujian), 0) INTO v_kursi FROM ruang_ujian WHERE id_periode_ujian = p_id_periode;
  IF v_peserta = 0 THEN
    RAISE EXCEPTION 'Tidak ada siswa aktif berrombel pada semester periode ini' USING ERRCODE = 'BT422';
  END IF;
  IF v_kursi < v_peserta THEN
    RAISE EXCEPTION 'Kapasitas ruang ujian % kurang dari jumlah peserta %', v_kursi, v_peserta USING ERRCODE = 'BT422';
  END IF;

  v_prefix := fn_prefix_peserta(p_id_periode);
  DELETE FROM peserta_ujian WHERE id_periode_ujian = p_id_periode;

  INSERT INTO peserta_ujian (id_periode_ujian, id_siswa, no_peserta, id_ruang_ujian, no_kursi)
  WITH urut AS (
    -- CAMPUR: posisi relatif dalam rombel (1/n ... n/n) menyisipkan semua rombel secara merata.
    SELECT id_siswa, row_number() OVER (
             ORDER BY CASE WHEN p_strategi = 'CAMPUR' THEN urut_rombel::numeric / isi_rombel END, id_rombel, urut_rombel) AS n
    FROM fn_kandidat_peserta(p_id_periode)
  ), kursi AS (
    SELECT ru.id AS id_ruang_ujian, k AS no_kursi, row_number() OVER (ORDER BY ru.urutan, ru.id, k) AS n
    FROM ruang_ujian ru CROSS JOIN LATERAL generate_series(1, ru.kapasitas_ujian) AS k
    WHERE ru.id_periode_ujian = p_id_periode
  )
  SELECT p_id_periode, u.id_siswa, v_prefix || '-' || lpad(u.n::text, 4, '0'), k.id_ruang_ujian, k.no_kursi
  FROM urut u JOIN kursi k ON k.n = u.n;
  GET DIAGNOSTICS v_n = ROW_COUNT;

  UPDATE periode_ujian SET status_penempatan = 'DRAFT', updated_at = now() WHERE id = p_id_periode;
  RETURN v_n;
END $$;

CREATE OR REPLACE FUNCTION sp_umumkan_penempatan(p_id_periode uuid) RETURNS periode_ujian
LANGUAGE plpgsql SET search_path FROM CURRENT AS $$
DECLARE v periode_ujian;
BEGIN
  SELECT * INTO v FROM periode_ujian WHERE id = p_id_periode FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Periode ujian tidak ditemukan' USING ERRCODE = 'BT404';
  END IF;
  IF v.status_penempatan <> 'DRAFT' THEN
    RAISE EXCEPTION 'Penempatan berstatus % tidak dapat diumumkan', v.status_penempatan USING ERRCODE = 'BT409';
  END IF;
  IF EXISTS (SELECT 1 FROM fn_kandidat_peserta(p_id_periode) k
             WHERE NOT EXISTS (SELECT 1 FROM peserta_ujian pu
                               WHERE pu.id_periode_ujian = p_id_periode AND pu.id_siswa = k.id_siswa)) THEN
    RAISE EXCEPTION 'Ada siswa aktif yang belum punya penempatan, generate ulang atau tambahkan manual' USING ERRCODE = 'BT422';
  END IF;
  UPDATE periode_ujian SET status_penempatan = 'DIUMUMKAN', updated_at = now() WHERE id = p_id_periode RETURNING * INTO v;
  RETURN v;
END $$;

-- Pindah ruang/kursi. Siswa yang belum punya nomor (mis. pindahan baru) dibuatkan nomor berikutnya.
CREATE OR REPLACE FUNCTION sp_pindah_peserta(p_id_periode uuid, p_id_siswa uuid, p_id_ruang uuid, p_no_kursi integer)
RETURNS peserta_ujian
LANGUAGE plpgsql SET search_path FROM CURRENT AS $$
DECLARE
  v peserta_ujian;
  v_ruang ruang_ujian;
  v_urut integer;
  v_sudah boolean;
  v_index text;
BEGIN
  PERFORM 1 FROM periode_ujian WHERE id = p_id_periode FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Periode ujian tidak ditemukan' USING ERRCODE = 'BT404';
  END IF;

  SELECT * INTO v_ruang FROM ruang_ujian WHERE id = p_id_ruang AND id_periode_ujian = p_id_periode;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Ruang ujian tidak terdaftar pada periode ini' USING ERRCODE = 'BT404';
  END IF;
  IF p_no_kursi < 1 OR p_no_kursi > v_ruang.kapasitas_ujian THEN
    RAISE EXCEPTION 'Nomor kursi harus antara 1 dan %', v_ruang.kapasitas_ujian USING ERRCODE = 'BT422';
  END IF;

  SELECT * INTO v FROM peserta_ujian WHERE id_periode_ujian = p_id_periode AND id_siswa = p_id_siswa;
  v_sudah := FOUND;
  IF NOT v_sudah AND NOT EXISTS (SELECT 1 FROM fn_kandidat_peserta(p_id_periode) k WHERE k.id_siswa = p_id_siswa) THEN
    RAISE EXCEPTION 'Siswa bukan peserta periode ini' USING ERRCODE = 'BT422';
  END IF;

  BEGIN
    IF v_sudah THEN
      UPDATE peserta_ujian SET id_ruang_ujian = p_id_ruang, no_kursi = p_no_kursi, updated_at = now()
      WHERE id = v.id RETURNING * INTO v;
    ELSE
      SELECT COALESCE(max(substring(no_peserta FROM '\d+$')::integer), 0) + 1 INTO v_urut
      FROM peserta_ujian WHERE id_periode_ujian = p_id_periode;
      INSERT INTO peserta_ujian (id_periode_ujian, id_siswa, no_peserta, id_ruang_ujian, no_kursi)
      VALUES (p_id_periode, p_id_siswa, fn_prefix_peserta(p_id_periode) || '-' || lpad(v_urut::text, 4, '0'), p_id_ruang, p_no_kursi)
      RETURNING * INTO v;
    END IF;
  EXCEPTION WHEN unique_violation THEN
    GET STACKED DIAGNOSTICS v_index = CONSTRAINT_NAME;
    -- Nama index bawaan Prisma: peserta_ujian_id_ruang_ujian_no_kursi_key (kursi) dan peserta_ujian_id_periode_ujian_no_peserta_key (nomor).
    IF v_index = 'peserta_ujian_id_ruang_ujian_no_kursi_key' THEN
      RAISE EXCEPTION 'Kursi % di ruang ini sudah terisi', p_no_kursi USING ERRCODE = 'BT409';
    END IF;
    RAISE EXCEPTION 'Nomor peserta bentrok dengan pindahan lain, coba lagi' USING ERRCODE = 'BT409';
  END;
  RETURN v;
END $$;

-- ═════════════════════════════════════════════════════════════════════════════════════════════════════════════════
-- ACC-1 (BUG-059/060/062/063/067/069): penjaga logika periode ujian dan rentang akademik. Kode galat BT409/BT422 seperti di atas.
-- Unique index (semester, jenis) dan satu periode aktif ada di 05_constraints.sql; di sini aturan yang butuh membandingkan baris lain.
-- ═════════════════════════════════════════════════════════════════════════════════════════════════════════════════

CREATE OR REPLACE FUNCTION trg_periode_ujian_valid() RETURNS trigger
LANGUAGE plpgsql SET search_path FROM CURRENT AS $$
DECLARE v_sem semester; v_lain periode_ujian;
BEGIN
  PERFORM pg_advisory_xact_lock(hashtext('periode_ujian:' || NEW.id_semester::text));
  SELECT * INTO v_sem FROM semester WHERE id = NEW.id_semester;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Semester tidak ditemukan' USING ERRCODE = 'BT422';
  END IF;

  -- BUG-067: jenis dan semester terkunci begitu nomor peserta dibuat (penempatan bukan BELUM) atau jadwal ujian sudah ada.
  IF TG_OP = 'UPDATE' AND (NEW.jenis_ujian <> OLD.jenis_ujian OR NEW.id_semester <> OLD.id_semester)
     AND (OLD.status_penempatan <> 'BELUM'
          OR EXISTS (SELECT 1 FROM jadwal_ujian WHERE id_periode_ujian = OLD.id)
          OR EXISTS (SELECT 1 FROM peserta_ujian WHERE id_periode_ujian = OLD.id)) THEN
    RAISE EXCEPTION 'Jenis ujian dan semester tidak bisa diubah setelah penempatan peserta atau jadwal ujian dibuat' USING ERRCODE = 'BT409';
  END IF;

  IF TG_OP = 'INSERT' OR NEW.id_semester <> OLD.id_semester OR NEW.jenis_ujian <> OLD.jenis_ujian
     OR NEW.tgl_mulai <> OLD.tgl_mulai OR NEW.tgl_selesai <> OLD.tgl_selesai THEN
    -- BUG-060: tanggal periode berada di dalam rentang semesternya.
    IF NEW.tgl_mulai < v_sem.tgl_mulai OR NEW.tgl_selesai > v_sem.tgl_selesai THEN
      RAISE EXCEPTION 'Tanggal periode harus berada di dalam semester (% s.d. %)', v_sem.tgl_mulai, v_sem.tgl_selesai USING ERRCODE = 'BT422';
    END IF;
    -- BUG-062: dalam satu semester PTS wajib selesai sebelum PAS mulai.
    IF NEW.jenis_ujian = 'PAS' THEN
      SELECT * INTO v_lain FROM periode_ujian WHERE id_semester = NEW.id_semester AND jenis_ujian = 'PTS' AND id <> NEW.id;
      IF FOUND AND NEW.tgl_mulai <= v_lain.tgl_selesai THEN
        RAISE EXCEPTION 'PAS harus mulai setelah PTS selesai (PTS selesai %)', v_lain.tgl_selesai USING ERRCODE = 'BT422';
      END IF;
    ELSE
      SELECT * INTO v_lain FROM periode_ujian WHERE id_semester = NEW.id_semester AND jenis_ujian = 'PAS' AND id <> NEW.id;
      IF FOUND AND NEW.tgl_selesai >= v_lain.tgl_mulai THEN
        RAISE EXCEPTION 'PTS harus selesai sebelum PAS mulai (PAS mulai %)', v_lain.tgl_mulai USING ERRCODE = 'BT422';
      END IF;
    END IF;
  END IF;

  -- BUG-063: hanya periode pada semester aktif yang boleh diaktifkan.
  IF NEW.is_active AND (TG_OP = 'INSERT' OR NOT OLD.is_active) AND NOT v_sem.is_active THEN
    RAISE EXCEPTION 'Periode hanya bisa diaktifkan pada semester yang sedang aktif' USING ERRCODE = 'BT409';
  END IF;
  RETURN NEW;
END $$;

CREATE OR REPLACE TRIGGER trg_periode_ujian_valid
BEFORE INSERT OR UPDATE ON periode_ujian
FOR EACH ROW EXECUTE FUNCTION trg_periode_ujian_valid();

-- BUG-063: semester yang berhenti aktif membawa periode ujiannya ikut nonaktif (kartu bawaan tidak menunjuk semester lama).
CREATE OR REPLACE FUNCTION trg_semester_nonaktifkan_periode() RETURNS trigger
LANGUAGE plpgsql SET search_path FROM CURRENT AS $$
BEGIN
  UPDATE periode_ujian SET is_active = false, updated_at = now() WHERE id_semester = NEW.id AND is_active;
  RETURN NULL;
END $$;

CREATE OR REPLACE TRIGGER trg_semester_nonaktifkan_periode
AFTER UPDATE OF is_active ON semester
FOR EACH ROW WHEN (OLD.is_active AND NOT NEW.is_active)
EXECUTE FUNCTION trg_semester_nonaktifkan_periode();

-- BUG-069: tahun ajaran tidak bertumpang tindih.
CREATE OR REPLACE FUNCTION trg_tahun_ajaran_rentang() RETURNS trigger
LANGUAGE plpgsql SET search_path FROM CURRENT AS $$
BEGIN
  PERFORM pg_advisory_xact_lock(hashtext('rentang_akademik:' || current_schema()));
  IF EXISTS (SELECT 1 FROM tahun_ajaran t WHERE t.id <> NEW.id AND t.tgl_mulai <= NEW.tgl_selesai AND t.tgl_selesai >= NEW.tgl_mulai) THEN
    RAISE EXCEPTION 'Rentang tahun ajaran bertumpang tindih dengan tahun ajaran lain' USING ERRCODE = 'BT409';
  END IF;
  RETURN NEW;
END $$;

CREATE OR REPLACE TRIGGER trg_tahun_ajaran_rentang
BEFORE INSERT OR UPDATE OF tgl_mulai, tgl_selesai ON tahun_ajaran
FOR EACH ROW EXECUTE FUNCTION trg_tahun_ajaran_rentang();

-- BUG-069: semester tidak bertumpang tindih dengan semester lain, dan Genap baru mulai setelah Ganjil selesai.
CREATE OR REPLACE FUNCTION trg_semester_rentang() RETURNS trigger
LANGUAGE plpgsql SET search_path FROM CURRENT AS $$
DECLARE v_lain semester;
BEGIN
  PERFORM pg_advisory_xact_lock(hashtext('rentang_akademik:' || current_schema()));
  IF EXISTS (SELECT 1 FROM semester s WHERE s.id <> NEW.id AND s.tgl_mulai <= NEW.tgl_selesai AND s.tgl_selesai >= NEW.tgl_mulai) THEN
    RAISE EXCEPTION 'Rentang semester bertumpang tindih dengan semester lain' USING ERRCODE = 'BT409';
  END IF;
  SELECT * INTO v_lain FROM semester WHERE id_tahun_ajaran = NEW.id_tahun_ajaran AND semester_ke <> NEW.semester_ke AND id <> NEW.id;
  IF FOUND THEN
    IF NEW.semester_ke = 2 AND NEW.tgl_mulai <= v_lain.tgl_selesai THEN
      RAISE EXCEPTION 'Semester Genap harus mulai setelah semester Ganjil selesai (Ganjil selesai %)', v_lain.tgl_selesai USING ERRCODE = 'BT422';
    ELSIF NEW.semester_ke = 1 AND NEW.tgl_selesai >= v_lain.tgl_mulai THEN
      RAISE EXCEPTION 'Semester Ganjil harus selesai sebelum semester Genap mulai (Genap mulai %)', v_lain.tgl_mulai USING ERRCODE = 'BT422';
    END IF;
  END IF;
  RETURN NEW;
END $$;

CREATE OR REPLACE TRIGGER trg_semester_rentang
BEFORE INSERT OR UPDATE OF tgl_mulai, tgl_selesai, semester_ke, id_tahun_ajaran ON semester
FOR EACH ROW EXECUTE FUNCTION trg_semester_rentang();

-- BUG-066: hapus periode yang salah input. SECURITY DEFINER karena siakad_app tidak boleh menghapus hak_akses_kartu_ujian (95_grants.sql).
-- Hanya periode yang tidak aktif, belum punya sesi/ruang/jadwal/peserta/pengawas, dan tanpa dispensasi kartu. Baris hak akses yang
-- dibentuk otomatis saat periode pernah diaktifkan ikut dihapus.
CREATE OR REPLACE FUNCTION sp_hapus_periode_ujian(p_id_periode uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path FROM CURRENT AS $$
DECLARE v periode_ujian;
BEGIN
  SELECT * INTO v FROM periode_ujian WHERE id = p_id_periode FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Periode ujian tidak ditemukan' USING ERRCODE = 'BT404';
  END IF;
  IF v.is_active THEN
    RAISE EXCEPTION 'Periode yang sedang aktif tidak bisa dihapus. Nonaktifkan dulu' USING ERRCODE = 'BT409';
  END IF;
  IF v.status_penempatan <> 'BELUM'
     OR EXISTS (SELECT 1 FROM jadwal_ujian WHERE id_periode_ujian = p_id_periode)
     OR EXISTS (SELECT 1 FROM peserta_ujian WHERE id_periode_ujian = p_id_periode)
     OR EXISTS (SELECT 1 FROM sesi_ujian WHERE id_periode_ujian = p_id_periode)
     OR EXISTS (SELECT 1 FROM ruang_ujian WHERE id_periode_ujian = p_id_periode)
     OR EXISTS (SELECT 1 FROM pengawas_ujian WHERE id_periode_ujian = p_id_periode) THEN
    RAISE EXCEPTION 'Periode sudah punya sesi, ruang, jadwal, atau peserta ujian. Hapus itu dulu' USING ERRCODE = 'BT409';
  END IF;
  IF EXISTS (SELECT 1 FROM riwayat_override_kasir r JOIN hak_akses_kartu_ujian h ON h.id = r.id_hak_akses WHERE h.id_periode_ujian = p_id_periode) THEN
    RAISE EXCEPTION 'Periode sudah punya riwayat dispensasi kartu dan tidak bisa dihapus' USING ERRCODE = 'BT409';
  END IF;
  DELETE FROM hak_akses_kartu_ujian WHERE id_periode_ujian = p_id_periode;
  DELETE FROM periode_ujian WHERE id = p_id_periode;
END $$;

-- BUG-079 (ACC-3): mengganti guru pengampu memindahkan jadwalnya ke guru baru. trg_jadwal_sinkron hanya berjalan saat id_pengampu
-- berubah, jadi tanpa trigger ini jadwal tetap atas nama guru lama. Bentrok jam dengan guru baru (uq_jadwal_guru) ditolak BT409.
CREATE OR REPLACE FUNCTION trg_pengampu_guru_sinkron() RETURNS trigger
LANGUAGE plpgsql SET search_path FROM CURRENT AS $$
BEGIN
  UPDATE jadwal_pelajaran SET id_guru = NEW.id_guru, updated_at = now() WHERE id_pengampu = NEW.id;
  RETURN NULL;
EXCEPTION WHEN unique_violation THEN
  RAISE EXCEPTION 'Guru baru sudah mengajar pada jam yang sama dengan salah satu jadwal pengampu ini' USING ERRCODE = 'BT409';
END $$;

CREATE OR REPLACE TRIGGER trg_pengampu_guru_sinkron
AFTER UPDATE OF id_guru ON pengampu_mapel
FOR EACH ROW WHEN (OLD.id_guru IS DISTINCT FROM NEW.id_guru)
EXECUTE FUNCTION trg_pengampu_guru_sinkron();
