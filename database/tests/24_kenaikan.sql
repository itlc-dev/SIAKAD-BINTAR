-- database/tests/24_kenaikan.sql (KEP-21 kenaikan otomatis, sprint MVP). Uji untuk database/sql/jenjang/24_kenaikan.sql.
-- Dijalankan sebagai superuser `siakad`: fixture memakai tabel dan fungsi pg_temp, padahal siakad_app tidak punya hak TEMP (BUG-024).
-- Hak aplikasi diuji di bagian D dengan SET LOCAL ROLE siakad_app (D1 hak EXECUTE, D2 alur trigger). Satu transaksi, ROLLBACK.
-- Prasyarat: db:deploy + seed sintetis (schema_smktr punya rombel tingkat 10-12 di semester ganjil dan genap 2026/2027).
--   docker exec -i -e PGOPTIONS="-c search_path=schema_smktr" siakad-dev-postgres-1 \
--     psql -U siakad -d siakad_dev -v ON_ERROR_STOP=1 -f - < database/tests/24_kenaikan.sql
BEGIN;

CREATE FUNCTION pg_temp.cek(p_nama text, p_ok boolean, p_rinci text DEFAULT '') RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  IF p_ok THEN RAISE NOTICE 'LULUS  %', p_nama;
  ELSE RAISE EXCEPTION 'GAGAL  % %', p_nama, p_rinci; END IF;
END $$;

-- ─── Fixture: siswa dari rombel ganjil tingkat 10 dan 12 ────────────────────────────────────────────────────────────────
CREATE TEMP TABLE f AS
SELECT
  (SELECT id FROM semester WHERE semester_ke = 1 AND is_active)                                                    AS sem1,
  (SELECT s2.id FROM semester s2 JOIN semester s1 ON s1.id_tahun_ajaran = s2.id_tahun_ajaran AND s1.is_active
    WHERE s2.semester_ke = 2)                                                                                     AS sem2,
  (SELECT r.id FROM rombel r JOIN kelas k ON k.id = r.id_kelas JOIN semester s ON s.id = r.id_semester AND s.is_active
    WHERE k.tingkat = '10' ORDER BY r.nama_rombel LIMIT 1)                                                         AS r10,
  (SELECT r.id FROM rombel r JOIN kelas k ON k.id = r.id_kelas JOIN semester s ON s.id = r.id_semester AND s.is_active
    WHERE k.tingkat = '12' ORDER BY r.nama_rombel LIMIT 1)                                                         AS r12;

CREATE TEMP TABLE s AS
SELECT x.no, x.id_siswa FROM (
  SELECT row_number() OVER (ORDER BY p.nomor_urut, p.id_siswa) AS no, p.id_siswa
  FROM penempatan_siswa p, f WHERE p.id_rombel = f.r10 AND p.status = 'AKTIF') x WHERE x.no <= 3
UNION ALL
SELECT 12, (SELECT p.id_siswa FROM penempatan_siswa p, f WHERE p.id_rombel = f.r12 AND p.status = 'AKTIF' ORDER BY p.nomor_urut LIMIT 1);

CREATE FUNCTION pg_temp.sis(n int) RETURNS uuid LANGUAGE sql AS $$ SELECT id_siswa FROM s WHERE no = n $$;
CREATE FUNCTION pg_temp.rombel_aktif(p uuid) RETURNS uuid LANGUAGE sql AS $$
  SELECT id_rombel FROM penempatan_siswa WHERE id_siswa = p AND status = 'AKTIF' $$;
CREATE FUNCTION pg_temp.setujui(p_siswa uuid, p_sem uuid, p_rombel uuid, p_keputusan varchar, p_status varchar DEFAULT 'DISETUJUI')
RETURNS void LANGUAGE sql AS $$
  INSERT INTO rapor_catatan (id_siswa, id_semester, id_rombel, keputusan, status_rapor, sakit, izin, alpha, kondisi_kesehatan, is_locked)
  VALUES (p_siswa, p_sem, p_rombel, p_keputusan, p_status, 0, 0, 0, '{}', p_status = 'DISETUJUI')
  ON CONFLICT (id_siswa, id_semester) DO UPDATE SET keputusan = EXCLUDED.keputusan, status_rapor = EXCLUDED.status_rapor $$;

