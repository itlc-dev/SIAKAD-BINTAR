-- database/tests/71_import_dapodik.sql. Uji untuk database/sql/jenjang/71_import_dapodik.sql (impor Dapodik, semua unit jenjang).
-- Dijalankan sebagai superuser `siakad` (fixture memakai tabel dan fungsi pg_temp); validasi dan penerapan dijalankan dengan
-- SET LOCAL ROLE siakad_app supaya hak aplikasi ikut teruji. Satu transaksi, ROLLBACK. Data fiktif (NISN 900000xxxx).
-- Prasyarat: db:deploy + seed sintetis di schema yang diuji (semester aktif, kurikulum_berlaku, siswa berpenempatan).
-- Dapat dijalankan di unit mana pun: kelas contoh menyesuaikan unit SMK (peminatan dari nama kelas) atau bukan.
--   PGOPTIONS="-c search_path=schema_smktr" psql -h 127.0.0.1 -U siakad -d <db> -v ON_ERROR_STOP=1 -f database/tests/71_import_dapodik.sql
BEGIN;

CREATE FUNCTION pg_temp.cek(p_nama text, p_ok boolean, p_rinci text DEFAULT '') RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  IF p_ok THEN RAISE NOTICE 'LULUS  %', p_nama;
  ELSE RAISE EXCEPTION 'GAGAL  % %', p_nama, p_rinci; END IF;
END $$;

-- ─── Fixture ──────────────────────────────────────────────────────────────────────────────────────────────────────
CREATE TEMP TABLE f AS
SELECT fn_unit_smk() AS smk,
       (SELECT id FROM semester WHERE is_active ORDER BY tgl_mulai DESC LIMIT 1) AS sem,
       (SELECT id FROM schema_yayasan.users WHERE username = 'superadmin' LIMIT 1) AS pengunggah,
       -- Unit SMK: "KELAS XI TKR 1" (tingkat 11, peminatan TKR). Unit lain: tingkat terendah + 1 bila ada, rombel "<tingkat> A".
       (fn_tingkat_sah())[2] AS tingkat,
       (fn_tingkat_sah())[array_length(fn_tingkat_sah(), 1)] AS tingkat_atas;

CREATE FUNCTION pg_temp.kelas_teks() RETURNS text LANGUAGE sql AS $$
  SELECT CASE WHEN smk THEN 'KELAS ' || tingkat || ' TKR 1' ELSE 'KELAS ' || tingkat || ' A' END FROM f $$;
CREATE FUNCTION pg_temp.rombel_nama() RETURNS text LANGUAGE sql AS $$
  SELECT CASE WHEN smk THEN tingkat || ' TKR 1' ELSE tingkat || ' A' END FROM f $$;
-- Satu baris staging siap pakai; kolom yang tidak diberikan dihilangkan.
CREATE FUNCTION pg_temp.baris(p_batch uuid, p_no int, p jsonb) RETURNS void LANGUAGE sql AS $$
  INSERT INTO import_baris (id_batch, no_baris, data) VALUES (p_batch, p_no, p) $$;
CREATE FUNCTION pg_temp.batch_baru(p_nama text) RETURNS uuid LANGUAGE sql AS $$
  INSERT INTO import_batch (jenis, nama_berkas, id_pengunggah) SELECT 'SISWA_DAPODIK', p_nama, pengunggah FROM f RETURNING id $$;
CREATE FUNCTION pg_temp.galat(p_batch uuid, p_no int) RETURNS text LANGUAGE sql AS $$
  SELECT array_to_string(galat, ' | ') FROM import_baris WHERE id_batch = p_batch AND no_baris = p_no $$;
CREATE FUNCTION pg_temp.data_kelas(p_smk boolean, p_tingkat text, p_nama_rombel text) RETURNS jsonb LANGUAGE sql AS $$
  SELECT jsonb_strip_nulls(jsonb_build_object('kelas', 'KELAS ' || p_nama_rombel, 'tingkat', p_tingkat, 'nama_rombel', p_nama_rombel,
                                              'peminatan', CASE WHEN p_smk THEN 'TKR' END)) $$;

