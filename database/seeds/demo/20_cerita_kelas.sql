-- database/seeds/demo/20_cerita_kelas.sql: lapisan CERITA di atas seed sintetis, untuk server demo (mitra, dosen).
-- Dijalankan pada schema_demo (sekolah fiktif) SETELAH seed sintetis biasa (sintetis/10 ... 90, opsional 80) dengan --jenjang demo.
-- IDEMPOTEN dan sekaligus TOMBOL RESET: menjalankannya lagi mengembalikan "panggung" demo ke keadaan awal.
-- Setiap blok berdiri sendiri: bila satu blok gagal, blok lain tetap jalan dan sebabnya tampil sebagai WARNING.
--
--   PGOPTIONS="-c search_path=schema_demo -c seed.lingkungan=uji" psql -v ON_ERROR_STOP=1 -f database/seeds/demo/20_cerita_kelas.sql
--
-- Tiga kelas demo (rombel semester aktif):
--   A = rombel pertama (10-A)  "KELAS CERITA": absensi hari ini kosong, SAS Matematika kosong, siswa-siswa bercerita.
--   B = rombel kedua  (10-B)   "KELAS RAPOR MERDEKA": nilai lengkap, rapor dihitung, siap disetujui (lihat 30_rapor.sql).
--   K = rombel pertama berkurikulum K13 (11-A)  "KELAS RAPOR K13": sama seperti B untuk Kurikulum 2013.
-- Tingkat 10 dipindah ke Kurikulum Merdeka 2025 (kokurikuler), tingkat 11-12 tetap K13. Semua nama fiktif; ubah di blok CAST.

-- ═══ PENGAMAN ═══════════════════════════════════════════════════════════════════════════════════════════════════
DO $$ BEGIN
  IF coalesce(current_setting('seed.lingkungan', true), '') NOT IN ('dev', 'uji') THEN
    RAISE EXCEPTION 'Skenario demo hanya boleh dijalankan dengan seed.lingkungan = dev atau uji';
  END IF;
  IF current_schema() !~ '^schema_' OR current_schema() = 'schema_yayasan' THEN
    RAISE EXCEPTION 'search_path harus schema jenjang (mis. schema_demo), bukan %', current_schema();
  END IF;
END $$;

CREATE FUNCTION pg_temp.uid(kunci text) RETURNS uuid LANGUAGE sql IMMUTABLE AS
$$ SELECT overlay(overlay(md5(kunci) placing '4' from 13) placing '8' from 17)::uuid $$;

CREATE TEMP TABLE _p AS
SELECT lower(replace(current_schema(), 'schema_', '')) AS kode, upper(replace(current_schema(), 'schema_', '')) AS jenjang;

-- Tiga kelas demo di semester aktif.
CREATE TEMP TABLE _rb AS
SELECT row_number() OVER (ORDER BY k.tingkat::int, k.program_keahlian NULLS FIRST, r.nama_rombel) AS ord,
       r.id AS id_rombel, r.id_semester, r.id_wali_kelas, r.nama_rombel, k.tingkat, ku.jenis_penilaian
FROM rombel r
JOIN semester s ON s.id = r.id_semester AND s.is_active
JOIN kelas k ON k.id = r.id_kelas
LEFT JOIN schema_yayasan.kurikulum ku ON ku.id = r.id_kurikulum;

CREATE TEMP TABLE _demo (peran text, id_rombel uuid, id_semester uuid, id_wali_kelas uuid, nama_rombel text);
INSERT INTO _demo SELECT 'A', id_rombel, id_semester, id_wali_kelas, nama_rombel FROM _rb WHERE ord = 1;
INSERT INTO _demo SELECT 'B', id_rombel, id_semester, id_wali_kelas, nama_rombel FROM _rb WHERE ord = 2;
INSERT INTO _demo SELECT 'K', id_rombel, id_semester, id_wali_kelas, nama_rombel FROM _rb
 WHERE tingkat::int >= 11 AND jenis_penilaian = 'K13' ORDER BY ord LIMIT 1;

DO $$ BEGIN
  IF (SELECT count(*) FROM _demo WHERE peran IN ('A', 'B')) < 2 THEN
    RAISE EXCEPTION 'Rombel semester aktif tidak ditemukan di %: jalankan seed sintetis dulu', current_schema();
  END IF;
END $$;

CREATE TEMP TABLE _kelas_demo AS
SELECT d.peran, ps.nomor_urut, ps.id_siswa, sw.id_user
FROM penempatan_siswa ps
JOIN _demo d ON d.id_rombel = ps.id_rombel
JOIN siswa sw ON sw.id = ps.id_siswa AND sw.deleted_at IS NULL
WHERE ps.status = 'AKTIF';

-- ═══ CAST: nama tokoh & penjamin keunikan nama unit demo. Ubah tokoh utama di sini ═══════════════════════════════
CREATE TEMP TABLE _akun (username text, nama text);
INSERT INTO _akun
SELECT p.kode || '.' || v.akun, v.nama
FROM _p p, (VALUES
  ('admin',       'Dina Pane, S.Kom.'),
  ('kepsek',      'Hendra Simanjuntak, M.Pd.'),
  ('wakasek',     'Mira Daulay, S.Pd.'),
  ('bk',          'Gita Batubara, S.Psi.'),
  ('tu1',         'Sari Rahman'),
  ('tu2',         'Joko Pane'),
  ('kasir1',      'Citra Daulay'),
  ('kasir2',      'Raka Batubara'),
  ('bendahara',   'Wulan Simanjuntak, S.E.'),
  ('sekretaris1', 'Putri Wulandari')
) AS v(akun, nama);
-- Akun global (`demo.yayasan`, `demo.developer`, `demo.pustakawan`) dikelola `05_akun_global.sql` dan `superadmin` tidak diubah.

