-- database/seeds/sintetis/80_riwayat_rapor.sql (Bayu). Dijalankan pada tiap schema_{sd|smp|mts|sma|smktr|smkbm}, SETELAH seed sintetis
-- utama (10_akademik s.d. 75_ujian) dan db:deploy. IDEMPOTEN & DETERMINISTIK.
--
-- Tujuan: menambahkan riwayat rapor untuk 2 tahun ajaran sebelumnya (2024/2025 & 2025/2026 — hingga 4 semester lampau, sesuai
-- tingkat siswa sekarang) guna menguji tampilan history rapor lintas semester pada berbagai role (SISWA, ORANG_TUA, WALI_KELAS,
-- KEPALA_SEKOLAH, WAKIL_KEPALA_SEKOLAH, ADMIN_JENJANG).
--
-- Sifat data:
--   1. Dijalankan SETELAH seed utama agar tidak mengubah asumsi 1 tahun ajaran pada 30_siswa.sql dan 70_keuangan.sql.
--   2. Siswa tingkat awal jenjang (kelas 1 SD, 7 SMP/MTs, 10 SMA/SMK) baru masuk TA 2026/2027 sehingga tidak punya rapor lampau.
--      Siswa tingkat lanjutan punya riwayat 1 TA (2 semester) atau 2 TA (4 semester) pada tingkat sebelumnya (mis. kelas 9 SMP
--      sekarang -> 2024/2025 kelas 7, 2025/2026 kelas 8; kelas 12 SMA/SMK -> 2024/2025 kelas 10 MERDEKA, 2025/2026 kelas 11 K13).
--   3. Penempatan semester lampau berstatus 'SELESAI', sehingga aman terhadap trg_rapor_kenaikan_otomatis (KEP-21), tidak
--      mengubah rombel.jumlah_siswa aktif, dan tidak tersentuh seed penilaian/absensi semester aktif bila dijalankan ulang.
--   4. Rapor semester lampau berstatus DISETUJUI dan terkunci (is_locked = true, keputusan = 'NAIK' pada semester genap).
--      Semua nilai akhir dan detail subtype (rapor_detail_merdeka / rapor_detail_k13) konsisten dengan rumus 20_rapor.sql dan
--      constraint trigger ctrg_rapor_subtipe (06_kurikulum.sql).
--   5. Penyimpanan PDF: data rapor selalu disimpan di database untuk seluruh siswa tingkat lanjutan. Parameter sesi
--      `seed.pdf_sampel` (bawaan 15, rentang 0..500) mengatur berapa siswa sampel pertama per jenjang yang disiapkan baris
--      `schema_yayasan.storage_objects` berstatus PENDING (di-backdate 1 jam) agar otomatis dirender menjadi PDF ber-QR asli oleh
--      job `kirimUlangPending` di backend + pdf-worker. Set `seed.pdf_sampel = '0'` untuk menyimpan data DB saja tanpa antrean PDF.
--
-- DILARANG memakai data siswa asli. Semua nilai, catatan, dan kehadiran sintetis diturunkan deterministik dari md5 kunci baris.

-- ═══ BLOK UMUM ═════════════════════════════════════════════════════════════════════════════════════════════════════════
DO $$ BEGIN
  IF coalesce(current_setting('seed.lingkungan', true), '') NOT IN ('dev', 'uji') THEN
    RAISE EXCEPTION 'Seed sintetis hanya boleh dijalankan dengan seed.lingkungan = dev atau uji';
  END IF;
  IF coalesce(nullif(current_setting('seed.pdf_sampel', true), ''), '15')::int NOT BETWEEN 0 AND 500 THEN
    RAISE EXCEPTION 'seed.pdf_sampel harus 0 sampai 500';
  END IF;
END $$;

-- UUID deterministik yang sah menurut RFC 4122 (bit versi 4 dan varian 8): lolos @IsUUID() dan ParseUUIDPipe di API.
CREATE FUNCTION pg_temp.uid(kunci text) RETURNS uuid LANGUAGE sql IMMUTABLE AS
$$ SELECT overlay(overlay(md5(kunci) placing '4' from 13) placing '8' from 17)::uuid $$;

CREATE FUNCTION pg_temp.acak(kunci text) RETURNS float8 LANGUAGE sql IMMUTABLE AS
$$ SELECT ('x' || substr(md5('siakad-riwayat-rapor:' || kunci), 1, 8))::bit(32)::bigint / 4294967296.0 $$;

