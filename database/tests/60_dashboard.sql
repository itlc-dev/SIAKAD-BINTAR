-- database/tests/60_dashboard.sql. Uji untuk database/sql/jenjang/60_dashboard.sql (fn_dashboard_jenjang, ADM-01, USL-030).
-- Dijalankan sebagai superuser `siakad` (fixture memakai tabel dan fungsi pg_temp). Satu transaksi, ROLLBACK.
-- Setiap angka dibandingkan dengan kueri MANDIRI atas tabel asal, bukan dengan fungsi bantu yang sama.
-- Prasyarat: db:deploy + seed sintetis di schema yang diuji. Dapat dijalankan di unit mana pun:
--   PGOPTIONS="-c search_path=schema_smktr" psql -h 127.0.0.1 -U siakad -d <db> -v ON_ERROR_STOP=1 -f database/tests/60_dashboard.sql
BEGIN;

CREATE FUNCTION pg_temp.cek(p_nama text, p_ok boolean, p_rinci text DEFAULT '') RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  IF p_ok THEN RAISE NOTICE 'LULUS  %', p_nama;
  ELSE RAISE EXCEPTION 'GAGAL  % %', p_nama, p_rinci; END IF;
END $$;

-- Tanggal uji jauh dari data seed (absensi seed berakhir 2026-11-27), jadi isinya sepenuhnya dari fixture ini.
CREATE TEMP TABLE f AS
SELECT DATE '2030-01-15' AS hari, DATE '2030-01-16' AS hari_kosong,
       current_schema() IN ('schema_smktr', 'schema_smkbm') AS smk,
       (SELECT id FROM semester WHERE is_active ORDER BY tgl_mulai DESC LIMIT 1) AS sem;

SELECT pg_temp.cek('F0 fixture: ada semester aktif', (SELECT sem IS NOT NULL FROM f));

-- Empat siswa AKTIF berpenempatan AKTIF di semester aktif, urut tetap.
CREATE TEMP TABLE s AS
SELECT row_number() OVER (ORDER BY sw.nisn) AS no, sw.id AS id_siswa, ps.id_rombel
FROM siswa sw JOIN penempatan_siswa ps ON ps.id_siswa = sw.id AND ps.status = 'AKTIF'
JOIN rombel r ON r.id = ps.id_rombel AND r.id_semester = (SELECT sem FROM f) AND r.is_active
WHERE sw.deleted_at IS NULL AND sw.status_siswa = 'AKTIF' ORDER BY sw.nisn LIMIT 4;
SELECT pg_temp.cek('F1 fixture: 4 siswa berpenempatan', (SELECT count(*) = 4 FROM s));

-- Kehadiran: 2 HADIR, 1 SAKIT, 1 ALPHA => tercatat 4, hadir 2, tidak hadir 2, 50,0%.
INSERT INTO absensi_harian (id_siswa, id_rombel, tanggal, status_kehadiran)
SELECT s.id_siswa, s.id_rombel, f.hari, CASE s.no WHEN 1 THEN 'HADIR' WHEN 2 THEN 'HADIR' WHEN 3 THEN 'SAKIT' ELSE 'ALPHA' END FROM s, f;

CREATE TEMP TABLE aj AS SELECT fn_dashboard_jenjang((SELECT hari FROM f), false) AS j;
CREATE TEMP TABLE ks AS SELECT fn_dashboard_jenjang((SELECT hari FROM f), true) AS j;

-- ─── A. Bentuk dan batas peran ─────────────────────────────────────────────────────────────────────────────────────
SELECT pg_temp.cek('A1 Admin Jenjang: tanpa blok eksekutif, tanpa rata_nilai/tunggakan di rincian, tanpa rapor_menunggu',
  NOT ((SELECT j FROM aj) ? 'eksekutif') AND NOT ((SELECT j -> 'pintasan' FROM aj) ? 'rapor_menunggu')
  AND NOT EXISTS (SELECT 1 FROM jsonb_array_elements((SELECT j -> 'rincian' FROM aj)) r WHERE r ? 'rata_nilai' OR r ? 'tunggakan'));
SELECT pg_temp.cek('A2 Kepala Sekolah: blok eksekutif, rapor_menunggu, dan angka eksekutif per baris',
  (SELECT j FROM ks) ? 'eksekutif' AND (SELECT j -> 'pintasan' FROM ks) ? 'rapor_menunggu'
  AND NOT EXISTS (SELECT 1 FROM jsonb_array_elements((SELECT j -> 'rincian' FROM ks)) r WHERE NOT (r ? 'rata_nilai' AND r ? 'tunggakan')));
