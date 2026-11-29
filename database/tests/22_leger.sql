-- database/tests/22_leger.sql (F4-13, Vasha). Uji untuk 22_leger.sql (Q1-Q4) dan 60_dashboard.sql (Q5, Q7-Q12).
-- Dijalankan sebagai superuser `siakad` (fixture memakai pg_temp). Satu transaksi, ROLLBACK.
-- Prasyarat: db:deploy + seed sintetis di schema yang diuji:
--   PGOPTIONS="-c search_path=schema_smktr" psql -h 127.0.0.1 -U siakad -d <db> -v ON_ERROR_STOP=1 -f database/tests/22_leger.sql
BEGIN;

CREATE FUNCTION pg_temp.cek(p_nama text, p_ok boolean, p_rinci text DEFAULT '') RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  IF p_ok THEN RAISE NOTICE 'LULUS  %', p_nama;
  ELSE RAISE EXCEPTION 'GAGAL  % %', p_nama, p_rinci; END IF;
END $$;

-- ─── Fixture mandiri: semester aktif, 1 rombel baru, 5 siswa, 3 mapel (termasuk induk-anak) ────────────────────────
CREATE TEMP TABLE fx AS
SELECT (SELECT id FROM semester WHERE is_active ORDER BY tgl_mulai DESC LIMIT 1) AS id_sem,
       (SELECT id FROM kelas WHERE is_active ORDER BY tingkat LIMIT 1) AS id_kelas,
       (SELECT id FROM guru WHERE deleted_at IS NULL AND is_active ORDER BY id LIMIT 1) AS id_guru,
       gen_random_uuid() AS id_rombel,
       gen_random_uuid() AS id_mapel_1,
       gen_random_uuid() AS id_mapel_2,
       gen_random_uuid() AS id_mapel_3,
       gen_random_uuid() AS id_mapel_induk,
       gen_random_uuid() AS id_mapel_anak,
       gen_random_uuid() AS id_pm1,
       gen_random_uuid() AS id_pm2,
       gen_random_uuid() AS id_pm3;

SELECT pg_temp.cek('F0 fixture dasar ditemukan', (SELECT id_sem IS NOT NULL AND id_kelas IS NOT NULL AND id_guru IS NOT NULL FROM fx));

INSERT INTO rombel (id, id_kelas, id_semester, nama_rombel, is_active)
SELECT id_rombel, id_kelas, id_sem, 'UJI-LEGER-22', true FROM fx;

INSERT INTO mata_pelajaran (id, kode_mapel, nama_mapel, nama_rapor, kelompok_mapel, urutan_rapor, is_active)
SELECT id_mapel_1, 'UJI_M1', 'Mapel Uji 1', 'Mapel Uji 1', 'UMUM', 901, true FROM fx
UNION ALL SELECT id_mapel_2, 'UJI_M2', 'Mapel Uji 2', 'Mapel Uji 2', 'UMUM', 902, true FROM fx
UNION ALL SELECT id_mapel_3, 'UJI_M3', 'Mapel Uji 3', 'Mapel Uji 3', 'UMUM', 903, true FROM fx
UNION ALL SELECT id_mapel_induk, 'UJI_IND', 'IPA Terpadu Uji', 'IPA Terpadu', 'UMUM', 910, true FROM fx;

INSERT INTO mata_pelajaran (id, id_induk, kode_mapel, nama_mapel, nama_rapor, kelompok_mapel, urutan_rapor, is_active)
SELECT id_mapel_anak, id_mapel_induk, 'UJI_ANK', 'Fisika Uji', 'Fisika', 'UMUM', 1, true FROM fx;

INSERT INTO pengampu_mapel (id, id_guru, id_mata_pelajaran, id_rombel, id_semester, is_active)
SELECT id_pm1, id_guru, id_mapel_1, id_rombel, id_sem, true FROM fx
UNION ALL SELECT id_pm2, id_guru, id_mapel_2, id_rombel, id_sem, true FROM fx
UNION ALL SELECT id_pm3, id_guru, id_mapel_3, id_rombel, id_sem, true FROM fx;

