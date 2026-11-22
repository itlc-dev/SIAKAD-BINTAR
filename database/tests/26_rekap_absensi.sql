-- database/tests/26_rekap_absensi.sql (F3-03 sisa, sprint MVP). Uji untuk database/sql/jenjang/26_rekap_absensi.sql.
-- Dijalankan sebagai superuser (siakad_app tidak punya hak TEMP); bagian F memindahkan sesi ke siakad_app (SET LOCAL ROLE)
-- supaya hak EXECUTE fungsi dan hak tabel ikut teruji. Satu transaksi, ROLLBACK.
-- Prasyarat: db:deploy + seed sintetis (schema_smktr punya absensi semester aktif dan rekap dari seed 60_absensi).
--   docker exec -i -e PGOPTIONS="-c search_path=schema_smktr" siakad-dev-postgres-1 \
--     psql -U siakad -d siakad_dev -v ON_ERROR_STOP=1 -f - < database/tests/26_rekap_absensi.sql
BEGIN;

CREATE FUNCTION pg_temp.cek(p_nama text, p_ok boolean, p_rinci text DEFAULT '') RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  IF p_ok THEN RAISE NOTICE 'LULUS  %', p_nama;
  ELSE RAISE EXCEPTION 'GAGAL  % %', p_nama, p_rinci; END IF;
END $$;

-- Fixture: semester aktif, satu rombel yang punya absensi, dua siswa dari rombel itu, bulan Agustus 2026 (di dalam semester).
CREATE TEMP TABLE f AS
SELECT s.id AS sem, r.id AS rombel
FROM semester s JOIN rombel r ON r.id_semester = s.id
WHERE s.is_active AND EXISTS (SELECT 1 FROM absensi_harian a WHERE a.id_rombel = r.id)
ORDER BY r.nama_rombel LIMIT 1;
CREATE TEMP TABLE s AS
SELECT row_number() OVER (ORDER BY p.nomor_urut, p.id_siswa) AS no, p.id_siswa
FROM penempatan_siswa p, f WHERE p.id_rombel = f.rombel AND p.status = 'AKTIF' LIMIT 2;
CREATE FUNCTION pg_temp.sis(n int) RETURNS uuid LANGUAGE sql AS $$ SELECT id_siswa FROM s WHERE no = n $$;

SELECT pg_temp.cek('F0 fixture lengkap (semester aktif, rombel berabsensi, 2 siswa)',
  (SELECT sem IS NOT NULL AND rombel IS NOT NULL FROM f) AND (SELECT count(*) = 2 FROM s));

-- Bulan kosong untuk dua siswa itu: hapus catatan dan rekap Agustus 2026 mereka di transaksi ini.
DELETE FROM absensi_harian WHERE id_siswa IN (SELECT id_siswa FROM s) AND tanggal >= '2026-08-01' AND tanggal < '2026-09-01';
DELETE FROM rekap_absensi_bulanan WHERE id_siswa IN (SELECT id_siswa FROM s) AND bulan = 8 AND tahun = 2026;

INSERT INTO absensi_harian (id_siswa, id_rombel, tanggal, status_kehadiran) VALUES
  (pg_temp.sis(1), (SELECT rombel FROM f), '2026-08-03', 'HADIR'),
  (pg_temp.sis(1), (SELECT rombel FROM f), '2026-08-04', 'HADIR'),
  (pg_temp.sis(1), (SELECT rombel FROM f), '2026-08-05', 'SAKIT'),
  (pg_temp.sis(1), (SELECT rombel FROM f), '2026-08-06', 'ALPHA'),
  (pg_temp.sis(2), (SELECT rombel FROM f), '2026-08-03', 'IZIN'),
  (pg_temp.sis(2), (SELECT rombel FROM f), '2026-08-04', 'HADIR');

