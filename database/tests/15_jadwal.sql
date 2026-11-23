-- database/tests/15_jadwal.sql (F3-01, Vasha). Uji bentrok jadwal pelajaran (guru, ruang, rombel), slot jam, jadwal ujian, pengawas,
-- dan penempatan peserta ujian untuk database/sql/jenjang/15_jadwal.sql. Spesifikasi: API_AND_DB_LOGIC.md §3.3.
-- Pakai (runner: node database/tests/run-jadwal.mjs), atau langsung pada satu schema jenjang yang sudah di-deploy dan di-seed:
--   PGOPTIONS="-c search_path=schema_smktr" psql -v ON_ERROR_STOP=1 -U siakad_owner -d <db> -f database/tests/15_jadwal.sql
-- Prasyarat: seed sintetis seeds/sintetis/10_akademik, 20_guru_staf, 30_siswa pada schema itu (pengampu, rombel, ruangan, siswa).
-- Dijalankan sebagai siakad_owner: hak EXECUTE fungsi sp_* untuk siakad_app menunggu loop fungsi tahap 2 (95_grants.sql, F4-01).
-- Seluruhnya berada dalam satu transaksi yang di-ROLLBACK, jadi tidak meninggalkan data. Gagal bila satu kasus tidak sesuai harapan.
\set ON_ERROR_STOP on
BEGIN;

CREATE TEMP TABLE hasil (no serial, nama text, lulus boolean, rincian text);
CREATE TEMP TABLE fx (k text PRIMARY KEY, v uuid);

-- Menjalankan p_sql. p_state NULL = harus berhasil. Bila tidak NULL = harus gagal dengan SQLSTATE itu dan pesan memuat p_pesan.
CREATE FUNCTION pg_temp.uji(p_nama text, p_sql text, p_state text DEFAULT NULL, p_pesan text DEFAULT NULL) RETURNS void
LANGUAGE plpgsql AS $$
DECLARE v_state text; v_msg text; v_ok boolean; v_rinci text;
BEGIN
  BEGIN
    EXECUTE p_sql;
  EXCEPTION WHEN OTHERS THEN
    GET STACKED DIAGNOSTICS v_state = RETURNED_SQLSTATE, v_msg = MESSAGE_TEXT;
  END;
  IF p_state IS NULL THEN
    v_ok := v_state IS NULL;
    v_rinci := CASE WHEN v_ok THEN 'berhasil' ELSE format('seharusnya berhasil, tetapi %s: %s', v_state, v_msg) END;
  ELSE
    -- coalesce: bila kasus berhasil padahal harus ditolak, v_state NULL membuat perbandingan NULL, yang tanpa coalesce lolos sebagai bukan-gagal.
    v_ok := coalesce(v_state = p_state AND (p_pesan IS NULL OR v_msg ILIKE '%' || p_pesan || '%'), false);
    v_rinci := CASE WHEN v_ok THEN format('ditolak %s: %s', v_state, v_msg)
                    WHEN v_state IS NULL THEN format('seharusnya ditolak %s, tetapi berhasil', p_state)
                    ELSE format('seharusnya %s (%s), tetapi %s: %s', p_state, coalesce(p_pesan, '-'), v_state, v_msg) END;
  END IF;
  INSERT INTO pg_temp.hasil (nama, lulus, rincian) VALUES (p_nama, v_ok, v_rinci);
END $$;

-- Pernyataan benar/salah atas data (bukan galat).
CREATE FUNCTION pg_temp.cek(p_nama text, p_kondisi boolean, p_rinci text DEFAULT '') RETURNS void
LANGUAGE sql AS $$ INSERT INTO pg_temp.hasil (nama, lulus, rincian) VALUES (p_nama, coalesce(p_kondisi, false), p_rinci) $$;

CREATE FUNCTION pg_temp.f(p_k text) RETURNS uuid LANGUAGE sql AS $$ SELECT v FROM pg_temp.fx WHERE k = p_k $$;

-- ─── Fixture dari seed ───────────────────────────────────────────────────────────────────────────────────────────
DO $$
DECLARE s uuid; p1 record; p2 record; p3 record; p4 record; p5 record;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pengampu_mapel) OR NOT EXISTS (SELECT 1 FROM penempatan_siswa) THEN
    RAISE EXCEPTION 'Seed sintetis belum dijalankan pada % (10_akademik, 20_guru_staf, 30_siswa)', current_schema();
  END IF;
  -- P1: guru G1 di rombel R1. P2: G1 di rombel lain (bentrok guru). P3: rombel R1 dengan guru lain (bentrok rombel).
  -- P4 dan P5: guru dan rombel masing-masing berbeda dari semua yang lain (bentrok ruang, ruang kosong, kapasitas).
  -- Semester yang sedang berjalan: hanya di sana siswa punya penempatan AKTIF (seed sejak BUG-023; semester berikutnya terisi lewat kenaikan otomatis).
  SELECT * INTO p1 FROM pengampu_mapel WHERE is_active AND id_semester = (SELECT id FROM semester WHERE is_active) ORDER BY id LIMIT 1;
  s := p1.id_semester;
  SELECT * INTO p2 FROM pengampu_mapel WHERE is_active AND id_semester = s AND id_guru = p1.id_guru AND id_rombel <> p1.id_rombel ORDER BY id LIMIT 1;
  SELECT * INTO p3 FROM pengampu_mapel WHERE is_active AND id_semester = s AND id_rombel = p1.id_rombel AND id_guru <> p1.id_guru ORDER BY id LIMIT 1;
  SELECT * INTO p4 FROM pengampu_mapel WHERE is_active AND id_semester = s AND id_guru NOT IN (p1.id_guru, p3.id_guru)
    AND id_rombel NOT IN (p1.id_rombel, p2.id_rombel) ORDER BY id LIMIT 1;
  SELECT * INTO p5 FROM pengampu_mapel WHERE is_active AND id_semester = s AND id_guru NOT IN (p1.id_guru, p3.id_guru, p4.id_guru)
    AND id_rombel NOT IN (p1.id_rombel, p2.id_rombel, p4.id_rombel) ORDER BY id LIMIT 1;
  IF p2.id IS NULL OR p3.id IS NULL OR p4.id IS NULL OR p5.id IS NULL THEN
    RAISE EXCEPTION 'Seed tidak cukup untuk fixture jadwal (butuh 5 pengampu dengan pola guru/rombel tertentu)';
  END IF;
  INSERT INTO pg_temp.fx VALUES ('S', s), ('P1', p1.id), ('P2', p2.id), ('P3', p3.id), ('P4', p4.id), ('P5', p5.id),
    ('G1', p1.id_guru), ('R1', p1.id_rombel), ('R2', p2.id_rombel), ('R4', p4.id_rombel), ('R5', p5.id_rombel);
  INSERT INTO pg_temp.fx SELECT 'RUANG_R1', id_ruangan FROM rombel WHERE id = p1.id_rombel AND id_ruangan IS NOT NULL;
  -- Ruangan bebas pemakaian rombel mana pun di fixture, kapasitas besar.
  INSERT INTO pg_temp.fx SELECT 'RUANG_X', id FROM ruangan
    WHERE id NOT IN (SELECT id_ruangan FROM rombel WHERE id_ruangan IS NOT NULL) ORDER BY kode_ruangan LIMIT 1;
  UPDATE ruangan SET kapasitas = 100 WHERE id = pg_temp.f('RUANG_X');
  -- Slot (hari 6, jam_ke 91-93 supaya tidak bertabrakan dengan data lain): dua jam pelajaran dan satu istirahat.
  INSERT INTO slot_jam (id, id_semester, hari, jam_ke, jam_mulai, jam_selesai, jenis) VALUES
    (gen_random_uuid(), s, 6, 91, '22:00', '22:45', 'PELAJARAN'),
    (gen_random_uuid(), s, 6, 92, '22:45', '23:30', 'PELAJARAN'),
    (gen_random_uuid(), s, 6, 93, '23:30', '23:59', 'ISTIRAHAT'),
    (gen_random_uuid(), s, 6, 94, '21:00', '21:45', 'PELAJARAN');
  INSERT INTO pg_temp.fx SELECT 'SLOT' || (jam_ke - 90), id FROM slot_jam WHERE id_semester = s AND hari = 6 AND jam_ke BETWEEN 91 AND 94;
