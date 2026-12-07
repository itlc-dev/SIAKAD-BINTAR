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
-- BUG-096 (ACC-4): unique guru dan rombel berupa CONSTRAINT DEFERRABLE INITIALLY IMMEDIATE. Tetap diperiksa di akhir tiap pernyataan, tetapi
-- bukan per baris, jadi satu UPDATE boleh menukar slot dua jadwal (sp_tukar_jadwal). Nama dan pesan galat (uq_jadwal_guru, uq_jadwal_rombel) tetap.
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = 'jadwal_pelajaran'::regclass AND conname = 'uq_jadwal_guru') THEN
    DROP INDEX IF EXISTS uq_jadwal_guru;
    ALTER TABLE jadwal_pelajaran ADD CONSTRAINT uq_jadwal_guru UNIQUE (id_semester, id_slot_jam, id_guru) DEFERRABLE INITIALLY IMMEDIATE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = 'jadwal_pelajaran'::regclass AND conname = 'uq_jadwal_rombel') THEN
    DROP INDEX IF EXISTS uq_jadwal_rombel;
    ALTER TABLE jadwal_pelajaran ADD CONSTRAINT uq_jadwal_rombel UNIQUE (id_semester, id_slot_jam, id_rombel) DEFERRABLE INITIALLY IMMEDIATE;
  END IF;
END $$;
CREATE UNIQUE INDEX IF NOT EXISTS uq_jadwal_ruang  ON jadwal_pelajaran (id_semester, id_slot_jam, id_ruangan) WHERE id_ruangan IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS uq_jadwal_ujian_kohort
  ON jadwal_ujian (id_periode_ujian, tanggal, id_sesi_ujian, tingkat, COALESCE(program_keahlian, ''));

DO $$
DECLARE r text[];
BEGIN
  FOREACH r SLICE 1 IN ARRAY ARRAY[
    ['slot_jam',      'ck_slot_hari',          $c$hari BETWEEN 1 AND 6$c$],
    ['slot_jam',      'ck_slot_jenis',         $c$jenis IN ('PELAJARAN','ISTIRAHAT')$c$],
    ['slot_jam',      'ck_slot_waktu',         $c$jam_selesai > jam_mulai$c$],
    ['periode_ujian', 'ck_periode_penempatan', $c$status_penempatan IN ('BELUM','DRAFT','DIUMUMKAN')$c$],
    ['ruang_ujian',   'ck_ruang_kapasitas',    $c$kapasitas_ujian > 0$c$],
    ['peserta_ujian', 'ck_peserta_kursi',      $c$(id_ruang_ujian IS NULL) = (no_kursi IS NULL) AND (no_kursi IS NULL OR no_kursi > 0)$c$]
  ] LOOP
    IF NOT EXISTS (
      SELECT 1 FROM pg_constraint c
      JOIN pg_namespace n ON n.oid = c.connamespace
      WHERE n.nspname = current_schema()
        AND c.conrelid = to_regclass(format('%I.%I', current_schema(), r[1]))
        AND c.conname = r[2]
    ) THEN
      EXECUTE format('ALTER TABLE %I ADD CONSTRAINT %I CHECK (%s)', r[1], r[2], r[3]);
    END IF;
  END LOOP;
END $$;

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
  -- sp_simpan_susunan_hari memasang penanda ini selama menyusun ulang satu hari (keadaan antara boleh bertumpuk) lalu memeriksa hasil akhirnya.
  IF current_setting('siakad.susun_slot', true) = '1' THEN RETURN NEW; END IF;
  -- Serialisasi penulisan slot per semester dan hari agar dua simpan serentak yang beririsan tidak saling lolos (BUG-099).
  PERFORM pg_advisory_xact_lock(hashtext('slot_jam:' || NEW.id_semester::text), NEW.hari);
  IF EXISTS (SELECT 1 FROM slot_jam s
             WHERE s.id_semester = NEW.id_semester AND s.hari = NEW.hari AND s.id <> NEW.id
               AND s.jam_mulai < NEW.jam_selesai AND s.jam_selesai > NEW.jam_mulai) THEN
    RAISE EXCEPTION 'Rentang jam bertumpuk dengan slot lain pada hari yang sama' USING ERRCODE = 'BT409';
  END IF;
  RETURN NEW;
