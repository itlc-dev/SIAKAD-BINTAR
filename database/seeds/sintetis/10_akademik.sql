-- database/seeds/sintetis/10_akademik.sql (F1-08, Bayu). Dijalankan pada tiap schema_{sd|smp|mts|sma|smktr|smkbm}. IDEMPOTEN.
-- Struktur akademik sintetis: tahun ajaran + 2 semester, kurikulum berlaku, ruangan, kelas, rombel (per semester),
-- mata pelajaran, konfigurasi bobot nilai. Urutan: 10 → 20 → 30 → 40 → 50 → 60 → 70 (lihat database/seeds/README.md).
-- Prasyarat: db:deploy, seeds/referensi/yayasan/10_kurikulum.sql (rombel.id_kurikulum diisi trigger dari kurikulum_berlaku).
-- Pola nama dan sebaran meniru Excel sekolah TANPA satu pun data asli (docs/02_arsitektur/spesifikasi-msbd/10 §2). DILARANG data siswa asli.

-- ═══ BLOK UMUM (sama di tiap berkas sintetis) ═══════════════════════════════════════════════════════════════════
-- Pengaman: seed sintetis hanya untuk dev dan uji. PGOPTIONS="-c seed.lingkungan=dev" (atau SET seed.lingkungan = 'dev').
DO $$ BEGIN
  IF coalesce(current_setting('seed.lingkungan', true), '') NOT IN ('dev', 'uji') THEN
    RAISE EXCEPTION 'Seed sintetis hanya boleh dijalankan dengan seed.lingkungan = dev atau uji';
  END IF;
  -- Lebar nomor pada username dan kode (lpad memotong angka yang lebih panjang) menyisakan skala sampai 30 (8.400 siswa per jenjang, nomor siswa 4 digit).
  IF coalesce(nullif(current_setting('seed.skala', true), ''), '1')::int NOT BETWEEN 1 AND 30 THEN
    RAISE EXCEPTION 'seed.skala harus 1 sampai 30';
  END IF;
END $$;
-- UUID deterministik yang sah menurut RFC 4122 (bit versi 4 dan varian 8): lolos @IsUUID() dan ParseUUIDPipe di API.
CREATE FUNCTION pg_temp.uid(kunci text) RETURNS uuid LANGUAGE sql IMMUTABLE AS
$$ SELECT overlay(overlay(md5(kunci) placing '4' from 13) placing '8' from 17)::uuid $$;
-- Deterministik: urutan acak sama di setiap laptop. Id baris juga deterministik (md5 → uuid), jadi dijalankan ulang tidak menggandakan.
SELECT setseed(0.42);
CREATE TEMP TABLE _p AS
SELECT upper(replace(current_schema(), 'schema_', '')) AS jenjang,
       lower(replace(current_schema(), 'schema_', '')) AS kode,
       greatest(1, coalesce(nullif(current_setting('seed.skala', true), ''), '1')::int) AS skala;
ALTER TABLE _p ADD COLUMN n_siswa int;
UPDATE _p SET n_siswa = 280 * skala;   -- 6 unit × 280 = 1.680 siswa pada skala 1, 16.800 pada skala 10
CREATE FUNCTION pg_temp.sid(tag text, n bigint) RETURNS uuid LANGUAGE sql STABLE AS
$$ SELECT pg_temp.uid('siakad-sintetis:' || (SELECT jenjang FROM pg_temp._p) || ':' || tag || ':' || n) $$;
-- ═══════════════════════════════════════════════════════════════════════════════════════════════════════════════

-- ─── Tahun ajaran dan semester ───────────────────────────────────────────────────────────────────────────────
-- Tanggal hanya untuk uji beban: nilai dan absensi dibuat untuk KEDUA semester, termasuk yang belum berjalan.
INSERT INTO tahun_ajaran (id, kode, nama, tgl_mulai, tgl_selesai, is_active)
VALUES (pg_temp.sid('ta', 1), '2026/2027', 'Tahun Ajaran 2026/2027', DATE '2026-07-13', DATE '2027-06-19', true)
ON CONFLICT (kode) DO NOTHING;

INSERT INTO semester (id, id_tahun_ajaran, semester_ke, nama, tgl_mulai, tgl_selesai, is_active)
SELECT pg_temp.sid('semester', v.ke), t.id, v.ke, v.nama, v.mulai, v.selesai, v.aktif
FROM tahun_ajaran t,
     (VALUES (1, 'Semester Ganjil', DATE '2026-07-13', DATE '2026-12-19', true),
             (2, 'Semester Genap',  DATE '2027-01-04', DATE '2027-06-19', false)) AS v(ke, nama, mulai, selesai, aktif)
WHERE t.kode = '2026/2027'
ON CONFLICT (id_tahun_ajaran, semester_ke) DO NOTHING;