END $$;

-- ─── A. Jadwal pelajaran: bentrok guru, rombel, ruang (sp_simpan_jadwal) ─────────────────────────────────────────
SELECT pg_temp.uji('A1 simpan jadwal baru (P1, slot 1)', format('SELECT sp_simpan_jadwal(NULL, %L, %L, NULL)', pg_temp.f('P1'), pg_temp.f('SLOT1')));
SELECT pg_temp.cek('A2 id_guru, id_rombel, id_semester disalin dari pengampu; ruang = ruang induk rombel',
  (SELECT j.id_guru = pm.id_guru AND j.id_rombel = pm.id_rombel AND j.id_semester = pm.id_semester
          AND j.id_ruangan IS NOT DISTINCT FROM (SELECT id_ruangan FROM rombel WHERE id = pm.id_rombel)
   FROM jadwal_pelajaran j JOIN pengampu_mapel pm ON pm.id = j.id_pengampu WHERE j.id_pengampu = pg_temp.f('P1')));
-- Ruang dipakai bergantian supaya tiap kasus hanya melanggar SATU aturan: P2 memakai ruang induk R2 (beda dari R1).
SELECT pg_temp.uji('A3 bentrok GURU: guru yang sama, slot sama, rombel dan ruang berbeda', format('SELECT sp_simpan_jadwal(NULL, %L, %L, NULL)', pg_temp.f('P2'), pg_temp.f('SLOT1')),
  'BT409', 'Guru sudah mengajar pada jam ini');
SELECT pg_temp.uji('A4 bentrok ROMBEL: rombel yang sama, slot sama, guru dan ruang berbeda', format('SELECT sp_simpan_jadwal(NULL, %L, %L, %L)', pg_temp.f('P3'), pg_temp.f('SLOT1'), pg_temp.f('RUANG_X')),
  'BT409', 'Rombel sudah punya pelajaran pada jam ini');
SELECT pg_temp.uji('A5 bentrok RUANG: ruang yang sama, slot sama, guru dan rombel berbeda', format('SELECT sp_simpan_jadwal(NULL, %L, %L, %L)', pg_temp.f('P4'), pg_temp.f('SLOT1'), pg_temp.f('RUANG_R1')),
  'BT409', 'Ruangan sudah dipakai pada jam ini');
SELECT pg_temp.uji('A6 slot yang sama boleh dipakai guru, rombel, dan ruang lain', format('SELECT sp_simpan_jadwal(NULL, %L, %L, %L)', pg_temp.f('P4'), pg_temp.f('SLOT1'), pg_temp.f('RUANG_X')));
SELECT pg_temp.uji('A7 slot berbeda untuk guru yang sama berhasil', format('SELECT sp_simpan_jadwal(NULL, %L, %L, NULL)', pg_temp.f('P2'), pg_temp.f('SLOT2')));

-- Ruang NULL (rombel tanpa ruang induk dan tanpa ruang eksplisit) tidak dicek bentrok.
UPDATE rombel SET id_ruangan = NULL WHERE id IN (pg_temp.f('R4'), pg_temp.f('R5'));
UPDATE rombel SET jumlah_siswa = 30 WHERE id = pg_temp.f('R5');
SELECT pg_temp.uji('A8a jadwal tanpa ruang, slot 4 (P5)', format('SELECT sp_simpan_jadwal(NULL, %L, %L, NULL)', pg_temp.f('P5'), pg_temp.f('SLOT4')));
SELECT pg_temp.uji('A8b jadwal tanpa ruang, slot 4 yang sama (P4): dua ruang NULL tidak dianggap bentrok', format('SELECT sp_simpan_jadwal(NULL, %L, %L, NULL)', pg_temp.f('P4'), pg_temp.f('SLOT4')));
SELECT pg_temp.cek('A9 id_ruangan tersimpan NULL pada keduanya', (SELECT count(*) = 2 FROM jadwal_pelajaran WHERE id_slot_jam = pg_temp.f('SLOT4') AND id_ruangan IS NULL));

-- Validasi di dalam fungsi.
UPDATE ruangan SET kapasitas = 5 WHERE id = pg_temp.f('RUANG_X');
SELECT pg_temp.uji('A10 ruang tidak muat untuk jumlah siswa rombel', format('SELECT sp_simpan_jadwal(NULL, %L, %L, %L)', pg_temp.f('P5'), pg_temp.f('SLOT2'), pg_temp.f('RUANG_X')),
  'BT422', 'tidak muat');
UPDATE ruangan SET kapasitas = 100 WHERE id = pg_temp.f('RUANG_X');
SELECT pg_temp.uji('A11 slot istirahat tidak bisa diisi pelajaran', format('SELECT sp_simpan_jadwal(NULL, %L, %L, NULL)', pg_temp.f('P5'), pg_temp.f('SLOT3')),
  'BT422', 'istirahat');
SELECT pg_temp.uji('A12 pengampu tidak ada', format('SELECT sp_simpan_jadwal(NULL, %L, %L, NULL)', gen_random_uuid(), pg_temp.f('SLOT2')), 'BT404', 'Pengampu tidak ditemukan');
SELECT pg_temp.uji('A13 slot tidak ada', format('SELECT sp_simpan_jadwal(NULL, %L, %L, NULL)', pg_temp.f('P5'), gen_random_uuid()), 'BT404', 'Slot jam tidak ditemukan');
SELECT pg_temp.uji('A14 ruangan tidak ada', format('SELECT sp_simpan_jadwal(NULL, %L, %L, %L)', pg_temp.f('P5'), pg_temp.f('SLOT2'), gen_random_uuid()), 'BT404', 'Ruangan tidak ditemukan');
UPDATE pengampu_mapel SET is_active = false WHERE id = pg_temp.f('P5');
SELECT pg_temp.uji('A15 pengampu tidak aktif', format('SELECT sp_simpan_jadwal(NULL, %L, %L, NULL)', pg_temp.f('P5'), pg_temp.f('SLOT2')), 'BT409', 'tidak aktif');
UPDATE pengampu_mapel SET is_active = true WHERE id = pg_temp.f('P5');

-- Memindahkan jadwal yang ada.
SELECT pg_temp.uji('A16 pindah jadwal P1 ke slot 2 yang sudah dipakai guru G1 (P2): bentrok guru',
  format('SELECT sp_simpan_jadwal(%L, NULL, %L, NULL)', (SELECT id FROM jadwal_pelajaran WHERE id_pengampu = pg_temp.f('P1')), pg_temp.f('SLOT2')),
  'BT409', 'Guru sudah mengajar pada jam ini');
SELECT pg_temp.uji('A17 pindah jadwal P1 ke slot 4 (kosong)',
  format('SELECT sp_simpan_jadwal(%L, NULL, %L, NULL)', (SELECT id FROM jadwal_pelajaran WHERE id_pengampu = pg_temp.f('P1')), pg_temp.f('SLOT4')));
SELECT pg_temp.cek('A18 pindah mempertahankan ruang dan pengampu',
  (SELECT id_slot_jam = pg_temp.f('SLOT4') AND id_ruangan = pg_temp.f('RUANG_R1') FROM jadwal_pelajaran WHERE id_pengampu = pg_temp.f('P1')));
SELECT pg_temp.uji('A19 pindah jadwal yang tidak ada', format('SELECT sp_simpan_jadwal(%L, NULL, %L, NULL)', gen_random_uuid(), pg_temp.f('SLOT2')), 'BT404', 'Jadwal tidak ditemukan');

-- ─── B. Jaring pengaman unique index (dua admin menyimpan bersamaan: INSERT langsung tanpa fungsi) ───────────────
SELECT pg_temp.uji('B1 INSERT langsung: guru ganda ditolak uq_jadwal_guru (P1 ke slot 2, guru G1 sudah di sana lewat P2)',
  format('INSERT INTO jadwal_pelajaran (id_pengampu, id_slot_jam, id_ruangan) VALUES (%L, %L, NULL)', pg_temp.f('P1'), pg_temp.f('SLOT2')),
  '23505', 'uq_jadwal_guru');
