-- database/seeds/sintetis/30_siswa.sql (F1-08, Bayu). Dijalankan pada tiap schema jenjang, SETELAH 10 dan 20. IDEMPOTEN.
-- Siswa (+ akun SISWA), orang tua (ayah dan ibu per siswa), penempatan di rombel semester berjalan, jumlah_siswa rombel.
-- Akun demo: <j>.s0001 ... (SISWA), <j>.ortu001 ... <j>.ortu005 (ORANG_TUA, ibu dari siswa 1-5). Kata sandi: Siakad#Dev2026.
-- NISN dan NIS sintetis memakai awalan 99 supaya tidak mungkin sama dengan nomor sungguhan. Nama, alamat, dan nomor
-- telepon fiktif. Desa/kelurahan diambil dari data wilayah publik Kota Medan (12.71). DILARANG data siswa asli.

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

CREATE TEMP TABLE _nama AS
SELECT ARRAY['Adit','Bima','Citra','Dewi','Eka','Fajar','Gita','Hana','Irfan','Joko','Kiki','Lestari','Mira','Nanda','Oki',
             'Putri','Raka','Sari','Tono','Wulan','Ahmad','Budi','Dian','Edo','Farah','Galih','Hendra','Indah','Jihan','Kevin'] AS depan,
       ARRAY['Pratama','Saputra','Lubis','Nasution','Siregar','Harahap','Sitompul','Ginting','Tarigan','Hasibuan','Wijaya',
             'Rahman','Simanjuntak','Pane','Daulay','Batubara'] AS belakang,
       ARRAY['Adit','Bima','Fajar','Irfan','Joko','Oki','Raka','Tono','Ahmad','Budi','Edo','Galih','Hendra','Kevin'] AS depan_l,
       ARRAY['Citra','Dewi','Gita','Hana','Lestari','Mira','Putri','Sari','Wulan','Farah','Indah','Jihan','Rina','Dina'] AS depan_p,
       ARRAY['Pratama','Saputra','Lubis','Nasution','Siregar','Harahap','Sitompul','Ginting','Tarigan','Hasibuan','Wijaya'] AS belakang_siswa,
       ARRAY['Rahman','Simanjuntak','Pane','Daulay','Batubara'] AS belakang_guru,
       ARRAY['Jl. Merdeka','Jl. Sudirman','Jl. Gatot Subroto','Jl. Pancing','Jl. Williem Iskandar','Jl. Brigjen Katamso',
             'Jl. Setia Budi','Jl. Sei Batang Hari','Jl. Karya','Jl. Mawar'] AS jalan,
       ARRAY(SELECT kode FROM schema_yayasan.wilayah WHERE kode LIKE '12.71.%' AND tingkat = 4 ORDER BY kode) AS desa;

-- Rombel semester 1 menurut urutan (tingkat, program, nama); siswa ke-g masuk rombel ke-((g-1) mod jumlah rombel)+1.
-- Rombel semester 2 dipasangkan lewat nama rombel dan kelas yang sama.
CREATE TEMP TABLE _rb AS
SELECT row_number() OVER (ORDER BY k.tingkat::int, k.program_keahlian NULLS FIRST, r.nama_rombel) AS ord,
       r.id AS id_sem1, r2.id AS id_sem2, k.tingkat::int AS tingkat
FROM rombel r
JOIN kelas k ON k.id = r.id_kelas
JOIN semester s1 ON s1.id = r.id_semester AND s1.semester_ke = 1
JOIN rombel r2 ON r2.id_kelas = r.id_kelas AND r2.nama_rombel = r.nama_rombel
JOIN semester s2 ON s2.id = r2.id_semester AND s2.semester_ke = 2;

CREATE TEMP TABLE _s AS
SELECT g AS no, rb.id_sem1, rb.id_sem2, rb.tingkat,
       n.depan[1 + floor(random() * cardinality(n.depan))::int] AS nd,
       n.belakang[1 + floor(random() * cardinality(n.belakang))::int] AS nb,
       (random() < 0.5) AS laki,
       random() AS r_agama, random() AS r_lahir, random() AS r_desa, random() AS r_jalan, random() AS r_no
FROM _p p
CROSS JOIN generate_series(1, p.n_siswa) AS g
CROSS JOIN _nama n
JOIN _rb rb ON rb.ord = ((g - 1) % (SELECT count(*) FROM _rb)) + 1;

-- BUG-042: nama depan mengikuti jenis kelamin dan nama belakang diambil dari kumpulan yang tidak dipakai guru.
UPDATE _s SET nd = CASE WHEN _s.laki THEN n.depan_l[1 + floor(random() * cardinality(n.depan_l))::int]
                        ELSE n.depan_p[1 + floor(random() * cardinality(n.depan_p))::int] END,
              nb = n.belakang_siswa[1 + floor(random() * cardinality(n.belakang_siswa))::int]