END $$;

CREATE OR REPLACE TRIGGER trg_slot_tumpang_tindih
BEFORE INSERT OR UPDATE OF id_semester, hari, jam_mulai, jam_selesai ON slot_jam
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
  IF v_slot.id_semester <> v_pm.id_semester THEN
    RAISE EXCEPTION 'Slot jam bukan milik semester pengampu ini' USING ERRCODE = 'BT422';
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

  SELECT count(*) INTO v_peserta
  FROM periode_ujian p
  JOIN rombel r ON r.id_semester = p.id_semester
  JOIN penempatan_siswa ps ON ps.id_rombel = r.id AND ps.status = 'AKTIF'
  JOIN siswa s ON s.id = ps.id_siswa AND s.status_siswa = 'AKTIF' AND s.deleted_at IS NULL
  WHERE p.id = p_id_periode;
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
  IF NOT v_sudah AND NOT EXISTS (
    SELECT 1 FROM periode_ujian p
    JOIN rombel r ON r.id_semester = p.id_semester
    JOIN penempatan_siswa ps ON ps.id_rombel = r.id AND ps.status = 'AKTIF'
    JOIN siswa s ON s.id = ps.id_siswa AND s.status_siswa = 'AKTIF' AND s.deleted_at IS NULL
    WHERE p.id = p_id_periode AND s.id = p_id_siswa
  ) THEN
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

-- ═════════════════════════════════════════════════════════════════════════════════════════════════════════════════
-- ACC-4 (BUG-096, BUG-097, BUG-098): jam bel per semester, tukar jadwal, dan susun ulang satu hari secara atomik.
-- ═════════════════════════════════════════════════════════════════════════════════════════════════════════════════

-- BUG-098: jadwal hanya boleh memakai slot milik semester jadwal itu (id_semester jadwal disalin dari pengampu oleh trg_jadwal_sinkron,
-- yang berjalan lebih dulu karena namanya mendahului trigger ini).
CREATE OR REPLACE FUNCTION trg_jadwal_slot_semester() RETURNS trigger
LANGUAGE plpgsql SET search_path FROM CURRENT AS $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM slot_jam WHERE id = NEW.id_slot_jam AND id_semester = NEW.id_semester) THEN
    RAISE EXCEPTION 'Slot jam bukan milik semester jadwal ini' USING ERRCODE = 'BT422';
  END IF;
  RETURN NEW;
END $$;

CREATE OR REPLACE TRIGGER trg_jadwal_slot_semester
BEFORE INSERT OR UPDATE OF id_slot_jam, id_pengampu ON jadwal_pelajaran
FOR EACH ROW EXECUTE FUNCTION trg_jadwal_slot_semester();

-- Menyalin jam bel dari satu semester ke semester lain. Hanya slot yang belum ada di tujuan (nomor jam yang sama atau rentang yang beririsan
-- dilewati), jadi aman diulang dan tidak menimpa penyesuaian admin. Mengembalikan jumlah slot yang tersalin.
CREATE OR REPLACE FUNCTION sp_salin_slot_semester(p_id_semester_asal uuid, p_id_semester_tujuan uuid) RETURNS integer
LANGUAGE plpgsql SET search_path FROM CURRENT AS $$
DECLARE v_n integer;
BEGIN
  IF p_id_semester_asal = p_id_semester_tujuan THEN RETURN 0; END IF;
  INSERT INTO slot_jam (id_semester, hari, jam_ke, jam_mulai, jam_selesai, jenis)
  SELECT p_id_semester_tujuan, a.hari, a.jam_ke, a.jam_mulai, a.jam_selesai, a.jenis
  FROM slot_jam a
  WHERE a.id_semester = p_id_semester_asal
    AND NOT EXISTS (SELECT 1 FROM slot_jam t
                    WHERE t.id_semester = p_id_semester_tujuan AND t.hari = a.hari
                      AND (t.jam_ke = a.jam_ke OR (t.jam_mulai < a.jam_selesai AND t.jam_selesai > a.jam_mulai)))
  ORDER BY a.hari, a.jam_ke;
  GET DIAGNOSTICS v_n = ROW_COUNT;
  RETURN v_n;