CREATE FUNCTION pg_temp.nilai_riwayat(kunci text, dasar float8, geser float8) RETURNS numeric LANGUAGE sql IMMUTABLE AS
$$ SELECT ROUND(LEAST(98.0, GREATEST(65.0,
     78.0 + dasar + geser + 7.5 * (pg_temp.acak(kunci || ':1') + pg_temp.acak(kunci || ':2')
                                 + pg_temp.acak(kunci || ':3') + pg_temp.acak(kunci || ':4') - 2.0) * 1.73
   ))::numeric, 2) $$;

CREATE TEMP TABLE _p AS
SELECT upper(replace(current_schema(), 'schema_', '')) AS jenjang,
       lower(replace(current_schema(), 'schema_', '')) AS kode,
       CASE upper(replace(current_schema(), 'schema_', ''))
         WHEN 'SD' THEN 1 WHEN 'SMP' THEN 7 WHEN 'MTS' THEN 7 ELSE 10
       END AS t_awal,
       coalesce(nullif(current_setting('seed.pdf_sampel', true), ''), '15')::int AS n_pdf_sampel;
-- ═══════════════════════════════════════════════════════════════════════════════════════════════════════════════════════

-- Tahun ajaran referensi (2026/2027 dari 10_akademik.sql, atau TA aktif bila berbeda).
CREATE TEMP TABLE _ta_ref AS
SELECT id, kode, tgl_mulai
FROM tahun_ajaran
ORDER BY (kode = '2026/2027') DESC, is_active DESC, tgl_mulai DESC
LIMIT 1;

-- ─── 1. Tahun ajaran dan semester lampau (2024/2025 & 2025/2026, semua is_active = false) ─────────────────────────────
INSERT INTO tahun_ajaran (id, kode, nama, tgl_mulai, tgl_selesai, is_active)
SELECT pg_temp.uid('riwayat-rapor:ta:' || p.jenjang || ':' || v.kode), v.kode, v.nama, v.mulai, v.selesai, false
FROM _p p
JOIN _ta_ref tr ON true
CROSS JOIN (VALUES
  ('2024/2025', 'Tahun Ajaran 2024/2025', DATE '2024-07-15', DATE '2025-06-21'),
  ('2025/2026', 'Tahun Ajaran 2025/2026', DATE '2025-07-14', DATE '2026-06-20')
) AS v(kode, nama, mulai, selesai)
ON CONFLICT (kode) DO NOTHING;

CREATE TEMP TABLE _ta_hist AS
SELECT ta.id, ta.kode, v.mundur
FROM tahun_ajaran ta
JOIN (VALUES ('2024/2025', 2), ('2025/2026', 1)) AS v(kode, mundur) ON v.kode = ta.kode
WHERE EXISTS (SELECT 1 FROM _ta_ref);

INSERT INTO semester (id, id_tahun_ajaran, semester_ke, nama, tgl_mulai, tgl_selesai, is_active)
SELECT pg_temp.uid('riwayat-rapor:semester:' || p.jenjang || ':' || th.kode || ':' || v.ke),
       th.id, v.ke, v.nama, v.mulai, v.selesai, false
FROM _p p
JOIN _ta_hist th ON true
JOIN (VALUES
  ('2024/2025', 1, 'Semester Ganjil', DATE '2024-07-15', DATE '2024-12-21'),
  ('2024/2025', 2, 'Semester Genap',  DATE '2025-01-06', DATE '2025-06-21'),
  ('2025/2026', 1, 'Semester Ganjil', DATE '2025-07-14', DATE '2025-12-20'),
  ('2025/2026', 2, 'Semester Genap',  DATE '2026-01-05', DATE '2026-06-20')
) AS v(kode_ta, ke, nama, mulai, selesai) ON v.kode_ta = th.kode
ON CONFLICT (id_tahun_ajaran, semester_ke) DO NOTHING;

CREATE TEMP TABLE _sem_hist AS
SELECT s.id, s.id_tahun_ajaran, th.kode AS kode_ta, th.mundur, s.semester_ke, s.tgl_mulai, s.tgl_selesai,
       CASE WHEN th.kode = '2024/2025' AND s.semester_ke = 1 THEN -3.0
            WHEN th.kode = '2024/2025' AND s.semester_ke = 2 THEN -2.0
            WHEN th.kode = '2025/2026' AND s.semester_ke = 1 THEN -1.0
            ELSE 0.0 END::float8 AS geser_nilai
FROM semester s
JOIN _ta_hist th ON th.id = s.id_tahun_ajaran;

-- ─── 2. Kurikulum berlaku dan interval predikat untuk TA/semester lampau ──────────────────────────────────────────────
INSERT INTO kurikulum_berlaku (id, id_tahun_ajaran, tingkat, program_keahlian, id_kurikulum)
SELECT pg_temp.uid('riwayat-rapor:kb:' || p.jenjang || ':' || th.kode || ':' || kb.tingkat || ':' || coalesce(kb.program_keahlian, '')),
       th.id, kb.tingkat, kb.program_keahlian, kb.id_kurikulum
