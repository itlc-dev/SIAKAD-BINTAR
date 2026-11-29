-- database/seeds/sintetis/20_guru_staf.sql (F1-08, Bayu). Dijalankan pada tiap schema jenjang, SETELAH 10_akademik.sql
-- dan 05_superadmin.sql. IDEMPOTEN. Membuat akun (schema_yayasan.users + role + akses jenjang), guru, staf, wali kelas,
-- dan pengampu mapel. Kata sandi semua akun sintetis: Siakad#Dev2026. Nama fiktif, bukan data asli.
-- Akun demo per jenjang (huruf kecil jenjang = sd, smp, mts, sma, smktr, smkbm):
--   <j>.admin (ADMIN_JENJANG)  <j>.kepsek (KEPALA_SEKOLAH)  <j>.wakasek (WAKIL_KEPALA_SEKOLAH)  <j>.bk (GURU_BK)
--   <j>.tu1 <j>.tu2 (STAF_TU)  <j>.kasir1 <j>.kasir2 (KASIR)  <j>.bendahara (BENDAHARA)  <j>.guru001 ... (GURU, WALI_KELAS)

-- ═══ BLOK UMUM (sama di tiap berkas sintetis) ═══════════════════════════════════════════════════════════════════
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
SELECT setseed(0.42);
CREATE TEMP TABLE _p AS
SELECT upper(replace(current_schema(), 'schema_', '')) AS jenjang,
       lower(replace(current_schema(), 'schema_', '')) AS kode,
       greatest(1, coalesce(nullif(current_setting('seed.skala', true), ''), '1')::int) AS skala;
ALTER TABLE _p ADD COLUMN n_siswa int;
UPDATE _p SET n_siswa = 280 * skala;
CREATE FUNCTION pg_temp.sid(tag text, n bigint) RETURNS uuid LANGUAGE sql STABLE AS
$$ SELECT pg_temp.uid('siakad-sintetis:' || (SELECT jenjang FROM pg_temp._p) || ':' || tag || ':' || n) $$;
-- ═══════════════════════════════════════════════════════════════════════════════════════════════════════════════

-- Nama fiktif: gabungan nama depan dan nama belakang yang lazim di Medan (pola dari Excel, tidak ada orang tertentu).
CREATE TEMP TABLE _nama AS
SELECT ARRAY['Adit','Bima','Citra','Dewi','Eka','Fajar','Gita','Hana','Irfan','Joko','Kiki','Lestari','Mira','Nanda','Oki',
             'Putri','Raka','Sari','Tono','Wulan','Ahmad','Budi','Dian','Edo','Farah','Galih','Hendra','Indah','Jihan','Kevin'] AS depan,
       ARRAY['Pratama','Saputra','Lubis','Nasution','Siregar','Harahap','Sitompul','Ginting','Tarigan','Hasibuan','Wijaya',
             'Rahman','Simanjuntak','Pane','Daulay','Batubara'] AS belakang,
       -- BUG-042: nama depan menurut jenis kelamin; nama belakang guru TIDAK dipakai siswa, supaya tidak ada guru dan siswa kembar nama.
       ARRAY['Adit','Bima','Fajar','Irfan','Joko','Oki','Raka','Tono','Ahmad','Budi','Edo','Galih','Hendra','Kevin'] AS depan_l,
       ARRAY['Citra','Dewi','Gita','Hana','Lestari','Mira','Putri','Sari','Wulan','Farah','Indah','Jihan','Rina','Dina'] AS depan_p,
       ARRAY['Pratama','Saputra','Lubis','Nasution','Siregar','Harahap','Sitompul','Ginting','Tarigan','Hasibuan','Wijaya'] AS belakang_siswa,
       ARRAY['Rahman','Simanjuntak','Pane','Daulay','Batubara'] AS belakang_guru;

-- ─── Akun jabatan (satu set per jenjang) ─────────────────────────────────────────────────────────────────────
CREATE TEMP TABLE _jabatan (no int, akun text, nama text, role text, tabel_staf boolean, bagian text);
INSERT INTO _jabatan VALUES
  (1, 'admin',      'Admin Jenjang',        'ADMIN_JENJANG',        false, NULL),
  (2, 'kepsek',     'Kepala Sekolah',       'KEPALA_SEKOLAH',       false, NULL),
  (3, 'wakasek',    'Wakil Kepala Sekolah', 'WAKIL_KEPALA_SEKOLAH', false, NULL),
  (4, 'bk',         'Guru BK',              'GURU_BK',              false, NULL),
  (5, 'tu1',        'Staf TU 1',            'STAF_TU',              true,  'Tata Usaha'),
  (6, 'tu2',        'Staf TU 2',            'STAF_TU',              true,  'Tata Usaha'),
  (7, 'kasir1',     'Kasir 1',              'KASIR',                true,  'Keuangan'),
  (8, 'kasir2',     'Kasir 2',              'KASIR',                true,  'Keuangan'),
  (9, 'bendahara',  'Bendahara',            'BENDAHARA',            true,  'Keuangan');

