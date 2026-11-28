-- database/tests/21_kokurikuler.sql (F5-01, Vasha). Uji untuk 21_kokurikuler.sql dan fix guard semester lampau penilaian_kokurikuler.
-- Dijalankan sebagai superuser `siakad` (fixture memakai pg_temp). Satu transaksi, ROLLBACK.
-- Prasyarat: db:deploy + seed sintetis di schema yang diuji:
--   PGOPTIONS="-c search_path=schema_smktr" psql -h 127.0.0.1 -U siakad -d <db> -v ON_ERROR_STOP=1 -f database/tests/21_kokurikuler.sql
BEGIN;

CREATE FUNCTION pg_temp.cek(p_nama text, p_ok boolean, p_rinci text DEFAULT '') RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  IF p_ok THEN RAISE NOTICE 'LULUS  %', p_nama;
  ELSE RAISE EXCEPTION 'GAGAL  % %', p_nama, p_rinci; END IF;
END $$;

-- Helper ekspektasi galat: pakai COALESCE agar kasus "harusnya ditolak tapi lolos" tidak diam-diam bernilai NULL.
CREATE FUNCTION pg_temp.harus_tolak(p_nama text, p_sql text, p_state text) RETURNS void LANGUAGE plpgsql AS $$
DECLARE v_state text := '';
BEGIN
  BEGIN
    EXECUTE p_sql;
  EXCEPTION WHEN OTHERS THEN
    v_state := SQLSTATE;
  END;
  PERFORM pg_temp.cek(p_nama, COALESCE(v_state, '') = p_state, format('(dapat: %s, harap: %s)', v_state, p_state));
END $$;

-- ─── Fixture mandiri: semester aktif, semester lampau, rombel baru, 3 siswa, 2 subdimensi ──────────────────────────
CREATE TEMP TABLE fx AS
SELECT (SELECT id FROM semester WHERE is_active ORDER BY tgl_mulai DESC LIMIT 1) AS id_sem,
       (SELECT tgl_mulai FROM semester WHERE is_active ORDER BY tgl_mulai DESC LIMIT 1) AS sem_mulai,
       (SELECT id FROM kelas WHERE is_active ORDER BY tingkat LIMIT 1) AS id_kelas,
       (SELECT tingkat FROM kelas WHERE is_active ORDER BY tingkat LIMIT 1) AS tingkat,
       gen_random_uuid() AS id_ta_lampau,
       gen_random_uuid() AS id_sem_lampau,
       gen_random_uuid() AS id_rombel,
       gen_random_uuid() AS id_kg1,
       gen_random_uuid() AS id_kg2,
       gen_random_uuid() AS id_kg_lampau,
       (SELECT id FROM schema_yayasan.subdimensi_profil ORDER BY urutan, nama, id LIMIT 1 OFFSET 0) AS id_sd1,
       (SELECT nama FROM schema_yayasan.subdimensi_profil ORDER BY urutan, nama, id LIMIT 1 OFFSET 0) AS nama_sd1,
       (SELECT id FROM schema_yayasan.subdimensi_profil ORDER BY urutan, nama, id LIMIT 1 OFFSET 1) AS id_sd2,
       (SELECT nama FROM schema_yayasan.subdimensi_profil ORDER BY urutan, nama, id LIMIT 1 OFFSET 1) AS nama_sd2;

SELECT pg_temp.cek('F0 fixture dasar dan 2 subdimensi ditemukan',
  (SELECT id_sem IS NOT NULL AND id_kelas IS NOT NULL AND id_sd1 IS NOT NULL AND id_sd2 IS NOT NULL FROM fx));

INSERT INTO rombel (id, id_kelas, id_semester, nama_rombel, is_active)
SELECT id_rombel, id_kelas, id_sem, 'UJI-KOK-21', true FROM fx;