SELECT pg_temp.cek('F0 fixture lengkap (2 semester, rombel 10 dan 12, 4 siswa)',
  (SELECT sem1 IS NOT NULL AND sem2 IS NOT NULL AND r10 IS NOT NULL AND r12 IS NOT NULL FROM f) AND (SELECT count(*) = 4 FROM s WHERE id_siswa IS NOT NULL));

-- ─── A. Ganjil: K-14 Opsi 1 (BUG-053) -> setujui rapor TIDAK langsung memindahkan siswa; pemindahan lewat sp_kenaikan_otomatis ──
CREATE TEMP TABLE jml AS SELECT (SELECT jumlah_siswa FROM rombel, f WHERE rombel.id = f.r10) AS r10_awal;
SELECT pg_temp.setujui(pg_temp.sis(2), sem1, r10, NULL, 'DRAFT') FROM f;
SELECT pg_temp.cek('A1 rapor DRAFT tidak memindahkan siswa', pg_temp.rombel_aktif(pg_temp.sis(2)) = (SELECT r10 FROM f));

SELECT pg_temp.setujui(pg_temp.sis(n), sem1, r10, NULL) FROM f, generate_series(1, 3) n;
SELECT pg_temp.setujui(pg_temp.sis(12), sem1, r12, NULL) FROM f;
SELECT pg_temp.cek('A1b BUG-053 (K-14 Opsi 1): rapor ganjil DISETUJUI TIDAK memindahkan siswa sebelum Naik Semester',
  (SELECT bool_and(pg_temp.rombel_aktif(pg_temp.sis(n)) = f.r10) FROM f, generate_series(1, 3) n)
  AND pg_temp.rombel_aktif(pg_temp.sis(12)) = (SELECT r12 FROM f));

-- Jalankan kenaikan serentak (dipanggil sp_naik_semester saat Naik Semester).
SELECT sp_kenaikan_otomatis(sem1) FROM f;
SELECT pg_temp.cek('A2 setelah sp_kenaikan_otomatis: siswa AKTIF di rombel genap kelas yang sama',
  (SELECT bool_and(r.id_semester = f.sem2 AND r.id_kelas = (SELECT id_kelas FROM rombel WHERE id = f.r10)
                   AND r.nama_rombel = (SELECT nama_rombel FROM rombel WHERE id = f.r10))
   FROM f, generate_series(1, 3) n JOIN rombel r ON r.id = pg_temp.rombel_aktif(pg_temp.sis(n))));
SELECT pg_temp.cek('A3 penempatan ganjil menjadi SELESAI, tepat satu penempatan AKTIF per siswa',
  (SELECT bool_and((SELECT count(*) FROM penempatan_siswa p WHERE p.id_siswa = s.id_siswa AND p.status = 'AKTIF') = 1) FROM s)
  AND (SELECT status FROM penempatan_siswa, f WHERE id_siswa = pg_temp.sis(1) AND id_rombel = f.r10) = 'SELESAI');
SELECT pg_temp.cek('A4 jumlah_siswa rombel asal berkurang 3 (trigger penjaga)',
  (SELECT jumlah_siswa FROM rombel, f WHERE rombel.id = f.r10) = (SELECT r10_awal - 3 FROM jml));
SELECT pg_temp.cek('A5 idempoten: diproses ulang = SUDAH', (SELECT sp_naikkan_siswa(pg_temp.sis(1), sem1) ->> 'status' FROM f) = 'SUDAH');