END $$;

-- Semester baru otomatis mendapat jam bel dari semester terdekat sebelumnya (atau yang terakhir bila tidak ada yang lebih awal).
CREATE OR REPLACE FUNCTION trg_semester_salin_slot() RETURNS trigger
LANGUAGE plpgsql SET search_path FROM CURRENT AS $$
DECLARE v_asal uuid;
BEGIN
  SELECT s.id INTO v_asal
  FROM semester s
  WHERE s.id <> NEW.id AND EXISTS (SELECT 1 FROM slot_jam j WHERE j.id_semester = s.id)
  ORDER BY (s.tgl_mulai < NEW.tgl_mulai) DESC, s.tgl_mulai DESC
  LIMIT 1;
  IF v_asal IS NOT NULL THEN PERFORM sp_salin_slot_semester(v_asal, NEW.id); END IF;
  RETURN NULL;
END $$;

CREATE OR REPLACE TRIGGER trg_semester_salin_slot
AFTER INSERT ON semester
FOR EACH ROW EXECUTE FUNCTION trg_semester_salin_slot();

-- BUG-096: tukar slot dua jadwal pelajaran dalam satu transaksi. Ruang dilepas sementara (indeks unik ruang parsial tidak bisa ditunda),
-- slot ditukar dalam SATU pernyataan (unique guru dan rombel diperiksa di akhir pernyataan), lalu ruang masing-masing dikembalikan.
-- Bentrok guru, rombel, dan ruang pada slot baru tetap ditolak BT409.
CREATE OR REPLACE FUNCTION sp_tukar_jadwal(p_id_a uuid, p_id_b uuid) RETURNS SETOF jadwal_pelajaran
LANGUAGE plpgsql SET search_path FROM CURRENT AS $$
DECLARE a jadwal_pelajaran; b jadwal_pelajaran; v_index text;
BEGIN
  IF p_id_a = p_id_b THEN
    RAISE EXCEPTION 'Pilih dua jadwal yang berbeda' USING ERRCODE = 'BT422';
  END IF;
  PERFORM 1 FROM jadwal_pelajaran WHERE id IN (p_id_a, p_id_b) ORDER BY id FOR UPDATE;
  SELECT * INTO a FROM jadwal_pelajaran WHERE id = p_id_a;
  IF NOT FOUND THEN RAISE EXCEPTION 'Jadwal pertama tidak ditemukan' USING ERRCODE = 'BT404'; END IF;
  SELECT * INTO b FROM jadwal_pelajaran WHERE id = p_id_b;
  IF NOT FOUND THEN RAISE EXCEPTION 'Jadwal kedua tidak ditemukan' USING ERRCODE = 'BT404'; END IF;
  IF a.id_semester <> b.id_semester THEN
    RAISE EXCEPTION 'Kedua jadwal harus pada semester yang sama' USING ERRCODE = 'BT422';
  END IF;
  IF a.id_slot_jam = b.id_slot_jam THEN
    RAISE EXCEPTION 'Kedua jadwal sudah berada pada jam yang sama' USING ERRCODE = 'BT422';
  END IF;

  BEGIN
    UPDATE jadwal_pelajaran SET id_ruangan = NULL, updated_at = now() WHERE id IN (a.id, b.id);
    UPDATE jadwal_pelajaran SET id_slot_jam = CASE id WHEN a.id THEN b.id_slot_jam ELSE a.id_slot_jam END, updated_at = now()
    WHERE id IN (a.id, b.id);
    UPDATE jadwal_pelajaran SET id_ruangan = CASE id WHEN a.id THEN a.id_ruangan ELSE b.id_ruangan END WHERE id IN (a.id, b.id);
  EXCEPTION WHEN unique_violation THEN
    GET STACKED DIAGNOSTICS v_index = CONSTRAINT_NAME;
    RAISE EXCEPTION '%', CASE v_index
      WHEN 'uq_jadwal_guru'   THEN 'Guru sudah mengajar pada jam tujuan'
      WHEN 'uq_jadwal_rombel' THEN 'Rombel sudah punya pelajaran pada jam tujuan'
      WHEN 'uq_jadwal_ruang'  THEN 'Ruangan sudah dipakai pada jam tujuan'
      ELSE 'Jadwal bentrok' END USING ERRCODE = 'BT409';
  END;
  RETURN QUERY SELECT * FROM jadwal_pelajaran WHERE id IN (a.id, b.id);
