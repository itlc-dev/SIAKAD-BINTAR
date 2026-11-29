-- database/tests/21_k13_rapor.sql. Uji menyeluruh Kurikulum 2013 (K13):
--   20_rapor.sql (fn_hitung_rapor_k13, v_rapor_intrakurikuler, fn_rapor_basi),
--   05_constraints.sql (ck_k13_aspek_jenis, ck_k13_urutan, ck_sikap_k13_*, ck_bobot_kkm),
--   25_periode_input.sql (penilaian_k13, rapor_detail_k13 custom deskripsi, rapor_sikap_k13, trg_naikkan_versi),
--   35_audit.sql (rapor_sikap_k13), dan 95_grants.sql (hak kolom rapor_detail_k13 & rapor_sikap_k13).
-- Prasyarat: db:deploy + seed sintetis (schema_sma memiliki rombel K13 aktif pada kelas 11-12).
--   docker exec -i -e PGOPTIONS="-c search_path=schema_sma" siakad-dev-postgres-1 \
--     psql -U siakad -d siakad_dev -v ON_ERROR_STOP=1 -f - < database/tests/21_k13_rapor.sql
BEGIN;

CREATE FUNCTION pg_temp.cek(p_nama text, p_ok boolean, p_rinci text DEFAULT '') RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  IF p_ok THEN RAISE NOTICE 'LULUS  %', p_nama;
  ELSE RAISE EXCEPTION 'GAGAL  % %', p_nama, p_rinci; END IF;
END $$;

CREATE FUNCTION pg_temp.galat(p_sql text) RETURNS text LANGUAGE plpgsql AS $$
BEGIN
  EXECUTE p_sql;
  RETURN 'OK';
EXCEPTION WHEN OTHERS THEN RETURN SQLSTATE;
END $$;

-- ─── Fixture ──────────────────────────────────────────────────────────────────────────────────────────────────────────
CREATE TEMP TABLE f AS
SELECT r.id AS rombel, r.id_semester AS sem, k.tingkat, r.id_wali_kelas AS guru,
       (SELECT ps.id_siswa FROM penempatan_siswa ps WHERE ps.id_rombel = r.id AND ps.status = 'AKTIF' ORDER BY ps.nomor_urut LIMIT 1) AS siswa,
       gen_random_uuid() AS mapel, gen_random_uuid() AS pm
FROM rombel r
JOIN semester s ON s.id = r.id_semester AND s.is_active
JOIN kelas k ON k.id = r.id_kelas
JOIN schema_yayasan.kurikulum ku ON ku.id = r.id_kurikulum AND ku.jenis_penilaian = 'K13'
WHERE r.id_wali_kelas IS NOT NULL
ORDER BY r.nama_rombel LIMIT 1;

INSERT INTO mata_pelajaran (id, kode_mapel, nama_mapel, kelompok_mapel, tingkat)
SELECT mapel, 'UJI-K13', 'Mapel Uji K13', 'UMUM', tingkat FROM f;
INSERT INTO pengampu_mapel (id, id_guru, id_mata_pelajaran, id_rombel, id_semester)
SELECT pm, guru, mapel, rombel, sem FROM f;
INSERT INTO konfigurasi_bobot_nilai (id_mata_pelajaran, id_semester, bobot_sumatif_lm, bobot_sumatif_akhir, kkm, bobot_tambahan, metode_nilai_akhir)
SELECT mapel, sem, 50, 50, 75, '{"HARIAN": 2, "PTS": 1, "PAS": 1, "PRAKTIK": 2, "PRODUK": 1}'::jsonb, 'RATA_LM_SAS' FROM f;

SELECT pg_temp.cek('F0 fixture lengkap (rombel K13 aktif, wali kelas, siswa, konfigurasi bobot & KKM 75)',
  (SELECT rombel IS NOT NULL AND siswa IS NOT NULL AND guru IS NOT NULL FROM f));

-- Uji constraint konfigurasi_bobot_nilai sebagai pemilik tabel.
SELECT pg_temp.cek('F1 ck_bobot_kkm menolak KKM di luar 0-100 dan ck_bobot_tambahan_obj menolak non-object (23514)',
  pg_temp.galat('INSERT INTO konfigurasi_bobot_nilai (bobot_sumatif_lm, bobot_sumatif_akhir, kkm) VALUES (50, 50, 101)') = '23514'
  AND pg_temp.galat('INSERT INTO konfigurasi_bobot_nilai (bobot_sumatif_lm, bobot_sumatif_akhir, bobot_tambahan) VALUES (50, 50, ''[]''::jsonb)') = '23514');