-- Wali kelas A, B, K dan Guru Matematika kelas A (tokoh utama guru)
CREATE TEMP TABLE _guru_cerita (id_guru uuid, id_user uuid, username text, nama text, jk text);
INSERT INTO _guru_cerita
SELECT g.id, u.id, u.username,
       CASE d.peran WHEN 'A' THEN 'Ani Lestari, S.Pd.' WHEN 'B' THEN 'Siti Aminah, S.Pd.' ELSE 'Rudi Hartono, S.Pd.' END,
       CASE d.peran WHEN 'A' THEN 'P' WHEN 'B' THEN 'P' ELSE 'L' END
FROM _demo d
JOIN guru g ON g.id = d.id_wali_kelas
JOIN schema_yayasan.users u ON u.id = g.id_user;

INSERT INTO _guru_cerita
SELECT DISTINCT g.id, u.id, u.username, 'Budi Santoso, S.Pd.', 'L'
FROM _demo d
JOIN pengampu_mapel pm ON pm.id_rombel = d.id_rombel AND pm.id_semester = d.id_semester
JOIN mata_pelajaran mp ON mp.id = pm.id_mata_pelajaran AND mp.kode_mapel = 'MAT'
JOIN guru g ON g.id = pm.id_guru
JOIN schema_yayasan.users u ON u.id = g.id_user
WHERE d.peran = 'A' AND u.id NOT IN (SELECT id_user FROM _guru_cerita);

-- Seluruh guru lain di unit demo mendapat nama unik (tidak kembar dengan tokoh cerita, jenjang lain, maupun siswa).
-- Pool marga guru dipisah total dari marga siswa (20 depan × 17 marga = 340 unik per jenis kelamin, gcd(7, 340) = 1).
CREATE TEMP TABLE _pool_demo AS
SELECT
  ARRAY['Agus','Arif','Bagyo','Bambang','Darma','Eko','Faisal','Gunawan','Haryanto','Ilham',
        'Kamal','Lukman','Maman','Nugraha','Pramono','Ridwan','Slamet','Taufik','Wahyu','Yusuf'] AS guru_l,
  ARRAY['Astuti','Dewi','Endah','Fitri','Hartini','Indri','Kartika','Lina','Murni','Ningsih',
        'Nurul','Rahma','Ratna','Rini','Rosita','Sri','Susanti','Tri','Wahyuni','Yuni'] AS guru_p,
  ARRAY['Kusuma','Marpaung','Sihite','Silitonga','Nainggolan','Hutauruk','Situmorang','Pardosi','Sinambela','Tambunan',
        'Manik','Pasaribu','Purnama','Wibowo','Prakoso','Samosir','Tobing'] AS guru_marga,
  ARRAY['S.Pd.','S.Pd.','M.Pd.','S.Kom.','S.Si.'] AS guru_gelar,
  ARRAY['Abyan','Adnan','Alif','Andika','Ardian','Arya','Bagas','Bayu','Cakra','Daffa',
        'Danang','Dani','Dika','Fadel','Farel','Farhan','Gilang','Hafiz','Haikal','Hanif',
        'Iqbal','Naufal','Pasha','Rafi','Rama','Rayhan','Reza','Satria','Zaki'] AS siswa_l,
  ARRAY['Alisa','Amira','Anisa','Aulia','Ayunda','Bella','Cahya','Clarissa','Dinda','Elsa',
        'Fanny','Intan','Jasmine','Kayla','Keisya','Khansa','Kirana','Laras','Maira','Nadya',
        'Nayla','Nisrina','Olivia','Qory','Raisa','Salsabila','Syifa','Tiara','Zahra'] AS siswa_p,
  ARRAY['Abimanyu','Adriansyah','Alamsyah','Anugrah','Baskoro','Dalimunthe','Darmawan','Fadillah','Firmansyah','Ginting',
        'Gunawan','Harahap','Hasibuan','Hidayat','Kurniawan','Lubis','Matondang','Nasution','Nugroho','Panjaitan',
        'Pratama','Pulungan','Purba','Ramadhan','Ritonga','Saputra','Saragih','Siregar','Sitompul','Syahputra',
        'Tarigan'] AS siswa_marga,
  ARRAY['Aditya','Bagus','Candra','Dwi','Fajar','Galih','Hadi','Indra','Jaya','Karya'] AS tengah_l,
  ARRAY['Amalia','Ayu','Cahaya','Dewi','Fitri','Kartika','Lestari','Maulida','Nur','Puspita'] AS tengah_p,
  ARRAY['Abdul','Achmad','Aditia','Agung','Anwar','Azis','Burhan','Choirul','Dedi','Didik',
        'Edi','Fauzi','Halim','Hamzah','Hasan','Herman','Ibrahim','Iskandar','Iwan','Junaidi',
        'Kamaruddin','Mulyadi','Nazaruddin','Ruslan','Sofyan','Sudirman','Suherman','Syahrul','Teguh','Wahyudi',
        'Zulkifli'] AS ayah_depan,
  ARRAY['Aminah','Asmah','Astuti','Atikah','Dahniar','Dahlia','Endang','Erna','Farida','Fatimah',
        'Fitriani','Halimah','Hamidah','Hartati','Hasnah','Kartini','Khadijah','Laila','Mardiah','Marlina',
        'Masitah','Nurlaila','Rahmawati','Roslina','Rosmawati','Rumondang','Sartika','Sulastri','Sumiati','Suriani',
        'Yusniar'] AS ibu_depan;

INSERT INTO _akun
SELECT username, nama FROM _guru_cerita;