FROM _nama n;

-- ─── Akun siswa ──────────────────────────────────────────────────────────────────────────────────────────────
INSERT INTO schema_yayasan.users (id, username, nama_lengkap, password_hash, auth_provider, is_active)
SELECT pg_temp.sid('user_siswa', s.no), p.kode || '.s' || lpad(s.no::text, 4, '0'), s.nd || ' ' || s.nb,
       '$2b$10$u/0uNRdFJyCngqd15bUFu.PQUxMSx29T2tb5G9p3TD2EddTw0tp8S', 'LOCAL', true
FROM _p p CROSS JOIN _s s
ON CONFLICT (id) DO NOTHING;

INSERT INTO schema_yayasan.user_roles (id_user, id_role, id_unit_jenjang)
SELECT pg_temp.sid('user_siswa', s.no), r.id, u.id
FROM _p p CROSS JOIN _s s
JOIN schema_yayasan.roles r ON r.nama_role = 'SISWA'
JOIN schema_yayasan.unit_jenjang u ON u.kode_jenjang = p.jenjang
ON CONFLICT (id_user, id_role, id_unit_jenjang) DO NOTHING;

INSERT INTO schema_yayasan.user_jenjang_access (id_user, id_unit_jenjang, is_primary)
SELECT pg_temp.sid('user_siswa', s.no), u.id, true
FROM _p p CROSS JOIN _s s
JOIN schema_yayasan.unit_jenjang u ON u.kode_jenjang = p.jenjang
ON CONFLICT (id_user, id_unit_jenjang) DO NOTHING;

-- ─── Siswa ───────────────────────────────────────────────────────────────────────────────────────────────────
-- NISN: '99' + kode jenjang (1-5) + 7 digit. NIS: tahun masuk + kode jenjang + 5 digit.
-- Usia mengikuti tingkat (kelas 1 SD ≈ 7 tahun, kelas 12 ≈ 18 tahun).
INSERT INTO siswa (id, id_user, nisn, nis, nama_lengkap, nama_panggilan, tempat_lahir, tanggal_lahir, jenis_kelamin, agama,
                   alamat, kode_wilayah, no_hp, status_siswa, tahun_masuk)
SELECT pg_temp.sid('siswa', s.no), pg_temp.sid('user_siswa', s.no),
       '99' || jk.n || lpad(s.no::text, 7, '0'),
       (2026 - (s.tingkat - jk.t_awal))::text || jk.n || lpad(s.no::text, 5, '0'),
       s.nd || ' ' || s.nb, s.nd,
       (ARRAY['MEDAN','BINJAI','DELI SERDANG','LANGKAT','BELAWAN'])[1 + floor(s.r_lahir * 5)::int],
       make_date(2026 - (s.tingkat + 6), 1, 1) + floor(s.r_lahir * 364)::int,
       CASE WHEN s.laki THEN 'L' ELSE 'P' END,
       (ARRAY['ISLAM','ISLAM','ISLAM','ISLAM','ISLAM','KRISTEN','KRISTEN','KATOLIK','BUDDHA'])[1 + floor(s.r_agama * 9)::int],
       n.jalan[1 + floor(s.r_jalan * cardinality(n.jalan))::int] || ' No. ' || (1 + floor(s.r_no * 150)::int),
       n.desa[1 + floor(s.r_desa * cardinality(n.desa))::int],
       '0821' || lpad(floor(s.r_no * 99999999)::int::text, 8, '0'),
       'AKTIF', (2026 - (s.tingkat - jk.t_awal))::text
FROM _s s
CROSS JOIN _nama n
CROSS JOIN (SELECT CASE p.jenjang WHEN 'SD' THEN '1' WHEN 'SMP' THEN '2' WHEN 'MTS' THEN '3' WHEN 'SMA' THEN '4' WHEN 'SMKBM' THEN '6' WHEN 'DEMO' THEN '7' ELSE '5' END AS n,
                   CASE p.jenjang WHEN 'SD' THEN 1 WHEN 'SMP' THEN 7 WHEN 'MTS' THEN 7 ELSE 10 END AS t_awal FROM _p p) jk
ON CONFLICT (id) DO NOTHING;