SELECT pg_temp.cek('F0 fixture lengkap (semester aktif, kurikulum, pengunggah)',
  (SELECT sem IS NOT NULL AND pengunggah IS NOT NULL AND tingkat IS NOT NULL FROM f)
  AND EXISTS (SELECT 1 FROM kurikulum_berlaku kb, semester s, f WHERE s.id = f.sem AND kb.id_tahun_ajaran = s.id_tahun_ajaran AND kb.tingkat = f.tingkat));
SELECT pg_temp.cek('F1 fungsi pembantu: tingkat sah per unit',
  CASE current_schema() WHEN 'schema_sd' THEN fn_tingkat_sah() = ARRAY['1','2','3','4','5','6']
                        WHEN 'schema_smp' THEN fn_tingkat_sah() = ARRAY['7','8','9']
                        ELSE fn_tingkat_sah() IN (ARRAY['7','8','9'], ARRAY['10','11','12']) END);

-- Siswa lama dari seed: sudah AKTIF di satu rombel semester ini (untuk uji "tidak dipindahkan").
CREATE TEMP TABLE lama AS
SELECT s.id AS id_siswa, s.nisn, s.nis, s.nama_lengkap, ps.id_rombel
FROM siswa s JOIN penempatan_siswa ps ON ps.id_siswa = s.id AND ps.status = 'AKTIF'
JOIN rombel r ON r.id = ps.id_rombel, f WHERE r.id_semester = f.sem AND s.deleted_at IS NULL AND s.nisn IS NOT NULL ORDER BY s.nisn LIMIT 1;
SELECT pg_temp.cek('F2 ada siswa lama berpenempatan aktif', (SELECT count(*) = 1 FROM lama));
CREATE TEMP TABLE siswa_lain AS SELECT nis FROM siswa WHERE deleted_at IS NULL AND id <> (SELECT id_siswa FROM lama) ORDER BY nis LIMIT 1;

-- ─── A. Batch pertama: campuran baris valid dan bergalat ──────────────────────────────────────────────────────────
CREATE TEMP TABLE b1 AS SELECT pg_temp.batch_baru('uji-1.xlsx') AS id;
-- 1: siswa baru lengkap (NIPD, orang tua, kelas); agama gaya Dapodik "Katholik"; HP dan email tidak sah dibuang
SELECT pg_temp.baris(b1.id, 7, jsonb_build_object('nisn', '9000000001', 'nipd', '77001', 'nama', 'SISWA UJI SATU', 'jk', 'L',
  'tempat_lahir', 'Medan', 'tanggal_lahir', '2010-04-14', 'agama', 'Katholik', 'alamat', 'Jl. Uji 1, Kec. Uji, 20256', 'no_hp', '0', 'email', 'bukan-email',
  'jenis_tinggal', 'Bersama orang tua', 'sekolah_asal', 'SMP UJI', 'anak_ke', '3',
  'ayah_nama', 'AYAH UJI', 'ayah_pekerjaan', 'Petani', 'ayah_jenjang_pendidikan', 'SMP / sederajat', 'ayah_penghasilan', '< Rp1.000.000', 'ayah_tahun_lahir', '1980',
  'ibu_nama', 'IBU UJI', 'ibu_pekerjaan', 'Tidak bekerja') || pg_temp.data_kelas((SELECT smk FROM f), (SELECT tingkat FROM f), pg_temp.rombel_nama())) FROM b1;
-- 2: siswa baru tanpa NIPD (NIS = NISN) di rombel yang sama
SELECT pg_temp.baris(b1.id, 8, jsonb_build_object('nisn', '9000000002', 'nama', 'SISWA UJI DUA', 'jk', 'P', 'tanggal_lahir', '2011-01-02',
  'no_hp', '081200000002') || pg_temp.data_kelas((SELECT smk FROM f), (SELECT tingkat FROM f), pg_temp.rombel_nama())) FROM b1;