-- BUG-082 (ACC-3): rombel genap hasil kenaikan otomatis ikut mendapat jadwal semester ganjil.
SELECT pg_temp.cek('A6 rombel genap mendapat jadwal yang sama dengan rombel ganjil (jumlah, hari + jam_ke, dan guru); slot memakai baris semester genap',
  (SELECT a.n > 0 AND a.n = b.n AND a.slot = b.slot AND a.guru = b.guru AND b.slot_semester_benar
   FROM (SELECT count(*) AS n, array_agg(sj.hari || '-' || sj.jam_ke ORDER BY sj.hari, sj.jam_ke) AS slot, array_agg(j.id_guru::text ORDER BY sj.hari, sj.jam_ke) AS guru
         FROM jadwal_pelajaran j JOIN slot_jam sj ON sj.id = j.id_slot_jam, f WHERE j.id_rombel = f.r10) a,
        (SELECT count(*) AS n, array_agg(sj.hari || '-' || sj.jam_ke ORDER BY sj.hari, sj.jam_ke) AS slot, array_agg(j.id_guru::text ORDER BY sj.hari, sj.jam_ke) AS guru,
                bool_and(sj.id_semester = j.id_semester) AS slot_semester_benar
         FROM jadwal_pelajaran j JOIN slot_jam sj ON sj.id = j.id_slot_jam WHERE j.id_rombel = pg_temp.rombel_aktif(pg_temp.sis(1))) b));
-- Rombel genap lain (yang tidak dilalui kenaikan di atas) belum berjadwal: salin manual mengisinya, lalu diulang tidak menambah lagi (idempoten).
CREATE TEMP TABLE sj AS SELECT (sp_salin_jadwal_semester(sem1, sem2) ->> 'jadwal')::int AS pertama FROM f;
SELECT pg_temp.cek('A7 sp_salin_jadwal_semester mengisi rombel genap yang kosong, dan aman diulang (kedua kali 0 jadwal baru)',
  (SELECT pertama > 0 FROM sj) AND (SELECT (sp_salin_jadwal_semester(sem1, sem2) ->> 'jadwal')::int = 0 FROM f));
DO $$ BEGIN
  PERFORM sp_salin_jadwal_semester((SELECT sem1 FROM f), (SELECT sem1 FROM f));
  RAISE EXCEPTION 'GAGAL  A7b semester sama tidak ditolak';
EXCEPTION WHEN sqlstate 'BT422' THEN RAISE NOTICE 'LULUS  A7b salin jadwal ke semester yang sama ditolak BT422';
END $$;

-- ─── B. Genap: NAIK / TINGGAL / tanpa keputusan / LULUS ────────────────────────────────────────────────────────────────
CREATE TEMP TABLE r2 AS SELECT pg_temp.rombel_aktif(pg_temp.sis(1)) AS r10g, pg_temp.rombel_aktif(pg_temp.sis(12)) AS r12g;
SELECT pg_temp.setujui(pg_temp.sis(1), sem2, r10g, 'NAIK') FROM f, r2;
SELECT pg_temp.setujui(pg_temp.sis(2), sem2, r10g, 'TINGGAL') FROM f, r2;
SELECT pg_temp.setujui(pg_temp.sis(3), sem2, r10g, NULL) FROM f, r2;
SELECT pg_temp.setujui(pg_temp.sis(12), sem2, r12g, 'LULUS') FROM f, r2;

SELECT pg_temp.cek('B1 tahun ajaran berikutnya belum ada -> siswa NAIK tetap di rombel genap (MENUNGGU_SEMESTER)',
  pg_temp.rombel_aktif(pg_temp.sis(1)) = (SELECT r10g FROM r2)
  AND (SELECT sp_naikkan_siswa(pg_temp.sis(1), sem2) ->> 'status' FROM f) = 'MENUNGGU_SEMESTER');