-- Jumlah guru: satu guru per 20 siswa, minimal sebanyak mata pelajaran (tiap mapel punya pengampu).
CREATE TEMP TABLE _guru AS
SELECT g AS no, p.kode || '.guru' || lpad(g::text, 3, '0') AS username
FROM _p p,
     generate_series(1, greatest(ceil(p.n_siswa / 20.0)::int, (SELECT count(*)::int FROM mata_pelajaran))) AS g;

-- ─── Users (schema_yayasan) ──────────────────────────────────────────────────────────────────────────────────
INSERT INTO schema_yayasan.users (id, username, nama_lengkap, password_hash, auth_provider, is_active)
SELECT pg_temp.sid('user_jabatan', j.no), p.kode || '.' || j.akun, j.nama || ' ' || p.jenjang || ' (sintetis)',
       '$2b$10$u/0uNRdFJyCngqd15bUFu.PQUxMSx29T2tb5G9p3TD2EddTw0tp8S', 'LOCAL', true
FROM _p p, _jabatan j
ON CONFLICT (id) DO NOTHING;

INSERT INTO schema_yayasan.users (id, username, nama_lengkap, password_hash, auth_provider, is_active)
SELECT pg_temp.sid('user_guru', g.no), g.username,
       -- Jenis kelamin mengikuti nomor (genap L, ganjil P) dan nama tersusun deterministik: unik sampai 140 guru per jenjang.
       CASE WHEN g.no % 2 = 0 THEN n.depan_l[1 + ((g.no / 2) % cardinality(n.depan_l))] ELSE n.depan_p[1 + ((g.no / 2) % cardinality(n.depan_p))] END
         || ' ' || n.belakang_guru[1 + ((g.no / 28) % cardinality(n.belakang_guru))],
       '$2b$10$u/0uNRdFJyCngqd15bUFu.PQUxMSx29T2tb5G9p3TD2EddTw0tp8S', 'LOCAL', true
FROM _guru g, _nama n
ON CONFLICT (id) DO NOTHING;

-- Role dan akses jenjang. Role jenjang memakai id_unit_jenjang jenjang ini (bukan NULL).
INSERT INTO schema_yayasan.user_roles (id_user, id_role, id_unit_jenjang)
SELECT pg_temp.sid('user_jabatan', j.no), r.id, u.id
FROM _p p
JOIN schema_yayasan.unit_jenjang u ON u.kode_jenjang = p.jenjang
CROSS JOIN _jabatan j
JOIN schema_yayasan.roles r ON r.nama_role = j.role
ON CONFLICT (id_user, id_role, id_unit_jenjang) DO NOTHING;

INSERT INTO schema_yayasan.user_roles (id_user, id_role, id_unit_jenjang)
SELECT pg_temp.sid('user_guru', g.no), r.id, u.id
FROM _p p
JOIN schema_yayasan.unit_jenjang u ON u.kode_jenjang = p.jenjang
CROSS JOIN _guru g
JOIN schema_yayasan.roles r ON r.nama_role = 'GURU'
ON CONFLICT (id_user, id_role, id_unit_jenjang) DO NOTHING;

INSERT INTO schema_yayasan.user_jenjang_access (id_user, id_unit_jenjang, is_primary)
SELECT x.id_user, u.id, true
FROM _p p
JOIN schema_yayasan.unit_jenjang u ON u.kode_jenjang = p.jenjang
CROSS JOIN LATERAL (SELECT pg_temp.sid('user_jabatan', j.no) AS id_user FROM _jabatan j
                    UNION ALL SELECT pg_temp.sid('user_guru', g.no) FROM _guru g) x
ON CONFLICT (id_user, id_unit_jenjang) DO NOTHING;

-- ─── Guru dan staf (schema jenjang) ──────────────────────────────────────────────────────────────────────────
INSERT INTO guru (id, id_user, nip, nuptk, nama_lengkap, tempat_lahir, tanggal_lahir, jenis_kelamin, agama,
                  pendidikan_terakhir, jabatan, status_kepegawaian, no_hp, is_active)