-- 3: siswa baru tanpa kolom kelas
SELECT pg_temp.baris(b1.id, 9, jsonb_build_object('nisn', '9000000003', 'nipd', '77003', 'nama', 'SISWA UJI TIGA', 'jk', 'L', 'tanggal_lahir', '2010-12-31')) FROM b1;
-- 4 dan 5: NISN ganda dalam berkas
SELECT pg_temp.baris(b1.id, 10, jsonb_build_object('nisn', '9000000004', 'nama', 'GANDA A', 'jk', 'L', 'tanggal_lahir', '2010-01-01')) FROM b1;
SELECT pg_temp.baris(b1.id, 11, jsonb_build_object('nisn', '9000000004', 'nama', 'GANDA B', 'jk', 'L', 'tanggal_lahir', '2010-01-01')) FROM b1;
-- 6: NISN tidak sah; 7: jk dan tanggal tidak sah; 8: NIS milik siswa lain
SELECT pg_temp.baris(b1.id, 12, jsonb_build_object('nisn', 'ABC', 'nama', 'NISN SALAH', 'jk', 'L', 'tanggal_lahir', '2010-01-01')) FROM b1;
SELECT pg_temp.baris(b1.id, 13, jsonb_build_object('nisn', '9000000005', 'nama', 'JK TANGGAL SALAH', 'jk', 'X', 'tanggal_lahir', '31/02/2010')) FROM b1;
SELECT pg_temp.baris(b1.id, 14, jsonb_build_object('nisn', '9000000006', 'nipd', (SELECT nis FROM siswa_lain), 'nama', 'NIS BENTROK', 'jk', 'L', 'tanggal_lahir', '2010-01-01')) FROM b1;
-- 9: kelas ada tetapi tingkat tidak terbaca; 10: tingkat di luar unit
SELECT pg_temp.baris(b1.id, 15, jsonb_build_object('nisn', '9000000007', 'nama', 'KELAS GAIB', 'jk', 'L', 'tanggal_lahir', '2010-01-01', 'kelas', 'KELAS KHUSUS')) FROM b1;
SELECT pg_temp.baris(b1.id, 16, jsonb_build_object('nisn', '9000000008', 'nama', 'TINGKAT LUAR', 'jk', 'L', 'tanggal_lahir', '2010-01-01',
  'kelas', 'KELAS 13 A', 'tingkat', '13', 'nama_rombel', '13 A')) FROM b1;
-- 11: unit SMK tanpa peminatan terbaca (pada unit lain baris ini sah dan ikut ditempatkan)
SELECT pg_temp.baris(b1.id, 17, jsonb_build_object('nisn', '9000000009', 'nama', 'TANPA PEMINATAN', 'jk', 'L', 'tanggal_lahir', '2010-01-01',
  'kelas', 'KELAS ' || (SELECT tingkat FROM f), 'tingkat', (SELECT tingkat FROM f), 'nama_rombel', (SELECT tingkat FROM f))) FROM b1;
-- 12: siswa lama (NISN dari seed): nama dikoreksi, NIPD kosong -> NIS tidak berubah; rombel baru di berkas -> TIDAK dipindahkan
SELECT pg_temp.baris(b1.id, 18, jsonb_build_object('nisn', (SELECT nisn FROM lama), 'nama', 'NAMA DIKOREKSI DAPODIK', 'jk', 'L', 'tanggal_lahir', '2010-05-05')
  || pg_temp.data_kelas((SELECT smk FROM f), (SELECT tingkat FROM f), pg_temp.rombel_nama())) FROM b1;

-- Tabel TEMP dimiliki superuser dan tidak terbaca setelah SET LOCAL ROLE siakad_app: id batch dikirim lewat variabel psql.
SELECT id AS b1id FROM b1 \gset
SET LOCAL ROLE siakad_app;
SELECT sp_validasi_import(:'b1id'::uuid);
RESET ROLE;

SELECT pg_temp.cek('A1 total 12 baris, status DIVALIDASI',
  (SELECT total_baris = 12 AND status = 'DIVALIDASI' FROM import_batch WHERE id = (SELECT id FROM b1)),
  (SELECT total_baris || '/' || status FROM import_batch WHERE id = (SELECT id FROM b1)));
SELECT pg_temp.cek('A2 baris 1-3 valid (siswa baru, NIPD/tanpa NIPD/tanpa kelas)',
  (SELECT bool_and(cardinality(galat) = 0) FROM import_baris WHERE id_batch = (SELECT id FROM b1) AND no_baris IN (7, 8, 9)));