FROM _p p
CROSS JOIN _ta_hist th
JOIN kurikulum_berlaku kb ON kb.id_tahun_ajaran = (SELECT id FROM _ta_ref)
WHERE NOT EXISTS (
  SELECT 1 FROM kurikulum_berlaku x
  WHERE x.id_tahun_ajaran = th.id AND x.tingkat = kb.tingkat
    AND coalesce(x.program_keahlian, '') = coalesce(kb.program_keahlian, '')
)
ON CONFLICT (id) DO NOTHING;

INSERT INTO interval_predikat (id_semester, id_mata_pelajaran, tingkat, predikat, nilai_min, nilai_maks, keterangan)
SELECT sh.id, NULL, NULL, v.predikat, v.nilai_min, v.nilai_maks, v.keterangan
FROM _sem_hist sh
CROSS JOIN (VALUES
  ('A', 90.00, 100.00, 'Sangat baik'),
  ('B', 80.00,  89.99, 'Baik'),
  ('C', 70.00,  79.99, 'Cukup'),
  ('D',  0.00,  69.99, 'Perlu bimbingan')
) AS v(predikat, nilai_min, nilai_maks, keterangan)
WHERE NOT EXISTS (
  SELECT 1 FROM interval_predikat ip
  WHERE ip.id_semester = sh.id AND ip.id_mata_pelajaran IS NULL AND ip.tingkat IS NULL
);

-- ─── 3. Rombel dan pengampu mapel historis ───────────────────────────────────────────────────────────────────────────
-- Menyalin struktur rombel (kelas, nama, wali kelas, ruangan) dari TA referensi ke tiap semester lampau.
-- Wali kelas sama dengan rombel tingkat tersebut pada TA referensi agar akun guru001.. bisa langsung menguji riwayat.
CREATE TEMP TABLE _rombel_tpl AS
SELECT DISTINCT ON (r.id_kelas, r.nama_rombel)
  r.id AS id_rombel_asal, r.id_kelas, r.nama_rombel, r.id_wali_kelas, r.id_ruangan,
  k.tingkat::int AS tingkat, k.program_keahlian
FROM rombel r
JOIN semester sm ON sm.id = r.id_semester
JOIN _ta_ref tr ON tr.id = sm.id_tahun_ajaran
JOIN kelas k ON k.id = r.id_kelas
ORDER BY r.id_kelas, r.nama_rombel, sm.semester_ke ASC, r.created_at ASC;

-- id_kurikulum sengaja tidak diisi: trigger trg_rombel_kurikulum_default mengisinya dari kurikulum_berlaku.
INSERT INTO rombel (id, id_kelas, id_semester, id_wali_kelas, id_ruangan, nama_rombel, is_active)
SELECT pg_temp.uid('riwayat-rapor:rombel:' || p.jenjang || ':' || sh.kode_ta || ':' || sh.semester_ke || ':' || rt.nama_rombel),
       rt.id_kelas, sh.id, rt.id_wali_kelas, rt.id_ruangan, rt.nama_rombel, true
FROM _p p
CROSS JOIN _sem_hist sh
CROSS JOIN _rombel_tpl rt
WHERE NOT EXISTS (
  SELECT 1 FROM rombel ex
  WHERE ex.id_semester = sh.id AND ex.id_kelas = rt.id_kelas AND ex.nama_rombel = rt.nama_rombel
)
ON CONFLICT (id) DO NOTHING;

CREATE TEMP TABLE _rombel_hist AS
SELECT r.id, r.id_kelas, r.id_semester, r.id_wali_kelas, r.nama_rombel,
       k.tingkat::int AS tingkat, k.program_keahlian,
       kur.jenis_penilaian AS jenis_kurikulum,
       rt.id_rombel_asal
FROM rombel r
JOIN _sem_hist sh ON sh.id = r.id_semester
JOIN kelas k ON k.id = r.id_kelas
JOIN schema_yayasan.kurikulum kur ON kur.id = r.id_kurikulum
JOIN _rombel_tpl rt ON rt.id_kelas = r.id_kelas AND rt.nama_rombel = r.nama_rombel;

INSERT INTO pengampu_mapel (id, id_guru, id_mata_pelajaran, id_rombel, id_semester, is_active)
SELECT pg_temp.uid('riwayat-rapor:pengampu:' || rh.id || ':' || pm.id_mata_pelajaran),
       pm.id_guru, pm.id_mata_pelajaran, rh.id, rh.id_semester, true