SELECT pg_temp.uji('B2 INSERT langsung: rombel ganda ditolak uq_jadwal_rombel',
  format('INSERT INTO jadwal_pelajaran (id_pengampu, id_slot_jam, id_ruangan) VALUES (%L, %L, %L)', pg_temp.f('P3'), pg_temp.f('SLOT4'), pg_temp.f('RUANG_X')),
  '23505', 'uq_jadwal_rombel');
SELECT pg_temp.uji('B3 INSERT langsung: ruang ganda ditolak uq_jadwal_ruang',
  format('INSERT INTO jadwal_pelajaran (id_pengampu, id_slot_jam, id_ruangan) VALUES (%L, %L, %L)', pg_temp.f('P5'), pg_temp.f('SLOT1'), pg_temp.f('RUANG_X')),
  '23505', 'uq_jadwal_ruang');
SELECT pg_temp.uji('B4 INSERT langsung dengan id_guru dan id_rombel palsu: trigger menimpa dengan nilai pengampu',
  format('INSERT INTO jadwal_pelajaran (id_semester, id_pengampu, id_guru, id_rombel, id_slot_jam) SELECT %L, %L, %L, %L, %L',
    pg_temp.f('S'), pg_temp.f('P5'), pg_temp.f('G1'), pg_temp.f('R1'), pg_temp.f('SLOT2')));
SELECT pg_temp.cek('B5 nilai palsu tidak tersimpan',
  (SELECT j.id_guru = pm.id_guru AND j.id_rombel = pm.id_rombel FROM jadwal_pelajaran j JOIN pengampu_mapel pm ON pm.id = j.id_pengampu
   WHERE j.id_pengampu = pg_temp.f('P5') AND j.id_slot_jam = pg_temp.f('SLOT2')));
SELECT pg_temp.uji('B6 INSERT langsung dengan pengampu tidak ada: BT404',
  format('INSERT INTO jadwal_pelajaran (id_semester, id_pengampu, id_guru, id_rombel, id_slot_jam) SELECT %L, %L, %L, %L, %L',
    pg_temp.f('S'), gen_random_uuid(), pg_temp.f('G1'), pg_temp.f('R1'), pg_temp.f('SLOT2')), 'BT404', 'Pengampu tidak ditemukan');

-- ─── C. Slot jam ─────────────────────────────────────────────────────────────────────────────────────────────────
SELECT pg_temp.uji('C1 slot bertumpuk pada hari yang sama ditolak', format('INSERT INTO slot_jam (id_semester, hari, jam_ke, jam_mulai, jam_selesai) VALUES (%L, 6, 95, ''22:30'', ''23:00'')', pg_temp.f('S')), 'BT409', 'bertumpuk');
SELECT pg_temp.uji('C2 slot yang bersambung (selesai = mulai berikutnya) boleh', format('INSERT INTO slot_jam (id_semester, hari, jam_ke, jam_mulai, jam_selesai) VALUES (%L, 6, 96, ''20:00'', ''21:00'')', pg_temp.f('S')));
SELECT pg_temp.uji('C3 jam selesai sebelum jam mulai ditolak CHECK', format('INSERT INTO slot_jam (id_semester, hari, jam_ke, jam_mulai, jam_selesai) VALUES (%L, 6, 97, ''20:00'', ''19:00'')', pg_temp.f('S')), '23514', 'ck_slot_waktu');
SELECT pg_temp.uji('C4 hari di luar 1-6 ditolak CHECK', format('INSERT INTO slot_jam (id_semester, hari, jam_ke, jam_mulai, jam_selesai) VALUES (%L, 7, 1, ''06:00'', ''06:30'')', pg_temp.f('S')), '23514', 'ck_slot_hari');
SELECT pg_temp.uji('C5 jenis di luar PELAJARAN/ISTIRAHAT ditolak CHECK', format('INSERT INTO slot_jam (id_semester, hari, jam_ke, jam_mulai, jam_selesai, jenis) VALUES (%L, 6, 98, ''05:00'', ''05:30'', ''LAIN'')', pg_temp.f('S')), '23514', 'ck_slot_jenis');
SELECT pg_temp.uji('C6 hapus slot yang dipakai jadwal ditolak', format('DELETE FROM slot_jam WHERE id = %L', pg_temp.f('SLOT4')), 'BT409', 'masih dipakai');
SELECT pg_temp.uji('C7 hapus slot yang tidak dipakai berhasil', format('DELETE FROM slot_jam WHERE id = %L', pg_temp.f('SLOT3')));
SELECT pg_temp.cek('C8 trigger mengambil advisory xact lock per semester dan hari (BUG-099, BUG-098)',
  EXISTS (SELECT 1 FROM pg_locks
          WHERE pid = pg_backend_pid() AND locktype = 'advisory' AND objsubid = 2 AND granted
            AND classid = (hashtext('slot_jam:' || pg_temp.f('S')::text)::bit(32)::bigint)::oid
            AND objid = 6::oid));

-- ─── D. Beban jam ────────────────────────────────────────────────────────────────────────────────────────────────
SELECT pg_temp.cek('D1 v_jadwal_beban menghitung jam terpasang per pengampu',
  (SELECT jam_terpasang = 1 FROM v_jadwal_beban WHERE id_pengampu = pg_temp.f('P1'))
  AND (SELECT jam_terpasang = 1 FROM v_jadwal_beban WHERE id_pengampu = pg_temp.f('P2'))
  AND (SELECT jam_terpasang = 0 FROM v_jadwal_beban WHERE id_pengampu = pg_temp.f('P3')));

-- ─── E. Jadwal ujian dan pengawas ────────────────────────────────────────────────────────────────────────────────
DO $$
DECLARE s uuid := pg_temp.f('S'); pa uuid := gen_random_uuid(); pb uuid := gen_random_uuid(); m uuid[]; ra uuid[]; ru1 uuid; ru2 uuid;
BEGIN
  INSERT INTO periode_ujian (id, id_semester, jenis_ujian, tgl_mulai, tgl_selesai) VALUES
    (pa, s, 'PAS', '2026-12-01', '2026-12-05'), (pb, s, 'PTS', '2026-10-01', '2026-10-05');
  INSERT INTO sesi_ujian (id_periode_ujian, no_sesi, jam_mulai, jam_selesai) VALUES (pa, 1, '07:30', '09:30'), (pa, 2, '10:00', '12:00'), (pb, 1, '07:30', '09:30');
  INSERT INTO pg_temp.fx SELECT 'PERIODE_A', pa UNION ALL SELECT 'PERIODE_B', pb;
  INSERT INTO pg_temp.fx SELECT 'SESI_A' || no_sesi, id FROM sesi_ujian WHERE id_periode_ujian = pa;
  INSERT INTO pg_temp.fx SELECT 'SESI_B1', id FROM sesi_ujian WHERE id_periode_ujian = pb;
  SELECT array_agg(id ORDER BY kode_mapel) INTO m FROM (SELECT id, kode_mapel FROM mata_pelajaran ORDER BY kode_mapel LIMIT 2) q;
  INSERT INTO pg_temp.fx VALUES ('MAPEL1', m[1]), ('MAPEL2', m[2]);
  -- Dua ruang ujian dari ruangan berkapasitas.
  SELECT array_agg(id ORDER BY kode_ruangan) INTO ra FROM (SELECT id, kode_ruangan FROM ruangan WHERE kapasitas >= 20 ORDER BY kode_ruangan LIMIT 2) q;
  ru1 := ra[1]; ru2 := ra[2];
  INSERT INTO ruang_ujian (id_periode_ujian, id_ruangan, kapasitas_ujian, urutan) VALUES (pa, ru1, 10, 1), (pa, ru2, 10, 2);
  INSERT INTO pg_temp.fx SELECT 'RU' || urutan, id FROM ruang_ujian WHERE id_periode_ujian = pa;
  INSERT INTO pg_temp.fx VALUES ('RUANGAN1', ru1);