SELECT sp_kenaikan_otomatis(sem2) FROM f;
SELECT pg_temp.cek('B2 LULUS di tingkat akhir (12) setelah kenaikan serentak: status_siswa LULUS, tanpa penempatan AKTIF',
  (SELECT status_siswa FROM siswa WHERE id = pg_temp.sis(12)) = 'LULUS' AND pg_temp.rombel_aktif(pg_temp.sis(12)) IS NULL);

-- Admin membuat tahun ajaran baru + semester ganjil -> siswa belum pindah sampai Naik Semester (sp_kenaikan_otomatis).
INSERT INTO tahun_ajaran (kode, nama, tgl_mulai, tgl_selesai, is_active) VALUES ('2027/2028', 'Tahun Ajaran 2027/2028', '2027-07-12', '2028-06-30', false);
INSERT INTO semester (id_tahun_ajaran, semester_ke, nama, tgl_mulai, tgl_selesai, is_active)
SELECT id, 1, 'Semester Ganjil', '2027-07-12', '2027-12-20', false FROM tahun_ajaran WHERE kode = '2027/2028';
CREATE TEMP TABLE f3 AS SELECT s.id AS sem3 FROM semester s JOIN tahun_ajaran ta ON ta.id = s.id_tahun_ajaran WHERE ta.kode = '2027/2028';
SELECT pg_temp.cek('B2b BUG-053: membuat semester baru tidak memindahkan siswa otomatis sebelum Naik Semester',
  pg_temp.rombel_aktif(pg_temp.sis(1)) = (SELECT r10g FROM r2));
SELECT sp_kenaikan_otomatis(sem2) FROM f;

SELECT pg_temp.cek('B3 NAIK -> rombel kelas tingkat 11 (program sama) di semester ganjil tahun ajaran baru, dibuat otomatis',
  (SELECT r.id_semester = f3.sem3 AND k.tingkat = '11'
          AND k.program_keahlian IS NOT DISTINCT FROM (SELECT k0.program_keahlian FROM rombel r0 JOIN kelas k0 ON k0.id = r0.id_kelas, f WHERE r0.id = f.r10)
          AND r.nama_rombel ~ '^11' AND r.id_kurikulum IS NOT NULL
          AND r.id_wali_kelas IS NOT DISTINCT FROM (SELECT g.id FROM rombel r0 JOIN guru g ON g.id = r0.id_wali_kelas AND g.is_active AND g.deleted_at IS NULL, f WHERE r0.id = f.r10)
   FROM f3, rombel r JOIN kelas k ON k.id = r.id_kelas WHERE r.id = pg_temp.rombel_aktif(pg_temp.sis(1))));
SELECT pg_temp.cek('B4 TINGGAL -> rombel kelas yang sama (tingkat 10) di tahun ajaran baru',
  (SELECT r.id_semester = f3.sem3 AND r.id_kelas = (SELECT id_kelas FROM rombel, f WHERE rombel.id = f.r10)
   FROM f3, rombel r WHERE r.id = pg_temp.rombel_aktif(pg_temp.sis(2))));
SELECT pg_temp.cek('B5 keputusan kosong -> tidak dipindah (menunggu keputusan)', pg_temp.rombel_aktif(pg_temp.sis(3)) = (SELECT r10g FROM r2));

-- Putaran 4: fixture menandai rapor_catatan terkunci (is_locked) tanpa keputusan. Di sini pemilik tabel mengisi keputusan lalu
-- menjalankan sp_kenaikan_otomatis untuk memverifikasi siswa 3 ikut masuk rombel NAIK yang sama.
ALTER TABLE rapor_catatan DISABLE TRIGGER trg_guard_locked;
UPDATE rapor_catatan SET keputusan = 'NAIK' WHERE id_siswa = pg_temp.sis(3) AND id_semester = (SELECT sem2 FROM f);
ALTER TABLE rapor_catatan ENABLE TRIGGER trg_guard_locked;
SELECT sp_kenaikan_otomatis(sem2) FROM f;
SELECT pg_temp.cek('B6 keputusan diisi lalu sp_kenaikan_otomatis dijalankan -> dipindah ke rombel yang sama dengan siswa NAIK lain',
  pg_temp.rombel_aktif(pg_temp.sis(3)) = pg_temp.rombel_aktif(pg_temp.sis(1)));