CREATE TEMP TABLE _guru_unik AS
SELECT id_guru, id_user, username, nama, jk FROM _guru_cerita
UNION ALL
SELECT x.id_guru, x.id_user, x.username,
       (CASE WHEN x.jk = 'L' THEN pl.guru_l[1 + (x.idx % 20)] ELSE pl.guru_p[1 + (x.idx % 20)] END)
         || ' ' || pl.guru_marga[1 + (((x.idx / 20) + CASE WHEN x.jk = 'L' THEN 7 ELSE 0 END) % 17)]
         || CASE WHEN x.tier > 0 THEN ' ' || (x.tier + 1)::text ELSE '' END
         || ', ' || pl.guru_gelar[1 + ((x.rn - 1) % 5)] AS nama,
       x.jk
FROM (
  SELECT g0.id_guru, g0.id_user, g0.username, g0.jk,
         g0.rn,
         (((g0.rn - 1) * 83) % 340)::int AS idx,
         ((g0.rn - 1) / 340)::int AS tier
  FROM (
    SELECT g1.id_guru, g1.id_user, g1.username, g1.jk,
           row_number() OVER (PARTITION BY g1.jk ORDER BY g1.username, g1.id_guru)::int AS rn
    FROM (
      SELECT g.id AS id_guru, u.id AS id_user, u.username,
             coalesce(nullif(g.jenis_kelamin, ''), CASE WHEN row_number() OVER (ORDER BY u.username, g.id) % 2 = 0 THEN 'L' ELSE 'P' END) AS jk
      FROM guru g
      JOIN schema_yayasan.users u ON u.id = g.id_user AND u.deleted_at IS NULL
      WHERE g.deleted_at IS NULL
        AND g.id NOT IN (SELECT id_guru FROM _guru_cerita)
    ) g1
  ) g0
) x
CROSS JOIN _pool_demo pl;

INSERT INTO _akun
SELECT username, nama FROM _guru_unik WHERE username NOT IN (SELECT username FROM _akun);

-- Siswa cerita di kelas A, menurut nomor urut. SPP semua siswa dirapikan di BLOK 6, jadi BINTANG pasti lunas.
CREATE TEMP TABLE _cerita (peran text, id_siswa uuid, nama text, jk text);
INSERT INTO _cerita SELECT 'BARU',       id_siswa, 'Dimas Aditya Pratama',  'L' FROM _kelas_demo WHERE peran = 'A' AND nomor_urut = 1;
INSERT INTO _cerita SELECT 'PERHATIAN',  id_siswa, 'Rizky Fajar Nasution',  'L' FROM _kelas_demo WHERE peran = 'A' AND nomor_urut = 2;
INSERT INTO _cerita SELECT 'BINTANG',    id_siswa, 'Aisyah Putri Lubis',    'P' FROM _kelas_demo WHERE peran = 'A' AND nomor_urut = 3;
INSERT INTO _cerita SELECT 'TUNGGAKAN',  id_siswa, 'Nabila Citra Hasibuan', 'P' FROM _kelas_demo WHERE peran = 'A' AND nomor_urut = 4;
INSERT INTO _cerita SELECT 'DISPENSASI', id_siswa, 'Kevin Galih Siregar',   'L' FROM _kelas_demo WHERE peran = 'A' AND nomor_urut = 5;

-- Semua siswa lain di schema_demo mendapat nama bijektif yang 100% unik (29 depan × 31 marga = 899 unik per jenis kelamin, gcd(173, 899) = 1).
CREATE TEMP TABLE _siswa_semua AS
SELECT id_siswa, nama, split_part(nama, ' ', 1) AS panggilan, jk FROM _cerita
UNION ALL
SELECT x.id_siswa,
       CASE WHEN x.tier = 0 THEN x.depan || ' ' || x.marga
            ELSE x.depan || ' ' || x.tengah || ' ' || x.marga || CASE WHEN x.tier > 10 THEN ' ' || (x.tier - 9)::text ELSE '' END
       END AS nama,
       x.depan AS panggilan,
       x.jk
FROM (
  SELECT s.id AS id_siswa, s.jenis_kelamin AS jk,
         CASE WHEN s.jenis_kelamin = 'L' THEN pl.siswa_l[1 + (idx % 29)] ELSE pl.siswa_p[1 + (idx % 29)] END AS depan,
         pl.siswa_marga[1 + ((idx / 29) % 31)] AS marga,
         CASE WHEN s.jenis_kelamin = 'L' THEN pl.tengah_l[1 + (greatest(0, tier - 1) % 10)]
              ELSE pl.tengah_p[1 + (greatest(0, tier - 1) % 10)] END AS tengah,
         tier
  FROM (
    SELECT sw.id, sw.jenis_kelamin,
           row_number() OVER (PARTITION BY sw.jenis_kelamin ORDER BY sw.nis, sw.id)::int AS rn
    FROM siswa sw
    WHERE sw.deleted_at IS NULL AND sw.id NOT IN (SELECT id_siswa FROM _cerita)
  ) s
  CROSS JOIN _pool_demo pl
  CROSS JOIN LATERAL (
    SELECT (((s.rn - 1) * 173) % 899)::int AS idx,
           ((s.rn - 1) / 899)::int AS tier
  ) m
) x;

-- ═══ BLOK 1: kurikulum. Tingkat 10 memakai Kurikulum Merdeka 2025 (kokurikuler); 11-12 tetap K13 ═══════════════════
DO $$
DECLARE v_km uuid;
BEGIN
  SELECT id INTO v_km FROM schema_yayasan.kurikulum WHERE kode = 'KM_2025';
  IF v_km IS NULL THEN RAISE EXCEPTION 'kurikulum KM_2025 tidak ada (jalankan referensi/yayasan/10_kurikulum)'; END IF;
  UPDATE kurikulum_berlaku SET id_kurikulum = v_km WHERE tingkat = '10' AND id_kurikulum IS DISTINCT FROM v_km;
  UPDATE rombel r SET id_kurikulum = v_km
  FROM kelas k WHERE k.id = r.id_kelas AND k.tingkat = '10' AND r.id_kurikulum IS DISTINCT FROM v_km;