FROM _rombel_hist rh
JOIN pengampu_mapel pm ON pm.id_rombel = rh.id_rombel_asal AND pm.is_active
ON CONFLICT DO NOTHING;

-- ─── 4. Penempatan siswa historis (status = 'SELESAI') ───────────────────────────────────────────────────────────────
-- Memetakan siswa aktif di TA referensi ke tingkat sebelumnya (tingkat_ref - mundur >= t_awal) dengan huruf/program sama.
CREATE TEMP TABLE _siswa_ref AS
SELECT DISTINCT ON (ps.id_siswa)
  ps.id_siswa, s.nis, s.nama_lengkap, s.nama_panggilan, s.agama,
  k.tingkat::int AS tingkat_ref, k.program_keahlian, r.nama_rombel
FROM penempatan_siswa ps
JOIN rombel r ON r.id = ps.id_rombel
JOIN semester sm ON sm.id = r.id_semester
JOIN _ta_ref tr ON tr.id = sm.id_tahun_ajaran
JOIN kelas k ON k.id = r.id_kelas
JOIN siswa s ON s.id = ps.id_siswa AND s.deleted_at IS NULL
ORDER BY ps.id_siswa, (ps.status = 'AKTIF') DESC, sm.semester_ke ASC, ps.created_at DESC;

WITH kandidat AS (
  SELECT sr.id_siswa, sr.nis, rh.id AS id_rombel,
         coalesce((SELECT max(ex.nomor_urut) FROM penempatan_siswa ex WHERE ex.id_rombel = rh.id), 0) AS maks_urut
  FROM _siswa_ref sr
  CROSS JOIN _p p
  CROSS JOIN _sem_hist sh
  JOIN _rombel_hist rh
    ON rh.id_semester = sh.id
   AND rh.tingkat = sr.tingkat_ref - sh.mundur
   AND rh.program_keahlian IS NOT DISTINCT FROM sr.program_keahlian
   AND rh.nama_rombel = regexp_replace(sr.nama_rombel, '^\d+', (sr.tingkat_ref - sh.mundur)::text)
  WHERE sr.tingkat_ref - sh.mundur >= p.t_awal
    AND NOT EXISTS (
      SELECT 1 FROM penempatan_siswa ex WHERE ex.id_siswa = sr.id_siswa AND ex.id_rombel = rh.id
    )
)
INSERT INTO penempatan_siswa (id, id_siswa, id_rombel, nomor_urut, status)
SELECT pg_temp.uid('riwayat-rapor:penempatan:' || k.id_siswa || ':' || k.id_rombel),
       k.id_siswa, k.id_rombel,
       k.maks_urut + row_number() OVER (PARTITION BY k.id_rombel ORDER BY k.nis, k.id_siswa)::int,
       'SELESAI'
FROM kandidat k
ON CONFLICT (id_siswa, id_rombel) DO NOTHING;

CREATE TEMP TABLE _penempatan_hist AS
SELECT ps.id_siswa, ps.id_rombel, rh.id_semester, rh.id_wali_kelas, rh.tingkat, rh.jenis_kurikulum,
       sh.semester_ke, sh.tgl_selesai, sh.geser_nilai,
       s.nis, s.nama_lengkap, s.nama_panggilan, s.agama,
       -- Kemampuan dasar per siswa (selaras 50_penilaian.sql) agar konsisten lintas semester dan antar mapel.
       5.0 * 1.73 * (pg_temp.acak(ps.id_siswa::text || ':a') + pg_temp.acak(ps.id_siswa::text || ':b')
                   + pg_temp.acak(ps.id_siswa::text || ':c') + pg_temp.acak(ps.id_siswa::text || ':d') - 2.0) AS dasar
FROM penempatan_siswa ps
JOIN _rombel_hist rh ON rh.id = ps.id_rombel
JOIN _sem_hist sh ON sh.id = rh.id_semester
JOIN siswa s ON s.id = ps.id_siswa AND s.deleted_at IS NULL;
CREATE INDEX ON _penempatan_hist (id_rombel, id_semester);

-- ─── 5. Rapor intrakurikuler + detail subtype (MERDEKA / K13) dalam satu transaksi ───────────────────────────────────
CREATE TEMP TABLE _tp_urut AS
SELECT id, id_mata_pelajaran, tingkat::int AS tingkat, deskripsi_tp,
       row_number() OVER (PARTITION BY id_mata_pelajaran, tingkat ORDER BY urutan, id)::int AS ord,
       count(*) OVER (PARTITION BY id_mata_pelajaran, tingkat)::int AS jml