END $$;

-- BUG-097: simpan susunan jam bel satu hari secara atomik. p_slot = [{id?, jam_ke, jam_mulai, jam_selesai, jenis}]. Slot yang punya id
-- dipertahankan (id tetap, jadi jadwal dan presensi yang memakainya ikut berpindah jam), yang tanpa id dibuat, yang tidak disebut dihapus
-- (ditolak 409 bila masih dipakai jadwal atau presensi). Jam sesudahnya bergeser otomatis karena seluruh hari disimpan sekaligus.
CREATE OR REPLACE FUNCTION sp_simpan_susunan_hari(p_id_semester uuid, p_hari integer, p_slot jsonb) RETURNS SETOF slot_jam
LANGUAGE plpgsql SET search_path FROM CURRENT AS $$
DECLARE v_n integer; v_x text;
BEGIN
  IF p_hari NOT BETWEEN 1 AND 6 THEN
    RAISE EXCEPTION 'Hari harus 1 (Senin) sampai 6 (Sabtu)' USING ERRCODE = 'BT422';
  END IF;
  IF p_slot IS NULL OR jsonb_typeof(p_slot) <> 'array' THEN
    RAISE EXCEPTION 'Susunan hari harus berupa daftar jam' USING ERRCODE = 'BT422';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM semester WHERE id = p_id_semester) THEN
    RAISE EXCEPTION 'Semester tidak ditemukan' USING ERRCODE = 'BT404';
  END IF;
  PERFORM pg_advisory_xact_lock(hashtext('slot_jam:' || p_id_semester::text), p_hari);

  -- Validasi isi (lewat jsonb_to_recordset: siakad_app tidak punya hak TEMP untuk tabel sementara).
  IF EXISTS (SELECT 1 FROM jsonb_to_recordset(p_slot) AS x(id uuid, jam_ke integer, jam_mulai time, jam_selesai time, jenis text)
             WHERE x.jam_ke IS NULL OR x.jam_ke < 1 OR x.jam_mulai IS NULL OR x.jam_selesai IS NULL OR x.jam_selesai <= x.jam_mulai
                OR x.jenis NOT IN ('PELAJARAN', 'ISTIRAHAT') OR x.jenis IS NULL) THEN
    RAISE EXCEPTION 'Setiap jam wajib punya jam_ke >= 1, jam_mulai < jam_selesai, dan jenis PELAJARAN atau ISTIRAHAT' USING ERRCODE = 'BT422';
  END IF;
  SELECT x.jam_ke::text INTO v_x FROM jsonb_to_recordset(p_slot) AS x(id uuid, jam_ke integer, jam_mulai time, jam_selesai time, jenis text)
  GROUP BY x.jam_ke HAVING count(*) > 1 LIMIT 1;
  IF v_x IS NOT NULL THEN
    RAISE EXCEPTION 'Jam ke-% muncul lebih dari sekali', v_x USING ERRCODE = 'BT422';
  END IF;
  SELECT format('jam ke-%s dan jam ke-%s', a.jam_ke, b.jam_ke) INTO v_x
  FROM jsonb_to_recordset(p_slot) AS a(id uuid, jam_ke integer, jam_mulai time, jam_selesai time, jenis text)
  JOIN jsonb_to_recordset(p_slot) AS b(id uuid, jam_ke integer, jam_mulai time, jam_selesai time, jenis text)
    ON a.jam_ke < b.jam_ke AND a.jam_mulai < b.jam_selesai AND a.jam_selesai > b.jam_mulai
  LIMIT 1;
  IF v_x IS NOT NULL THEN
    RAISE EXCEPTION 'Rentang jam bertumpuk: %', v_x USING ERRCODE = 'BT409';
  END IF;
  IF EXISTS (SELECT 1 FROM jsonb_to_recordset(p_slot) AS x(id uuid, jam_ke integer, jam_mulai time, jam_selesai time, jenis text)
             WHERE x.id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM slot_jam s WHERE s.id = x.id AND s.id_semester = p_id_semester AND s.hari = p_hari)) THEN
    RAISE EXCEPTION 'Ada jam yang bukan milik semester dan hari ini' USING ERRCODE = 'BT422';
  END IF;

  -- Jam yang dibuang atau dijadikan istirahat tidak boleh masih dipakai.
  SELECT format('jam ke-%s dipakai %s jadwal dan %s presensi', s.jam_ke,
                (SELECT count(*) FROM jadwal_pelajaran j WHERE j.id_slot_jam = s.id),
                (SELECT count(*) FROM absensi_mapel a WHERE a.id_slot_jam = s.id)) INTO v_x
  FROM slot_jam s
  WHERE s.id_semester = p_id_semester AND s.hari = p_hari
    AND (NOT EXISTS (SELECT 1 FROM jsonb_to_recordset(p_slot) AS x(id uuid) WHERE x.id = s.id)
         OR EXISTS (SELECT 1 FROM jsonb_to_recordset(p_slot) AS x(id uuid, jenis text) WHERE x.id = s.id AND x.jenis = 'ISTIRAHAT' AND s.jenis = 'PELAJARAN'))
    AND (EXISTS (SELECT 1 FROM jadwal_pelajaran j WHERE j.id_slot_jam = s.id) OR EXISTS (SELECT 1 FROM absensi_mapel a WHERE a.id_slot_jam = s.id))
  ORDER BY s.jam_ke LIMIT 1;
  IF v_x IS NOT NULL THEN
    RAISE EXCEPTION 'Jam tidak bisa dibuang atau dijadikan istirahat: %. Kosongkan jadwalnya dulu', v_x USING ERRCODE = 'BT409';
  END IF;

  -- Terapkan. Penanda dipasang agar keadaan antara boleh bertumpuk; hasil akhir diperiksa di bawah.
  PERFORM set_config('siakad.susun_slot', '1', true);
  UPDATE slot_jam SET jam_ke = jam_ke + 1000 WHERE id_semester = p_id_semester AND hari = p_hari;
  DELETE FROM slot_jam s
  WHERE s.id_semester = p_id_semester AND s.hari = p_hari
    AND NOT EXISTS (SELECT 1 FROM jsonb_to_recordset(p_slot) AS x(id uuid) WHERE x.id = s.id);
  UPDATE slot_jam s SET jam_ke = x.jam_ke, jam_mulai = x.jam_mulai, jam_selesai = x.jam_selesai, jenis = x.jenis, updated_at = now()
  FROM jsonb_to_recordset(p_slot) AS x(id uuid, jam_ke integer, jam_mulai time, jam_selesai time, jenis text)
  WHERE s.id = x.id;
  INSERT INTO slot_jam (id_semester, hari, jam_ke, jam_mulai, jam_selesai, jenis)
  SELECT p_id_semester, p_hari, x.jam_ke, x.jam_mulai, x.jam_selesai, x.jenis
  FROM jsonb_to_recordset(p_slot) AS x(id uuid, jam_ke integer, jam_mulai time, jam_selesai time, jenis text)
  WHERE x.id IS NULL;
  PERFORM set_config('siakad.susun_slot', '', true);

  SELECT count(*) INTO v_n FROM slot_jam a JOIN slot_jam b
    ON a.id_semester = b.id_semester AND a.hari = b.hari AND a.id < b.id AND a.jam_mulai < b.jam_selesai AND a.jam_selesai > b.jam_mulai
  WHERE a.id_semester = p_id_semester AND a.hari = p_hari;
  IF v_n > 0 THEN
    RAISE EXCEPTION 'Rentang jam bertumpuk dengan slot lain pada hari yang sama' USING ERRCODE = 'BT409';
  END IF;
  RETURN QUERY SELECT * FROM slot_jam WHERE id_semester = p_id_semester AND hari = p_hari ORDER BY jam_ke;
END $$;