CREATE TEMP TABLE sw (no int, id_user uuid, id_siswa uuid, nis text, nama text, total_target numeric);
INSERT INTO sw VALUES
  (1, gen_random_uuid(), gen_random_uuid(), 'UJI22-01', 'Siswa Satu 300',  300),
  (2, gen_random_uuid(), gen_random_uuid(), 'UJI22-02', 'Siswa Dua 280',   280),
  (3, gen_random_uuid(), gen_random_uuid(), 'UJI22-03', 'Siswa Tiga 280',  280),
  (4, gen_random_uuid(), gen_random_uuid(), 'UJI22-04', 'Siswa Empat 250', 250),
  (5, gen_random_uuid(), gen_random_uuid(), 'UJI22-05', 'Siswa Lima Null', NULL);

INSERT INTO schema_yayasan.users (id, username, nama_lengkap, auth_provider, is_active)
SELECT id_user, 'uji22_' || current_schema() || '_' || no, nama, 'LOCAL', true FROM sw;

INSERT INTO siswa (id, id_user, nis, nisn, nama_lengkap, jenis_kelamin, status_siswa, tahun_masuk)
SELECT id_siswa, id_user, nis, '992200000' || no, nama, 'L', 'AKTIF', '2026' FROM sw;

INSERT INTO periode_input_nilai (id_semester, id_rombel, jenis, mulai, selesai)
SELECT id_sem, id_rombel, j.jenis, now() - interval '1 day', now() + interval '1 day'
FROM fx, (VALUES ('HARIAN'), ('SAS')) AS j(jenis);

INSERT INTO penempatan_siswa (id_siswa, id_rombel, nomor_urut, status)
SELECT sw.id_siswa, fx.id_rombel, sw.no, 'AKTIF' FROM sw, fx;

-- Nilai rapor: 4 siswa pertama punya 3 mapel (total 300, 280, 280, 250); siswa 5 tanpa nilai.
CREATE TEMP TABLE r_ins (id_rapor uuid, id_siswa uuid, id_mapel uuid, id_pm uuid, nilai numeric);
INSERT INTO r_ins
SELECT gen_random_uuid(), sw.id_siswa, m.id_mapel, m.id_pm, m.nilai
FROM sw
CROSS JOIN LATERAL (
  SELECT fx.id_mapel_1 AS id_mapel, fx.id_pm1 AS id_pm,
         CASE sw.no WHEN 1 THEN 100 WHEN 2 THEN 95 WHEN 3 THEN 90 WHEN 4 THEN 85 END AS nilai FROM fx
  UNION ALL
  SELECT fx.id_mapel_2, fx.id_pm2,
         CASE sw.no WHEN 1 THEN 100 WHEN 2 THEN 95 WHEN 3 THEN 95 WHEN 4 THEN 85 END FROM fx
  UNION ALL
  SELECT fx.id_mapel_3, fx.id_pm3,
         CASE sw.no WHEN 1 THEN 100 WHEN 2 THEN 90 WHEN 3 THEN 95 WHEN 4 THEN 80 END FROM fx
) m
WHERE sw.total_target IS NOT NULL;

INSERT INTO rapor_intrakurikuler (id, id_siswa, id_mata_pelajaran, id_semester, id_rombel, id_pengampu,
  jenis_kurikulum, jenis_rapor, sumber, nilai_akhir_angka, predikat, is_locked)
SELECT r.id_rapor, r.id_siswa, r.id_mapel, fx.id_sem, fx.id_rombel, r.id_pm,
       'MERDEKA', 'SAS', 'HITUNG', r.nilai, 'A', false
FROM r_ins r, fx;

INSERT INTO rapor_detail_merdeka (id_rapor, jenis_kurikulum, rata_lm, nilai_sas, jumlah_lm, metode_nilai_akhir)
SELECT r.id_rapor, 'MERDEKA', r.nilai, r.nilai, 1, 'RATA_LM_SAS' FROM r_ins r;

-- ─── Q1 & Q2: fn_leger_rombel dan variasi peringkat ───────────────────────────────────────────────────────────────
CREATE TEMP TABLE lg AS
SELECT *, DENSE_RANK() OVER (ORDER BY jumlah DESC NULLS LAST) AS rank_rapat
FROM fn_leger_rombel((SELECT id_rombel FROM fx), 'SAS');