SELECT pg_temp.cek('A3 NISN ganda: kedua baris ditolak dan saling menyebut nomor baris',
  pg_temp.galat((SELECT id FROM b1), 10) LIKE '%nisn: sama dengan baris 11%' AND pg_temp.galat((SELECT id FROM b1), 11) LIKE '%nisn: sama dengan baris 10%'
  AND pg_temp.galat((SELECT id FROM b1), 10) NOT LIKE '%nipd%' AND pg_temp.galat((SELECT id FROM b1), 11) NOT LIKE '%nipd%',
  coalesce(pg_temp.galat((SELECT id FROM b1), 10), 'NULL'));
SELECT pg_temp.cek('A4 NISN tidak sah', pg_temp.galat((SELECT id FROM b1), 12) LIKE '%nisn: harus 10 digit angka%');
SELECT pg_temp.cek('A5 jk dan tanggal tidak sah', pg_temp.galat((SELECT id FROM b1), 13) LIKE '%jk: isi L atau P%' AND pg_temp.galat((SELECT id FROM b1), 13) LIKE '%tanggal_lahir: format tidak dikenali%');
SELECT pg_temp.cek('A6 NIS milik siswa lain ditolak', pg_temp.galat((SELECT id FROM b1), 14) LIKE '%sudah dipakai siswa lain%', coalesce(pg_temp.galat((SELECT id FROM b1), 14), 'NULL'));
SELECT pg_temp.cek('A7 kelas tidak terbaca ditolak (bukan siswa "hilang" dari rombel)', pg_temp.galat((SELECT id FROM b1), 15) LIKE '%kelas: tingkat tidak terbaca%');
SELECT pg_temp.cek('A8 tingkat di luar unit ditolak', pg_temp.galat((SELECT id FROM b1), 16) LIKE '%tingkat 13 tidak berlaku di unit ini%', coalesce(pg_temp.galat((SELECT id FROM b1), 16), 'NULL'));
SELECT pg_temp.cek('A9 SMK wajib peminatan; unit lain tidak',
  CASE WHEN (SELECT smk FROM f) THEN pg_temp.galat((SELECT id FROM b1), 17) LIKE '%peminatan tidak terbaca%'
       ELSE cardinality((SELECT galat FROM import_baris WHERE id_batch = (SELECT id FROM b1) AND no_baris = 17)) = 0 END,
  coalesce(pg_temp.galat((SELECT id FROM b1), 17), 'NULL'));
SELECT pg_temp.cek('A10 siswa lama sah', cardinality((SELECT galat FROM import_baris WHERE id_batch = (SELECT id FROM b1) AND no_baris = 18)) = 0,
  coalesce(pg_temp.galat((SELECT id FROM b1), 18), 'NULL'));

-- ─── B. Penerapan ─────────────────────────────────────────────────────────────────────────────────────────────────
SET LOCAL ROLE siakad_app;
SELECT sp_terapkan_import(:'b1id'::uuid)::text AS j \gset h1_
RESET ROLE;
CREATE TEMP TABLE hasil1 AS SELECT :'h1_j'::jsonb AS j;
CREATE TEMP TABLE n AS SELECT (SELECT smk FROM f) AS smk, (SELECT count(*) FROM import_baris WHERE id_batch = (SELECT id FROM b1) AND cardinality(galat) = 0) AS valid;
SELECT pg_temp.cek('B1 ringkasan: ditambah 2 + 1 (tanpa kelas) [+1 pada unit non-SMK], diperbarui 1',
  (SELECT (j ->> 'ditambah')::int = valid - 1 AND (j ->> 'diperbarui')::int = 1 AND (j ->> 'dilewati')::int = 12 - valid FROM hasil1, n), (SELECT j::text FROM hasil1));
SELECT pg_temp.cek('B2 status batch DITERAPKAN', (SELECT status FROM import_batch WHERE id = (SELECT id FROM b1)) = 'DITERAPKAN');

SELECT pg_temp.cek('B3 siswa baru: NIS = NIPD bila ada, NISN bila NIPD kosong',
  (SELECT nis FROM siswa WHERE nisn = '9000000001') = '77001' AND (SELECT nis FROM siswa WHERE nisn = '9000000002') = '9000000002');
SELECT pg_temp.cek('B4 nama dirapikan, agama Katholik -> KATOLIK, HP/email tidak sah dibuang',
  (SELECT nama_lengkap = 'Siswa Uji Satu' AND agama = 'KATOLIK' AND no_hp IS NULL AND email IS NULL FROM siswa WHERE nisn = '9000000001')
  AND (SELECT no_hp = '081200000002' FROM siswa WHERE nisn = '9000000002'));