SELECT pg_temp.cek('A3 pengelompokan: peminatan di unit SMK, tingkat di unit lain',
  (SELECT j ->> 'dasar_rincian' FROM aj) = (SELECT CASE WHEN smk THEN 'PEMINATAN' ELSE 'TINGKAT' END FROM f));
SELECT pg_temp.cek('A4 nama tahun ajaran dan semester terisi', (SELECT j ->> 'tahun_ajaran' IS NOT NULL AND j ->> 'semester' IS NOT NULL FROM aj));

-- ─── B. Kartu = kueri mandiri ───────────────────────────────────────────────────────────────────────────────────────
SELECT pg_temp.cek('B1 siswa aktif = jumlah siswa AKTIF yang belum dihapus (sama dengan Daftar Siswa filter aktif)',
  (SELECT (j -> 'kartu' ->> 'siswa_aktif')::int FROM aj) = (SELECT count(*) FROM siswa WHERE deleted_at IS NULL AND status_siswa = 'AKTIF'));
SELECT pg_temp.cek('B2 guru, kelas, dan rombel aktif',
  (SELECT (j -> 'kartu' ->> 'guru_aktif')::int FROM aj) = (SELECT count(*) FROM guru WHERE deleted_at IS NULL AND is_active)
  AND (SELECT (j -> 'kartu' ->> 'kelas_aktif')::int FROM aj) = (SELECT count(*) FROM kelas WHERE is_active)
  AND (SELECT (j -> 'kartu' ->> 'rombel_aktif')::int FROM aj) = (SELECT count(*) FROM rombel WHERE id_semester = (SELECT sem FROM f) AND is_active));

-- ─── C. Rincian ─────────────────────────────────────────────────────────────────────────────────────────────────────
SELECT pg_temp.cek('C1 rincian + belum ditempatkan = siswa aktif (tidak ada siswa terhitung dua kali atau hilang)',
  (SELECT sum((r ->> 'siswa')::int) FROM jsonb_array_elements((SELECT j -> 'rincian' FROM aj)) r) + (SELECT (j ->> 'belum_ditempatkan')::int FROM aj)
  = (SELECT (j -> 'kartu' ->> 'siswa_aktif')::int FROM aj));
SELECT pg_temp.cek('C2 jumlah siswa per baris = kueri mandiri per kelompok',
  NOT EXISTS (
    SELECT 1 FROM jsonb_array_elements((SELECT j -> 'rincian' FROM aj)) r
    WHERE (r ->> 'siswa')::int <> (
      SELECT count(DISTINCT ps.id_siswa) FROM penempatan_siswa ps
      JOIN rombel ro ON ro.id = ps.id_rombel AND ro.id_semester = (SELECT sem FROM f) AND ro.is_active
      JOIN kelas k ON k.id = ro.id_kelas JOIN siswa sw ON sw.id = ps.id_siswa AND sw.deleted_at IS NULL AND sw.status_siswa = 'AKTIF'
      WHERE ps.status = 'AKTIF' AND (CASE WHEN (SELECT smk FROM f) THEN COALESCE(k.program_keahlian, 'Tanpa peminatan') ELSE k.tingkat END) = r ->> 'kunci')));
SELECT pg_temp.cek('C3 urutan: tingkat menaik (unit non-SMK) atau abjad peminatan (SMK)',
  (SELECT array_agg(r ->> 'kunci') FROM jsonb_array_elements((SELECT j -> 'rincian' FROM aj)) r)
  = (SELECT array_agg(x.kunci ORDER BY CASE WHEN x.kunci ~ '^[0-9]+$' THEN x.kunci::int END, x.kunci)
       FROM (SELECT DISTINCT (CASE WHEN (SELECT smk FROM f) THEN COALESCE(k.program_keahlian, 'Tanpa peminatan') ELSE k.tingkat END)::text AS kunci
             FROM penempatan_siswa ps JOIN rombel ro ON ro.id = ps.id_rombel AND ro.id_semester = (SELECT sem FROM f) AND ro.is_active
             JOIN kelas k ON k.id = ro.id_kelas JOIN siswa sw ON sw.id = ps.id_siswa AND sw.deleted_at IS NULL AND sw.status_siswa = 'AKTIF'
             WHERE ps.status = 'AKTIF') x),
  (SELECT array_agg(r ->> 'kunci')::text FROM jsonb_array_elements((SELECT j -> 'rincian' FROM aj)) r));