SELECT pg_temp.cek('Q1a jumlah baris leger = 5 siswa', (SELECT count(*) = 5 FROM lg));
SELECT pg_temp.cek('Q1b jumlah dan rata-rata siswa 1-4 benar, siswa 5 NULL',
  (SELECT array_agg(jumlah ORDER BY nomor_urut) FROM lg) = ARRAY[300.00, 280.00, 280.00, 250.00, NULL]::numeric[]
  AND (SELECT nilai FROM lg WHERE nomor_urut = 5) = '{}'::jsonb
  AND (SELECT (nilai ->> 'UJI_M1')::int FROM lg WHERE nomor_urut = 1) = 100,
  (SELECT array_agg(jumlah ORDER BY nomor_urut)::text FROM lg));
SELECT pg_temp.cek('Q2a RANK standar = 1,2,2,4,5 (seri sama, lompat 3, NULL terakhir)',
  (SELECT array_agg(peringkat ORDER BY nomor_urut) FROM lg) = ARRAY[1, 2, 2, 4, 5]::bigint[],
  (SELECT array_agg(peringkat ORDER BY nomor_urut)::text FROM lg));
SELECT pg_temp.cek('Q2b DENSE_RANK rapat = 1,2,2,3,4',
  (SELECT array_agg(rank_rapat ORDER BY nomor_urut) FROM lg) = ARRAY[1, 2, 2, 3, 4]::bigint[],
  (SELECT array_agg(rank_rapat ORDER BY nomor_urut)::text FROM lg));
SELECT pg_temp.cek('Q2c ROW_NUMBER unik = 1,2,3,4,5 (nomor absen 2 di depan nomor absen 3 saat seri 280)',
  (SELECT array_agg(peringkat_unik ORDER BY nomor_urut) FROM lg) = ARRAY[1, 2, 3, 4, 5]::bigint[],
  (SELECT array_agg(peringkat_unik ORDER BY nomor_urut)::text FROM lg));
SELECT pg_temp.cek('Q2d v_peringkat_paralel memuat 4 siswa bernilai',
  (SELECT count(*) = 4 FROM v_peringkat_paralel WHERE id_rombel = (SELECT id_rombel FROM fx)));

-- ─── Q3: fn_pratinjau_deskripsi (set-based TP tertinggi & terendah) ────────────────────────────────────────────────
CREATE TEMP TABLE fx_tp AS
SELECT gen_random_uuid() AS id_lm, gen_random_uuid() AS id_tp_lo, gen_random_uuid() AS id_tp_hi;

INSERT INTO lingkup_materi (id, id_mata_pelajaran, kode_lm, nama_lingkup_materi, urutan, tingkat)
SELECT fx_tp.id_lm, fx.id_mapel_1, 'LM-UJI-22', 'LM Uji', 1, (SELECT tingkat FROM kelas WHERE id = fx.id_kelas)
FROM fx_tp, fx;

INSERT INTO tujuan_pembelajaran (id, id_mata_pelajaran, id_lingkup_materi, kode_tp, deskripsi_tp, urutan, tingkat)
SELECT fx_tp.id_tp_lo, fx.id_mapel_1, fx_tp.id_lm, 'TP-LO', 'TP rendah', 1, (SELECT tingkat FROM kelas WHERE id = fx.id_kelas) FROM fx_tp, fx
UNION ALL
SELECT fx_tp.id_tp_hi, fx.id_mapel_1, fx_tp.id_lm, 'TP-HI', 'TP tinggi', 2, (SELECT tingkat FROM kelas WHERE id = fx.id_kelas) FROM fx_tp, fx;

INSERT INTO penilaian_sumatif (id_siswa, id_pengampu, id_tujuan_pembelajaran, id_semester, jenis_sumatif, teknik, nilai)
SELECT sw.id_siswa, fx.id_pm1, fx_tp.id_tp_lo, fx.id_sem, 'SLM', 'TES', 70 FROM sw, fx, fx_tp WHERE sw.no = 1
UNION ALL
SELECT sw.id_siswa, fx.id_pm1, fx_tp.id_tp_hi, fx.id_sem, 'SLM', 'TES', 96 FROM sw, fx, fx_tp WHERE sw.no = 1;