SELECT pg_temp.cek('B5 data tambahan Dapodik tersimpan di atribut_spesifik, tanpa NIK',
  (SELECT atribut_spesifik -> 'dapodik' ->> 'sekolah_asal' = 'SMP UJI' AND atribut_spesifik -> 'dapodik' ->> 'ayah_penghasilan' = '< Rp1.000.000'
     AND atribut_spesifik -> 'dapodik' ->> 'anak_ke' = '3' FROM siswa WHERE nisn = '9000000001')
  AND NOT EXISTS (SELECT 1 FROM siswa WHERE atribut_spesifik::text ILIKE '%rahasia%' OR atribut_spesifik::text ILIKE '%nik%'));
SELECT pg_temp.cek('B6 akun SISWA dibuat: username = NISN, tanpa kata sandi, role dan akses unit',
  EXISTS (SELECT 1 FROM schema_yayasan.users u JOIN siswa s ON s.id_user = u.id
          JOIN schema_yayasan.user_roles ur ON ur.id_user = u.id JOIN schema_yayasan.roles r ON r.id = ur.id_role AND r.nama_role = 'SISWA'
          JOIN schema_yayasan.user_jenjang_access ja ON ja.id_user = u.id
          JOIN schema_yayasan.unit_jenjang un ON un.id = ur.id_unit_jenjang AND un.id = ja.id_unit_jenjang
          WHERE s.nisn = '9000000001' AND u.username = '9000000001' AND u.password_hash IS NULL
            AND un.kode_jenjang = upper(replace(current_schema(), 'schema_', ''))));
SELECT pg_temp.cek('B7 orang tua: ayah dan ibu tertaut tanpa NIK; siswa tanpa data orang tua tidak punya tautan',
  (SELECT count(*) = 2 FROM siswa_ortu so JOIN siswa s ON s.id = so.id_siswa WHERE s.nisn = '9000000001')
  AND (SELECT bool_and(o.nik_enc IS NULL AND o.nik_hash IS NULL) FROM orang_tua o JOIN siswa_ortu so ON so.id_orang_tua = o.id JOIN siswa s ON s.id = so.id_siswa WHERE s.nisn = '9000000001')
  AND (SELECT o.nama_lengkap = 'Ayah Uji' AND o.pekerjaan = 'Petani' AND o.pendidikan_terakhir = 'SMP / sederajat' FROM orang_tua o JOIN siswa_ortu so ON so.id_orang_tua = o.id
        JOIN siswa s ON s.id = so.id_siswa WHERE s.nisn = '9000000001' AND so.hubungan = 'AYAH')
  AND NOT EXISTS (SELECT 1 FROM siswa_ortu so JOIN siswa s ON s.id = so.id_siswa WHERE s.nisn = '9000000002'));
SELECT pg_temp.cek('B8 ringkasan orang tua ditambah = 2', (SELECT (j ->> 'ortu_ditambah')::int = 2 FROM hasil1), (SELECT j::text FROM hasil1));

SELECT pg_temp.cek('B9 siswa 1 dan 2 ditempatkan AKTIF di rombel baru semester aktif, nomor urut 1 dan 2, jumlah_siswa mengikuti',
  (SELECT count(*) = 2 AND count(DISTINCT ps.id_rombel) = 1 AND min(ps.nomor_urut) = 1 AND max(ps.nomor_urut) = 2 AND bool_and(ps.status = 'AKTIF')
     FROM penempatan_siswa ps JOIN siswa s ON s.id = ps.id_siswa JOIN rombel r ON r.id = ps.id_rombel, f
    WHERE s.nisn IN ('9000000001', '9000000002') AND r.id_semester = f.sem AND r.nama_rombel = pg_temp.rombel_nama())
  AND (SELECT r.jumlah_siswa >= 2 FROM rombel r, f WHERE r.id_semester = f.sem AND r.nama_rombel = pg_temp.rombel_nama() ORDER BY r.created_at DESC LIMIT 1));