END $$;

SELECT pg_temp.uji('E1 jadwal ujian pertama berhasil', format('INSERT INTO jadwal_ujian (id_periode_ujian, id_sesi_ujian, tanggal, id_mata_pelajaran, tingkat) VALUES (%L, %L, ''2026-12-02'', %L, ''X'')',
  pg_temp.f('PERIODE_A'), pg_temp.f('SESI_A1'), pg_temp.f('MAPEL1')));
SELECT pg_temp.uji('E2 kelompok yang sama, tanggal dan sesi sama, mapel lain: bentrok', format('INSERT INTO jadwal_ujian (id_periode_ujian, id_sesi_ujian, tanggal, id_mata_pelajaran, tingkat) VALUES (%L, %L, ''2026-12-02'', %L, ''X'')',
  pg_temp.f('PERIODE_A'), pg_temp.f('SESI_A1'), pg_temp.f('MAPEL2')), 'BT409', 'sudah punya ujian');
SELECT pg_temp.uji('E3 tingkat lain pada sesi yang sama boleh', format('INSERT INTO jadwal_ujian (id_periode_ujian, id_sesi_ujian, tanggal, id_mata_pelajaran, tingkat) VALUES (%L, %L, ''2026-12-02'', %L, ''XI'')',
  pg_temp.f('PERIODE_A'), pg_temp.f('SESI_A1'), pg_temp.f('MAPEL2')));
SELECT pg_temp.uji('E4 program keahlian berbeda pada tingkat dan sesi yang sama boleh', format('INSERT INTO jadwal_ujian (id_periode_ujian, id_sesi_ujian, tanggal, id_mata_pelajaran, tingkat, program_keahlian) VALUES (%L, %L, ''2026-12-02'', %L, ''X'', ''TR'')',
  pg_temp.f('PERIODE_A'), pg_temp.f('SESI_A1'), pg_temp.f('MAPEL2')));
SELECT pg_temp.uji('E5 program keahlian yang sama (TR) pada tingkat dan sesi yang sama: bentrok', format('INSERT INTO jadwal_ujian (id_periode_ujian, id_sesi_ujian, tanggal, id_mata_pelajaran, tingkat, program_keahlian) VALUES (%L, %L, ''2026-12-02'', %L, ''X'', ''TR'')',
  pg_temp.f('PERIODE_A'), pg_temp.f('SESI_A1'), pg_temp.f('MAPEL1')), 'BT409', 'sudah punya ujian');
SELECT pg_temp.uji('E6 tanggal di luar periode ditolak', format('INSERT INTO jadwal_ujian (id_periode_ujian, id_sesi_ujian, tanggal, id_mata_pelajaran, tingkat) VALUES (%L, %L, ''2026-12-09'', %L, ''XII'')',
  pg_temp.f('PERIODE_A'), pg_temp.f('SESI_A1'), pg_temp.f('MAPEL1')), 'BT422', 'luar periode');
SELECT pg_temp.uji('E7 sesi milik periode lain ditolak', format('INSERT INTO jadwal_ujian (id_periode_ujian, id_sesi_ujian, tanggal, id_mata_pelajaran, tingkat) VALUES (%L, %L, ''2026-12-03'', %L, ''XII'')',
  pg_temp.f('PERIODE_A'), pg_temp.f('SESI_B1'), pg_temp.f('MAPEL1')), 'BT422', 'bukan milik periode');
SELECT pg_temp.uji('E8 periode tidak ada: BT404 (trigger lebih dulu dari FK)', format('INSERT INTO jadwal_ujian (id_periode_ujian, id_sesi_ujian, tanggal, id_mata_pelajaran, tingkat) VALUES (%L, %L, ''2026-12-03'', %L, ''XII'')',
  gen_random_uuid(), pg_temp.f('SESI_A1'), pg_temp.f('MAPEL1')), 'BT404', 'Periode ujian tidak ditemukan');
SELECT pg_temp.uji('E9 kapasitas ujian melebihi kapasitas ruangan ditolak', format('UPDATE ruang_ujian SET kapasitas_ujian = (SELECT kapasitas + 1 FROM ruangan WHERE id = %L) WHERE id = %L', pg_temp.f('RUANGAN1'), pg_temp.f('RU1')),
  'BT422', 'melebihi kapasitas');
SELECT pg_temp.uji('E10 kapasitas ujian nol ditolak CHECK', format('UPDATE ruang_ujian SET kapasitas_ujian = 0 WHERE id = %L', pg_temp.f('RU1')), '23514', 'ck_ruang_kapasitas');
SELECT pg_temp.uji('E11 pengawas pertama berhasil', format('INSERT INTO pengawas_ujian (id_periode_ujian, id_ruang_ujian, id_sesi_ujian, tanggal, id_guru) VALUES (%L, %L, %L, ''2026-12-02'', %L)',
  pg_temp.f('PERIODE_A'), pg_temp.f('RU1'), pg_temp.f('SESI_A1'), pg_temp.f('G1')));
SELECT pg_temp.uji('E12 guru yang sama mengawasi ruang lain pada sesi yang sama: bentrok', format('INSERT INTO pengawas_ujian (id_periode_ujian, id_ruang_ujian, id_sesi_ujian, tanggal, id_guru) VALUES (%L, %L, %L, ''2026-12-02'', %L)',
  pg_temp.f('PERIODE_A'), pg_temp.f('RU2'), pg_temp.f('SESI_A1'), pg_temp.f('G1')), 'BT409', 'sudah mengawasi');
SELECT pg_temp.uji('E13 guru yang sama pada sesi berikutnya boleh', format('INSERT INTO pengawas_ujian (id_periode_ujian, id_ruang_ujian, id_sesi_ujian, tanggal, id_guru) VALUES (%L, %L, %L, ''2026-12-02'', %L)',
  pg_temp.f('PERIODE_A'), pg_temp.f('RU2'), pg_temp.f('SESI_A2'), pg_temp.f('G1')));
SELECT pg_temp.uji('E14 dua pengawas pada satu ruang boleh (guru lain)', format('INSERT INTO pengawas_ujian (id_periode_ujian, id_ruang_ujian, id_sesi_ujian, tanggal, id_guru) VALUES (%L, %L, %L, ''2026-12-02'', %L)',
  pg_temp.f('PERIODE_A'), pg_temp.f('RU1'), pg_temp.f('SESI_A1'), (SELECT id_guru FROM pengampu_mapel WHERE id = pg_temp.f('P3'))));
SELECT pg_temp.uji('E15 ruang dari periode lain ditolak', format('INSERT INTO pengawas_ujian (id_periode_ujian, id_ruang_ujian, id_sesi_ujian, tanggal, id_guru) VALUES (%L, %L, %L, ''2026-10-02'', %L)',
  pg_temp.f('PERIODE_B'), pg_temp.f('RU1'), pg_temp.f('SESI_B1'), pg_temp.f('G1')), 'BT422', 'bukan milik periode');
SELECT pg_temp.uji('E16 hapus sesi yang dipakai jadwal ditolak', format('DELETE FROM sesi_ujian WHERE id = %L', pg_temp.f('SESI_A1')), 'BT409', 'masih dipakai');
SELECT pg_temp.uji('E17 status penempatan di luar BELUM/DRAFT/DIUMUMKAN ditolak CHECK', format('UPDATE periode_ujian SET status_penempatan = ''LAIN'' WHERE id = %L', pg_temp.f('PERIODE_A')), '23514', 'ck_periode_penempatan');