EXCEPTION WHEN OTHERS THEN
  RAISE WARNING 'BLOK 1 (kurikulum tingkat 10) gagal: % [%]', SQLERRM, SQLSTATE;
END $$;

-- ═══ BLOK 2: nama tokoh, guru, staf, siswa, dan orang tua unik ════════════════════════════════════════════════════
DO $$ BEGIN
  UPDATE schema_yayasan.users u SET nama_lengkap = a.nama
  FROM _akun a WHERE u.username = a.username AND u.deleted_at IS NULL AND u.nama_lengkap IS DISTINCT FROM a.nama;

  UPDATE guru g SET nama_lengkap = gu.nama, jenis_kelamin = gu.jk
  FROM _guru_unik gu
  WHERE g.id = gu.id_guru AND (g.nama_lengkap IS DISTINCT FROM gu.nama OR g.jenis_kelamin IS DISTINCT FROM gu.jk);

  UPDATE staf s SET nama_lengkap = u.nama_lengkap
  FROM schema_yayasan.users u JOIN _akun a ON a.username = u.username
  WHERE s.id_user = u.id AND u.deleted_at IS NULL AND s.nama_lengkap IS DISTINCT FROM u.nama_lengkap;

  UPDATE siswa sw SET nama_lengkap = s.nama, nama_panggilan = s.panggilan, jenis_kelamin = s.jk
  FROM _siswa_semua s
  WHERE sw.id = s.id_siswa
    AND (sw.nama_lengkap IS DISTINCT FROM s.nama OR sw.nama_panggilan IS DISTINCT FROM s.panggilan OR sw.jenis_kelamin IS DISTINCT FROM s.jk);

  UPDATE schema_yayasan.users u SET nama_lengkap = s.nama
  FROM _siswa_semua s JOIN siswa sw ON sw.id = s.id_siswa
  WHERE u.id = sw.id_user AND u.deleted_at IS NULL AND u.nama_lengkap IS DISTINCT FROM s.nama;

  -- Orang tua: nama depan dewasa unik per (hubungan, marga anak) + marga anak yang sebenarnya.
  WITH ortu_urut AS (
    SELECT o.id, o.hubungan, x.marga,
           row_number() OVER (PARTITION BY o.hubungan, x.marga ORDER BY x.nis, o.id)::int AS rn
    FROM orang_tua o
    JOIN LATERAL (
      SELECT sw.nis, regexp_replace(sw.nama_lengkap, '^.* ', '') AS marga
      FROM siswa_ortu so
      JOIN siswa sw ON sw.id = so.id_siswa AND sw.deleted_at IS NULL
      WHERE so.id_orang_tua = o.id
      ORDER BY sw.nis, sw.id
      LIMIT 1
    ) x ON true
    WHERE o.hubungan IN ('AYAH', 'IBU')
  ), ortu_baru AS (
    SELECT ou.id,
           CASE WHEN ou.hubungan = 'AYAH'
                THEN pl.ayah_depan[1 + (((ou.rn - 1) + abs(hashtext(ou.marga))) % 31)]
                ELSE pl.ibu_depan[1 + (((ou.rn - 1) + abs(hashtext(ou.marga))) % 31)]
           END
           || CASE WHEN (ou.rn - 1) >= 31
                   THEN ' ' || chr(64 + ((ou.rn - 1) / 31)::int) || '.'
                   ELSE '' END
           || ' ' || ou.marga AS nama
    FROM ortu_urut ou
    CROSS JOIN _pool_demo pl
  )
  UPDATE orang_tua o SET nama_lengkap = ob.nama
  FROM ortu_baru ob
  WHERE o.id = ob.id AND o.nama_lengkap IS DISTINCT FROM ob.nama;

  -- Sinkronkan nama akun orang tua demo (<kode>.ortu001 ...) dengan nama ibu di tabel orang_tua.
  UPDATE schema_yayasan.users u SET nama_lengkap = o.nama_lengkap
  FROM orang_tua o, _p p
  WHERE o.id_user = u.id AND u.deleted_at IS NULL
    AND u.username ~ ('^' || p.kode || '\.ortu[0-9]{3}$')
    AND u.nama_lengkap IS DISTINCT FROM o.nama_lengkap;
EXCEPTION WHEN OTHERS THEN
  RAISE WARNING 'BLOK 2 (nama tokoh & unik) gagal: % [%]', SQLERRM, SQLSTATE;
END $$;

-- ═══ BLOK 3: aktivasi akun unit demo (hanya akun berawalan <kode>.) ═════════════════════════════════════════════
-- s0001..s0003 (termasuk Dimas/BARU) belum aktif (login pertama wajib ganti sandi); semua akun demo.* lainnya aktif.
DO $$ BEGIN
  UPDATE schema_yayasan.users u SET activated_at = NULL
  FROM _p p
  WHERE u.deleted_at IS NULL
    AND (u.username ~ ('^' || p.kode || '\.s000[1-3]$')
         OR u.id IN (SELECT sw.id_user FROM _cerita c JOIN siswa sw ON sw.id = c.id_siswa WHERE c.peran = 'BARU'));

  UPDATE schema_yayasan.users u SET activated_at = coalesce(u.activated_at, now())
  FROM _p p
  WHERE u.deleted_at IS NULL
    AND u.username LIKE p.kode || '.%'
    AND u.username !~ ('^' || p.kode || '\.s000[1-3]$')
    AND u.id NOT IN (SELECT sw.id_user FROM _cerita c JOIN siswa sw ON sw.id = c.id_siswa WHERE c.peran = 'BARU')
    AND u.activated_at IS NULL;