-- ─── A. Hitung untuk siswa tertentu (jalur PUT) ────────────────────────────────────────────────────────────────────────
SELECT pg_temp.cek('A1 hitung satu siswa mengembalikan 1 baris',
  sp_hitung_rekap_absensi((SELECT sem FROM f), 8, 2026, ARRAY[pg_temp.sis(1)]) = 1);
SELECT pg_temp.cek('A2 rekap siswa 1: 2 hadir, 1 sakit, 0 izin, 1 alpha, 4 hari, 50,00%',
  EXISTS (SELECT 1 FROM rekap_absensi_bulanan WHERE id_siswa = pg_temp.sis(1) AND bulan = 8 AND tahun = 2026
          AND total_hadir = 2 AND total_sakit = 1 AND total_izin = 0 AND total_alpha = 1 AND total_hari_efektif = 4
          AND persentase_kehadiran = 50.00));
SELECT pg_temp.cek('A3 siswa lain tidak ikut terhitung (filter siswa)',
  NOT EXISTS (SELECT 1 FROM rekap_absensi_bulanan WHERE id_siswa = pg_temp.sis(2) AND bulan = 8 AND tahun = 2026));

-- ─── B. Hitung ulang idempoten dan mengikuti perubahan ─────────────────────────────────────────────────────────────────
SELECT pg_temp.cek('B1 hitung ulang tanpa perubahan: baris tetap satu, hasil sama',
  sp_hitung_rekap_absensi((SELECT sem FROM f), 8, 2026, ARRAY[pg_temp.sis(1)]) = 1
  AND (SELECT count(*) FROM rekap_absensi_bulanan WHERE id_siswa = pg_temp.sis(1) AND bulan = 8 AND tahun = 2026) = 1
  AND (SELECT total_hari_efektif FROM rekap_absensi_bulanan WHERE id_siswa = pg_temp.sis(1) AND bulan = 8 AND tahun = 2026) = 4);
UPDATE absensi_harian SET status_kehadiran = 'HADIR' WHERE id_siswa = pg_temp.sis(1) AND tanggal = '2026-08-06';
SELECT sp_hitung_rekap_absensi((SELECT sem FROM f), 8, 2026, ARRAY[pg_temp.sis(1)]);
SELECT pg_temp.cek('B2 ubah ALPHA menjadi HADIR: rekap 3 hadir, 0 alpha, 75,00%',
  EXISTS (SELECT 1 FROM rekap_absensi_bulanan WHERE id_siswa = pg_temp.sis(1) AND bulan = 8 AND tahun = 2026
          AND total_hadir = 3 AND total_alpha = 0 AND persentase_kehadiran = 75.00));

-- ─── C. Hitung tanpa filter siswa (jalur job malam) ────────────────────────────────────────────────────────────────────
SELECT pg_temp.cek('C1 tanpa filter menghitung semua siswa yang punya catatan bulan itu (minimal dua siswa fixture)',
  sp_hitung_rekap_absensi((SELECT sem FROM f), 8, 2026) >= 2);
SELECT pg_temp.cek('C2 siswa 2 kini punya rekap: 1 izin, 1 hadir, 2 hari',
  EXISTS (SELECT 1 FROM rekap_absensi_bulanan WHERE id_siswa = pg_temp.sis(2) AND bulan = 8 AND tahun = 2026
          AND total_izin = 1 AND total_hadir = 1 AND total_hari_efektif = 2));
DELETE FROM absensi_harian WHERE id_siswa = pg_temp.sis(2) AND tanggal >= '2026-08-01' AND tanggal < '2026-09-01';
SELECT sp_hitung_rekap_absensi((SELECT sem FROM f), 8, 2026);
SELECT pg_temp.cek('C3 catatan harian dihapus: baris rekap yatimnya ikut hilang pada hitung ulang tanpa filter',
  NOT EXISTS (SELECT 1 FROM rekap_absensi_bulanan WHERE id_siswa = pg_temp.sis(2) AND bulan = 8 AND tahun = 2026));