SELECT pg_temp.cek('C4 SATU SEKOLAH SATU DASHBOARD: peminatan sekolah lain tidak pernah muncul',
  NOT EXISTS (SELECT 1 FROM jsonb_array_elements((SELECT j -> 'rincian' FROM aj)) r
              WHERE (current_schema() = 'schema_smktr' AND r ->> 'kunci' IN ('AKL', 'PM'))
                 OR (current_schema() = 'schema_smkbm' AND r ->> 'kunci' IN ('TKR', 'TSM', 'TRO'))));

-- ─── D. Kehadiran hari ini ──────────────────────────────────────────────────────────────────────────────────────────
SELECT pg_temp.cek('D1 kehadiran: tercatat 4, hadir 2, sakit 1, alpha 1, tidak hadir 2, 50,0%',
  (SELECT (j -> 'kehadiran') @> '{"tercatat": 4, "hadir": 2, "sakit": 1, "izin": 0, "alpha": 1, "tidak_hadir": 2, "persen_hadir": 50.0}'::jsonb FROM aj),
  (SELECT (j -> 'kehadiran')::text FROM aj));
SELECT pg_temp.cek('D2 kehadiran per rincian: jumlah tercatat seluruh baris = 4',
  (SELECT sum((r ->> 'tercatat')::int) FROM jsonb_array_elements((SELECT j -> 'rincian' FROM aj)) r) = 4);
SELECT pg_temp.cek('D3 belum ada yang diisi: persen_hadir NULL (bukan 0%), tercatat 0',
  (SELECT (fn_dashboard_jenjang((SELECT hari_kosong FROM f), false) -> 'kehadiran') @> '{"tercatat": 0, "tidak_hadir": 0, "persen_hadir": null}'::jsonb FROM f));

-- ─── E. Angka Kepala Sekolah ────────────────────────────────────────────────────────────────────────────────────────
SELECT pg_temp.cek('E1 tren: tepat 7 hari urut naik, berakhir di hari ini, hari terakhir sama dengan kehadiran hari ini',
  (SELECT jsonb_array_length(j -> 'eksekutif' -> 'tren_kehadiran') = 7 FROM ks)
  AND (SELECT j -> 'eksekutif' -> 'tren_kehadiran' -> 6 ->> 'tanggal' FROM ks) = (SELECT hari::text FROM f)
  AND (SELECT j -> 'eksekutif' -> 'tren_kehadiran' -> 0 ->> 'tanggal' FROM ks) = (SELECT (hari - 6)::text FROM f)
  AND (SELECT (j -> 'eksekutif' -> 'tren_kehadiran' -> 6) @> '{"tercatat": 4, "hadir": 2, "persen_hadir": 50.0}'::jsonb FROM ks)
  AND (SELECT (j -> 'eksekutif' -> 'tren_kehadiran' -> 5 ->> 'persen_hadir') IS NULL FROM ks));
SELECT pg_temp.cek('E2 total tunggakan = jumlah sisa tagihan BELUM_BAYAR + SEBAGIAN siswa yang belum dihapus',
  (SELECT (j -> 'eksekutif' ->> 'tunggakan_total')::numeric FROM ks)
  = (SELECT COALESCE(sum(t.sisa_tagihan), 0) FROM tagihan_spp t JOIN siswa sw ON sw.id = t.id_siswa AND sw.deleted_at IS NULL
      WHERE t.status_tagihan IN ('BELUM_BAYAR', 'SEBAGIAN')),
  (SELECT (j -> 'eksekutif' ->> 'tunggakan_total') FROM ks));
SELECT pg_temp.cek('E3 tunggakan per rincian tidak melebihi total',
  (SELECT COALESCE(sum((r ->> 'tunggakan')::numeric), 0) FROM jsonb_array_elements((SELECT j -> 'rincian' FROM ks)) r)
  <= (SELECT (j -> 'eksekutif' ->> 'tunggakan_total')::numeric FROM ks));
SELECT pg_temp.cek('E4 rata-rata nilai = rata-rata nilai_akhir_angka semester aktif (NULL bila belum ada nilai)',
  (SELECT (j -> 'eksekutif' ->> 'rata_nilai')::numeric FROM ks) IS NOT DISTINCT FROM
  (SELECT round(avg(nilai_akhir_angka), 2) FROM rapor_intrakurikuler WHERE id_semester = (SELECT sem FROM f) AND nilai_akhir_angka IS NOT NULL));