-- ─── F. Penempatan peserta ujian ─────────────────────────────────────────────────────────────────────────────────
-- Periode C memakai semua siswa aktif berrombel pada semester fixture, dengan ruang ujian secukupnya.
DO $$
DECLARE pc uuid := gen_random_uuid();
BEGIN
  -- Satu PAS per semester (BUG-059): periode A dan B milik bagian E dibuang beserta turunannya sebelum periode C dibuat.
  DELETE FROM pengawas_ujian WHERE id_periode_ujian IN (pg_temp.f('PERIODE_A'), pg_temp.f('PERIODE_B'));
  DELETE FROM jadwal_ujian   WHERE id_periode_ujian IN (pg_temp.f('PERIODE_A'), pg_temp.f('PERIODE_B'));
  DELETE FROM ruang_ujian    WHERE id_periode_ujian IN (pg_temp.f('PERIODE_A'), pg_temp.f('PERIODE_B'));
  DELETE FROM sesi_ujian     WHERE id_periode_ujian IN (pg_temp.f('PERIODE_A'), pg_temp.f('PERIODE_B'));
  DELETE FROM periode_ujian  WHERE id IN (pg_temp.f('PERIODE_A'), pg_temp.f('PERIODE_B'));
  INSERT INTO periode_ujian (id, id_semester, jenis_ujian, tgl_mulai, tgl_selesai) VALUES (pc, pg_temp.f('S'), 'PAS', '2026-12-08', '2026-12-12');
  INSERT INTO pg_temp.fx VALUES ('PERIODE_C', pc);
END $$;

SELECT pg_temp.uji('F1 generate tanpa ruang ujian: kapasitas kurang', format('SELECT sp_generate_penempatan(%L, ''CAMPUR'')', pg_temp.f('PERIODE_C')), 'BT422', 'Kapasitas ruang ujian');
SELECT pg_temp.uji('F2 strategi tidak dikenal', format('SELECT sp_generate_penempatan(%L, ''ACAK'')', pg_temp.f('PERIODE_C')), 'BT422', 'tidak dikenal');
SELECT pg_temp.uji('F3 periode tidak ada', format('SELECT sp_generate_penempatan(%L, ''CAMPUR'')', gen_random_uuid()), 'BT404', 'Periode ujian tidak ditemukan');
-- Ruang ujian: semua ruangan berkapasitas, kapasitas ujian = kapasitas fisik, sampai muat.
INSERT INTO ruang_ujian (id_periode_ujian, id_ruangan, kapasitas_ujian, urutan)
SELECT pg_temp.f('PERIODE_C'), id, kapasitas, row_number() OVER (ORDER BY kode_ruangan) FROM ruangan WHERE kapasitas > 0 ORDER BY kode_ruangan;
SELECT pg_temp.uji('F4 generate CAMPUR berhasil', format('SELECT sp_generate_penempatan(%L, ''CAMPUR'')', pg_temp.f('PERIODE_C')));
SELECT pg_temp.cek('F5 jumlah peserta = jumlah kandidat; status DRAFT',
  (SELECT count(*) FROM peserta_ujian WHERE id_periode_ujian = pg_temp.f('PERIODE_C')) = (SELECT count(*) FROM fn_kandidat_peserta(pg_temp.f('PERIODE_C')))
  AND (SELECT status_penempatan FROM periode_ujian WHERE id = pg_temp.f('PERIODE_C')) = 'DRAFT');
SELECT pg_temp.cek('F6 nomor peserta berformat <JENJANG>-<TAHUN>-<SEMESTER>-PAS-0001 dan unik, berurutan',
  (SELECT min(no_peserta) ~ '^[A-Z]+-2026-[12]-PAS-0001$' AND count(DISTINCT no_peserta) = count(*) FROM peserta_ujian WHERE id_periode_ujian = pg_temp.f('PERIODE_C')),
  (SELECT min(no_peserta) FROM peserta_ujian WHERE id_periode_ujian = pg_temp.f('PERIODE_C')));
SELECT pg_temp.cek('F7 tidak ada siswa ganda dan tiap kursi terisi satu orang',
  (SELECT count(DISTINCT id_siswa) = count(*) AND count(DISTINCT (id_ruang_ujian, no_kursi)) = count(*) FROM peserta_ujian WHERE id_periode_ujian = pg_temp.f('PERIODE_C')));
SELECT pg_temp.cek('F8 CAMPUR: dua peserta pertama berasal dari rombel berbeda',
  (SELECT count(DISTINCT ps.id_rombel) = 2 FROM (SELECT id_siswa FROM peserta_ujian WHERE id_periode_ujian = pg_temp.f('PERIODE_C') ORDER BY no_peserta LIMIT 2) pu
   JOIN penempatan_siswa ps ON ps.id_siswa = pu.id_siswa AND ps.status = 'AKTIF'
   JOIN rombel r ON r.id = ps.id_rombel AND r.id_semester = pg_temp.f('S')));
SELECT pg_temp.uji('F9 generate ulang saat DRAFT (BERURUTAN) berhasil', format('SELECT sp_generate_penempatan(%L, ''BERURUTAN'')', pg_temp.f('PERIODE_C')));
SELECT pg_temp.cek('F10 BERURUTAN: dua peserta pertama dari rombel yang sama (rombel pertama punya >= 2 siswa)',
  (SELECT count(DISTINCT ps.id_rombel) = 1 FROM (SELECT id_siswa FROM peserta_ujian WHERE id_periode_ujian = pg_temp.f('PERIODE_C') ORDER BY no_peserta LIMIT 2) pu
   JOIN penempatan_siswa ps ON ps.id_siswa = pu.id_siswa AND ps.status = 'AKTIF'
   JOIN rombel r ON r.id = ps.id_rombel AND r.id_semester = pg_temp.f('S')));
SELECT pg_temp.uji('F11 umumkan berhasil', format('SELECT sp_umumkan_penempatan(%L)', pg_temp.f('PERIODE_C')));
SELECT pg_temp.cek('F12 status DIUMUMKAN', (SELECT status_penempatan = 'DIUMUMKAN' FROM periode_ujian WHERE id = pg_temp.f('PERIODE_C')));
SELECT pg_temp.uji('F13 generate setelah DIUMUMKAN terkunci (BT423)', format('SELECT sp_generate_penempatan(%L, ''CAMPUR'')', pg_temp.f('PERIODE_C')), 'BT423', 'sudah diumumkan');
SELECT pg_temp.uji('F14 umumkan dua kali ditolak (BT409)', format('SELECT sp_umumkan_penempatan(%L)', pg_temp.f('PERIODE_C')), 'BT409', 'tidak dapat diumumkan');

-- Pindah manual setelah DIUMUMKAN.
DO $$
DECLARE pc uuid := pg_temp.f('PERIODE_C'); v_ruang uuid; v_kursi int; v_siswa uuid; v_siswa2 uuid; v_ruang2 uuid; v_kursi2 int;
BEGIN
  SELECT ru.id, k INTO v_ruang, v_kursi FROM ruang_ujian ru CROSS JOIN LATERAL generate_series(1, ru.kapasitas_ujian) k
  WHERE ru.id_periode_ujian = pc AND NOT EXISTS (SELECT 1 FROM peserta_ujian pu WHERE pu.id_ruang_ujian = ru.id AND pu.no_kursi = k) ORDER BY ru.urutan, k LIMIT 1;
  SELECT id_siswa INTO v_siswa FROM peserta_ujian WHERE id_periode_ujian = pc ORDER BY no_peserta LIMIT 1;
  SELECT id_siswa, id_ruang_ujian, no_kursi INTO v_siswa2, v_ruang2, v_kursi2 FROM peserta_ujian WHERE id_periode_ujian = pc ORDER BY no_peserta DESC LIMIT 1;
  INSERT INTO pg_temp.fx VALUES ('RUANG_BEBAS', v_ruang), ('SISWA1', v_siswa), ('SISWA2', v_siswa2), ('RUANG_SISWA2', v_ruang2);
  PERFORM set_config('uji.kursi_siswa2', v_kursi2::text, true);
  INSERT INTO pg_temp.hasil (nama, lulus, rincian) VALUES ('G0 ada kursi kosong untuk uji pindah', v_ruang IS NOT NULL, coalesce(v_kursi::text, 'tidak ada'));
  PERFORM set_config('uji.kursi_bebas', v_kursi::text, true);