SELECT pg_temp.sid('guru', g.no), pg_temp.sid('user_guru', g.no),
       -- NIP dan NUPTK sintetis: awalan 9999 supaya tidak mungkin sama dengan nomor sungguhan.
       '9999' || lpad(((CASE p.jenjang WHEN 'SD' THEN 1 WHEN 'SMP' THEN 2 WHEN 'MTS' THEN 3 WHEN 'SMA' THEN 4 WHEN 'SMKBM' THEN 6 WHEN 'DEMO' THEN 7 ELSE 5 END) * 100000 + g.no)::text, 14, '0'),
       '9999' || lpad((g.no)::text, 12, '0'),
       u.nama_lengkap, (ARRAY['MEDAN','BINJAI','DELI SERDANG','LANGKAT','BELAWAN'])[1 + floor(random() * 5)::int],
       DATE '1972-01-01' + floor(random() * 8000)::int,
       CASE WHEN g.no % 2 = 0 THEN 'L' ELSE 'P' END, -- sama dengan nama depan di atas (BUG-042)
       (ARRAY['ISLAM','ISLAM','ISLAM','ISLAM','KRISTEN','KATOLIK'])[1 + floor(random() * 6)::int],
       (ARRAY['S1','S1','S1','S2'])[1 + floor(random() * 4)::int], 'Guru Mata Pelajaran',
       (ARRAY['GTY','GTY','GTT'])[1 + floor(random() * 3)::int],
       '0812' || lpad(floor(random() * 100000000)::int::text, 8, '0'), true
FROM _p p
JOIN _guru g ON true
JOIN schema_yayasan.users u ON u.id = pg_temp.sid('user_guru', g.no)
ON CONFLICT (id) DO NOTHING;

INSERT INTO staf (id, id_user, nip, nama_lengkap, jabatan, bagian, status_kepegawaian, no_hp, is_active)
SELECT pg_temp.sid('staf', j.no), pg_temp.sid('user_jabatan', j.no), NULL, u.nama_lengkap, j.nama, j.bagian, 'GTY',
       '0813' || lpad(floor(random() * 100000000)::int::text, 8, '0'), true
FROM _p p, _jabatan j
JOIN schema_yayasan.users u ON u.id = pg_temp.sid('user_jabatan', j.no)
WHERE j.tabel_staf
ON CONFLICT (id) DO NOTHING;

-- ─── Wali kelas dan pengampu mapel ───────────────────────────────────────────────────────────────────────────
-- Wali kelas: guru ke-n untuk rombel ke-n (n_rombel <= n_guru, rombel sama di kedua semester).
-- Pengampu: guru berspesialisasi satu mapel (mapel ke-m ↔ guru dengan nomor ≡ m mod jumlah mapel).
-- Mapel kejuruan SMK hanya diajar di rombel dengan program keahlian yang sama.
CREATE TEMP TABLE _mapel AS
SELECT row_number() OVER (ORDER BY urutan_rapor) AS m, id, program_keahlian FROM mata_pelajaran;

CREATE TEMP TABLE _rombel AS
SELECT row_number() OVER (ORDER BY k.tingkat::int, k.program_keahlian NULLS FIRST, r.nama_rombel) AS no,
       r.id, r.id_semester, r.id_kelas, k.program_keahlian
FROM rombel r JOIN kelas k ON k.id = r.id_kelas;

WITH per_semester AS (
  SELECT r.*, row_number() OVER (PARTITION BY r.id_semester ORDER BY r.no) AS ord FROM _rombel r
)
UPDATE rombel ro SET id_wali_kelas = pg_temp.sid('guru', ((ps.ord - 1) % (SELECT count(*) FROM _guru)) + 1)
FROM per_semester ps WHERE ps.id = ro.id AND ro.id_wali_kelas IS NULL;

INSERT INTO schema_yayasan.user_roles (id_user, id_role, id_unit_jenjang)
SELECT DISTINCT pg_temp.sid('user_guru', ((ps.ord - 1) % (SELECT count(*) FROM _guru)) + 1), r.id, u.id
FROM (SELECT x.*, row_number() OVER (PARTITION BY x.id_semester ORDER BY x.no) AS ord FROM _rombel x) ps
JOIN schema_yayasan.roles r ON r.nama_role = 'WALI_KELAS'
JOIN _p p ON true
JOIN schema_yayasan.unit_jenjang u ON u.kode_jenjang = p.jenjang
ON CONFLICT (id_user, id_role, id_unit_jenjang) DO NOTHING;

INSERT INTO pengampu_mapel (id, id_guru, id_mata_pelajaran, id_rombel, id_semester)
SELECT pg_temp.sid('pengampu', r.no::bigint * 100 + m.m), g.id_guru, m.id, r.id, r.id_semester
FROM _rombel r
JOIN _mapel m ON m.program_keahlian IS NULL OR m.program_keahlian = r.program_keahlian
CROSS JOIN LATERAL (
  SELECT pg_temp.sid('guru', cand.no) AS id_guru
  FROM (SELECT no, row_number() OVER (ORDER BY no) AS urut FROM _guru WHERE (no - 1) % (SELECT count(*) FROM _mapel) + 1 = m.m) cand
  ORDER BY cand.urut
  OFFSET (r.no - 1) % GREATEST(1, (SELECT count(*) FROM _guru WHERE (no - 1) % (SELECT count(*) FROM _mapel) + 1 = m.m)) LIMIT 1
) g
ON CONFLICT (id) DO NOTHING;