FROM tujuan_pembelajaran
WHERE id_rombel IS NULL AND id_guru_pembuat IS NULL AND tingkat ~ '^\d+$';
CREATE INDEX ON _tp_urut (id_mata_pelajaran, tingkat, ord);

CREATE TEMP TABLE _tpl_intra AS
SELECT * FROM template_deskripsi
WHERE jenis = 'INTRA'
ORDER BY (id_mata_pelajaran IS NOT NULL) ASC
LIMIT 1;

CREATE TEMP TABLE _pengampu_unik AS
SELECT DISTINCT ON (pm.id_rombel, pm.id_mata_pelajaran, pm.id_semester)
  pm.id AS id_pengampu, pm.id_rombel, pm.id_mata_pelajaran, pm.id_semester,
  mp.nama_mapel, mp.untuk_agama
FROM pengampu_mapel pm
JOIN _rombel_hist rh ON rh.id = pm.id_rombel AND rh.id_semester = pm.id_semester
JOIN mata_pelajaran mp ON mp.id = pm.id_mata_pelajaran
WHERE pm.is_active
ORDER BY pm.id_rombel, pm.id_mata_pelajaran, pm.id_semester, pm.id;
CREATE INDEX ON _pengampu_unik (id_rombel, id_semester);

CREATE TEMP TABLE _ri_calon AS
WITH mentah AS (
  SELECT pg_temp.uid('riwayat-rapor:intra:' || ph.id_siswa || ':' || pu.id_mata_pelajaran || ':' || ph.id_semester || ':SAS') AS id_rapor,
         ph.id_siswa, pu.id_mata_pelajaran, ph.id_semester, ph.id_rombel, pu.id_pengampu,
         ph.jenis_kurikulum, ph.tingkat, ph.tgl_selesai, ph.nama_lengkap, ph.nama_panggilan,
         pu.nama_mapel,
         pg_temp.nilai_riwayat('lm:'  || ph.id_siswa || ':' || pu.id_mata_pelajaran || ':' || ph.id_semester, ph.dasar, ph.geser_nilai) AS rata_lm,
         pg_temp.nilai_riwayat('sas:' || ph.id_siswa || ':' || pu.id_mata_pelajaran || ':' || ph.id_semester, ph.dasar, ph.geser_nilai) AS nilai_sas,
         pg_temp.nilai_riwayat('p:'   || ph.id_siswa || ':' || pu.id_mata_pelajaran || ':' || ph.id_semester, ph.dasar, ph.geser_nilai) AS nilai_p,
         pg_temp.nilai_riwayat('k:'   || ph.id_siswa || ':' || pu.id_mata_pelajaran || ':' || ph.id_semester, ph.dasar, ph.geser_nilai) AS nilai_k,
         pg_temp.acak('tph:' || ph.id_siswa || ':' || pu.id_mata_pelajaran || ':' || ph.id_semester) AS r_tph,
         pg_temp.acak('tpl:' || ph.id_siswa || ':' || pu.id_mata_pelajaran || ':' || ph.id_semester) AS r_tpl
  FROM _penempatan_hist ph
  JOIN _pengampu_unik pu ON pu.id_rombel = ph.id_rombel AND pu.id_semester = ph.id_semester
  WHERE pu.untuk_agama IS NULL OR pu.untuk_agama IS NOT DISTINCT FROM ph.agama
), hitung AS (
  SELECT m.*,
         CASE WHEN m.jenis_kurikulum = 'MERDEKA'
              THEN ROUND((m.rata_lm * 4.0 + m.nilai_sas) / 5.0, 2)
              ELSE ROUND((m.nilai_p + m.nilai_k) / 2.0, 2)
         END AS nilai_akhir,
         coalesce((SELECT max(t.jml) FROM _tp_urut t WHERE t.id_mata_pelajaran = m.id_mata_pelajaran AND t.tingkat = m.tingkat), 0) AS n_tp
  FROM mentah m
), pilih_tp AS (
  SELECT h.*,
         CASE WHEN h.n_tp > 0 THEN 1 + floor(h.r_tph * h.n_tp)::int END AS ord_tinggi,
         CASE WHEN h.n_tp > 1 THEN 1 + ((floor(h.r_tph * h.n_tp)::int + 1 + floor(h.r_tpl * (h.n_tp - 1))::int) % h.n_tp)
              WHEN h.n_tp = 1 THEN 1 END AS ord_rendah
  FROM hitung h
)
SELECT pt.id_rapor, pt.id_siswa, pt.id_mata_pelajaran, pt.id_semester, pt.id_rombel, pt.id_pengampu,
       pt.jenis_kurikulum, pt.tingkat, pt.tgl_selesai, pt.nilai_akhir,
       fn_predikat(pt.nilai_akhir, pt.id_semester, pt.tingkat::varchar, pt.id_mata_pelajaran) AS predikat,
       pt.rata_lm, pt.nilai_sas,
       pt.nilai_p, fn_predikat(pt.nilai_p, pt.id_semester, pt.tingkat::varchar, pt.id_mata_pelajaran) AS pred_p,
       pt.nilai_k, fn_predikat(pt.nilai_k, pt.id_semester, pt.tingkat::varchar, pt.id_mata_pelajaran) AS pred_k,
       tp_hi.id AS id_tp_tertinggi, tp_lo.id AS id_tp_terendah,
       CASE
         WHEN pt.jenis_kurikulum = 'MERDEKA' AND tp_hi.id IS NOT NULL AND tp_lo.id IS NOT NULL AND tp_hi.id <> tp_lo.id THEN
           fn_kalimat(
             CASE WHEN coalesce(tpl.pakai_sapaan, false)
                  THEN coalesce(tpl.sapaan, 'Ananda') || ' ' || coalesce(nullif(btrim(pt.nama_panggilan), ''), split_part(pt.nama_lengkap, ' ', 1)) || ' '
                  ELSE '' END,
             coalesce(tpl.frasa_tertinggi, 'menunjukkan penguasaan dalam'), tp_hi.deskripsi_tp
           ) || E'\n' ||
           fn_kalimat(
             CASE WHEN coalesce(tpl.pakai_sapaan, false)
                  THEN coalesce(tpl.sapaan, 'Ananda') || ' ' || coalesce(nullif(btrim(pt.nama_panggilan), ''), split_part(pt.nama_lengkap, ' ', 1)) || ' '
                  ELSE '' END,
             coalesce(tpl.frasa_terendah, 'sudah berkembang dalam'), tp_lo.deskripsi_tp
           )
         WHEN pt.jenis_kurikulum = 'MERDEKA' AND tp_hi.id IS NOT NULL THEN
           fn_kalimat(
             CASE WHEN coalesce(tpl.pakai_sapaan, false)
                  THEN coalesce(tpl.sapaan, 'Ananda') || ' ' || coalesce(nullif(btrim(pt.nama_panggilan), ''), split_part(pt.nama_lengkap, ' ', 1)) || ' '
                  ELSE '' END,
             coalesce(tpl.frasa_tertinggi, 'menunjukkan penguasaan dalam'), tp_hi.deskripsi_tp
           )
         ELSE
           format('Menunjukkan penguasaan materi %s yang %s.',
                  lower(pt.nama_mapel),
                  lower(coalesce((SELECT ip.keterangan FROM interval_predikat ip
                                  WHERE ip.id_semester = pt.id_semester AND ip.id_mata_pelajaran IS NULL
                                    AND ip.tingkat IS NULL AND ip.rentang @> pt.nilai_akhir LIMIT 1), 'baik')))
       END AS deskripsi_otomatis