-- Penempatan HANYA di rombel semester berjalan (ganjil). Rombel genap disiapkan (10_akademik) tetapi kosong: siswa masuk ke
-- sana otomatis saat rapor ganjilnya DISETUJUI (24_kenaikan.sql, KEP-21). Sebelumnya siswa ditempatkan AKTIF di kedua
-- semester sekaligus sehingga "rombel siswa sekarang" ganda dan nilai/absensi semester yang belum berjalan ikut terisi (BUG-023).
-- nomor_urut = urutan nama di rombel, supaya rapor, absensi, dan kenaikan punya urutan tetap.
INSERT INTO penempatan_siswa (id, id_siswa, id_rombel, nomor_urut, status)
SELECT pg_temp.sid('penempatan', s.no * 10 + 1), pg_temp.sid('siswa', s.no), s.id_sem1,
       row_number() OVER (PARTITION BY s.id_sem1 ORDER BY s.no)::int, 'AKTIF'
FROM _s s
ON CONFLICT (id) DO NOTHING;

UPDATE rombel r SET jumlah_siswa = c.jml
FROM (SELECT id_rombel, count(*)::int AS jml FROM penempatan_siswa WHERE status = 'AKTIF' GROUP BY id_rombel) c
WHERE c.id_rombel = r.id AND r.jumlah_siswa <> c.jml;

-- ─── Orang tua: ayah dan ibu per siswa; 5 ibu pertama punya akun demo ───────────────────────────────────────────
INSERT INTO schema_yayasan.users (id, username, nama_lengkap, password_hash, auth_provider, is_active)
SELECT pg_temp.sid('user_ortu', s.no), p.kode || '.ortu' || lpad(s.no::text, 3, '0'), 'Ibu ' || s.nd || ' ' || s.nb,
       '$2b$10$u/0uNRdFJyCngqd15bUFu.PQUxMSx29T2tb5G9p3TD2EddTw0tp8S', 'LOCAL', true
FROM _p p CROSS JOIN _s s WHERE s.no <= 5
ON CONFLICT (id) DO NOTHING;

INSERT INTO schema_yayasan.user_roles (id_user, id_role, id_unit_jenjang)
SELECT pg_temp.sid('user_ortu', s.no), r.id, u.id
FROM _p p CROSS JOIN _s s
JOIN schema_yayasan.roles r ON r.nama_role = 'ORANG_TUA'
JOIN schema_yayasan.unit_jenjang u ON u.kode_jenjang = p.jenjang
WHERE s.no <= 5
ON CONFLICT (id_user, id_role, id_unit_jenjang) DO NOTHING;

INSERT INTO schema_yayasan.user_jenjang_access (id_user, id_unit_jenjang, is_primary)
SELECT pg_temp.sid('user_ortu', s.no), u.id, true
FROM _p p CROSS JOIN _s s
JOIN schema_yayasan.unit_jenjang u ON u.kode_jenjang = p.jenjang
WHERE s.no <= 5
ON CONFLICT (id_user, id_unit_jenjang) DO NOTHING;

-- NIK tidak diisi (nik_enc dan nik_hash wajib berpasangan, D29, dan kuncinya tidak ada di data sintetis).
INSERT INTO orang_tua (id, id_user, nama_lengkap, hubungan, pekerjaan, pendidikan_terakhir, no_hp, alamat, penghasilan_bulanan)
SELECT pg_temp.sid('ortu', s.no * 10 + h.k),
       CASE WHEN h.k = 2 AND s.no <= 5 THEN pg_temp.sid('user_ortu', s.no) END,
       h.depan || ' ' || s.nb, h.hubungan,
       (ARRAY['Wiraswasta','Karyawan Swasta','PNS','Petani','Pedagang','Buruh','Guru','Ibu Rumah Tangga'])[1 + floor(random() * 8)::int],
       (ARRAY['SMP','SMA','SMA','D3','S1'])[1 + floor(random() * 5)::int],
       '0822' || lpad(floor(random() * 99999999)::int::text, 8, '0'),
       (SELECT alamat FROM siswa WHERE id = pg_temp.sid('siswa', s.no)),
       (ARRAY[1500000, 2500000, 3500000, 5000000, 8000000])[1 + floor(random() * 5)::int]
FROM _s s
CROSS JOIN _nama n
CROSS JOIN LATERAL (VALUES (1, 'AYAH', n.depan_l[1 + floor(random() * cardinality(n.depan_l))::int]),
                           (2, 'IBU',  n.depan_p[1 + floor(random() * cardinality(n.depan_p))::int])) AS h(k, hubungan, depan)
ON CONFLICT (id) DO NOTHING;

INSERT INTO siswa_ortu (id, id_siswa, id_orang_tua, hubungan, is_wali_utama)
SELECT pg_temp.sid('siswa_ortu', s.no * 10 + h.k), pg_temp.sid('siswa', s.no), pg_temp.sid('ortu', s.no * 10 + h.k),
       h.hubungan, h.k = 1
FROM _s s, (VALUES (1, 'AYAH'), (2, 'IBU')) AS h(k, hubungan)
ON CONFLICT (id) DO NOTHING;