-- Buka periode input KOKURIKULER untuk rombel uji agar deterministik kapan pun dijalankan.
INSERT INTO periode_input_nilai (id_semester, id_rombel, jenis, mulai, selesai)
SELECT id_sem, id_rombel, 'KOKURIKULER', now() - interval '1 day', now() + interval '1 day' FROM fx;

CREATE TEMP TABLE sw (no int, id_user uuid, id_siswa uuid, nis text, nama text);
INSERT INTO sw VALUES
  (1, gen_random_uuid(), gen_random_uuid(), 'UJI21-01', 'Budi Kokurikuler'),
  (2, gen_random_uuid(), gen_random_uuid(), 'UJI21-02', 'Siti Sama Skor'),
  (3, gen_random_uuid(), gen_random_uuid(), 'UJI21-03', 'Andi Tanpa Skor');

INSERT INTO schema_yayasan.users (id, username, nama_lengkap, auth_provider, is_active)
SELECT id_user, 'uji21_' || current_schema() || '_' || no, nama, 'LOCAL', true FROM sw;

INSERT INTO siswa (id, id_user, nis, nisn, nama_lengkap, jenis_kelamin, status_siswa, tahun_masuk)
SELECT id_siswa, id_user, nis, '992100000' || no, nama, 'L', 'AKTIF', '2026' FROM sw;

INSERT INTO penempatan_siswa (id_siswa, id_rombel, nomor_urut, status)
SELECT sw.id_siswa, fx.id_rombel, sw.no, 'AKTIF' FROM sw, fx;

-- Dua kegiatan di semester aktif untuk rombel uji.
INSERT INTO kegiatan_kokurikuler (id, id_semester, id_rombel, tingkat, jenis, urutan_sumatif, nama)
SELECT id_kg1, id_sem, id_rombel, tingkat, 'LINTAS_DISIPLIN', 1, 'Proyek Uji 1' FROM fx
UNION ALL
SELECT id_kg2, id_sem, id_rombel, tingkat, 'LINTAS_DISIPLIN', 2, 'Proyek Uji 2' FROM fx;

-- Siswa 1: sd1 skor 4 & 4 (rata 4.00), sd2 skor 2 & 3 (rata 2.50).
-- Siswa 2: sd1 skor 3, sd2 skor 3 (rata sama -> deskripsi 1 klausa).
INSERT INTO penilaian_kokurikuler (id_kegiatan, id_siswa, id_subdimensi, skor)
SELECT fx.id_kg1, sw.id_siswa, fx.id_sd1, 4 FROM fx, sw WHERE sw.no = 1
UNION ALL SELECT fx.id_kg2, sw.id_siswa, fx.id_sd1, 4 FROM fx, sw WHERE sw.no = 1
UNION ALL SELECT fx.id_kg1, sw.id_siswa, fx.id_sd2, 2 FROM fx, sw WHERE sw.no = 1
UNION ALL SELECT fx.id_kg2, sw.id_siswa, fx.id_sd2, 3 FROM fx, sw WHERE sw.no = 1
UNION ALL SELECT fx.id_kg1, sw.id_siswa, fx.id_sd1, 3 FROM fx, sw WHERE sw.no = 2
UNION ALL SELECT fx.id_kg1, sw.id_siswa, fx.id_sd2, 3 FROM fx, sw WHERE sw.no = 2;

-- ─── K1: fn_rata_kokurikuler ───────────────────────────────────────────────────────────────────────────────────────
SELECT pg_temp.cek('K1 fn_rata_kokurikuler menghitung rata-rata sd1=4.00 dan sd2=2.50 untuk siswa 1',
  (SELECT ROUND(rata, 2) FROM fn_rata_kokurikuler((SELECT id_siswa FROM sw WHERE no = 1), (SELECT id_sem FROM fx))
   WHERE id_subdimensi = (SELECT id_sd1 FROM fx)) = 4.00
  AND (SELECT ROUND(rata, 2) FROM fn_rata_kokurikuler((SELECT id_siswa FROM sw WHERE no = 1), (SELECT id_sem FROM fx))
       WHERE id_subdimensi = (SELECT id_sd2 FROM fx)) = 2.50);