FROM pilih_tp pt
LEFT JOIN _tpl_intra tpl ON true
LEFT JOIN _tp_urut tp_hi ON tp_hi.id_mata_pelajaran = pt.id_mata_pelajaran AND tp_hi.tingkat = pt.tingkat AND tp_hi.ord = pt.ord_tinggi
LEFT JOIN _tp_urut tp_lo ON tp_lo.id_mata_pelajaran = pt.id_mata_pelajaran AND tp_lo.tingkat = pt.tingkat AND tp_lo.ord = pt.ord_rendah;

-- Satu blok DO = satu transaksi agar constraint trigger DEFERRABLE INITIALLY DEFERRED ctrg_rapor_subtipe terpenuhi saat COMMIT.
DO $$
DECLARE
  v_id_kepsek uuid;
  v_n_intra bigint := 0;
BEGIN
  SELECT u.id INTO v_id_kepsek
  FROM schema_yayasan.users u, _p p
  WHERE u.username = p.kode || '.kepsek' AND u.deleted_at IS NULL
  LIMIT 1;

  INSERT INTO rapor_intrakurikuler (
    id, id_siswa, id_mata_pelajaran, id_semester, id_rombel, id_pengampu,
    jenis_kurikulum, jenis_rapor, sumber, nilai_akhir_angka, predikat,
    deskripsi_capaian_otomatis, is_locked, locked_at, locked_by
  )
  SELECT c.id_rapor, c.id_siswa, c.id_mata_pelajaran, c.id_semester, c.id_rombel, c.id_pengampu,
         c.jenis_kurikulum, 'SAS', 'HITUNG', c.nilai_akhir, c.predikat,
         c.deskripsi_otomatis, true,
         (c.tgl_selesai::timestamp + interval '10 hours') AT TIME ZONE 'Asia/Jakarta',
         v_id_kepsek
  FROM _ri_calon c
  ON CONFLICT (id_siswa, id_mata_pelajaran, id_semester, jenis_rapor) DO NOTHING;
  GET DIAGNOSTICS v_n_intra = ROW_COUNT;

  INSERT INTO rapor_detail_merdeka (
    id_rapor, jenis_kurikulum, rata_lm, nilai_sas, jumlah_lm,
    id_tp_tertinggi, id_tp_terendah, metode_nilai_akhir
  )
  SELECT c.id_rapor, 'MERDEKA', c.rata_lm, c.nilai_sas, 4,
         c.id_tp_tertinggi, c.id_tp_terendah, 'RATA_LM_SAS'
  FROM _ri_calon c
  JOIN rapor_intrakurikuler r ON r.id = c.id_rapor
  WHERE c.jenis_kurikulum = 'MERDEKA'
  ON CONFLICT (id_rapor) DO NOTHING;

  INSERT INTO rapor_detail_k13 (
    id_rapor, jenis_kurikulum, kkm,
    nilai_pengetahuan, predikat_pengetahuan, deskripsi_pengetahuan,
    nilai_keterampilan, predikat_keterampilan, deskripsi_keterampilan
  )
  SELECT c.id_rapor, 'K13', 75.00,
         c.nilai_p, c.pred_p,
         format('Memiliki penguasaan pengetahuan yang %s.',
                lower(coalesce((SELECT ip.keterangan FROM interval_predikat ip
                                WHERE ip.id_semester = c.id_semester AND ip.id_mata_pelajaran IS NULL
                                  AND ip.tingkat IS NULL AND ip.rentang @> c.nilai_p LIMIT 1), 'baik'))),
         c.nilai_k, c.pred_k,
         format('Memiliki penguasaan keterampilan yang %s.',
                lower(coalesce((SELECT ip.keterangan FROM interval_predikat ip
                                WHERE ip.id_semester = c.id_semester AND ip.id_mata_pelajaran IS NULL
                                  AND ip.tingkat IS NULL AND ip.rentang @> c.nilai_k LIMIT 1), 'baik')))
  FROM _ri_calon c
  JOIN rapor_intrakurikuler r ON r.id = c.id_rapor
  WHERE c.jenis_kurikulum = 'K13'
  ON CONFLICT (id_rapor) DO NOTHING;

  RAISE NOTICE '80_riwayat_rapor (%): % baris rapor_intrakurikuler baru ditambahkan', current_schema(), v_n_intra;