-- ─── Tingkat, fase, dan kurikulum berlaku ────────────────────────────────────────────────────────────────────
-- SEMENTARA: pemetaan kurikulum per tingkat mengikuti erd.md §8.2 (SD/SMP KM_2025; MTs KM_P5; SMA dan SMK kelas 10
-- KM_P5, kelas 11-12 K13). Nabil mengonfirmasi dengan sekolah.
CREATE TEMP TABLE _tingkat AS
SELECT t AS tingkat,
       CASE WHEN t <= 2 THEN 'A' WHEN t <= 4 THEN 'B' WHEN t <= 6 THEN 'C' WHEN t <= 9 THEN 'D' WHEN t = 10 THEN 'E' ELSE 'F' END AS fase,
       CASE p.jenjang
         WHEN 'SD' THEN 'KM_2025' WHEN 'SMP' THEN 'KM_2025' WHEN 'MTS' THEN 'KM_P5'
         ELSE CASE WHEN t = 10 THEN 'KM_P5' ELSE 'K13' END
       END AS kode_kurikulum
FROM _p p, generate_series(
  CASE p.jenjang WHEN 'SD' THEN 1 WHEN 'SMP' THEN 7 WHEN 'MTS' THEN 7 ELSE 10 END,
  CASE p.jenjang WHEN 'SD' THEN 6 WHEN 'SMP' THEN 9 WHEN 'MTS' THEN 9 ELSE 12 END) AS t;

INSERT INTO kurikulum_berlaku (id, id_tahun_ajaran, tingkat, program_keahlian, id_kurikulum)
SELECT pg_temp.sid('kurikulum_berlaku', t.tingkat), ta.id, t.tingkat::text, NULL, k.id
FROM _tingkat t
JOIN tahun_ajaran ta ON ta.kode = '2026/2027'
JOIN schema_yayasan.kurikulum k ON k.kode = t.kode_kurikulum
ON CONFLICT (id) DO NOTHING;

-- ─── Kelas dan rombel ────────────────────────────────────────────────────────────────────────────────────────
-- Satu kelas per tingkat (SMKTR dan SMKBM: per tingkat × peminatan). Rombel: ceil(n_siswa / (jumlah kelas × 24)) per kelas.
-- SEMENTARA: kode peminatan SMKTR (TKR, TSM) diambil dari nama kelas Dapodik; peminatan SMKBM (AKL, PM) hanya contoh sampai sekolah
-- menyerahkan daftarnya.
CREATE TEMP TABLE _kelas AS
SELECT row_number() OVER (ORDER BY t.tingkat, pr.program) AS no, t.tingkat, t.fase, pr.program,
       CASE WHEN pr.program IS NULL THEN 'Kelas ' || t.tingkat ELSE 'Kelas ' || t.tingkat || ' ' || pr.program END AS nama_kelas
FROM _tingkat t
CROSS JOIN LATERAL (
  SELECT v.program FROM _p, (VALUES ('SMKTR', 'TKR'), ('SMKTR', 'TSM'), ('SMKBM', 'AKL'), ('SMKBM', 'PM')) AS v(unit, program)
   WHERE _p.jenjang = v.unit
  UNION ALL SELECT NULL::text FROM _p WHERE jenjang NOT LIKE 'SMK%') pr;

CREATE TEMP TABLE _rombel AS
SELECT row_number() OVER (ORDER BY k.no, r.n) AS no, k.no AS no_kelas, r.n, k.tingkat, k.program,
       k.nama_kelas, CASE WHEN r.n <= 26 THEN chr(64 + r.n) ELSE r.n::text END AS huruf
FROM _kelas k
CROSS JOIN _p p
CROSS JOIN LATERAL generate_series(1, ceil(p.n_siswa::numeric / ((SELECT count(*) FROM _kelas) * 24))::int) AS r(n);

INSERT INTO ruangan (id, kode_ruangan, nama_ruangan, jenis_ruangan, kapasitas, lantai, kondisi)
SELECT pg_temp.sid('ruangan', r.no), 'R-' || lpad(r.no::text, 3, '0'), 'Ruang Kelas ' || r.nama_kelas || '-' || r.huruf,
       'KELAS', 36, ((r.no - 1) / 6 + 1)::text, 'BAIK'
FROM _rombel r
UNION ALL
SELECT pg_temp.sid('ruangan', 900 + v.no), v.kode, v.nama, v.jenis, v.kapasitas, '1', 'BAIK'
FROM (VALUES (1, 'LAB-KOM', 'Laboratorium Komputer', 'LAB', 36),
             (2, 'PERPUS',  'Perpustakaan',           'PERPUSTAKAAN', 60),
             (3, 'AULA',    'Aula Serbaguna',         'AULA', 300)) AS v(no, kode, nama, jenis, kapasitas)
-- Tanpa target: id deterministik dan kode_ruangan unik sama-sama menjaga idempotensi.
ON CONFLICT DO NOTHING;