SELECT pg_temp.cek('C4 rekap siswa 1 tetap ada setelah pembersihan',
  EXISTS (SELECT 1 FROM rekap_absensi_bulanan WHERE id_siswa = pg_temp.sis(1) AND bulan = 8 AND tahun = 2026));

-- ─── D. Rombel rekap = rombel catatan terakhir bulan itu ───────────────────────────────────────────────────────────────
-- Siswa pindah rombel di tengah bulan: catatan 7 Agustus di rombel lain pada semester yang sama.
CREATE TEMP TABLE r2 AS SELECT r.id FROM rombel r, f WHERE r.id_semester = f.sem AND r.id <> f.rombel ORDER BY r.nama_rombel LIMIT 1;
INSERT INTO absensi_harian (id_siswa, id_rombel, tanggal, status_kehadiran)
VALUES (pg_temp.sis(1), (SELECT id FROM r2), '2026-08-07', 'HADIR');
SELECT sp_hitung_rekap_absensi((SELECT sem FROM f), 8, 2026, ARRAY[pg_temp.sis(1)]);
SELECT pg_temp.cek('D1 rombel rekap mengikuti catatan terakhir, total 5 hari',
  EXISTS (SELECT 1 FROM rekap_absensi_bulanan WHERE id_siswa = pg_temp.sis(1) AND bulan = 8 AND tahun = 2026
          AND id_rombel = (SELECT id FROM r2) AND total_hari_efektif = 5));

-- ─── E. Validasi masukan dan hak ───────────────────────────────────────────────────────────────────────────────────────
DO $$
BEGIN
  BEGIN
    PERFORM sp_hitung_rekap_absensi((SELECT sem FROM f), 13, 2026);
    RAISE EXCEPTION 'tidak ditolak';
  EXCEPTION WHEN SQLSTATE 'BT422' THEN RAISE NOTICE 'LULUS  E1 bulan 13 ditolak BT422';
  END;
  BEGIN
    PERFORM sp_hitung_rekap_absensi((SELECT sem FROM f), 8, 1999);
    RAISE EXCEPTION 'tidak ditolak';
  EXCEPTION WHEN SQLSTATE 'BT422' THEN RAISE NOTICE 'LULUS  E2 tahun 1999 ditolak BT422';
  END;
END $$;
SELECT pg_temp.cek('E3 bulan tanpa catatan menghasilkan 0 baris',
  sp_hitung_rekap_absensi((SELECT sem FROM f), 1, 2030, ARRAY[pg_temp.sis(1)]) = 0);

-- ─── F. Sebagai role aplikasi (siakad_app) ─────────────────────────────────────────────────────────────────────────────
GRANT SELECT ON f, s TO siakad_app;
SET LOCAL ROLE siakad_app;
DO $$
DECLARE v_sem uuid := (SELECT sem FROM f); v_sis uuid := (SELECT id_siswa FROM s WHERE no = 1); v_n integer;
BEGIN
  IF current_user <> 'siakad_app' THEN RAISE EXCEPTION 'GAGAL  F0 sesi bukan siakad_app'; END IF;
  v_n := sp_hitung_rekap_absensi(v_sem, 8, 2026, ARRAY[v_sis]);
  IF v_n <> 1 THEN RAISE EXCEPTION 'GAGAL  F1 siakad_app menghitung % baris, seharusnya 1', v_n; END IF;
  RAISE NOTICE 'LULUS  F1 siakad_app boleh menjalankan sp_hitung_rekap_absensi (hak EXECUTE dan tabel cukup)';
  v_n := sp_hitung_rekap_absensi(v_sem, 8, 2026);
  IF v_n < 1 THEN RAISE EXCEPTION 'GAGAL  F2 hitung tanpa filter oleh siakad_app menghasilkan % baris', v_n; END IF;
  RAISE NOTICE 'LULUS  F2 siakad_app menjalankan hitung tanpa filter siswa (jalur job malam)';
END $$;
RESET ROLE;

ROLLBACK;