-- Bersihkan periode input pada rombel uji bila ada agar bagian A-F berjalan bersih.
DELETE FROM periode_input_nilai WHERE id_semester = (SELECT sem FROM f) AND (id_rombel IS NULL OR id_rombel = (SELECT rombel FROM f));

SELECT set_config('app.actor_id', (SELECT g.id_user::text FROM guru g, f WHERE g.id = f.guru), true),
       set_config('app.actor_roles', 'GURU,WALI_KELAS', true),
       set_config('app.actor_ip', '127.0.0.1', true);

GRANT SELECT ON f TO siakad_app;
SET LOCAL ROLE siakad_app;

-- ─── A. Perhitungan K13 SAS & STS berbobot ────────────────────────────────────────────────────────────────────────────
INSERT INTO penilaian_k13 (id_siswa, id_pengampu, id_semester, aspek, jenis, urutan, nilai)
SELECT f.siswa, f.pm, f.sem, v.aspek, v.jenis, v.urutan, v.nilai
FROM f, (VALUES
  ('PENGETAHUAN',  'HARIAN',  1, 80::numeric),
  ('PENGETAHUAN',  'HARIAN',  2, 90::numeric),
  ('PENGETAHUAN',  'PTS',     1, 76::numeric),
  ('PENGETAHUAN',  'PAS',     1, 88::numeric),
  ('KETERAMPILAN', 'PRAKTIK', 1, 90::numeric),
  ('KETERAMPILAN', 'PRODUK',  1, 75::numeric),
  ('KETERAMPILAN', 'PROYEK',  1, 84::numeric)
) AS v(aspek, jenis, urutan, nilai);

SELECT pg_temp.cek('A0 sesi berjalan sebagai siakad_app', current_user = 'siakad_app');
SELECT pg_temp.cek('A1 sp_hitung_rapor_rombel K13 SAS: siswa uji dihitung, sisanya belum lengkap',
  (SELECT (hasil ->> 'dihitung')::int = 1 AND (hasil ->> 'terkunci')::int = 0
          AND (hasil ->> 'belum_lengkap')::int = (SELECT count(*) - 1 FROM penempatan_siswa ps, f WHERE ps.id_rombel = f.rombel AND ps.status = 'AKTIF')
   FROM (SELECT sp_hitung_rapor_rombel((SELECT pm FROM f), 'SAS') AS hasil) h));

-- Pengetahuan: ((85*2) + (76*1) + (88*1)) / 4 = 83.50
-- Keterampilan: ((90*2) + (75*1) + (84*1)) / 4 = 84.75 (PROYEK fallback bobot 1)
-- NA SAS: (83.50 + 84.75) / 2 = 84.125 -> 84.13
SELECT pg_temp.cek('A2 nilai SAS K13: P=83.50, K=84.75, NA=84.13, KKM=75.00, predikat & deskripsi otomatis terisi',
  EXISTS (
    SELECT 1 FROM v_rapor_intrakurikuler v, f
    WHERE v.id_siswa = f.siswa AND v.id_mata_pelajaran = f.mapel AND v.jenis_rapor = 'SAS'
      AND v.jenis_kurikulum = 'K13'
      AND v.kkm = 75.00
      AND v.nilai_pengetahuan = 83.50 AND v.predikat_pengetahuan IS NOT NULL
      AND v.nilai_keterampilan = 84.75 AND v.predikat_keterampilan IS NOT NULL
      AND v.nilai_akhir_angka = 84.13 AND v.predikat IS NOT NULL
      AND v.deskripsi_pengetahuan LIKE 'Memiliki penguasaan pengetahuan yang %.'
      AND v.deskripsi_keterampilan LIKE 'Memiliki penguasaan keterampilan yang %.'
  ));

-- STS mengabaikan PAS: P_sts = ((85*2) + (76*1)) / 3 = 82.00; K_sts = 84.75; NA_sts = (82.00 + 84.75) / 2 = 83.38
SELECT sp_hitung_rapor_mapel((SELECT siswa FROM f), (SELECT pm FROM f), 'STS');
SELECT pg_temp.cek('A3 rapor STS K13 mengabaikan PAS: P=82.00, K=84.75, NA=83.38',
  EXISTS (
    SELECT 1 FROM v_rapor_intrakurikuler v, f
    WHERE v.id_siswa = f.siswa AND v.id_mata_pelajaran = f.mapel AND v.jenis_rapor = 'STS'
      AND v.nilai_pengetahuan = 82.00 AND v.nilai_keterampilan = 84.75 AND v.nilai_akhir_angka = 83.38
  ));