SELECT pg_temp.cek('Q3 fn_pratinjau_deskripsi memilih TP tertinggi (96) dan terendah (70)',
  EXISTS (
    SELECT 1 FROM fn_pratinjau_deskripsi((SELECT id_pm1 FROM fx)) p, sw, fx_tp
    WHERE sw.no = 1 AND p.id_siswa = sw.id_siswa
      AND p.id_tp_tertinggi = fx_tp.id_tp_hi AND p.rata_tertinggi = 96.00
      AND p.id_tp_terendah = fx_tp.id_tp_lo AND p.rata_terendah = 70.00
  ));

-- ─── Q4: v_urutan_mapel_rapor (CTE rekursif induk -> anak) ────────────────────────────────────────────────────────
SELECT pg_temp.cek('Q4 v_urutan_mapel_rapor menempatkan anak (kedalaman 2) tepat sesudah induk (kedalaman 1)',
  (SELECT p_ind.kedalaman = 1 AND p_ank.kedalaman = 2 AND p_ind.urutan_pohon < p_ank.urutan_pohon
   FROM v_urutan_mapel_rapor p_ind, v_urutan_mapel_rapor p_ank, fx
   WHERE p_ind.id = fx.id_mapel_induk AND p_ank.id = fx.id_mapel_anak));

-- ─── Q5: fn_progres_input_nilai ────────────────────────────────────────────────────────────────────────────────────
INSERT INTO penilaian_sumatif (id_siswa, id_pengampu, id_semester, jenis_sumatif, teknik, nilai)
SELECT sw.id_siswa, fx.id_pm1, fx.id_sem, 'SAS', 'TES', 90 FROM sw, fx WHERE sw.no IN (1, 2);

SELECT pg_temp.cek('Q5 fn_progres_input_nilai menghitung 5 siswa, 1 LM, 2 ber-SAS (40,0%)',
  EXISTS (
    SELECT 1 FROM fn_progres_input_nilai((SELECT id_sem FROM fx)) p, fx
    WHERE p.id_pengampu = fx.id_pm1 AND p.jumlah_siswa = 5 AND p.lm_total = 1
      AND p.lm_dinilai = 1 AND p.siswa_ber_sas = 2 AND p.persen_sas = 40.0
  ));

-- ─── Q7: fn_tren_nilai_siswa ───────────────────────────────────────────────────────────────────────────────────────
SELECT pg_temp.cek('Q7 fn_tren_nilai_siswa mengembalikan rata-rata 100,00 dan selisih NULL pada semester pertama',
  EXISTS (
    SELECT 1 FROM fn_tren_nilai_siswa((SELECT id_siswa FROM sw WHERE no = 1)) t, fx
    WHERE t.id_semester = fx.id_sem AND t.rata = 100.00 AND t.selisih IS NULL
  ));

-- ─── Q8: fn_statistik_nilai (histogram 10 kelas utuh) ──────────────────────────────────────────────────────────────
SELECT pg_temp.cek('Q8 fn_statistik_nilai menghasilkan histogram panjang 10 dan rata-rata akurat untuk UJI_M1',
  EXISTS (
    SELECT 1 FROM fn_statistik_nilai((SELECT id_sem FROM fx)) st, fx
    WHERE st.id_mata_pelajaran = fx.id_mapel_1 AND st.n = 4
      AND st.rata = 92.50 AND array_length(st.histogram, 1) = 10
      AND st.histogram[1] = 0 AND st.histogram[9] = 1 AND st.histogram[10] = 3
  ));

-- ─── Q9 & Q11: fn_alpha_beruntun & fn_kalender_absensi ─────────────────────────────────────────────────────────────
-- 4 hari efektif di Maret 2031: Jumat 7, Sabtu 8, Senin 10, Selasa 11 (Minggu 9 otomatis dilewati).
-- Siswa 1 ALPHA 3 hari efektif beruntun (7, 8, 10) lalu HADIR (11); Siswa 2 ALPHA hanya 2 hari (7, 8).
INSERT INTO absensi_harian (id_siswa, id_rombel, tanggal, status_kehadiran)
SELECT sw.id_siswa, fx.id_rombel, d.tgl, d.st
FROM sw, fx, (VALUES
  (1, DATE '2031-03-07', 'ALPHA'), (1, DATE '2031-03-08', 'ALPHA'), (1, DATE '2031-03-10', 'ALPHA'), (1, DATE '2031-03-11', 'HADIR'),
  (2, DATE '2031-03-07', 'ALPHA'), (2, DATE '2031-03-08', 'ALPHA'), (2, DATE '2031-03-10', 'HADIR'), (2, DATE '2031-03-11', 'SAKIT')
) AS d(no_sw, tgl, st)
WHERE sw.no = d.no_sw;