SELECT pg_temp.cek('B7 nomor urut di rombel tujuan unik dan berurutan',
  (SELECT count(DISTINCT nomor_urut) = count(*) AND min(nomor_urut) = 1 FROM penempatan_siswa WHERE id_rombel = pg_temp.rombel_aktif(pg_temp.sis(1))));
SELECT pg_temp.cek('B8 jumlah_siswa rombel tujuan = penempatan AKTIF',
  (SELECT jumlah_siswa = (SELECT count(*) FROM penempatan_siswa p WHERE p.id_rombel = r.id AND p.status = 'AKTIF')
   FROM rombel r WHERE r.id = pg_temp.rombel_aktif(pg_temp.sis(1))));

-- ─── C. Fungsi blueprint tetap jalan ───────────────────────────────────────────────────────────────────────────────────
-- sp_salin_rombel_semester menolak semester tujuan yang sudah punya rombel (BT409).
DO $$ BEGIN
  PERFORM sp_salin_rombel_semester((SELECT sem1 FROM f), (SELECT sem2 FROM f));
  RAISE EXCEPTION 'GAGAL  C1 salin tidak ditolak';
EXCEPTION WHEN sqlstate 'BT409' THEN RAISE NOTICE 'LULUS  C1 salin semester ke semester yang sudah berisi rombel ditolak BT409';
END $$;

-- Salin rombel ke semester kosong (tahun ajaran baru, genap) berjalan tanpa tabel sementara.
INSERT INTO semester (id_tahun_ajaran, semester_ke, nama, tgl_mulai, tgl_selesai, is_active)
SELECT id, 2, 'Semester Genap', '2028-01-03', '2028-06-20', false FROM tahun_ajaran WHERE kode = '2027/2028';
SELECT pg_temp.cek('C2 sp_salin_rombel_semester menyalin rombel dan anggota semester ganjil baru ke genap baru',
  (SELECT (sp_salin_rombel_semester(f3.sem3, s.id) ->> 'siswa')::int >= 3 FROM f3, semester s JOIN tahun_ajaran ta ON ta.id = s.id_tahun_ajaran
   WHERE ta.kode = '2027/2028' AND s.semester_ke = 2));

-- ─── E. Keputusan menurut semester dan tingkat (ACC-2: BUG-083, BUG-084) ───────────────────────────────────────────────
CREATE FUNCTION pg_temp.galat(p_sql text) RETURNS text LANGUAGE plpgsql AS $$
BEGIN EXECUTE p_sql; RETURN 'OK'; EXCEPTION WHEN OTHERS THEN RETURN SQLSTATE || ': ' || SQLERRM; END $$;
SELECT pg_temp.cek('E1 Ganjil dengan keputusan ditolak BT422',
  pg_temp.galat(format('SELECT fn_cek_keputusan(%L, %L, ''NAIK'')', (SELECT r10 FROM f), (SELECT sem1 FROM f))) LIKE 'BT422:%semester Genap%');
SELECT pg_temp.cek('E2 LULUS di kelas bukan akhir ditolak BT422',
  pg_temp.galat(format('SELECT fn_cek_keputusan(%L, %L, ''LULUS'')', (SELECT r10 FROM f), (SELECT sem2 FROM f))) LIKE 'BT422:%hanya untuk kelas akhir%');
SELECT pg_temp.cek('E3 NAIK di kelas akhir ditolak BT422',
  pg_temp.galat(format('SELECT fn_cek_keputusan(%L, %L, ''NAIK'')', (SELECT r12 FROM f), (SELECT sem2 FROM f))) LIKE 'BT422:%kelas akhir%');