EXCEPTION WHEN OTHERS THEN
  RAISE WARNING 'BLOK 3 (aktivasi akun) gagal: % [%]', SQLERRM, SQLSTATE;
END $$;

-- ═══ BLOK 4: nilai ══════════════════════════════════════════════════════════════════════════════════════════════
-- BINTANG: tiap nilai minimal 88-95. PERHATIAN: tiap nilai maksimal 55-69 (di bawah KKM 75).
-- Rumus mutlak per baris (bukan penambahan), jadi aman diulang.
DO $$ BEGIN
  UPDATE penilaian_formatif n
  SET nilai = LEAST(100, GREATEST(n.nilai, 88 + (get_byte(decode(substr(md5(n.id::text), 1, 2), 'hex'), 0) % 8)))
  FROM _cerita c WHERE c.peran = 'BINTANG' AND n.id_siswa = c.id_siswa AND n.nilai < 88;
  UPDATE penilaian_sumatif n
  SET nilai = LEAST(100, GREATEST(n.nilai, 88 + (get_byte(decode(substr(md5(n.id::text), 1, 2), 'hex'), 0) % 8)))
  FROM _cerita c WHERE c.peran = 'BINTANG' AND n.id_siswa = c.id_siswa AND n.nilai < 88;

  UPDATE penilaian_formatif n
  SET nilai = LEAST(n.nilai, 55 + (get_byte(decode(substr(md5(n.id::text), 1, 2), 'hex'), 0) % 15))
  FROM _cerita c WHERE c.peran = 'PERHATIAN' AND n.id_siswa = c.id_siswa AND n.nilai > 69;
  UPDATE penilaian_sumatif n
  SET nilai = LEAST(n.nilai, 55 + (get_byte(decode(substr(md5(n.id::text), 1, 2), 'hex'), 0) % 15))
  FROM _cerita c WHERE c.peran = 'PERHATIAN' AND n.id_siswa = c.id_siswa AND n.nilai > 69;
EXCEPTION WHEN OTHERS THEN
  RAISE WARNING 'BLOK 4 (nilai tokoh) gagal: % [%]', SQLERRM, SQLSTATE;
END $$;

-- SAS Matematika kelas A dikosongkan: Pak Budi menginputnya langsung saat demo.
DO $$ DECLARE v_n integer; BEGIN
  DELETE FROM penilaian_sumatif ps
  USING pengampu_mapel pm, mata_pelajaran mp, _demo d
  WHERE ps.id_pengampu = pm.id AND pm.id_mata_pelajaran = mp.id AND mp.kode_mapel = 'MAT'
    AND d.peran = 'A' AND pm.id_rombel = d.id_rombel AND ps.id_semester = d.id_semester AND ps.jenis_sumatif = 'SAS'
    AND ps.id_siswa IN (SELECT id_siswa FROM _kelas_demo WHERE peran = 'A');
  GET DIAGNOSTICS v_n = ROW_COUNT;
  RAISE NOTICE 'BLOK 4b: % nilai SAS Matematika kelas A dikosongkan', v_n;
EXCEPTION WHEN OTHERS THEN
  RAISE WARNING 'BLOK 4b (SAS Matematika kosong) gagal: % [%]', SQLERRM, SQLSTATE;
END $$;

-- ═══ BLOK 5: absensi ════════════════════════════════════════════════════════════════════════════════════════════
-- Hari sekolah terakhir yang punya absensi harian kelas A, dan jam pelajaran pertama hari itu (sama dengan 66_absensi_dua_buku).
-- Seed 66 memakai "hari ini" sebagai batas, jadi bila seed dijalankan setelah absensi seed habis (27-11) ia tidak menghasilkan
-- apa pun. Blok ini membuat contoh konflik buku harian vs buku mapel dengan sendirinya.
CREATE TEMP TABLE _sesi AS
SELECT r.id_rombel, d.tanggal, j.id_pengampu, j.id_slot_jam, g.id_user AS id_user_guru
FROM _demo r
CROSS JOIN LATERAL (SELECT max(a.tanggal) AS tanggal FROM absensi_harian a
                    WHERE a.id_rombel = r.id_rombel AND a.tanggal < current_date) d
JOIN slot_jam sj ON sj.hari = extract(isodow FROM d.tanggal)::int AND sj.jenis = 'PELAJARAN'
JOIN jadwal_pelajaran j ON j.id_rombel = r.id_rombel AND j.id_semester = r.id_semester AND j.id_slot_jam = sj.id
JOIN pengampu_mapel pm ON pm.id = j.id_pengampu
JOIN mata_pelajaran mp ON mp.id = pm.id_mata_pelajaran AND mp.untuk_agama IS NULL
JOIN guru g ON g.id = j.id_guru
WHERE r.peran = 'A' AND d.tanggal IS NOT NULL
ORDER BY sj.jam_ke
LIMIT 1;

DO $$ DECLARE v_n integer; BEGIN
  IF NOT EXISTS (SELECT 1 FROM _sesi) THEN
    RAISE WARNING 'BLOK 5a: tidak ada jadwal/absensi untuk contoh konflik dua buku, dilewati';
    RETURN;
  END IF;
  -- Kedua tokoh harus HADIR di buku harian pada hari itu, baru konflik terlihat.
  UPDATE absensi_harian a
  SET status_kehadiran = 'HADIR', jam_masuk = coalesce(a.jam_masuk, '07:10'), jam_pulang = coalesce(a.jam_pulang, '13:15')
  FROM _cerita c, _sesi z
  WHERE c.peran IN ('BARU', 'PERHATIAN') AND a.id_siswa = c.id_siswa AND a.tanggal = z.tanggal AND a.status_kehadiran <> 'HADIR';

  INSERT INTO absensi_mapel (id_siswa, id_rombel, id_pengampu, id_slot_jam, tanggal, status_kehadiran, alasan, id_user_pencatat)
  SELECT c.id_siswa, z.id_rombel, z.id_pengampu, z.id_slot_jam, z.tanggal,
         CASE c.peran WHEN 'BARU' THEN 'IZIN' ELSE 'ALPHA' END,
         CASE c.peran WHEN 'BARU' THEN 'Dipanggil guru BK' ELSE 'Tidak ada kabar' END,
         z.id_user_guru
  FROM _cerita c, _sesi z
  WHERE c.peran IN ('BARU', 'PERHATIAN')
  ON CONFLICT (id_siswa, tanggal, id_slot_jam) DO UPDATE
    SET status_kehadiran = EXCLUDED.status_kehadiran, alasan = EXCLUDED.alasan;
  GET DIAGNOSTICS v_n = ROW_COUNT;
  RAISE NOTICE 'BLOK 5a: % contoh konflik dua buku siap', v_n;