SELECT pg_temp.cek('B10 rombel baru memakai kurikulum berlaku (trigger) dan kelas yang tepat',
  EXISTS (SELECT 1 FROM rombel r JOIN kelas k ON k.id = r.id_kelas, f
          WHERE r.id_semester = f.sem AND r.nama_rombel = pg_temp.rombel_nama() AND r.id_kurikulum IS NOT NULL AND k.tingkat = f.tingkat
            AND k.program_keahlian IS NOT DISTINCT FROM (CASE WHEN f.smk THEN 'TKR' END)));
SELECT pg_temp.cek('B11 siswa tanpa kelas tidak ditempatkan dan dilaporkan',
  NOT EXISTS (SELECT 1 FROM penempatan_siswa ps JOIN siswa s ON s.id = ps.id_siswa WHERE s.nisn = '9000000003')
  AND (SELECT (j ->> 'tanpa_kelas')::int = 1 FROM hasil1), (SELECT j::text FROM hasil1));
SELECT pg_temp.cek('B12 siswa lama: nama dikoreksi (juga di akun), NIS tidak berubah, TIDAK dipindahkan dan dilaporkan',
  (SELECT s.nama_lengkap = 'Nama Dikoreksi Dapodik' AND s.nis = l.nis FROM siswa s, lama l WHERE s.id = l.id_siswa)
  AND (SELECT u.nama_lengkap = 'Nama Dikoreksi Dapodik' FROM schema_yayasan.users u JOIN siswa s ON s.id_user = u.id, lama l WHERE s.id = l.id_siswa)
  AND (SELECT ps.id_rombel = l.id_rombel AND ps.status = 'AKTIF' FROM penempatan_siswa ps, lama l, f
        WHERE ps.id_siswa = l.id_siswa AND ps.status = 'AKTIF' AND ps.id_rombel IN (SELECT id FROM rombel WHERE id_semester = f.sem))
  AND (SELECT (j ->> 'penempatan_dilewati')::int = 1 FROM hasil1), (SELECT j::text FROM hasil1));
SELECT pg_temp.cek('B13 baris bergalat tidak membuat siswa maupun akun',
  NOT EXISTS (SELECT 1 FROM siswa WHERE nisn IN ('9000000004', '9000000005', '9000000006', '9000000007', '9000000008'))
  AND NOT EXISTS (SELECT 1 FROM schema_yayasan.users WHERE username IN ('9000000004', '9000000005', '9000000006', '9000000007', '9000000008')));

-- ─── C. Idempoten: berkas yang sama diunggah lagi ─────────────────────────────────────────────────────────────────
CREATE TEMP TABLE jml AS SELECT (SELECT count(*) FROM siswa) AS siswa, (SELECT count(*) FROM orang_tua) AS ortu, (SELECT count(*) FROM rombel) AS rombel,
  (SELECT count(*) FROM kelas) AS kelas, (SELECT count(*) FROM penempatan_siswa) AS penempatan, (SELECT count(*) FROM schema_yayasan.users) AS akun;
CREATE TEMP TABLE b2 AS SELECT pg_temp.batch_baru('uji-2.xlsx') AS id;
INSERT INTO import_baris (id_batch, no_baris, data) SELECT (SELECT id FROM b2), no_baris, data FROM import_baris WHERE id_batch = (SELECT id FROM b1);
SELECT id AS b2id FROM b2 \gset
SET LOCAL ROLE siakad_app;
SELECT sp_validasi_import(:'b2id'::uuid);
SELECT sp_terapkan_import(:'b2id'::uuid)::text AS j \gset h2_
RESET ROLE;
CREATE TEMP TABLE hasil2 AS SELECT :'h2_j'::jsonb AS j;
SELECT pg_temp.cek('C1 impor ulang: tidak ada siswa, orang tua, rombel, kelas, penempatan, atau akun ganda',
  (SELECT j.siswa = (SELECT count(*) FROM siswa) AND j.ortu = (SELECT count(*) FROM orang_tua) AND j.rombel = (SELECT count(*) FROM rombel)
      AND j.kelas = (SELECT count(*) FROM kelas) AND j.penempatan = (SELECT count(*) FROM penempatan_siswa)
      AND j.akun = (SELECT count(*) FROM schema_yayasan.users) FROM jml j),
  (SELECT j::text FROM hasil2));