END $$;
SELECT pg_temp.uji('G1 pindah ke kursi kosong berhasil', format('SELECT sp_pindah_peserta(%L, %L, %L, %s)', pg_temp.f('PERIODE_C'), pg_temp.f('SISWA1'), pg_temp.f('RUANG_BEBAS'), current_setting('uji.kursi_bebas')));
SELECT pg_temp.uji('G2 pindah ke kursi yang sudah terisi: BT409', format('SELECT sp_pindah_peserta(%L, %L, %L, %s)', pg_temp.f('PERIODE_C'), pg_temp.f('SISWA2'), pg_temp.f('RUANG_BEBAS'), current_setting('uji.kursi_bebas')),
  'BT409', 'Kursi');
SELECT pg_temp.uji('G3 nomor kursi di luar kapasitas ruang: BT422', format('SELECT sp_pindah_peserta(%L, %L, %L, 0)', pg_temp.f('PERIODE_C'), pg_temp.f('SISWA2'), pg_temp.f('RUANG_BEBAS')), 'BT422', 'antara 1 dan');
SELECT pg_temp.uji('G4 ruang bukan milik periode: BT404', format('SELECT sp_pindah_peserta(%L, %L, %L, 1)', pg_temp.f('PERIODE_C'), pg_temp.f('SISWA2'), pg_temp.f('RU1')), 'BT404', 'tidak terdaftar');
SELECT pg_temp.uji('G5 siswa bukan peserta: BT422', format('SELECT sp_pindah_peserta(%L, %L, %L, 1)', pg_temp.f('PERIODE_C'), gen_random_uuid(), pg_temp.f('RUANG_BEBAS')), 'BT422', 'bukan peserta');
-- Siswa kandidat yang belum bernomor (mis. pindahan): dibuatkan nomor berikutnya.
DELETE FROM peserta_ujian WHERE id_periode_ujian = pg_temp.f('PERIODE_C') AND id_siswa = pg_temp.f('SISWA2');
SELECT pg_temp.uji('G6 kandidat tanpa nomor dibuatkan nomor baru', format('SELECT sp_pindah_peserta(%L, %L, %L, %s)', pg_temp.f('PERIODE_C'), pg_temp.f('SISWA2'), pg_temp.f('RUANG_SISWA2'), current_setting('uji.kursi_siswa2')));
SELECT pg_temp.cek('G7 nomor baru = nomor terbesar + 1',
  (SELECT substring(no_peserta FROM '\d+$')::int = (SELECT max(substring(no_peserta FROM '\d+$')::int) FROM peserta_ujian WHERE id_periode_ujian = pg_temp.f('PERIODE_C'))
   FROM peserta_ujian WHERE id_periode_ujian = pg_temp.f('PERIODE_C') AND id_siswa = pg_temp.f('SISWA2')));
SELECT pg_temp.uji('G8 hapus ruang ujian yang masih berisi peserta ditolak', format('DELETE FROM ruang_ujian WHERE id = %L', pg_temp.f('RUANG_BEBAS')), 'BT409', 'masih berisi peserta');

-- ─── PU. Logika periode ujian (ACC-1: BUG-059/060/061/062/063/067) ──────────────────────────────────────────────
-- Periode C (PAS 2026-12-08 s.d. 12, DIUMUMKAN) masih ada di semester fixture S.
SELECT pg_temp.uji('PU1 PAS kedua pada semester yang sama ditolak unique', format('INSERT INTO periode_ujian (id_semester, jenis_ujian, tgl_mulai, tgl_selesai) VALUES (%L, ''PAS'', ''2026-12-14'', ''2026-12-16'')', pg_temp.f('S')), '23505', 'ux_periode_ujian_semester_jenis');
SELECT pg_temp.uji('PU2 jenis ujian di luar PTS/PAS ditolak CHECK', format('INSERT INTO periode_ujian (id_semester, jenis_ujian, tgl_mulai, tgl_selesai) VALUES (%L, ''UTS'', ''2026-10-01'', ''2026-10-05'')', pg_temp.f('S')), '23514', 'ck_periode_ujian_jenis');
SELECT pg_temp.uji('PU3 tanggal di luar rentang semester ditolak (BT422)', format('INSERT INTO periode_ujian (id_semester, jenis_ujian, tgl_mulai, tgl_selesai) VALUES (%L, ''PTS'', ''2027-03-01'', ''2027-03-05'')', pg_temp.f('S')), 'BT422', 'di dalam semester');
SELECT pg_temp.uji('PU4 PTS yang tumpang tindih dengan PAS ditolak (BT422)', format('INSERT INTO periode_ujian (id_semester, jenis_ujian, tgl_mulai, tgl_selesai) VALUES (%L, ''PTS'', ''2026-12-04'', ''2026-12-09'')', pg_temp.f('S')), 'BT422', 'PTS harus selesai');
SELECT pg_temp.uji('PU5 PTS sebelum PAS dalam semester berhasil', format('INSERT INTO periode_ujian (id_semester, jenis_ujian, tgl_mulai, tgl_selesai) VALUES (%L, ''PTS'', ''2026-10-05'', ''2026-10-09'')', pg_temp.f('S')));
SELECT pg_temp.uji('PU6 PAS dimajukan sebelum PTS selesai ditolak (BT422)', format('UPDATE periode_ujian SET tgl_mulai = ''2026-10-07'' WHERE id = %L', pg_temp.f('PERIODE_C')), 'BT422', 'PAS harus mulai');
SELECT pg_temp.uji('PU7 jenis periode yang sudah diumumkan tidak bisa diubah (BT409)', format('UPDATE periode_ujian SET jenis_ujian = ''PTS'' WHERE id = %L', pg_temp.f('PERIODE_C')), 'BT409', 'tidak bisa diubah');
SELECT pg_temp.uji('PU8 periode di semester aktif bisa diaktifkan', format('UPDATE periode_ujian SET is_active = true WHERE id_semester = %L AND jenis_ujian = ''PTS''', pg_temp.f('S')));
SELECT pg_temp.uji('PU9 periode kedua tidak bisa aktif bersamaan (unique parsial)', format('UPDATE periode_ujian SET is_active = true WHERE id = %L', pg_temp.f('PERIODE_C')), '23505', 'ux_periode_ujian_aktif');
UPDATE semester SET is_active = false WHERE id = pg_temp.f('S');
SELECT pg_temp.cek('PU10 semester dinonaktifkan: periode aktifnya ikut nonaktif',
  NOT EXISTS (SELECT 1 FROM periode_ujian WHERE id_semester = pg_temp.f('S') AND is_active));
SELECT pg_temp.uji('PU11 periode di semester tidak aktif tidak bisa diaktifkan (BT409)', format('UPDATE periode_ujian SET is_active = true WHERE id = %L', pg_temp.f('PERIODE_C')), 'BT409', 'semester yang sedang aktif');
UPDATE semester SET is_active = true WHERE id = pg_temp.f('S');
SELECT pg_temp.uji('PU12 periode yang sudah diumumkan tidak bisa dihapus (BT409)', format('SELECT sp_hapus_periode_ujian(%L)', pg_temp.f('PERIODE_C')), 'BT409', 'sesi, ruang, jadwal');
SELECT pg_temp.uji('PU13 periode tanpa jadwal dan nonaktif bisa dihapus (BT-)', format('SELECT sp_hapus_periode_ujian(id) FROM periode_ujian WHERE id_semester = %L AND jenis_ujian = ''PTS''', pg_temp.f('S')));
SELECT pg_temp.cek('PU14 PTS terhapus beserta hak aksesnya', NOT EXISTS (SELECT 1 FROM periode_ujian WHERE id_semester = pg_temp.f('S') AND jenis_ujian = 'PTS'));