EXCEPTION WHEN OTHERS THEN
  RAISE WARNING 'BLOK 5a (konflik dua buku) gagal: % [%]', SQLERRM, SQLSTATE;
END $$;

-- BINTANG hadir penuh. PERHATIAN: tiap hari sekolah ke-8 ALPHA, ke-4 SAKIT (kecuali hari yang punya catatan buku mapel).
DO $$ BEGIN
  UPDATE absensi_harian a
  SET status_kehadiran = 'HADIR', jam_masuk = coalesce(a.jam_masuk, '07:05'), jam_pulang = coalesce(a.jam_pulang, '13:20')
  FROM _cerita c WHERE c.peran = 'BINTANG' AND a.id_siswa = c.id_siswa AND a.status_kehadiran <> 'HADIR';

  WITH x AS (
    SELECT a.id, row_number() OVER (ORDER BY a.tanggal) AS rn,
           EXISTS (SELECT 1 FROM absensi_mapel m WHERE m.id_siswa = a.id_siswa AND m.tanggal = a.tanggal) AS ada_mapel
    FROM absensi_harian a JOIN _cerita c ON c.id_siswa = a.id_siswa AND c.peran = 'PERHATIAN'
  ), baru AS (
    SELECT id, CASE WHEN ada_mapel THEN 'HADIR' WHEN rn % 8 = 0 THEN 'ALPHA' WHEN rn % 8 = 4 THEN 'SAKIT' ELSE 'HADIR' END AS st
    FROM x
  )
  UPDATE absensi_harian a
  SET status_kehadiran = b.st,
      jam_masuk  = CASE WHEN b.st = 'HADIR' THEN coalesce(a.jam_masuk, '07:12') END,
      jam_pulang = CASE WHEN b.st = 'HADIR' THEN coalesce(a.jam_pulang, '13:18') END
  FROM baru b WHERE a.id = b.id AND a.status_kehadiran <> b.st;

  -- Rekap bulanan kedua siswa dihitung ulang dari absensi harian.
  UPDATE rekap_absensi_bulanan r
  SET total_hadir = x.h, total_sakit = x.s, total_izin = x.i, total_alpha = x.a,
      total_hari_efektif = x.n, persentase_kehadiran = x.p
  FROM (SELECT a.id_siswa, a.id_rombel, extract(month FROM a.tanggal)::int AS bln, extract(year FROM a.tanggal)::int AS thn,
               count(*) FILTER (WHERE a.status_kehadiran = 'HADIR') AS h, count(*) FILTER (WHERE a.status_kehadiran = 'SAKIT') AS s,
               count(*) FILTER (WHERE a.status_kehadiran = 'IZIN')  AS i, count(*) FILTER (WHERE a.status_kehadiran = 'ALPHA') AS a,
               count(*) AS n, round(100.0 * count(*) FILTER (WHERE a.status_kehadiran = 'HADIR') / count(*), 2) AS p
        FROM absensi_harian a JOIN _cerita c ON c.id_siswa = a.id_siswa AND c.peran IN ('BINTANG', 'PERHATIAN', 'BARU')
        GROUP BY 1, 2, 3, 4) x
  WHERE r.id_siswa = x.id_siswa AND r.id_rombel = x.id_rombel AND r.bulan = x.bln AND r.tahun = x.thn;
EXCEPTION WHEN OTHERS THEN
  RAISE WARNING 'BLOK 5b (absensi tokoh) gagal: % [%]', SQLERRM, SQLSTATE;
END $$;

-- Absensi harian kelas A untuk HARI INI dan sesudahnya dikosongkan, supaya wali kelas/sekretaris mengisinya langsung.
DO $$ DECLARE v_n integer; BEGIN
  DELETE FROM absensi_harian a USING _demo d WHERE d.peran = 'A' AND a.id_rombel = d.id_rombel AND a.tanggal >= current_date;
  GET DIAGNOSTICS v_n = ROW_COUNT;
  RAISE NOTICE 'BLOK 5c: % baris absensi harian hari ini dan sesudahnya dikosongkan', v_n;
EXCEPTION WHEN OTHERS THEN
  RAISE WARNING 'BLOK 5c (absensi hari ini kosong) gagal: % [%]', SQLERRM, SQLSTATE;
END $$;

-- ═══ BLOK 6: SPP, kartu ujian, dispensasi ═══════════════════════════════════════════════════════════════════════
-- Periode ujian (PTS 9-20 Nov dari seed) diperpanjang sampai akhir semester supaya dispensasi bisa didemokan langsung
-- (sp_override_kartu menolak batas di luar periode). Tanggal MULAI tidak diubah: tunggakan tetap dihitung dari tagihan Jul-Okt.
DO $$ BEGIN
  UPDATE periode_ujian p SET tgl_selesai = s.tgl_selesai
  FROM semester s WHERE s.id = p.id_semester AND p.is_active AND p.tgl_selesai < s.tgl_selesai;