-- Rapor menunggu: satu rapor DIAJUKAN baru menambah tepat 1.
CREATE TEMP TABLE sebelum AS SELECT (SELECT count(*) FROM rapor_catatan WHERE id_semester = (SELECT sem FROM f) AND status_rapor = 'DIAJUKAN') AS n;
SELECT pg_temp.cek('E5a sebelum diajukan: pintasan = hitung mandiri', (SELECT (j -> 'pintasan' ->> 'rapor_menunggu')::int FROM ks) = (SELECT n FROM sebelum));
INSERT INTO rapor_catatan (id_siswa, id_semester, id_rombel, status_rapor, sakit, izin, alpha, kondisi_kesehatan, is_locked)
SELECT s.id_siswa, f.sem, s.id_rombel, 'DIAJUKAN', 0, 0, 0, '{}', false FROM s, f WHERE s.no = 1
ON CONFLICT (id_siswa, id_semester) DO UPDATE SET status_rapor = 'DIAJUKAN';
SELECT pg_temp.cek('E5b rapor DIAJUKAN baru menambah pintasan rapor_menunggu tepat 1',
  (SELECT (fn_dashboard_jenjang((SELECT hari FROM f), true) -> 'pintasan' ->> 'rapor_menunggu')::int FROM f)
  = (SELECT count(*) FROM rapor_catatan WHERE id_semester = (SELECT sem FROM f) AND status_rapor = 'DIAJUKAN')
  AND (SELECT count(*) FROM rapor_catatan WHERE id_semester = (SELECT sem FROM f) AND status_rapor = 'DIAJUKAN') = (SELECT n FROM sebelum) + 1);

-- ─── F. Pintasan data master ────────────────────────────────────────────────────────────────────────────────────────
SELECT pg_temp.cek('F2 rombel tanpa wali = kueri mandiri; semester aktif ada',
  (SELECT (j -> 'pintasan' ->> 'rombel_tanpa_wali')::int FROM aj)
    = (SELECT count(*) FROM rombel WHERE id_semester = (SELECT sem FROM f) AND is_active AND id_wali_kelas IS NULL)
  AND (SELECT (j -> 'pintasan' ->> 'semester_aktif')::boolean FROM aj));

-- Siswa yang tidak lagi AKTIF (lulus) tidak ikut kartu maupun kehadiran, walau absensinya masih ada.
UPDATE siswa SET status_siswa = 'LULUS' WHERE id = (SELECT id_siswa FROM s WHERE no = 4);
SELECT pg_temp.cek('F3 siswa LULUS keluar dari siswa aktif dan kehadiran (tercatat 4 -> 3), absensinya tetap ada',
  (SELECT (j -> 'kartu' ->> 'siswa_aktif')::int FROM aj) - 1 = (SELECT (fn_dashboard_jenjang((SELECT hari FROM f), false) -> 'kartu' ->> 'siswa_aktif')::int FROM f)
  AND (SELECT (fn_dashboard_jenjang((SELECT hari FROM f), false) -> 'kehadiran' ->> 'tercatat')::int FROM f) = 3
  AND (SELECT count(*) FROM absensi_harian WHERE tanggal = (SELECT hari FROM f)) = 4);

-- ─── G. Tanpa semester aktif ───────────────────────────────────────────────────────────────────────────────────────
UPDATE semester SET is_active = false;
CREATE TEMP TABLE tanpa AS SELECT fn_dashboard_jenjang((SELECT hari FROM f), true) AS j;
SELECT pg_temp.cek('G1 tanpa semester aktif: dashboard tetap jalan, ditandai, rincian kosong, semua siswa belum ditempatkan',
  (SELECT NOT (j -> 'pintasan' ->> 'semester_aktif')::boolean AND j -> 'rincian' = '[]'::jsonb AND j ->> 'semester' IS NULL
          AND (j -> 'kartu' ->> 'rombel_aktif')::int = 0 AND (j ->> 'belum_ditempatkan')::int = (j -> 'kartu' ->> 'siswa_aktif')::int
          AND (j -> 'kehadiran' ->> 'tercatat')::int = 0 FROM tanpa),
  (SELECT j::text FROM tanpa));

-- ─── H. Hak aplikasi ────────────────────────────────────────────────────────────────────────────────────────────────
SELECT pg_temp.cek('H1 siakad_app boleh menjalankan fungsi dashboard',
  has_function_privilege('siakad_app', 'fn_dashboard_jenjang(date, boolean)', 'EXECUTE') AND has_function_privilege('siakad_app', 'fn_dashboard_pen(uuid)', 'EXECUTE'));
SET LOCAL ROLE siakad_app;
SELECT fn_dashboard_jenjang(NULL, false) IS NOT NULL AS jalan_sebagai_aplikasi \gset
RESET ROLE;
SELECT pg_temp.cek('H2 dijalankan sebagai siakad_app tanpa galat hak', :'jalan_sebagai_aplikasi'::boolean);

\echo '=== UJI DASHBOARD: SEMUA LULUS (transaksi dibatalkan) ==='
ROLLBACK;