-- ─── K2: sp_hitung_rapor_kokurikuler (skor berbeda -> 2 klausa) ────────────────────────────────────────────────────
SELECT set_config('app.actor_roles', 'WALI_KELAS', true);
CREATE TEMP TABLE rk1 AS
SELECT * FROM sp_hitung_rapor_kokurikuler(
  (SELECT id_siswa FROM sw WHERE no = 1), (SELECT id_sem FROM fx), (SELECT id_rombel FROM fx)
);

SELECT pg_temp.cek('K2 sp_hitung_rapor_kokurikuler mengisi ringkasan, subdimensi tertinggi/terendah, dan deskripsi 2 klausa',
  (SELECT id_subdimensi_tertinggi = (SELECT id_sd1 FROM fx)
          AND id_subdimensi_terendah = (SELECT id_sd2 FROM fx)
          AND (ringkasan ->> (SELECT nama_sd1 FROM fx))::numeric = 4.00
          AND (ringkasan ->> (SELECT nama_sd2 FROM fx))::numeric = 2.50
          AND deskripsi_otomatis LIKE '%' || (SELECT nama_sd1 FROM fx) || '%dan%' || (SELECT nama_sd2 FROM fx) || '.'
   FROM rk1),
  (SELECT deskripsi_otomatis FROM rk1));

-- ─── K3: sp_hitung_rapor_kokurikuler (skor sama -> 1 klausa) ───────────────────────────────────────────────────────
CREATE TEMP TABLE rk2 AS
SELECT * FROM sp_hitung_rapor_kokurikuler(
  (SELECT id_siswa FROM sw WHERE no = 2), (SELECT id_sem FROM fx), (SELECT id_rombel FROM fx)
);

SELECT pg_temp.cek('K3 skor rata-rata sama hanya menghasilkan 1 klausa tanpa pengulangan frasa terendah',
  (SELECT deskripsi_otomatis IS NOT NULL AND deskripsi_otomatis NOT LIKE '%mulai berkembang%' FROM rk2),
  (SELECT deskripsi_otomatis FROM rk2));

-- ─── K4: sp_hitung_rapor_kokurikuler (tanpa skor -> ringkasan kosong, deskripsi NULL) ──────────────────────────────
CREATE TEMP TABLE rk3 AS
SELECT * FROM sp_hitung_rapor_kokurikuler(
  (SELECT id_siswa FROM sw WHERE no = 3), (SELECT id_sem FROM fx), (SELECT id_rombel FROM fx)
);

SELECT pg_temp.cek('K4 siswa tanpa skor menghasilkan ringkasan {} dan deskripsi NULL',
  (SELECT ringkasan = '{}'::jsonb AND id_subdimensi_tertinggi IS NULL AND deskripsi_otomatis IS NULL FROM rk3));

-- ─── K5 & K6: Kunci rapor_kokurikuler menolak hitung ulang dan ubah penilaian_kokurikuler (BT423) ───────────────────
UPDATE rapor_kokurikuler SET is_locked = true
WHERE id_siswa = (SELECT id_siswa FROM sw WHERE no = 1) AND id_semester = (SELECT id_sem FROM fx);

SELECT pg_temp.harus_tolak(
  'K5 hitung ulang rapor_kokurikuler yang terkunci ditolak BT423',
  format('SELECT sp_hitung_rapor_kokurikuler(%L::uuid, %L::uuid, %L::uuid)',
         (SELECT id_siswa FROM sw WHERE no = 1), (SELECT id_sem FROM fx), (SELECT id_rombel FROM fx)),
  'BT423');