EXCEPTION WHEN OTHERS THEN
  RAISE WARNING 'BLOK 6a (periode ujian) gagal: % [%]', SQLERRM, SQLSTATE;
END $$;

-- Merapikan SPP seluruh sekolah. Seed bawaan membuat sekitar 48% siswa menunggak (acak per bulan), sehingga dashboard tampak seolah
-- separuh sekolah terblokir. Di sini semua tagihan Jul-Okt dilunasi lewat pembayaran susulan yang konsisten (satu pembayaran per
-- tagihan, pada shift bulan itu), lalu SEKITAR 5% siswa DI LUAR kelas demo sengaja menunggak bulan Oktober (bahan dispensasi langsung).
DO $$
DECLARE v_n integer; v_belum integer;
BEGIN
  WITH sisa AS (
    SELECT t.id, t.bulan, t.sisa_tagihan
    FROM tagihan_spp t JOIN jenis_tagihan j ON j.id = t.id_jenis_tagihan AND j.kategori = 'SPP'
    WHERE t.bulan IN ('2026-07', '2026-08', '2026-09', '2026-10') AND t.status_tagihan IN ('BELUM_BAYAR', 'SEBAGIAN')
      AND t.sisa_tagihan > 0
  ), bayar AS (
    INSERT INTO pembayaran (id, id_tagihan, id_shift_kasir, no_kwitansi, nominal_bayar, metode_pembayaran, no_referensi, created_at)
    SELECT pg_temp.uid('demo:lunas:' || s.id), s.id,
           pg_temp.uid('siakad-sintetis:' || (SELECT jenjang FROM _p) || ':shift:' || s.bulan),
           format('KW/%s/2026/D%s', (SELECT jenjang FROM _p), substr(md5(s.id::text), 1, 10)),
           s.sisa_tagihan, 'TUNAI', NULL,
           ((to_date(s.bulan || '-01', 'YYYY-MM-DD') + 12)::timestamp AT TIME ZONE 'Asia/Jakarta') + interval '10 hours'
    FROM sisa s
    ON CONFLICT (id) DO NOTHING
    RETURNING id_tagihan
  )
  UPDATE tagihan_spp t SET status_tagihan = 'LUNAS', total_dibayar = t.total_tagihan, sisa_tagihan = 0
  FROM sisa s WHERE t.id = s.id;
  GET DIAGNOSTICS v_n = ROW_COUNT;

  -- ±5% siswa di luar kelas demo menunggak Oktober: pembayaran Oktober dihapus, status BELUM_BAYAR.
  DELETE FROM pembayaran WHERE id_tagihan IN (
    SELECT t.id FROM tagihan_spp t
    WHERE t.bulan = '2026-10' AND get_byte(decode(md5(t.id_siswa::text), 'hex'), 0) % 20 = 0
      AND t.id_siswa NOT IN (SELECT id_siswa FROM _kelas_demo));
  UPDATE tagihan_spp t SET status_tagihan = 'BELUM_BAYAR', total_dibayar = 0, sisa_tagihan = t.total_tagihan
  WHERE t.bulan = '2026-10' AND get_byte(decode(md5(t.id_siswa::text), 'hex'), 0) % 20 = 0
    AND t.id_siswa NOT IN (SELECT id_siswa FROM _kelas_demo) AND t.status_tagihan <> 'BELUM_BAYAR';
  GET DIAGNOSTICS v_belum = ROW_COUNT;

  UPDATE shift_kasir sk SET total_penerimaan = coalesce(x.total, 0), saldo_akhir = coalesce(x.total, 0)
  FROM (SELECT s.id, (SELECT sum(nominal_bayar) FROM pembayaran WHERE id_shift_kasir = s.id) AS total FROM shift_kasir s) x
  WHERE x.id = sk.id AND sk.total_penerimaan IS DISTINCT FROM coalesce(x.total, 0);
  RAISE NOTICE 'BLOK 6a2: % tagihan dilunasi, % tagihan Oktober sengaja menunggak', v_n, v_belum;
EXCEPTION WHEN OTHERS THEN
  RAISE WARNING 'BLOK 6a2 (merapikan SPP) gagal: % [%]', SQLERRM, SQLSTATE;
END $$;

-- TUNGGAKAN: tagihan Agu-Okt belum dibayar. DISPENSASI: tagihan Okt belum dibayar, lalu diberi dispensasi (40_layanan.sql).
-- Pembayaran hasil seed, juga pembayaran hasil demo sebelumnya, dihapus; trigger trg_tagihan_evaluasi_kartu menghitung ulang kartu.
DO $$
DECLARE
  v_tung uuid; v_disp uuid; v_status text;