SELECT pg_temp.cek('C2 impor ulang: semua baris valid diperbarui, tidak ada yang ditambah atau ditempatkan baru',
  (SELECT (j ->> 'ditambah')::int = 0 AND (j ->> 'ditempatkan')::int = 0 AND (j ->> 'kelas_baru')::int = 0 AND (j ->> 'rombel_baru')::int = 0
          AND (j ->> 'ortu_ditambah')::int = 0 AND (j ->> 'ortu_diperbarui')::int >= 2 FROM hasil2), (SELECT j::text FROM hasil2));

-- ─── D. Kurikulum belum diatur dan semester aktif tidak ada ────────────────────────────────────────────────────────
CREATE TEMP TABLE b3 AS SELECT pg_temp.batch_baru('uji-3.xlsx') AS id;
DELETE FROM kurikulum_berlaku WHERE tingkat = (SELECT tingkat_atas FROM f) AND id_tahun_ajaran = (SELECT id_tahun_ajaran FROM semester WHERE id = (SELECT sem FROM f));
SELECT pg_temp.baris(b3.id, 7, jsonb_build_object('nisn', '9000000010', 'nama', 'BELUM ADA KURIKULUM', 'jk', 'L', 'tanggal_lahir', '2010-01-01')
  || pg_temp.data_kelas((SELECT smk FROM f), (SELECT tingkat_atas FROM f), CASE WHEN (SELECT smk FROM f) THEN (SELECT tingkat_atas FROM f) || ' TKR 9' ELSE (SELECT tingkat_atas FROM f) || ' Z' END)) FROM b3;
SELECT id AS b3id FROM b3 \gset
SET LOCAL ROLE siakad_app;
SELECT sp_validasi_import(:'b3id'::uuid);
RESET ROLE;
SELECT pg_temp.cek('D1 rombel baru tanpa kurikulum berlaku ditolak per baris (bukan membatalkan seluruh penerapan)',
  pg_temp.galat((SELECT id FROM b3), 7) LIKE '%kurikulum tingkat%belum diatur%', coalesce(pg_temp.galat((SELECT id FROM b3), 7), 'NULL'));

CREATE TEMP TABLE b4 AS SELECT pg_temp.batch_baru('uji-4.xlsx') AS id;
SELECT pg_temp.baris(b4.id, 7, jsonb_build_object('nisn', '9000000011', 'nama', 'TANPA SEMESTER', 'jk', 'P', 'tanggal_lahir', '2010-01-01')
  || pg_temp.data_kelas((SELECT smk FROM f), (SELECT tingkat FROM f), pg_temp.rombel_nama())) FROM b4;
UPDATE semester SET is_active = false;
SELECT id AS b4id FROM b4 \gset
SET LOCAL ROLE siakad_app;
SELECT sp_validasi_import(:'b4id'::uuid);
SELECT sp_terapkan_import(:'b4id'::uuid)::text AS j \gset h4_
RESET ROLE;
CREATE TEMP TABLE hasil4 AS SELECT :'h4_j'::jsonb AS j;
SELECT pg_temp.cek('D2 tanpa semester aktif: siswa tetap masuk, tidak ditempatkan, dan dilaporkan',
  EXISTS (SELECT 1 FROM siswa WHERE nisn = '9000000011') AND NOT EXISTS (SELECT 1 FROM penempatan_siswa ps JOIN siswa s ON s.id = ps.id_siswa WHERE s.nisn = '9000000011')
  AND (SELECT (j ->> 'tanpa_semester_aktif')::int = 1 AND (j ->> 'ditempatkan')::int = 0 FROM hasil4), (SELECT j::text FROM hasil4));

-- ─── E. Hak ───────────────────────────────────────────────────────────────────────────────────────────────────────
SELECT pg_temp.cek('E1 siakad_app boleh menjalankan fungsi impor Dapodik',
  has_function_privilege('siakad_app', 'sp_validasi_import_siswa_dapodik(uuid)', 'EXECUTE') AND has_function_privilege('siakad_app', 'sp_terapkan_import_siswa_dapodik(uuid)', 'EXECUTE')
  AND has_function_privilege('siakad_app', 'fn_import_dapodik_sumber(uuid)', 'EXECUTE') AND has_function_privilege('siakad_app', 'fn_import_dapodik_calon(uuid, uuid)', 'EXECUTE'));

\echo '=== UJI IMPOR DAPODIK: SEMUA LULUS (transaksi dibatalkan) ==='
ROLLBACK;