SELECT pg_temp.cek('E4 pilihan sah lolos: NAIK/TINGGAL (bukan akhir), LULUS/TINGGAL (akhir), NULL di mana pun',
  pg_temp.galat(format('SELECT fn_cek_keputusan(%L, %L, ''NAIK'')', (SELECT r10 FROM f), (SELECT sem2 FROM f))) = 'OK'
  AND pg_temp.galat(format('SELECT fn_cek_keputusan(%L, %L, ''TINGGAL'')', (SELECT r10 FROM f), (SELECT sem2 FROM f))) = 'OK'
  AND pg_temp.galat(format('SELECT fn_cek_keputusan(%L, %L, ''LULUS'')', (SELECT r12 FROM f), (SELECT sem2 FROM f))) = 'OK'
  AND pg_temp.galat(format('SELECT fn_cek_keputusan(%L, %L, ''TINGGAL'')', (SELECT r12 FROM f), (SELECT sem2 FROM f))) = 'OK'
  AND pg_temp.galat(format('SELECT fn_cek_keputusan(%L, %L, NULL)', (SELECT r10 FROM f), (SELECT sem1 FROM f))) = 'OK');
-- Trigger pada rapor_catatan: siswa dari rombel 10 yang belum punya catatan.
CREATE TEMP TABLE e AS
SELECT p.id_siswa FROM penempatan_siswa p, f WHERE p.id_rombel = f.r10 AND p.id_siswa NOT IN (SELECT id_siswa FROM s) ORDER BY p.id_siswa LIMIT 1;
SELECT pg_temp.cek('E5 trigger: catatan baru Genap dengan LULUS di kelas 10 ditolak BT422',
  pg_temp.galat(format('INSERT INTO rapor_catatan (id_siswa, id_semester, id_rombel, keputusan) SELECT e.id_siswa, f.sem2, %L, ''LULUS'' FROM e, f', (SELECT r10g FROM r2))) LIKE 'BT422:%');
SELECT pg_temp.cek('E6 trigger: catatan baru Ganjil dengan NAIK ditolak BT422',
  pg_temp.galat(format('INSERT INTO rapor_catatan (id_siswa, id_semester, id_rombel, keputusan) SELECT e.id_siswa, f.sem1, f.r10, ''NAIK'' FROM e, f')) LIKE 'BT422:%');
SELECT pg_temp.cek('E7 trigger: catatan baru Genap dengan NAIK di kelas 10 berhasil',
  pg_temp.galat(format('INSERT INTO rapor_catatan (id_siswa, id_semester, id_rombel, keputusan) SELECT e.id_siswa, f.sem2, %L, ''NAIK'' FROM e, f', (SELECT r10g FROM r2))) = 'OK');

-- ─── F. Batas kehadiran rapor (ACC-2: BUG-087) ───────────────────────────────────────────────────────────────────────────
SELECT pg_temp.cek('F1 fn_hari_semester menghitung Senin-Sabtu: Genap 2026/2027 (2027-01-04 s.d. 2027-06-19) = 144 hari',
  (SELECT fn_hari_semester(sem2) FROM f) = (SELECT count(*)::int FROM semester s, generate_series(s.tgl_mulai::timestamp, s.tgl_selesai::timestamp, interval '1 day') d
                                           WHERE s.id = (SELECT sem2 FROM f) AND extract(isodow FROM d) <= 6));
SELECT pg_temp.cek('F2 sakit + izin + alpha melebihi hari semester ditolak BT422',
  pg_temp.galat(format('UPDATE rapor_catatan SET sakit = 366, izin = 366, alpha = 366 WHERE id_siswa = %L AND id_semester = %L', (SELECT id_siswa FROM e), (SELECT sem2 FROM f))) LIKE 'BT422:%melebihi jumlah hari semester%');