INSERT INTO kelas (id, id_ruangan, nama_kelas, tingkat, fase, program_keahlian, kapasitas)
SELECT pg_temp.sid('kelas', k.no), NULL, k.nama_kelas, k.tingkat::text, k.fase, k.program, 36
FROM _kelas k
ON CONFLICT (id) DO NOTHING;

-- id_kurikulum sengaja tidak diisi: trigger trg_rombel_kurikulum_default mengambilnya dari kurikulum_berlaku (D10).
-- id_wali_kelas diisi 20_guru_staf.sql. Rombel dibuat per semester (nomor urut sama di kedua semester).
INSERT INTO rombel (id, id_kelas, id_semester, id_ruangan, nama_rombel)
SELECT pg_temp.sid('rombel', s.ke * 1000 + r.no), pg_temp.sid('kelas', r.no_kelas), pg_temp.sid('semester', s.ke),
       pg_temp.sid('ruangan', r.no), r.tingkat || '-' || coalesce(r.program || '-', '') || r.huruf
FROM _rombel r, (VALUES (1), (2)) AS s(ke)
ON CONFLICT (id) DO NOTHING;

-- ─── Mata pelajaran ──────────────────────────────────────────────────────────────────────────────────────────
-- 14 mapel bersama (12 umum, 1 muatan lokal, 1 pilihan); unit SMK menambah 1 mapel kejuruan per peminatan.
-- SEMENTARA: daftar mapel generik untuk uji beban, bukan struktur kurikulum resmi tiap jenjang.
INSERT INTO mata_pelajaran (id, kode_mapel, nama_mapel, nama_rapor, kelompok_mapel, program_keahlian, urutan_rapor, is_muatan_lokal)
SELECT pg_temp.sid('mapel', v.no), v.kode, v.nama, v.nama, v.kelompok, v.program, v.no, v.kode = 'MUL'
FROM _p p, (VALUES
  (1,  'PAI', 'Pendidikan Agama dan Budi Pekerti', 'UMUM',     NULL),
  (2,  'PKN', 'Pendidikan Pancasila',              'UMUM',     NULL),
  (3,  'BIN', 'Bahasa Indonesia',                  'UMUM',     NULL),
  (4,  'MAT', 'Matematika',                        'UMUM',     NULL),
  (5,  'IPA', 'Ilmu Pengetahuan Alam',             'UMUM',     NULL),
  (6,  'IPS', 'Ilmu Pengetahuan Sosial',           'UMUM',     NULL),
  (7,  'BIG', 'Bahasa Inggris',                    'UMUM',     NULL),
  (8,  'PJK', 'Pendidikan Jasmani dan Kesehatan',  'UMUM',     NULL),
  (9,  'SBD', 'Seni Budaya',                       'UMUM',     NULL),
  (10, 'INF', 'Informatika',                       'UMUM',     NULL),
  (11, 'PRK', 'Prakarya',                          'UMUM',     NULL),
  (12, 'SEJ', 'Sejarah',                           'UMUM',     NULL),
  (13, 'MUL', 'Bahasa Daerah',                     'MULOK',    NULL),
  (14, 'PIL', 'Mata Pelajaran Pilihan',            'PILIHAN',  NULL),
  (15, 'KJR-TKR', 'Dasar Kompetensi Keahlian TKR', 'KEJURUAN', 'TKR'),
  (16, 'KJR-TSM', 'Dasar Kompetensi Keahlian TSM', 'KEJURUAN', 'TSM'),
  (17, 'KJR-AKL', 'Dasar Kompetensi Keahlian AKL', 'KEJURUAN', 'AKL'),
  (18, 'KJR-PM',  'Dasar Kompetensi Keahlian PM',  'KEJURUAN', 'PM')
) AS v(no, kode, nama, kelompok, program)
-- Mapel kejuruan hanya untuk unit yang punya peminatan itu (kode_mapel unik per schema, jadi tidak bentrok antar unit).
WHERE v.program IS NULL OR (p.jenjang = 'SMKTR' AND v.program IN ('TKR', 'TSM')) OR (p.jenjang = 'SMKBM' AND v.program IN ('AKL', 'PM'))
ON CONFLICT (kode_mapel) DO NOTHING;

-- ─── Konfigurasi bobot nilai default (semua cakupan NULL) ────────────────────────────────────────────────────
-- SEMENTARA: bobot 60/40 dan KKM 75 belum diterima dari sekolah (KEP-11 menunggu data). bobot_tambahan K13 = D14.
INSERT INTO konfigurasi_bobot_nilai (id, bobot_sumatif_lm, bobot_sumatif_akhir, kkm, bobot_tambahan, metode_nilai_akhir, sumber_deskripsi, pembulatan)
VALUES (pg_temp.sid('bobot', 1), 60, 40, 75, '{"HARIAN": 2, "PTS": 1, "PAS": 1}', 'RATA_LM_SAS', 'SUMATIF_TP', 0)
ON CONFLICT (id) DO NOTHING;