END $$;

-- ─── 6. Ekstrakurikuler historis (SEBELUM rapor_catatan terkunci agar tidak ditolak trg_guard_ekstra) ────────────────
INSERT INTO rapor_ekstra (id, id_siswa, id_semester, id_ekstrakurikuler, nama_ekstrakurikuler, predikat, deskripsi)
SELECT pg_temp.uid('riwayat-rapor:ekstra:' || ph.id_siswa || ':' || ph.id_semester),
       ph.id_siswa, ph.id_semester, NULL, 'Pramuka',
       CASE WHEN pg_temp.acak('eks:' || ph.id_siswa || ':' || ph.id_semester) < 0.45 THEN 'A' ELSE 'B' END,
       CASE WHEN pg_temp.acak('eks:' || ph.id_siswa || ':' || ph.id_semester) < 0.45
            THEN 'Aktif mengikuti latihan kepramukaan dan menunjukkan kedisiplinan sangat baik.'
            ELSE 'Mengikuti kegiatan kepramukaan dengan baik dan mampu bekerja sama dalam regu.' END
FROM _penempatan_hist ph
WHERE NOT EXISTS (
  SELECT 1 FROM rapor_ekstra e WHERE e.id_siswa = ph.id_siswa AND e.id_semester = ph.id_semester
)
AND NOT EXISTS (
  SELECT 1 FROM rapor_catatan c WHERE c.id_siswa = ph.id_siswa AND c.id_semester = ph.id_semester AND c.is_locked
)
ON CONFLICT (id) DO NOTHING;