-- ─── B. Deskripsi custom P & K terpisah, tetap saat hitung ulang ──────────────────────────────────────────────────────
UPDATE rapor_detail_k13 d
SET deskripsi_pengetahuan_custom = 'Sangat teliti dalam analisis soal konsep.',
    deskripsi_keterampilan_custom = 'Terampil mempresentasikan hasil praktik.'
FROM rapor_intrakurikuler r, f
WHERE d.id_rapor = r.id AND r.id_siswa = f.siswa AND r.id_mata_pelajaran = f.mapel AND r.jenis_rapor = 'SAS';

SELECT sp_hitung_rapor_mapel((SELECT siswa FROM f), (SELECT pm FROM f), 'SAS');

SELECT pg_temp.cek('B1 deskripsi custom P & K dipertahankan saat hitung ulang dan ditampilkan oleh v_rapor_intrakurikuler',
  EXISTS (
    SELECT 1 FROM v_rapor_intrakurikuler v, f
    WHERE v.id_siswa = f.siswa AND v.id_mata_pelajaran = f.mapel AND v.jenis_rapor = 'SAS'
      AND v.deskripsi_pengetahuan = 'Sangat teliti dalam analisis soal konsep.'
      AND v.deskripsi_keterampilan = 'Terampil mempresentasikan hasil praktik.'
  ));

UPDATE rapor_detail_k13 d
SET deskripsi_pengetahuan_custom = NULL, deskripsi_keterampilan_custom = NULL
FROM rapor_intrakurikuler r, f
WHERE d.id_rapor = r.id AND r.id_siswa = f.siswa AND r.id_mata_pelajaran = f.mapel AND r.jenis_rapor = 'SAS';

SELECT pg_temp.cek('B2 mengosongkan deskripsi custom mengembalikan deskripsi otomatis pada view',
  EXISTS (
    SELECT 1 FROM v_rapor_intrakurikuler v, f
    WHERE v.id_siswa = f.siswa AND v.id_mata_pelajaran = f.mapel AND v.jenis_rapor = 'SAS'
      AND v.deskripsi_pengetahuan LIKE 'Memiliki penguasaan pengetahuan yang %.'
      AND v.deskripsi_keterampilan LIKE 'Memiliki penguasaan keterampilan yang %.'
  ));

-- ─── C. Komponen kosong (tanpa Keterampilan) ──────────────────────────────────────────────────────────────────────────
DELETE FROM penilaian_k13 n USING f WHERE n.id_siswa = f.siswa AND n.id_pengampu = f.pm AND n.aspek = 'KETERAMPILAN';
SELECT sp_hitung_rapor_mapel((SELECT siswa FROM f), (SELECT pm FROM f), 'SAS');
SELECT pg_temp.cek('C1 tanpa nilai Keterampilan: NA NULL, nilai_keterampilan NULL, deskripsi_keterampilan NULL',
  EXISTS (
    SELECT 1 FROM v_rapor_intrakurikuler v, f
    WHERE v.id_siswa = f.siswa AND v.id_mata_pelajaran = f.mapel AND v.jenis_rapor = 'SAS'
      AND v.nilai_akhir_angka IS NULL AND v.nilai_pengetahuan = 83.50
      AND v.nilai_keterampilan IS NULL AND v.deskripsi_keterampilan IS NULL
  ));

-- Kembalikan Keterampilan dan hitung ulang untuk uji berikutnya.
INSERT INTO penilaian_k13 (id_siswa, id_pengampu, id_semester, aspek, jenis, urutan, nilai)
SELECT f.siswa, f.pm, f.sem, 'KETERAMPILAN', 'PRAKTIK', 1, 90 FROM f;
SELECT sp_hitung_rapor_mapel((SELECT siswa FROM f), (SELECT pm FROM f), 'SAS');

-- ─── D. Sikap Spiritual & Sosial K13 + Audit ──────────────────────────────────────────────────────────────────────────
INSERT INTO rapor_sikap_k13 (id_siswa, id_semester, predikat_spiritual, deskripsi_spiritual, predikat_sosial, deskripsi_sosial)
SELECT siswa, sem, 'SB', 'Taat beribadah dan bersyukur.', 'B', 'Disiplin dan santun.' FROM f
ON CONFLICT (id_siswa, id_semester) DO UPDATE SET
  predikat_spiritual = EXCLUDED.predikat_spiritual,
  deskripsi_spiritual = EXCLUDED.deskripsi_spiritual,
  predikat_sosial = EXCLUDED.predikat_sosial,
  deskripsi_sosial = EXCLUDED.deskripsi_sosial,
  updated_at = now();