SELECT pg_temp.cek('Q9 fn_alpha_beruntun mendeteksi tepat siswa 1 (3 hari efektif melewati Minggu) dan tidak siswa 2',
  (SELECT count(*) = 1 FROM fn_alpha_beruntun((SELECT id_rombel FROM fx), DATE '2031-03-01', DATE '2031-03-31', 3))
  AND EXISTS (
    SELECT 1 FROM fn_alpha_beruntun((SELECT id_rombel FROM fx), DATE '2031-03-01', DATE '2031-03-31', 3) a, sw
    WHERE sw.no = 1 AND a.id_siswa = sw.id_siswa AND a.hari_berturut = 3
      AND a.mulai = DATE '2031-03-07' AND a.selesai = DATE '2031-03-10'
  ));

SELECT pg_temp.cek('Q11 fn_kalender_absensi merangkai pola bulan Maret 2031 (26 hari tanpa Minggu) dan hitung alpha/sakit',
  EXISTS (
    SELECT 1 FROM fn_kalender_absensi((SELECT id_rombel FROM fx), DATE '2031-03-01') k
    WHERE k.nomor_urut = 1 AND length(k.pola) = 26 AND k.alpha = 3 AND k.sakit = 0
  ) AND EXISTS (
    SELECT 1 FROM fn_kalender_absensi((SELECT id_rombel FROM fx), DATE '2031-03-01') k
    WHERE k.nomor_urut = 2 AND length(k.pola) = 26 AND k.alpha = 2 AND k.sakit = 1
  ));

-- ─── Q10 & Q12: v_kohort_angkatan dan LATERAL 3 terbaik ────────────────────────────────────────────────────────────
SELECT pg_temp.cek('Q10 v_kohort_angkatan menghitung angkatan 2026 termasuk 5 siswa uji',
  EXISTS (SELECT 1 FROM v_kohort_angkatan WHERE angkatan = '2026' AND masuk >= 5 AND aktif >= 5));

SELECT pg_temp.cek('Q12 LATERAL 3 terbaik per rombel mengembalikan tepat 3 siswa urutan 1..3',
  (SELECT count(*) = 3 FROM rombel r
   CROSS JOIN LATERAL (SELECT l.peringkat_unik FROM fn_leger_rombel(r.id) l WHERE l.peringkat_unik <= 3) x
   WHERE r.id = (SELECT id_rombel FROM fx)));

-- ─── Hak akses runtime siakad_app ──────────────────────────────────────────────────────────────────────────────────
GRANT SELECT ON fx, sw TO siakad_app;
SET LOCAL ROLE siakad_app;
SELECT pg_temp.cek('APP1 siakad_app dapat memanggil seluruh fungsi dan view 22_leger + 60_dashboard Q5-Q11',
  (SELECT count(*) = 5 FROM fn_leger_rombel((SELECT id_rombel FROM fx)))
  AND (SELECT count(*) = 4 FROM v_peringkat_paralel WHERE id_rombel = (SELECT id_rombel FROM fx))
  AND (SELECT count(*) >= 1 FROM fn_pratinjau_deskripsi((SELECT id_pm1 FROM fx)))
  AND (SELECT count(*) >= 2 FROM v_urutan_mapel_rapor)
  AND (SELECT count(*) >= 1 FROM fn_progres_input_nilai((SELECT id_sem FROM fx)))
  AND (SELECT count(*) >= 1 FROM fn_tren_nilai_siswa((SELECT id_siswa FROM sw WHERE no = 1)))
  AND (SELECT count(*) >= 1 FROM fn_statistik_nilai((SELECT id_sem FROM fx)))
  AND (SELECT count(*) = 1 FROM fn_alpha_beruntun((SELECT id_rombel FROM fx), DATE '2031-03-01', DATE '2031-03-31', 3))
  AND (SELECT count(*) >= 1 FROM v_kohort_angkatan)
  AND (SELECT count(*) = 5 FROM fn_kalender_absensi((SELECT id_rombel FROM fx), DATE '2031-03-01')));
RESET ROLE;

ROLLBACK;