-- ─── TA. Rentang tahun ajaran dan semester (ACC-1: BUG-069) ───────────────────────────────────────────────────────
SELECT pg_temp.uji('TA1 tahun ajaran dengan rentang yang sama ditolak (BT409)', 'INSERT INTO tahun_ajaran (kode, nama, tgl_mulai, tgl_selesai) SELECT ''UJI-TUMPANG'', ''Uji tumpang'', tgl_mulai, tgl_selesai FROM tahun_ajaran WHERE is_active', 'BT409', 'bertumpang tindih');
INSERT INTO tahun_ajaran (kode, nama, tgl_mulai, tgl_selesai) VALUES ('2030/2031', 'Uji ACC-1', '2030-07-01', '2031-06-30');
INSERT INTO semester (id_tahun_ajaran, semester_ke, nama, tgl_mulai, tgl_selesai)
SELECT id, 1, 'Ganjil 2030', '2030-09-01', '2030-12-20' FROM tahun_ajaran WHERE kode = '2030/2031';
SELECT pg_temp.uji('TA2 semester yang beririsan dengan semester lain ditolak (BT409)', 'INSERT INTO semester (id_tahun_ajaran, semester_ke, nama, tgl_mulai, tgl_selesai) SELECT id, 2, ''Genap uji'', ''2026-08-01'', ''2026-09-30'' FROM tahun_ajaran WHERE kode = ''2030/2031''', 'BT409', 'bertumpang tindih');
SELECT pg_temp.uji('TA3 Genap yang mulai sebelum Ganjil selesai ditolak (BT422)', 'INSERT INTO semester (id_tahun_ajaran, semester_ke, nama, tgl_mulai, tgl_selesai) SELECT id, 2, ''Genap uji'', ''2030-07-10'', ''2030-08-01'' FROM tahun_ajaran WHERE kode = ''2030/2031''', 'BT422', 'Genap harus mulai');
SELECT pg_temp.uji('TA4 Genap setelah Ganjil berhasil', 'INSERT INTO semester (id_tahun_ajaran, semester_ke, nama, tgl_mulai, tgl_selesai) SELECT id, 2, ''Genap uji'', ''2031-01-05'', ''2031-06-20'' FROM tahun_ajaran WHERE kode = ''2030/2031''');

-- ─── PG. Ganti guru pengampu memindahkan jadwal (ACC-3: BUG-079) ─────────────────────────────────────────────────────
-- P5 punya jadwal di SLOT4; guru P4 juga mengajar di SLOT4 (A8b), jadi menggantinya ke guru P4 bentrok. Guru P3 bebas.
SELECT pg_temp.uji('PG1 ganti guru ke guru yang sudah mengajar di jam yang sama ditolak (BT409)',
  format('UPDATE pengampu_mapel SET id_guru = (SELECT id_guru FROM pengampu_mapel WHERE id = %L) WHERE id = %L', pg_temp.f('P4'), pg_temp.f('P5')), 'BT409', 'Guru baru sudah mengajar');
SELECT pg_temp.uji('PG2 ganti guru ke guru yang bebas berhasil',
  format('UPDATE pengampu_mapel SET id_guru = (SELECT id_guru FROM pengampu_mapel WHERE id = %L) WHERE id = %L', pg_temp.f('P3'), pg_temp.f('P5')));
SELECT pg_temp.cek('PG3 jadwal P5 ikut atas nama guru baru',
  (SELECT bool_and(j.id_guru = pm.id_guru) AND count(*) > 0 FROM jadwal_pelajaran j JOIN pengampu_mapel pm ON pm.id = j.id_pengampu WHERE j.id_pengampu = pg_temp.f('P5')));
SELECT pg_temp.uji('PG4 INSERT langsung jadwal P4 di SLOT4 (guru P4 sudah di sana) ditolak uq_jadwal_guru',
  format('INSERT INTO jadwal_pelajaran (id_semester, id_pengampu, id_guru, id_rombel, id_slot_jam) SELECT pm.id_semester, pm.id, pm.id_guru, pm.id_rombel, %L FROM pengampu_mapel pm WHERE pm.id = %L', pg_temp.f('SLOT4'), pg_temp.f('P4')), '23505', 'uq_jadwal');

-- ─── RU. Kondisi ruangan hanya BAIK atau TIDAK BAIK (ACC-3: BUG-089) ────────────────────────────────────────────────
SELECT pg_temp.uji('RU1 kondisi bebas ("lumayan") ditolak CHECK', 'INSERT INTO ruangan (kode_ruangan, nama_ruangan, kondisi) VALUES (''UJI-RU1'', ''Uji'', ''lumayan'')', '23514', 'ck_ruangan_kondisi');
SELECT pg_temp.uji('RU2 kondisi TIDAK BAIK dengan keterangan berhasil', 'INSERT INTO ruangan (kode_ruangan, nama_ruangan, kondisi, keterangan_kondisi) VALUES (''UJI-RU2'', ''Uji'', ''TIDAK BAIK'', ''Atap bocor'')');
SELECT pg_temp.uji('RU3 kondisi kosong boleh', 'INSERT INTO ruangan (kode_ruangan, nama_ruangan) VALUES (''UJI-RU3'', ''Uji'')');

-- ─── SM. Jam bel per semester, salin, dan susunan hari (ACC-4: BUG-097, BUG-098) ─────────────────────────────────────
-- Semester kedua milik tahun ajaran uji (rentang tidak beririsan, Genap setelah Ganjil). Setelah dibuat, trigger menyalin jam bel semester terdekat.
INSERT INTO tahun_ajaran (kode, nama, tgl_mulai, tgl_selesai) VALUES ('2040/2041', 'Uji ACC-4', '2040-07-01', '2041-06-30');
INSERT INTO semester (id_tahun_ajaran, semester_ke, nama, tgl_mulai, tgl_selesai)
SELECT id, 1, 'Ganjil 2040', '2040-07-01', '2040-12-20' FROM tahun_ajaran WHERE kode = '2040/2041';
INSERT INTO pg_temp.fx SELECT 'S2', s.id FROM semester s JOIN tahun_ajaran t ON t.id = s.id_tahun_ajaran WHERE t.kode = '2040/2041';
SELECT pg_temp.cek('SM1 semester baru otomatis mendapat jam bel dari semester terdekat sebelumnya (jumlah slot sama)',
  (SELECT count(*) > 0 AND count(*) = (SELECT count(*) FROM slot_jam WHERE id_semester = pg_temp.f('S')) FROM slot_jam WHERE id_semester = pg_temp.f('S2')));
SELECT pg_temp.cek('SM2 salinan memakai baris slot sendiri (id berbeda), isi (hari, jam_ke, waktu) sama',
  (SELECT bool_and(a.id <> b.id AND a.jam_mulai = b.jam_mulai AND a.jam_selesai = b.jam_selesai AND a.jenis = b.jenis)
   FROM slot_jam a JOIN slot_jam b ON b.hari = a.hari AND b.jam_ke = a.jam_ke AND b.id_semester = pg_temp.f('S2') WHERE a.id_semester = pg_temp.f('S')));
SELECT pg_temp.cek('SM3 mengubah jam bel semester baru tidak mengubah semester lain',
  (SELECT count(*) = 0 FROM (SELECT hari, jam_ke FROM slot_jam WHERE id_semester = pg_temp.f('S')
                             EXCEPT SELECT hari, jam_ke FROM slot_jam WHERE id_semester = pg_temp.f('S2')) x));
SELECT pg_temp.uji('SM4 jadwal tidak boleh memakai slot milik semester lain (BT422)',
  format('SELECT sp_simpan_jadwal(NULL, %L, (SELECT id FROM slot_jam WHERE id_semester = %L AND jenis = ''PELAJARAN'' LIMIT 1), NULL)', pg_temp.f('P3'), pg_temp.f('S2')), 'BT422', 'bukan milik semester');
SELECT pg_temp.uji('SM5 slot yang sama (hari, jam_ke) pada semester yang sama ditolak unique',
  format('INSERT INTO slot_jam (id_semester, hari, jam_ke, jam_mulai, jam_selesai) VALUES (%L, 6, 91, ''05:00'', ''05:30'')', pg_temp.f('S')), '23505', 'slot_jam_id_semester_hari_jam_ke_key');