SELECT pg_temp.cek('D1 siakad_app dapat menulis rapor_sikap_k13 (tanpa kolom is_locked) dan tercatat di audit_log',
  EXISTS (SELECT 1 FROM rapor_sikap_k13 s, f WHERE s.id_siswa = f.siswa AND s.id_semester = f.sem AND s.predikat_spiritual = 'SB' AND s.predikat_sosial = 'B')
  AND EXISTS (SELECT 1 FROM schema_yayasan.audit_log a WHERE a.tabel_target = 'rapor_sikap_k13' AND a.modul = current_schema()));

SELECT pg_temp.cek('D2 predikat sikap di luar SB/B/C/K ditolak CHECK (23514)',
  pg_temp.galat(format('UPDATE rapor_sikap_k13 SET predikat_spiritual = ''A'' WHERE id_siswa = %L AND id_semester = %L', (SELECT siswa FROM f), (SELECT sem FROM f))) = '23514'
  AND pg_temp.galat(format('UPDATE rapor_sikap_k13 SET predikat_sosial = ''Z'' WHERE id_siswa = %L AND id_semester = %L', (SELECT siswa FROM f), (SELECT sem FROM f))) = '23514');

-- ─── E. Keamanan hak kolom & constraint penilaian_k13 ─────────────────────────────────────────────────────────────────
SELECT pg_temp.cek('E1 siakad_app ditolak mengubah nilai_pengetahuan rapor_detail_k13 maupun is_locked rapor_sikap_k13 (42501)',
  pg_temp.galat('UPDATE rapor_detail_k13 SET nilai_pengetahuan = 100 WHERE false') = '42501'
  AND pg_temp.galat('UPDATE rapor_sikap_k13 SET is_locked = true WHERE false') = '42501');

SELECT pg_temp.cek('E2 ck_k13_aspek_jenis menolak pasangan aspek dan jenis yang tidak cocok (23514)',
  pg_temp.galat(format('INSERT INTO penilaian_k13 (id_siswa, id_pengampu, id_semester, aspek, jenis, urutan, nilai) VALUES (%L, %L, %L, ''PENGETAHUAN'', ''PRAKTIK'', 1, 80)',
    (SELECT siswa FROM f), (SELECT pm FROM f), (SELECT sem FROM f))) = '23514'
  AND pg_temp.galat(format('INSERT INTO penilaian_k13 (id_siswa, id_pengampu, id_semester, aspek, jenis, urutan, nilai) VALUES (%L, %L, %L, ''KETERAMPILAN'', ''PTS'', 1, 80)',
    (SELECT siswa FROM f), (SELECT pm FROM f), (SELECT sem FROM f))) = '23514');

SELECT pg_temp.cek('E3 ck_k13_urutan menolak urutan < 1 (23514)',
  pg_temp.galat(format('INSERT INTO penilaian_k13 (id_siswa, id_pengampu, id_semester, aspek, jenis, urutan, nilai) VALUES (%L, %L, %L, ''PENGETAHUAN'', ''HARIAN'', 0, 80)',
    (SELECT siswa FROM f), (SELECT pm FROM f), (SELECT sem FROM f))) = '23514'
  AND pg_temp.galat(format('INSERT INTO penilaian_k13 (id_siswa, id_pengampu, id_semester, aspek, jenis, urutan, nilai) VALUES (%L, %L, %L, ''PENGETAHUAN'', ''HARIAN'', -1, 80)',
    (SELECT siswa FROM f), (SELECT pm FROM f), (SELECT sem FROM f))) = '23514');

-- ─── F. Optimistic lock versi & deteksi rapor basi K13 ────────────────────────────────────────────────────────────────
-- Geser updated_at rapor sedikit ke masa lalu sebagai pemilik agar fn_rapor_basi mendeteksi perubahan penilaian_k13 dalam transaksi sama.
RESET ROLE;
UPDATE rapor_intrakurikuler r SET updated_at = now() - interval '1 minute' FROM f
WHERE r.id_siswa = f.siswa AND r.id_mata_pelajaran = f.mapel AND r.jenis_rapor = 'SAS';
SET LOCAL ROLE siakad_app;

UPDATE penilaian_k13 n SET nilai = 85 FROM f
WHERE n.id_siswa = f.siswa AND n.id_pengampu = f.pm AND n.aspek = 'PENGETAHUAN' AND n.jenis = 'HARIAN' AND n.urutan = 1;