BEGIN
  SELECT id_siswa INTO v_tung FROM _cerita WHERE peran = 'TUNGGAKAN';
  SELECT id_siswa INTO v_disp FROM _cerita WHERE peran = 'DISPENSASI';

  DELETE FROM riwayat_override_kasir WHERE id_hak_akses IN
    (SELECT id FROM hak_akses_kartu_ujian WHERE id_siswa IN (v_tung, v_disp));
  DELETE FROM pembayaran WHERE id_tagihan IN (
    SELECT id FROM tagihan_spp
    WHERE (id_siswa = v_tung AND bulan IN ('2026-08', '2026-09', '2026-10')) OR (id_siswa = v_disp AND bulan = '2026-10'));

  UPDATE tagihan_spp
  SET status_tagihan = 'BELUM_BAYAR', total_dibayar = 0, sisa_tagihan = total_tagihan
  WHERE ((id_siswa = v_tung AND bulan IN ('2026-08', '2026-09', '2026-10')) OR (id_siswa = v_disp AND bulan = '2026-10'))
    AND (status_tagihan <> 'BELUM_BAYAR' OR total_dibayar <> 0);

  UPDATE shift_kasir sk SET total_penerimaan = coalesce(x.total, 0), saldo_akhir = coalesce(x.total, 0)
  FROM (SELECT s.id, (SELECT sum(nominal_bayar) FROM pembayaran WHERE id_shift_kasir = s.id) AS total FROM shift_kasir s) x
  WHERE x.id = sk.id AND sk.total_penerimaan IS DISTINCT FROM coalesce(x.total, 0);

  -- Kembalikan kartu DISPENSASI ke BLOCKED (riwayat dispensasi dibuat ulang di 40_layanan.sql).
  UPDATE hak_akses_kartu_ujian SET status_akses = 'BLOCKED', jenis_desain_kartu = 'NONE', batas_waktu_sementara = NULL
  WHERE id_siswa IN (v_tung, v_disp) AND status_akses <> 'BLOCKED';

  SELECT string_agg(coalesce(h.status_akses, '(tidak ada)'), ' / ' ORDER BY c.peran) INTO v_status
  FROM _cerita c LEFT JOIN hak_akses_kartu_ujian h ON h.id_siswa = c.id_siswa
       AND h.id_periode_ujian = (SELECT id FROM periode_ujian WHERE is_active LIMIT 1)
  WHERE c.peran IN ('DISPENSASI', 'TUNGGAKAN');
  RAISE NOTICE 'BLOK 6b: kartu DISPENSASI / TUNGGAKAN = %', v_status;
EXCEPTION WHEN OTHERS THEN
  RAISE WARNING 'BLOK 6b (SPP tunggakan) gagal: % [%]', SQLERRM, SQLSTATE;
END $$;

-- ═══ BLOK 7: periode input nilai (ADM-17) ═══════════════════════════════════════════════════════════════════════
-- HARIAN dan KOKURIKULER terbuka, STS sudah ditutup (riwayat), SAS terbuka mulai 23 November. Tanpa jadwal periode, input tetap
-- terbuka; dengan jadwal, input di luar periode ditolak (admin boleh dengan alasan koreksi).
DO $$ BEGIN
  INSERT INTO periode_input_nilai (id, id_semester, id_rombel, jenis, mulai, selesai, dibuat_oleh)
  SELECT pg_temp.uid('demo:periode_input:' || v.jenis || ':' || s.id), s.id, NULL, v.jenis,
         (v.mulai::timestamp AT TIME ZONE 'Asia/Jakarta'), (v.selesai::timestamp AT TIME ZONE 'Asia/Jakarta'),
         (SELECT u.id FROM schema_yayasan.users u JOIN _p p ON u.username = p.kode || '.admin')
  FROM semester s,
       (VALUES ('HARIAN',      DATE '2026-07-13', DATE '2026-12-20'),
               ('STS',         DATE '2026-10-05', DATE '2026-10-25'),
               ('SAS',         DATE '2026-11-23', DATE '2026-12-20'),
               ('KOKURIKULER', DATE '2026-11-23', DATE '2026-12-20')) AS v(jenis, mulai, selesai)
  WHERE s.is_active
    AND NOT EXISTS (SELECT 1 FROM periode_input_nilai x WHERE x.id_semester = s.id AND x.jenis = v.jenis AND x.id_rombel IS NULL);
EXCEPTION WHEN OTHERS THEN
  RAISE WARNING 'BLOK 7 (periode input nilai) gagal: % [%]', SQLERRM, SQLSTATE;
END $$;

-- ═══ BLOK 8: ekstrakurikuler dan pengaturan cetak rapor ═════════════════════════════════════════════════════════
DO $$ BEGIN
  INSERT INTO ekstrakurikuler (id, nama, is_wajib, id_pembina)
  SELECT pg_temp.uid('demo:ekskul:' || v.nama), v.nama, v.wajib,
         (SELECT g.id FROM guru g JOIN schema_yayasan.users u ON u.id = g.id_user
           WHERE u.username = (SELECT kode FROM _p) || '.guru' || lpad(v.pembina::text, 3, '0'))
  FROM (VALUES ('Pramuka', true, 9), ('Paskibra', false, 10), ('Futsal', false, 11),
               ('Robotika', false, 12), ('Rohani Islam', false, 8), ('Rohani Kristen', false, 7)) AS v(nama, wajib, pembina)
  ON CONFLICT DO NOTHING;

  INSERT INTO pengaturan_cetak_rapor (id_semester, tempat_cetak, tanggal_cetak, pakai_watermark)
  SELECT s.id, 'Medan', DATE '2026-12-19', false FROM semester s WHERE s.is_active
  ON CONFLICT (id_semester) DO NOTHING;
EXCEPTION WHEN OTHERS THEN
  RAISE WARNING 'BLOK 8 (ekskul dan cetak rapor) gagal: % [%]', SQLERRM, SQLSTATE;
END $$;

-- ═══ RINGKASAN ══════════════════════════════════════════════════════════════════════════════════════════════════
DO $$
DECLARE r record;
BEGIN
  FOR r IN SELECT peran, nama_rombel FROM _demo ORDER BY peran LOOP
    RAISE NOTICE 'Kelas % = %', r.peran, r.nama_rombel;
  END LOOP;
  FOR r IN SELECT a.username, a.nama FROM _akun a ORDER BY a.username LOOP
    RAISE NOTICE '%  ->  %', rpad(r.username, 22), r.nama;
  END LOOP;
  FOR r IN SELECT c.peran, u.username, c.nama FROM _cerita c JOIN siswa sw ON sw.id = c.id_siswa
           JOIN schema_yayasan.users u ON u.id = sw.id_user ORDER BY c.peran LOOP
    RAISE NOTICE '%  ->  % (%)', rpad(r.username, 22), r.nama, r.peran;
  END LOOP;
END $$;