SELECT pg_temp.cek('F3 tepat sebesar hari semester lolos',
  pg_temp.galat(format('UPDATE rapor_catatan SET sakit = %s, izin = 0, alpha = 0 WHERE id_siswa = %L AND id_semester = %L', (SELECT fn_hari_semester(sem2) FROM f), (SELECT id_siswa FROM e), (SELECT sem2 FROM f))) = 'OK');

-- ─── D. Hak aplikasi dan alur K-14 penuh sebagai siakad_app (BUG-053, BUG-112, BUG-114) ─────────────────────────────────
SELECT pg_temp.cek('D1 siakad_app punya EXECUTE semua fungsi kenaikan dan naik semester',
  (SELECT bool_and(has_function_privilege('siakad_app', f::regprocedure, 'EXECUTE')) FROM unnest(ARRAY[
     'sp_kenaikan_kelas(uuid,uuid,uuid)', 'sp_salin_rombel_semester(uuid,uuid)', 'sp_naikkan_siswa(uuid,uuid)', 'sp_kenaikan_otomatis(uuid)',
     'fn_kelas_naik(uuid)', 'fn_rombel_tujuan(uuid,uuid,uuid)', 'fn_tingkat_akhir()', 'fn_fase_tingkat(integer)',
     'fn_cek_keputusan(uuid,uuid,character varying)', 'fn_hari_semester(uuid)',
     'fn_semester_berikutnya(uuid)', 'fn_semester_lampau(uuid)', 'fn_kesiapan_naik_semester()', 'sp_naik_semester(uuid)']) f));

CREATE TEMP TABLE admin_u AS
SELECT u.id FROM schema_yayasan.users u WHERE u.username = lower(replace(current_schema(), 'schema_', '')) || '.admin' LIMIT 1;
GRANT SELECT ON admin_u, f, f3 TO siakad_app;
SELECT set_config('app.actor_id', (SELECT id::text FROM admin_u), true),
       set_config('app.actor_roles', 'ADMIN_JENJANG', true),
       set_config('app.actor_ip', '127.0.0.1', true);

SET LOCAL ROLE siakad_app;
-- G1: masih ada siswa aktif tanpa rapor DISETUJUI di sem1 -> kesiapan siap=false, sp_naik_semester ditolak BT422.
SELECT pg_temp.cek('G1 BUG-112: sp_naik_semester ditolak BT422 bila masih ada rapor siswa aktif yang belum DISETUJUI',
  (SELECT NOT (fn_kesiapan_naik_semester() ->> 'siap')::boolean)
  AND pg_temp.galat(format('SELECT sp_naik_semester(%L)', (SELECT sem2 FROM f))) LIKE 'BT422:%belum disetujui%');
-- G2: melompati semester (langsung ke sem3) ditolak BT409.
SELECT pg_temp.cek('G2 BUG-112: melompati semester ditolak BT409',
  pg_temp.galat(format('SELECT sp_naik_semester(%L)', (SELECT sem3 FROM f3))) LIKE 'BT409:%tepat berikutnya%');

-- Setujui seluruh siswa aktif tersisa di sem1 (sebagai pemilik fixture), lalu naik semester sebagai siakad_app.
RESET ROLE;
INSERT INTO rapor_catatan (id_siswa, id_semester, id_rombel, status_rapor, sakit, izin, alpha, kondisi_kesehatan, is_locked)
SELECT ps.id_siswa, f.sem1, ps.id_rombel, 'DISETUJUI', 0, 0, 0, '{}', true
FROM penempatan_siswa ps
JOIN rombel r ON r.id = ps.id_rombel
JOIN siswa sw ON sw.id = ps.id_siswa AND sw.deleted_at IS NULL AND sw.status_siswa = 'AKTIF'
CROSS JOIN f
WHERE r.id_semester = f.sem1 AND ps.status = 'AKTIF'
  AND NOT EXISTS (SELECT 1 FROM rapor_catatan rc WHERE rc.id_siswa = ps.id_siswa AND rc.id_semester = f.sem1 AND rc.status_rapor = 'DISETUJUI')