SELECT pg_temp.cek('F1 trg_naikkan_versi menaikkan versi pada penilaian_k13 dan fn_rapor_basi menandai rapor K13 basi',
  (SELECT versi = 2 FROM penilaian_k13 n, f WHERE n.id_siswa = f.siswa AND n.id_pengampu = f.pm AND n.jenis = 'HARIAN' AND n.urutan = 1)
  AND EXISTS (SELECT 1 FROM fn_rapor_basi((SELECT siswa FROM f), (SELECT sem FROM f)) b, f WHERE b.id_mata_pelajaran = f.mapel));

-- ─── G. Penjaga periode input untuk K13 (25_periode_input.sql) ────────────────────────────────────────────────────────
INSERT INTO periode_input_nilai (id_semester, id_rombel, jenis, mulai, selesai)
SELECT sem, rombel, 'HARIAN', now() - interval '10 days', now() - interval '1 day' FROM f;

SELECT pg_temp.cek('G1 periode HARIAN tutup memblokir ubah HARIAN & PRAKTIK (BT423) namun mengizinkan PTS & PAS',
  pg_temp.galat(format('UPDATE penilaian_k13 SET nilai = 86 WHERE id_pengampu = %L AND jenis = ''HARIAN'' AND urutan = 1', (SELECT pm FROM f))) = 'BT423'
  AND pg_temp.galat(format('UPDATE penilaian_k13 SET nilai = 91 WHERE id_pengampu = %L AND jenis = ''PRAKTIK'' AND urutan = 1', (SELECT pm FROM f))) = 'BT423'
  AND pg_temp.galat(format('UPDATE penilaian_k13 SET nilai = 78 WHERE id_pengampu = %L AND jenis = ''PTS'' AND urutan = 1', (SELECT pm FROM f))) = 'OK'
  AND pg_temp.galat(format('UPDATE penilaian_k13 SET nilai = 89 WHERE id_pengampu = %L AND jenis = ''PAS'' AND urutan = 1', (SELECT pm FROM f))) = 'OK');

INSERT INTO periode_input_nilai (id_semester, id_rombel, jenis, mulai, selesai)
SELECT sem, rombel, 'STS', now() - interval '10 days', now() - interval '1 day' FROM f
UNION ALL
SELECT sem, rombel, 'SAS', now() - interval '10 days', now() - interval '1 day' FROM f;

SELECT pg_temp.cek('G2 periode STS/SAS tutup memblokir PTS, PAS, custom deskripsi K13, dan sikap K13 (BT423)',
  pg_temp.galat(format('UPDATE penilaian_k13 SET nilai = 79 WHERE id_pengampu = %L AND jenis = ''PTS'' AND urutan = 1', (SELECT pm FROM f))) = 'BT423'
  AND pg_temp.galat(format('UPDATE penilaian_k13 SET nilai = 90 WHERE id_pengampu = %L AND jenis = ''PAS'' AND urutan = 1', (SELECT pm FROM f))) = 'BT423'
  AND pg_temp.galat(format('UPDATE rapor_detail_k13 d SET deskripsi_pengetahuan_custom = ''blok'' FROM rapor_intrakurikuler r WHERE d.id_rapor = r.id AND r.id_pengampu = %L AND r.jenis_rapor = ''SAS''', (SELECT pm FROM f))) = 'BT423'
  AND pg_temp.galat(format('UPDATE rapor_sikap_k13 SET deskripsi_spiritual = ''blok'' WHERE id_siswa = %L AND id_semester = %L', (SELECT siswa FROM f), (SELECT sem FROM f))) = 'BT423');

SELECT set_config('app.actor_roles', 'ADMIN_JENJANG', true),
       set_config('app.alasan_override_periode', 'Koreksi nilai dan sikap K13 susulan atas izin Wakasek', true);

SELECT pg_temp.cek('G3 ADMIN_JENJANG dengan alasan override dapat menulis nilai K13, custom deskripsi K13, dan sikap K13',
  pg_temp.galat(format('UPDATE penilaian_k13 SET nilai = 90 WHERE id_pengampu = %L AND jenis = ''PAS'' AND urutan = 1', (SELECT pm FROM f))) = 'OK'
  AND pg_temp.galat(format('UPDATE rapor_detail_k13 d SET deskripsi_pengetahuan_custom = ''koreksi admin'' FROM rapor_intrakurikuler r WHERE d.id_rapor = r.id AND r.id_pengampu = %L AND r.jenis_rapor = ''SAS''', (SELECT pm FROM f))) = 'OK'
  AND pg_temp.galat(format('UPDATE rapor_sikap_k13 SET deskripsi_spiritual = ''koreksi admin'' WHERE id_siswa = %L AND id_semester = %L', (SELECT siswa FROM f), (SELECT sem FROM f))) = 'OK');

ROLLBACK;