SELECT pg_temp.harus_tolak(
  'K6a UPDATE penilaian_kokurikuler saat rapor terkunci ditolak BT423',
  format('UPDATE penilaian_kokurikuler SET skor = 1 WHERE id_siswa = %L::uuid AND id_kegiatan = %L::uuid',
         (SELECT id_siswa FROM sw WHERE no = 1), (SELECT id_kg1 FROM fx)),
  'BT423');

SELECT pg_temp.harus_tolak(
  'K6b DELETE penilaian_kokurikuler saat rapor terkunci ditolak BT423',
  format('DELETE FROM penilaian_kokurikuler WHERE id_siswa = %L::uuid AND id_kegiatan = %L::uuid',
         (SELECT id_siswa FROM sw WHERE no = 1), (SELECT id_kg1 FROM fx)),
  'BT423');

-- ─── K7: Guard semester lampau pada penilaian_kokurikuler (mode id_kegiatan di 30_lock_guard.sql) ──────────────────
-- Sisipkan TA + semester lampau + kegiatan lampau dengan seed.lingkungan='uji', lalu matikan agar guard aktif.
SELECT set_config('seed.lingkungan', 'uji', true);
INSERT INTO tahun_ajaran (id, kode, nama, tgl_mulai, tgl_selesai, is_active)
SELECT id_ta_lampau, 'UJI-2020', '2020/2021', DATE '2020-07-01', DATE '2021-06-30', false FROM fx;
INSERT INTO semester (id, id_tahun_ajaran, semester_ke, nama, tgl_mulai, tgl_selesai, is_active)
SELECT id_sem_lampau, id_ta_lampau, 1, 'Ganjil', DATE '2020-07-01', DATE '2020-12-20', false FROM fx;
INSERT INTO kegiatan_kokurikuler (id, id_semester, tingkat, jenis, urutan_sumatif, nama)
SELECT id_kg_lampau, id_sem_lampau, tingkat, 'LINTAS_DISIPLIN', 1, 'Proyek Lampau' FROM fx;
SELECT set_config('seed.lingkungan', '', true);

SELECT pg_temp.harus_tolak(
  'K7 INSERT penilaian_kokurikuler pada kegiatan semester lampau ditolak BT423',
  format('INSERT INTO penilaian_kokurikuler (id_kegiatan, id_siswa, id_subdimensi, skor) VALUES (%L::uuid, %L::uuid, %L::uuid, 3)',
         (SELECT id_kg_lampau FROM fx), (SELECT id_siswa FROM sw WHERE no = 3), (SELECT id_sd1 FROM fx)),
  'BT423');

-- ─── K8: Hak akses runtime siakad_app (SISWA ditolak BT403, WALI_KELAS diterima) ────────────────────────────────────
GRANT SELECT ON fx, sw TO siakad_app;
SET LOCAL ROLE siakad_app;

SELECT set_config('app.actor_roles', 'SISWA', true);
SELECT pg_temp.harus_tolak(
  'K8a siakad_app role SISWA ditolak BT403 memanggil sp_hitung_rapor_kokurikuler',
  format('SELECT sp_hitung_rapor_kokurikuler(%L::uuid, %L::uuid, %L::uuid)',
         (SELECT id_siswa FROM sw WHERE no = 2), (SELECT id_sem FROM fx), (SELECT id_rombel FROM fx)),
  'BT403');

SELECT set_config('app.actor_roles', 'WALI_KELAS', true);
SELECT pg_temp.cek('K8b siakad_app role WALI_KELAS dapat membaca fn_rata_kokurikuler dan memanggil sp_hitung_rapor_kokurikuler',
  (SELECT count(*) = 2 FROM fn_rata_kokurikuler((SELECT id_siswa FROM sw WHERE no = 2), (SELECT id_sem FROM fx)))
  AND (SELECT id IS NOT NULL FROM sp_hitung_rapor_kokurikuler(
         (SELECT id_siswa FROM sw WHERE no = 2), (SELECT id_sem FROM fx), (SELECT id_rombel FROM fx))));

RESET ROLE;
ROLLBACK;