-- ─── 7. Catatan rapor historis (DISETUJUI + is_locked = true; aman terhadap trg_rapor_kenaikan_otomatis) ─────────────
INSERT INTO rapor_catatan (
  id, id_siswa, id_semester, id_rombel, id_wali_kelas,
  catatan_wali_kelas, sakit, izin, alpha, keputusan, status_rapor, is_locked
)
SELECT pg_temp.uid('riwayat-rapor:catatan:' || ph.id_siswa || ':' || ph.id_semester),
       ph.id_siswa, ph.id_semester, ph.id_rombel, ph.id_wali_kelas,
       (ARRAY[
         'Prestasi belajar sudah baik. Pertahankan kedisiplinan dan semangat belajar pada semester berikutnya.',
         'Menunjukkan perkembangan yang positif selama semester ini. Terus tingkatkan ketekunan dan keaktifan di kelas.',
         'Ananda mengikuti pembelajaran dengan baik dan bertanggung jawab. Tingkatkan latihan mandiri pada materi yang menantang.',
         'Capaian akademik cukup stabil. Diharapkan lebih aktif berdiskusi dan menjaga kehadiran di semester mendatang.'
       ])[1 + floor(pg_temp.acak('cat:' || ph.id_siswa || ':' || ph.id_semester) * 4)::int],
       floor(pg_temp.acak('skt:' || ph.id_siswa || ':' || ph.id_semester) * 3)::int,
       floor(pg_temp.acak('izn:' || ph.id_siswa || ':' || ph.id_semester) * 3)::int,
       CASE WHEN pg_temp.acak('alp:' || ph.id_siswa || ':' || ph.id_semester) < 0.25 THEN 1 ELSE 0 END,
       -- Kelas akhir LULUS, kelas lain NAIK, dan semester Ganjil tanpa keputusan (fn_cek_keputusan, ACC-2).
       CASE WHEN ph.semester_ke = 2 THEN
         CASE WHEN (SELECT kl.tingkat::int FROM rombel ro JOIN kelas kl ON kl.id = ro.id_kelas WHERE ro.id = ph.id_rombel) >= fn_tingkat_akhir()
              THEN 'LULUS' ELSE 'NAIK' END
       ELSE NULL END,
       'DISETUJUI', true
FROM _penempatan_hist ph
ON CONFLICT (id_siswa, id_semester) DO NOTHING;

-- ─── 8. Opsional: antrean PDF sampel (storage_objects PENDING untuk kirimUlangPending backend + pdf-worker) ──────────
-- Memprioritaskan siswa yang orang tuanya punya akun demo (ortu001..005) dan siswa yang akunnya sudah aktif, lalu urutan NIS.
-- Bila seed.pdf_sampel = 0, langkah ini tidak menyisipkan baris apa pun (murni data rapor DB).
WITH sampel_siswa AS (
  SELECT ph.id_siswa
  FROM (SELECT DISTINCT id_siswa, nis FROM _penempatan_hist) ph
  JOIN siswa s ON s.id = ph.id_siswa
  LEFT JOIN schema_yayasan.users u ON u.id = s.id_user
  CROSS JOIN _p p
  ORDER BY
    EXISTS (
      SELECT 1 FROM siswa_ortu so JOIN orang_tua ot ON ot.id = so.id_orang_tua
      WHERE so.id_siswa = ph.id_siswa AND ot.id_user IS NOT NULL
    ) DESC,
    (u.activated_at IS NOT NULL) DESC,
    ph.nis ASC
  LIMIT (SELECT n_pdf_sampel FROM _p)
)
INSERT INTO schema_yayasan.storage_objects (
  id, jenjang_unit, r2_bucket, r2_object_key, original_filename, mime_type,
  status_berkas, is_immutable_signed_pdf, modul_asal, id_record_asal, created_at, updated_at
)
SELECT pg_temp.uid('riwayat-rapor:pdf:' || rc.id),
       p.jenjang,
       'disk',
       p.kode || '/rapor/' || extract(year FROM sh.tgl_selesai)::int || '/' || pg_temp.uid('riwayat-rapor:pdf:' || rc.id),
       'rapor-' || rc.id_siswa || '.pdf',
       'application/pdf',
       'PENDING',
       true,
       'RAPOR',
       rc.id,
       now() - interval '1 hour',
       now() - interval '1 hour'
FROM sampel_siswa ss
JOIN rapor_catatan rc ON rc.id_siswa = ss.id_siswa AND rc.status_rapor = 'DISETUJUI'
JOIN _sem_hist sh ON sh.id = rc.id_semester
CROSS JOIN _p p
WHERE NOT EXISTS (
  SELECT 1 FROM schema_yayasan.storage_objects so
  WHERE so.modul_asal = 'RAPOR' AND so.id_record_asal = rc.id
)
ON CONFLICT DO NOTHING;

ANALYZE rombel;
ANALYZE pengampu_mapel;
ANALYZE penempatan_siswa;
ANALYZE rapor_intrakurikuler;
ANALYZE rapor_detail_merdeka;
ANALYZE rapor_detail_k13;
ANALYZE rapor_catatan;