-- Susunan hari (Sabtu semester S2, tiga jam: 07.00-07.40, 07.40-08.20, istirahat 08.20-08.40)
SELECT pg_temp.uji('SM6 simpan susunan hari: jam baru dibuat, istirahat disisipkan di antara pelajaran',
  format('SELECT sp_simpan_susunan_hari(%L, 6, %L::jsonb)', pg_temp.f('S2'),
    '[{"jam_ke":1,"jam_mulai":"07:00","jam_selesai":"07:40","jenis":"PELAJARAN"},{"jam_ke":2,"jam_mulai":"07:40","jam_selesai":"08:00","jenis":"ISTIRAHAT"},{"jam_ke":3,"jam_mulai":"08:00","jam_selesai":"08:40","jenis":"PELAJARAN"}]'));
SELECT pg_temp.cek('SM7 hari itu kini persis tiga jam dengan jenis dan urutan yang disimpan',
  (SELECT string_agg(jam_ke || ':' || jenis || ':' || to_char(jam_mulai, 'HH24:MI'), ',' ORDER BY jam_ke) FROM slot_jam WHERE id_semester = pg_temp.f('S2') AND hari = 6)
  = '1:PELAJARAN:07:00,2:ISTIRAHAT:07:40,3:PELAJARAN:08:00');
SELECT pg_temp.uji('SM8 susunan yang bertumpuk ditolak (BT409) dan tidak mengubah apa pun',
  format('SELECT sp_simpan_susunan_hari(%L, 6, %L::jsonb)', pg_temp.f('S2'),
    '[{"jam_ke":1,"jam_mulai":"07:00","jam_selesai":"07:40","jenis":"PELAJARAN"},{"jam_ke":2,"jam_mulai":"07:30","jam_selesai":"08:10","jenis":"PELAJARAN"}]'), 'BT409', 'bertumpuk');
SELECT pg_temp.cek('SM9 setelah penolakan susunan hari lama utuh (atomik)',
  (SELECT count(*) = 3 FROM slot_jam WHERE id_semester = pg_temp.f('S2') AND hari = 6));
SELECT pg_temp.uji('SM10 jam_ke ganda ditolak (BT422)',
  format('SELECT sp_simpan_susunan_hari(%L, 6, %L::jsonb)', pg_temp.f('S2'),
    '[{"jam_ke":1,"jam_mulai":"07:00","jam_selesai":"07:40","jenis":"PELAJARAN"},{"jam_ke":1,"jam_mulai":"08:00","jam_selesai":"08:40","jenis":"PELAJARAN"}]'), 'BT422', 'lebih dari sekali');
-- Jam yang dipakai jadwal (hari 6 semester S: slot fixture, sebagian dipakai jadwal A-D): membuang ditolak, menggeser waktu mempertahankan id.
SELECT pg_temp.uji('SM11 membuang jam yang dipakai jadwal ditolak (BT409)',
  format('SELECT sp_simpan_susunan_hari(%L, 6, ''[]''::jsonb)', pg_temp.f('S')), 'BT409', 'dipakai');
CREATE TEMP TABLE sm_sebelum AS SELECT id, jam_ke, jam_mulai, (SELECT count(*) FROM jadwal_pelajaran j WHERE j.id_slot_jam = slot_jam.id) AS jadwal
FROM slot_jam WHERE id_semester = pg_temp.f('S') AND hari = 6;
SELECT pg_temp.cek('SM11b fixture: ada slot hari 6 yang dipakai jadwal', (SELECT count(*) > 0 AND max(jadwal) > 0 FROM sm_sebelum));
SELECT pg_temp.uji('SM12 menggeser seluruh jam hari 6 lima menit lebih awal (id tetap) berhasil',
  format('SELECT sp_simpan_susunan_hari(%L, 6, %L::jsonb)', pg_temp.f('S'),
    (SELECT jsonb_agg(jsonb_build_object('id', id, 'jam_ke', jam_ke, 'jam_mulai', to_char(jam_mulai - interval '5 minutes', 'HH24:MI'),
                                         'jam_selesai', to_char(jam_selesai - interval '5 minutes', 'HH24:MI'), 'jenis', jenis))
     FROM slot_jam WHERE id_semester = pg_temp.f('S') AND hari = 6)::text));
SELECT pg_temp.cek('SM13 id slot dan jadwal yang memakainya tetap, waktu bergeser lima menit lebih awal',
  (SELECT count(*) > 0 AND bool_and(s.jam_mulai = b.jam_mulai - interval '5 minutes'
                                    AND (SELECT count(*) FROM jadwal_pelajaran j WHERE j.id_slot_jam = s.id) = b.jadwal)
   FROM slot_jam s JOIN sm_sebelum b ON b.id = s.id));

-- ─── TK. Tukar dua jadwal (ACC-4: BUG-096) ───────────────────────────────────────────────────────────────────────────
-- Fixture setelah bagian A-D: P1 di SLOT4 (dipindah A), P2 di SLOT2, P4 di SLOT1 dan SLOT4, P5 di SLOT4 (guru dipindah ke guru P3 oleh PG2).
CREATE FUNCTION pg_temp.jid(p text, slot text) RETURNS uuid LANGUAGE sql AS
$$ SELECT id FROM jadwal_pelajaran WHERE id_pengampu = pg_temp.f(p) AND id_slot_jam = pg_temp.f(slot) $$;
SELECT pg_temp.uji('TK1 tukar jadwal P1 (SLOT4) dengan P2 (SLOT2), guru sama, berhasil',
  format('SELECT sp_tukar_jadwal(%L, %L)', pg_temp.jid('P1', 'SLOT4'), pg_temp.jid('P2', 'SLOT2')));
SELECT pg_temp.cek('TK2 slot benar-benar tertukar: P1 kini di SLOT2 dan P2 di SLOT4',
  pg_temp.jid('P1', 'SLOT2') IS NOT NULL AND pg_temp.jid('P2', 'SLOT4') IS NOT NULL
  AND pg_temp.jid('P1', 'SLOT4') IS NULL AND pg_temp.jid('P2', 'SLOT2') IS NULL);
SELECT pg_temp.uji('TK3 tukar yang membuat guru bentrok ditolak (BT409): P4@SLOT1 dengan P5@SLOT4, guru P4 sudah di SLOT4',
  format('SELECT sp_tukar_jadwal(%L, %L)', pg_temp.jid('P4', 'SLOT1'), pg_temp.jid('P5', 'SLOT4')), 'BT409', 'jam tujuan');
SELECT pg_temp.cek('TK4 setelah penolakan tidak ada yang berubah (atomik)',
  pg_temp.jid('P4', 'SLOT1') IS NOT NULL AND pg_temp.jid('P4', 'SLOT4') IS NOT NULL AND pg_temp.jid('P5', 'SLOT4') IS NOT NULL
  AND pg_temp.jid('P5', 'SLOT1') IS NULL);
SELECT pg_temp.uji('TK5 jadwal yang tidak ada ditolak',
  format('SELECT sp_tukar_jadwal(%L, %L)', gen_random_uuid(), gen_random_uuid()), 'BT404', 'tidak ditemukan');
SELECT pg_temp.uji('TK6 jadwal yang sama ditolak (BT422)',
  format('SELECT sp_tukar_jadwal(%L, %L)', pg_temp.jid('P4', 'SLOT1'), pg_temp.jid('P4', 'SLOT1')), 'BT422', 'berbeda');

-- ─── Ringkasan ───────────────────────────────────────────────────────────────────────────────────────────────────
DO $$
DECLARE r record; total int := 0; gagal int := 0;
BEGIN
  RAISE NOTICE 'Uji 15_jadwal pada schema %', current_schema();
  FOR r IN SELECT * FROM pg_temp.hasil ORDER BY no LOOP
    total := total + 1;
    IF r.lulus IS NOT TRUE THEN gagal := gagal + 1; END IF;
    RAISE NOTICE '% | % | %', CASE WHEN r.lulus IS TRUE THEN 'LULUS' ELSE 'GAGAL' END, r.nama, left(r.rincian, 160);
  END LOOP;
  RAISE NOTICE '% kasus, % gagal', total, gagal;
  IF gagal > 0 THEN RAISE EXCEPTION 'Uji 15_jadwal GAGAL (% dari % kasus)', gagal, total; END IF;
END $$;

ROLLBACK;