ON CONFLICT (id_siswa, id_semester) DO UPDATE SET status_rapor = 'DISETUJUI', is_locked = true;

SET LOCAL ROLE siakad_app;
SELECT pg_temp.cek('G3 BUG-112 + BUG-053: setelah seluruh rapor DISETUJUI, sp_naik_semester(sem2) berhasil dan memindahkan seluruh siswa serentak',
  (SELECT (fn_kesiapan_naik_semester() ->> 'siap')::boolean)
  AND (SELECT (sp_naik_semester(sem2) ->> 'id_semester_baru')::uuid = sem2 FROM f));
SELECT pg_temp.cek('G3b sem2 kini aktif, sem1 nonaktif, 0 penempatan AKTIF tersisa di sem1',
  (SELECT is_active FROM semester WHERE id = (SELECT sem2 FROM f))
  AND NOT (SELECT is_active FROM semester WHERE id = (SELECT sem1 FROM f))
  AND (SELECT count(*) FROM penempatan_siswa ps JOIN rombel r ON r.id = ps.id_rombel WHERE r.id_semester = (SELECT sem1 FROM f) AND ps.status = 'AKTIF') = 0);

-- G4: mundur ke sem1 ditolak baik lewat sp_naik_semester maupun lewat UPDATE semester langsung.
SELECT pg_temp.cek('G4 BUG-112: mundur ke semester sebelumnya ditolak BT409 (sp_naik_semester dan UPDATE langsung)',
  pg_temp.galat(format('SELECT sp_naik_semester(%L)', (SELECT sem1 FROM f))) LIKE 'BT409:%satu arah%'
  AND pg_temp.galat(format('UPDATE semester SET is_active = false WHERE id = %L; UPDATE semester SET is_active = true WHERE id = %L', (SELECT sem2 FROM f), (SELECT sem1 FROM f))) LIKE 'BT409:%satu arah%');

-- G5: BUG-114 -> data semester lampau (sem1) terkunci baca saja (BT423) di semua tabel operasional.
SELECT pg_temp.cek('G5 BUG-114: fn_semester_lampau(sem1) = true, fn_semester_lampau(sem2) = false',
  fn_semester_lampau((SELECT sem1 FROM f)) AND NOT fn_semester_lampau((SELECT sem2 FROM f)));
SELECT pg_temp.cek('G5b BUG-114: ubah nilai, jadwal, pengampu, dan penempatan di semester lampau ditolak BT423',
  pg_temp.galat(format('UPDATE penilaian_sumatif SET nilai = nilai WHERE id_semester = %L', (SELECT sem1 FROM f))) LIKE 'BT423:%terkunci baca saja%'
  AND pg_temp.galat(format('DELETE FROM jadwal_pelajaran WHERE id_semester = %L', (SELECT sem1 FROM f))) LIKE 'BT423:%terkunci baca saja%'
  AND pg_temp.galat(format('UPDATE pengampu_mapel SET is_active = false WHERE id_semester = %L', (SELECT sem1 FROM f))) LIKE 'BT423:%terkunci baca saja%'
  AND pg_temp.galat(format('UPDATE penempatan_siswa SET status = ''KELUAR'' WHERE id_rombel = %L', (SELECT r10 FROM f))) LIKE 'BT423:%terkunci baca saja%');
RESET ROLE;
SELECT pg_temp.cek('G6 audit_log mencatat NAIK_SEMESTER',
  EXISTS (SELECT 1 FROM schema_yayasan.audit_log a, f WHERE a.aksi = 'NAIK_SEMESTER' AND a.id_record_target = f.sem2));

\echo '=== UJI KENAIKAN & K-14 NAIK SEMESTER: SEMUA LULUS (transaksi dibatalkan) ==='
ROLLBACK;
