-- database/tests/20_rapor.sql (F4-09, F5-01, F3-07; sprint MVP Putaran 3). Uji untuk database/sql/jenjang/20_rapor.sql,
-- 25_periode_input.sql, 35_audit.sql. Vektor dari spesifikasi-msbd/04-SQL-RAPOR-KURIKULUM.md §6 (Excel SD sheet S1/M1).
-- Fixture dibuat sebagai superuser (mapel, LM, TP, pengampu khusus uji); pemanggilan fungsi dan penulisan nilai dijalankan sebagai
-- siakad_app (SET LOCAL ROLE) supaya hak EXECUTE, privilese kolom, dan konteks aktor ikut teruji. Satu transaksi, ROLLBACK.
-- Prasyarat: db:deploy + seed sintetis (schema_smp: rombel Merdeka semester aktif, konfigurasi_bobot_nilai, interval_predikat,
-- template_deskripsi INTRA).
--   docker exec -i -e PGOPTIONS="-c search_path=schema_smp" siakad-dev-postgres-1 \
--     psql -U siakad -d siakad_dev -v ON_ERROR_STOP=1 -f - < database/tests/20_rapor.sql
-- Tidak diuji di sini: kasus §6 no. 11 (dua sesi bersamaan -> BT409) butuh dua koneksi; advisory lock dalam satu sesi re-entrant.
BEGIN;

CREATE FUNCTION pg_temp.cek(p_nama text, p_ok boolean, p_rinci text DEFAULT '') RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  IF p_ok THEN RAISE NOTICE 'LULUS  %', p_nama;
  ELSE RAISE EXCEPTION 'GAGAL  % %', p_nama, p_rinci; END IF;
END $$;

-- SQLSTATE dari satu pernyataan, atau 'OK'. Dipakai untuk kasus yang harus ditolak.
CREATE FUNCTION pg_temp.galat(p_sql text) RETURNS text LANGUAGE plpgsql AS $$
BEGIN
  EXECUTE p_sql;
  RETURN 'OK';
EXCEPTION WHEN OTHERS THEN RETURN SQLSTATE;
END $$;

-- ─── Fixture ──────────────────────────────────────────────────────────────────────────────────────────────────────────
-- Rombel Merdeka semester aktif + satu siswa aktif beragama sama dengan mapel umum (mapel uji tanpa untuk_agama).
CREATE TEMP TABLE f AS
SELECT r.id AS rombel, r.id_semester AS sem, k.tingkat, r.id_wali_kelas AS guru,
       (SELECT ps.id_siswa FROM penempatan_siswa ps WHERE ps.id_rombel = r.id AND ps.status = 'AKTIF' ORDER BY ps.nomor_urut LIMIT 1) AS siswa,
       gen_random_uuid() AS mapel, gen_random_uuid() AS lm1, gen_random_uuid() AS lm2, gen_random_uuid() AS pm
FROM rombel r
JOIN semester s ON s.id = r.id_semester AND s.is_active
JOIN kelas k ON k.id = r.id_kelas
JOIN schema_yayasan.kurikulum ku ON ku.id = r.id_kurikulum AND ku.jenis_penilaian = 'MERDEKA'
WHERE r.id_wali_kelas IS NOT NULL
ORDER BY r.nama_rombel LIMIT 1;

INSERT INTO mata_pelajaran (id, kode_mapel, nama_mapel, kelompok_mapel, tingkat)
SELECT mapel, 'UJI-RAPOR', 'Mapel Uji Rapor', 'UMUM', tingkat FROM f;
INSERT INTO lingkup_materi (id, id_mata_pelajaran, kode_lm, nama_lingkup_materi, urutan, tingkat)
SELECT lm1, mapel, 'LM1', 'Lingkup Materi 1', 1, tingkat FROM f UNION ALL
SELECT lm2, mapel, 'LM2', 'Lingkup Materi 2', 2, tingkat FROM f;
-- TP1-TP5 di LM1, TP6-TP9 di LM2 (urutan = nomor TP).
CREATE TEMP TABLE tp AS
SELECT n, gen_random_uuid() AS id, CASE WHEN n <= 5 THEN (SELECT lm1 FROM f) ELSE (SELECT lm2 FROM f) END AS lm,
       (ARRAY[98, 99, 90, 99, 90, 99, 90, 67, 78])[n]::numeric AS nilai
FROM generate_series(1, 9) n;
INSERT INTO tujuan_pembelajaran (id, id_mata_pelajaran, id_lingkup_materi, kode_tp, deskripsi_tp, urutan, tingkat)
SELECT tp.id, f.mapel, tp.lm, 'TP' || tp.n, 'memahami materi nomor ' || tp.n, tp.n, f.tingkat FROM tp, f;
INSERT INTO pengampu_mapel (id, id_guru, id_mata_pelajaran, id_rombel, id_semester) SELECT pm, guru, mapel, rombel, sem FROM f;

CREATE FUNCTION pg_temp.tp(p_n int) RETURNS uuid LANGUAGE sql AS $$ SELECT id FROM tp WHERE n = p_n $$;

SELECT pg_temp.cek('F0 fixture lengkap (rombel Merdeka aktif, wali kelas, siswa, 9 TP)',
  (SELECT rombel IS NOT NULL AND siswa IS NOT NULL AND guru IS NOT NULL FROM f) AND (SELECT count(*) = 9 FROM tp));
SELECT pg_temp.cek('F1 konfigurasi bobot jenjang ada (RATA_LM_SAS bawaan)',
  EXISTS (SELECT 1 FROM konfigurasi_bobot_nilai WHERE id_mata_pelajaran IS NULL));

-- Aktor guru pengampu (konteks seperti TenantPrisma.transaksi). Dipakai trigger audit dan penjaga periode input.
SELECT set_config('app.actor_id', (SELECT g.id_user::text FROM guru g, f WHERE g.id = f.guru), true),
       set_config('app.actor_roles', 'GURU,WALI_KELAS', true),
       set_config('app.actor_ip', '127.0.0.1', true);

GRANT SELECT ON f, tp TO siakad_app;
SET LOCAL ROLE siakad_app;

-- Nilai ditulis siakad_app seperti grid (trg_sumatif_isi_lm mengisi LM dari TP).
INSERT INTO penilaian_sumatif (id_siswa, id_pengampu, id_semester, jenis_sumatif, id_tujuan_pembelajaran, teknik, nilai)
SELECT f.siswa, f.pm, f.sem, 'SLM', tp.id, 'TES', tp.nilai FROM f, tp;
INSERT INTO penilaian_sumatif (id_siswa, id_pengampu, id_semester, jenis_sumatif, teknik, nilai)
SELECT siswa, pm, sem, 'SAS', 'TES', 95 FROM f;

-- ─── A. Vektor Excel, metode RATA_LM_SAS ──────────────────────────────────────────────────────────────────────────────
SELECT pg_temp.cek('A0 sesi berjalan sebagai siakad_app', current_user = 'siakad_app');
SELECT pg_temp.cek('A1 sp_hitung_rapor_rombel: siswa uji dihitung, sisanya belum lengkap, 0 terkunci',
  (SELECT (hasil ->> 'dihitung')::int = 1 AND (hasil ->> 'terkunci')::int = 0
          AND (hasil ->> 'belum_lengkap')::int = (SELECT count(*) - 1 FROM penempatan_siswa ps, f WHERE ps.id_rombel = f.rombel AND ps.status = 'AKTIF')
   FROM (SELECT sp_hitung_rapor_rombel((SELECT pm FROM f), 'SAS') AS hasil) h));
SELECT pg_temp.cek('A2 nilai LM: LM1 = 95,20 dan LM2 = 83,50; NA mentah (95,20 + 83,50 + 95) / 3 = 91,2333',
  (SELECT round(avg(x), 4) = 91.2333 FROM (
     SELECT avg(nilai) AS x FROM penilaian_sumatif s, f WHERE s.id_pengampu = f.pm AND s.jenis_sumatif = 'SLM' GROUP BY s.id_lingkup_materi
     UNION ALL SELECT 95) v)
  AND (SELECT rata_lm = 89.35 AND nilai_sas = 95 AND jumlah_lm = 2 FROM rapor_detail_merdeka d JOIN rapor_intrakurikuler r ON r.id = d.id_rapor, f
       WHERE r.id_siswa = f.siswa AND r.id_mata_pelajaran = f.mapel));
SELECT pg_temp.cek('A3 nilai_akhir_angka = 91,23 (dibulatkan 2 desimal), predikat A, kurikulum MERDEKA',
  EXISTS (SELECT 1 FROM rapor_intrakurikuler r, f WHERE r.id_siswa = f.siswa AND r.id_mata_pelajaran = f.mapel AND r.jenis_rapor = 'SAS'
          AND r.nilai_akhir_angka = 91.23 AND r.predikat = 'A' AND r.jenis_kurikulum = 'MERDEKA'));
SELECT pg_temp.cek('A4 TP tertinggi = TP2 (seri 99 TP2/TP4/TP6, urutan terkecil), TP terendah = TP8 (67)',
  EXISTS (SELECT 1 FROM rapor_detail_merdeka d JOIN rapor_intrakurikuler r ON r.id = d.id_rapor, f
          WHERE r.id_siswa = f.siswa AND r.id_mata_pelajaran = f.mapel
            AND d.id_tp_tertinggi = pg_temp.tp(2) AND d.id_tp_terendah = pg_temp.tp(8)));
SELECT pg_temp.cek('A5 deskripsi dua kalimat tanpa nama siswa (diawali huruf kapital), menyebut TP2 lalu TP8',
  EXISTS (SELECT 1 FROM v_rapor_intrakurikuler v, f WHERE v.id_siswa = f.siswa AND v.id_mata_pelajaran = f.mapel
          AND v.deskripsi_capaian NOT LIKE 'Ananda %'
          AND v.deskripsi_capaian LIKE 'Menunjukkan %nomor 2.' || E'\n' || 'Sudah %nomor 8.'),
  (SELECT v.deskripsi_capaian FROM v_rapor_intrakurikuler v, f WHERE v.id_siswa = f.siswa AND v.id_mata_pelajaran = f.mapel));

-- ─── B. Hitung ulang tidak menyentuh deskripsi custom; idempoten ───────────────────────────────────────────────────────
UPDATE rapor_intrakurikuler r SET deskripsi_capaian_custom = 'Catatan wali kelas' FROM f
WHERE r.id_siswa = f.siswa AND r.id_mata_pelajaran = f.mapel;
SELECT sp_hitung_rapor_rombel((SELECT pm FROM f), 'SAS');
SELECT pg_temp.cek('B1 hitung ulang: deskripsi custom tetap, satu baris rapor, view memakai deskripsi custom',
  (SELECT count(*) = 1 AND bool_and(deskripsi_capaian_custom = 'Catatan wali kelas') FROM rapor_intrakurikuler r, f
   WHERE r.id_siswa = f.siswa AND r.id_mata_pelajaran = f.mapel)
  AND EXISTS (SELECT 1 FROM v_rapor_intrakurikuler v, f WHERE v.id_siswa = f.siswa AND v.id_mata_pelajaran = f.mapel
              AND v.deskripsi_capaian = 'Catatan wali kelas'));

-- ─── C. Komponen kosong ─────────────────────────────────────────────────────────────────────────────────────────────
DELETE FROM penilaian_sumatif s USING f WHERE s.id_pengampu = f.pm AND s.jenis_sumatif = 'SAS';
SELECT pg_temp.cek('C1 SAS belum diisi: belum_lengkap mencakup siswa uji, dihitung 0',
  (SELECT (r ->> 'dihitung')::int = 0 FROM (SELECT sp_hitung_rapor_rombel((SELECT pm FROM f), 'SAS') AS r) x));
SELECT pg_temp.cek('C2 nilai_akhir_angka NULL dan predikat NULL',
  EXISTS (SELECT 1 FROM rapor_intrakurikuler r, f WHERE r.id_siswa = f.siswa AND r.id_mata_pelajaran = f.mapel
          AND r.nilai_akhir_angka IS NULL AND r.predikat IS NULL));
SELECT pg_temp.cek('C3 rapor STS tanpa nilai STS juga belum lengkap (NA NULL)',
  (SELECT (sp_hitung_rapor_mapel((SELECT siswa FROM f), (SELECT pm FROM f), 'STS')).nilai_akhir_angka IS NULL));
INSERT INTO penilaian_sumatif (id_siswa, id_pengampu, id_semester, jenis_sumatif, teknik, nilai)
SELECT siswa, pm, sem, 'SAS', 'TES', 95 FROM f;

-- ─── D. Semua TP bernilai sama: deskripsi satu kalimat ───────────────────────────────────────────────────────────────
UPDATE rapor_intrakurikuler r SET deskripsi_capaian_custom = NULL FROM f WHERE r.id_siswa = f.siswa AND r.id_mata_pelajaran = f.mapel;
UPDATE penilaian_sumatif s SET nilai = 80 FROM f WHERE s.id_pengampu = f.pm AND s.jenis_sumatif = 'SLM';
SELECT sp_hitung_rapor_mapel((SELECT siswa FROM f), (SELECT pm FROM f), 'SAS');
SELECT pg_temp.cek('D1 semua TP 80: deskripsi tanpa baris kedua',
  EXISTS (SELECT 1 FROM v_rapor_intrakurikuler v, f WHERE v.id_siswa = f.siswa AND v.id_mata_pelajaran = f.mapel
          AND v.deskripsi_capaian NOT LIKE '%' || E'\n' || '%'));

-- ─── E. Optimistic lock dan audit (trg_naikkan_versi, 35_audit.sql) ─────────────────────────────────────────────────────
SELECT pg_temp.cek('E1 setiap UPDATE menaikkan versi (sel SLM TP1 sudah diubah sekali di D)',
  (SELECT versi = 2 FROM penilaian_sumatif s, f WHERE s.id_pengampu = f.pm AND s.id_tujuan_pembelajaran = pg_temp.tp(1)));
SELECT pg_temp.cek('E2 UPDATE nilai tercatat di audit_log: aktor guru, diff kolom nilai saja, IP',
  EXISTS (SELECT 1 FROM schema_yayasan.audit_log a, f
          WHERE a.tabel_target = 'penilaian_sumatif' AND a.aksi = 'UPDATE' AND a.modul = current_schema()
            AND a.id_user = (SELECT g.id_user FROM guru g WHERE g.id = f.guru) AND a.ip_address = '127.0.0.1'
            AND a.data_sesudah = '{"nilai": 80.00}'::jsonb AND a.data_sebelum ? 'nilai'
            AND a.id_record_target = (SELECT s.id FROM penilaian_sumatif s WHERE s.id_pengampu = f.pm AND s.id_tujuan_pembelajaran = pg_temp.tp(1))));
SELECT pg_temp.cek('E3 INSERT nilai massal dicatat satu baris INSERT_MASSAL per pernyataan (9 SLM)',
  EXISTS (SELECT 1 FROM schema_yayasan.audit_log a WHERE a.tabel_target = 'penilaian_sumatif' AND a.aksi = 'INSERT_MASSAL'
          AND a.data_sesudah = '{"jumlah": 9}'::jsonb));
SELECT pg_temp.cek('E4 DELETE menyimpan baris lengkap (data_sebelum memuat id_siswa dan nilai)',
  EXISTS (SELECT 1 FROM schema_yayasan.audit_log a WHERE a.tabel_target = 'penilaian_sumatif' AND a.aksi = 'DELETE'
          AND a.data_sebelum ? 'id_siswa' AND a.data_sebelum ->> 'jenis_sumatif' = 'SAS'));
SELECT pg_temp.cek('E5 hitung rapor (fungsi definer) tetap mencatat aktor guru di audit rapor_intrakurikuler',
  EXISTS (SELECT 1 FROM schema_yayasan.audit_log a, f WHERE a.tabel_target = 'rapor_intrakurikuler'
          AND a.id_user = (SELECT g.id_user FROM guru g WHERE g.id = f.guru)));
SELECT pg_temp.cek('E6 siakad_app tidak bisa mengubah atau menghapus audit_log (append-only)',
  pg_temp.galat('UPDATE schema_yayasan.audit_log SET aksi = ''X'' WHERE false') = '42501'
  AND pg_temp.galat('DELETE FROM schema_yayasan.audit_log WHERE false') = '42501');

-- ─── G. Penjaga database ────────────────────────────────────────────────────────────────────────────────────────────
SELECT pg_temp.cek('G1 nilai 101 ditolak domain nilai_angka (23514), juga -1',
  pg_temp.galat(format('UPDATE penilaian_sumatif SET nilai = 101 WHERE id_pengampu = %L', (SELECT pm FROM f))) = '23514'
  AND pg_temp.galat(format('UPDATE penilaian_sumatif SET nilai = -1 WHERE id_pengampu = %L', (SELECT pm FROM f))) = '23514');
SELECT pg_temp.cek('G2 siakad_app tidak bisa menulis nilai rapor langsung (42501); deskripsi custom boleh',
  pg_temp.galat(format('UPDATE rapor_intrakurikuler SET nilai_akhir_angka = 100 WHERE id_pengampu = %L', (SELECT pm FROM f))) = '42501'
  AND pg_temp.galat(format('UPDATE rapor_intrakurikuler SET deskripsi_capaian_custom = ''x'' WHERE id_pengampu = %L', (SELECT pm FROM f))) = 'OK');
SELECT pg_temp.cek('G3 jenis rapor tidak dikenal ditolak BT422',
  pg_temp.galat(format('SELECT sp_hitung_rapor_mapel(%L, %L, ''UTS'')', (SELECT siswa FROM f), (SELECT pm FROM f))) = 'BT422');
SELECT pg_temp.cek('G4 pengampu tidak ada ditolak BT404',
  pg_temp.galat(format('SELECT sp_hitung_rapor_rombel(%L)', gen_random_uuid())) = 'BT404');

-- ─── H. Periode input nilai (25_periode_input.sql) ──────────────────────────────────────────────────────────────────
INSERT INTO periode_input_nilai (id_semester, id_rombel, jenis, mulai, selesai)
SELECT sem, rombel, 'HARIAN', now() - interval '10 days', now() - interval '1 day' FROM f;
SELECT pg_temp.cek('H1 periode HARIAN sudah ditutup: guru mengubah SLM ditolak BT423',
  pg_temp.galat(format('UPDATE penilaian_sumatif SET nilai = 81 WHERE id_pengampu = %L AND jenis_sumatif = ''SLM''', (SELECT pm FROM f))) = 'BT423');
SELECT pg_temp.cek('H2 periode HARIAN tidak berlaku untuk SAS (jenis lain, tanpa periode = bebas)',
  pg_temp.galat(format('UPDATE penilaian_sumatif SET nilai = 96 WHERE id_pengampu = %L AND jenis_sumatif = ''SAS''', (SELECT pm FROM f))) = 'OK');
SELECT set_config('app.actor_roles', 'ADMIN_JENJANG', true);
SELECT pg_temp.cek('H3a BUG-117 (K-13): ADMIN_JENJANG menembus periode ditutup tanpa alasan ditolak BT422',
  pg_temp.galat(format('UPDATE penilaian_sumatif SET nilai = 81 WHERE id_pengampu = %L AND jenis_sumatif = ''SLM''', (SELECT pm FROM f))) = 'BT422');
SELECT set_config('app.alasan_override_periode', 'Koreksi salah ketik nilai SLM atas izin Wakasek', true);
SELECT pg_temp.cek('H3b BUG-117 (K-13): ADMIN_JENJANG dengan alasan (3-500 kar) menembus periode yang ditutup',
  pg_temp.galat(format('UPDATE penilaian_sumatif SET nilai = 81 WHERE id_pengampu = %L AND jenis_sumatif = ''SLM''', (SELECT pm FROM f))) = 'OK');
SELECT pg_temp.cek('H3c BUG-117 (K-13): override admin tercatat OVERRIDE_PERIODE di audit_log',
  EXISTS (SELECT 1 FROM schema_yayasan.audit_log a
          WHERE a.aksi = 'OVERRIDE_PERIODE' AND a.modul = current_schema() AND a.tabel_target = 'penilaian_sumatif'
            AND a.data_sesudah ->> 'alasan' = 'Koreksi salah ketik nilai SLM atas izin Wakasek'));
SELECT set_config('app.alasan_override_periode', '', true), set_config('app.override_periode_logged', '', true);
SELECT set_config('app.actor_roles', 'GURU,WALI_KELAS', true);
INSERT INTO periode_input_nilai (id_semester, id_rombel, jenis, mulai, selesai)
SELECT sem, rombel, 'HARIAN', now() - interval '1 hour', now() + interval '1 day' FROM f;
SELECT pg_temp.cek('H4 ada periode yang sedang berlaku: guru boleh mengubah lagi',
  pg_temp.galat(format('UPDATE penilaian_sumatif SET nilai = 82 WHERE id_pengampu = %L AND jenis_sumatif = ''SLM''', (SELECT pm FROM f))) = 'OK');
SELECT pg_temp.cek('H5 periode tumpang tindih ditolak EXCLUDE (23P01)',
  pg_temp.galat(format('INSERT INTO periode_input_nilai (id_semester, id_rombel, jenis, mulai, selesai) VALUES (%L, %L, ''HARIAN'', now(), now() + interval ''2 days'')',
    (SELECT sem FROM f), (SELECT rombel FROM f))) = '23P01');
-- BUG-117 (K-13): periode SAS dan KOKURIKULER yang ditutup memblokir hitung rapor, deskripsi custom, dan kokurikuler.
INSERT INTO periode_input_nilai (id_semester, id_rombel, jenis, mulai, selesai)
SELECT sem, rombel, 'SAS', now() - interval '10 days', now() - interval '1 day' FROM f
UNION ALL
SELECT sem, rombel, 'KOKURIKULER', now() - interval '10 days', now() - interval '1 day' FROM f;
SELECT pg_temp.cek('H6 BUG-117: periode SAS ditutup memblokir guru untuk hitung rapor dan ubah deskripsi custom (BT423)',
  pg_temp.galat(format('SELECT sp_hitung_rapor_rombel(%L, ''SAS'')', (SELECT pm FROM f))) = 'BT423'
  AND pg_temp.galat(format('SELECT sp_hitung_rapor_mapel(%L, %L, ''SAS'')', (SELECT siswa FROM f), (SELECT pm FROM f))) = 'BT423'
  AND pg_temp.galat(format('UPDATE rapor_intrakurikuler SET deskripsi_capaian_custom = ''blok'' WHERE id_pengampu = %L', (SELECT pm FROM f))) = 'BT423');
SELECT pg_temp.cek('H7 BUG-117: periode KOKURIKULER ditutup memblokir insert rapor_kokurikuler oleh guru (BT423)',
  pg_temp.galat(format('INSERT INTO rapor_kokurikuler (id_siswa, id_semester, id_rombel) VALUES (%L, %L, %L)',
    (SELECT siswa FROM f), (SELECT sem FROM f), (SELECT rombel FROM f))) = 'BT423');
SELECT set_config('app.actor_roles', 'ADMIN_JENJANG', true);
SELECT pg_temp.cek('H8 BUG-117: admin tanpa alasan ditolak BT422 saat hitung rapor SAS tutup; dengan alasan berhasil',
  pg_temp.galat(format('SELECT sp_hitung_rapor_rombel(%L, ''SAS'')', (SELECT pm FROM f))) = 'BT422');
SELECT set_config('app.alasan_override_periode', 'Hitung ulang SAS susulan', true);
SELECT pg_temp.cek('H8b BUG-117: admin dengan alasan berhasil hitung rapor SAS dan ubah deskripsi custom saat periode ditutup',
  pg_temp.galat(format('SELECT sp_hitung_rapor_rombel(%L, ''SAS'')', (SELECT pm FROM f))) = 'OK'
  AND pg_temp.galat(format('UPDATE rapor_intrakurikuler SET deskripsi_capaian_custom = ''koreksi admin'' WHERE id_pengampu = %L', (SELECT pm FROM f))) = 'OK');
SELECT set_config('app.alasan_override_periode', '', true), set_config('app.override_periode_logged', '', true);
SELECT set_config('app.actor_roles', 'GURU,WALI_KELAS', true);
-- Buka kembali periode SAS agar bagian I dan J tetap menguji kasus lock & konfigurasi bobot seperti semula.
DELETE FROM periode_input_nilai WHERE id_semester = (SELECT sem FROM f) AND id_rombel = (SELECT rombel FROM f) AND jenis IN ('SAS', 'KOKURIKULER');

-- ─── I. Rapor terkunci (lock dipasang superuser seperti sp_setujui_rapor nanti) ──────────────────────────────────────
RESET ROLE;
UPDATE rapor_intrakurikuler r SET is_locked = true FROM f WHERE r.id_siswa = f.siswa AND r.id_mata_pelajaran = f.mapel AND r.jenis_rapor = 'SAS';
SET LOCAL ROLE siakad_app;
SELECT pg_temp.cek('I1 hitung ulang satu siswa yang rapornya terkunci ditolak BT423',
  pg_temp.galat(format('SELECT sp_hitung_rapor_mapel(%L, %L, ''SAS'')', (SELECT siswa FROM f), (SELECT pm FROM f))) = 'BT423');
SELECT pg_temp.cek('I2 hitung rombel melewati rapor terkunci (terkunci = 1)',
  (SELECT (sp_hitung_rapor_rombel((SELECT pm FROM f), 'SAS') ->> 'terkunci')::int = 1));

-- ─── J. Konfigurasi bobot ───────────────────────────────────────────────────────────────────────────────────────────
RESET ROLE;
-- Putaran 4: membuka kunci tidak ada jalurnya (trg_guard_locked, 30_lock_guard.sql). Fixture ini melepas penjaga sebentar sebagai pemilik tabel.
SET CONSTRAINTS ALL IMMEDIATE;   -- ALTER TABLE menolak tabel yang masih punya event trigger tertunda (ctrg_rapor_subtipe)
ALTER TABLE rapor_intrakurikuler DISABLE TRIGGER trg_guard_locked;
UPDATE rapor_intrakurikuler r SET is_locked = false FROM f WHERE r.id_siswa = f.siswa AND r.id_mata_pelajaran = f.mapel;
ALTER TABLE rapor_intrakurikuler ENABLE TRIGGER trg_guard_locked;
UPDATE penilaian_sumatif s SET nilai = tp.nilai FROM f, tp WHERE s.id_pengampu = f.pm AND s.id_tujuan_pembelajaran = tp.id;
UPDATE penilaian_sumatif s SET nilai = 95 FROM f WHERE s.id_pengampu = f.pm AND s.jenis_sumatif = 'SAS';
INSERT INTO konfigurasi_bobot_nilai (id_mata_pelajaran, bobot_sumatif_lm, bobot_sumatif_akhir, metode_nilai_akhir)
SELECT mapel, 40, 60, 'BOBOT_LM_SAS' FROM f;
SET LOCAL ROLE siakad_app;
SELECT pg_temp.cek('J1 konfigurasi khusus mapel BOBOT_LM_SAS 40/60: (89,35 x 40 + 95 x 60) / 100 = 92,74',
  (SELECT (sp_hitung_rapor_mapel((SELECT siswa FROM f), (SELECT pm FROM f), 'SAS')).nilai_akhir_angka = 92.74));
RESET ROLE;
DELETE FROM konfigurasi_bobot_nilai;
SET LOCAL ROLE siakad_app;
SELECT pg_temp.cek('J2 konfigurasi bobot tidak ada: BT422',
  pg_temp.galat(format('SELECT sp_hitung_rapor_rombel(%L)', (SELECT pm FROM f))) = 'BT422');

-- ─── K. BUG-056 (LM kurang per rombel/semester) & BUG-080 (ux_pengampu_mapel_aktif) ─────────────────────────────────
RESET ROLE;
INSERT INTO konfigurasi_bobot_nilai (id_mata_pelajaran, bobot_sumatif_lm, bobot_sumatif_akhir, metode_nilai_akhir)
SELECT mapel, 50, 50, 'RATA_LM_SAS' FROM f;
-- Tambahkan LM3 di lingkup_materi yang TIDAK dinilai pada semester ini (simulasi LM semester lain): tidak boleh memblokir.
INSERT INTO lingkup_materi (id, id_mata_pelajaran, kode_lm, nama_lingkup_materi, urutan, tingkat)
SELECT gen_random_uuid(), mapel, 'LM3', 'Lingkup Materi 3 (semester lain)', 3, tingkat FROM f;
-- Siswa kedua di rombel yang sama: hanya mengisi LM1 (100) + SAS (100), melewatkan LM2 yang sudah dinilai untuk siswa 1.
CREATE TEMP TABLE s2 AS
SELECT ps.id_siswa AS siswa FROM penempatan_siswa ps, f
WHERE ps.id_rombel = f.rombel AND ps.status = 'AKTIF' AND ps.id_siswa <> f.siswa
ORDER BY ps.nomor_urut LIMIT 1;
GRANT SELECT ON s2 TO siakad_app;
SET LOCAL ROLE siakad_app;
INSERT INTO penilaian_sumatif (id_siswa, id_pengampu, id_semester, jenis_sumatif, id_tujuan_pembelajaran, teknik, nilai)
SELECT s2.siswa, f.pm, f.sem, 'SLM', pg_temp.tp(1), 'TES', 100 FROM s2, f;
INSERT INTO penilaian_sumatif (id_siswa, id_pengampu, id_semester, jenis_sumatif, teknik, nilai)
SELECT s2.siswa, f.pm, f.sem, 'SAS', 'TES', 100 FROM s2, f;
SELECT pg_temp.cek('K1 BUG-056: siswa 2 (1/2 LM rombel + SAS 100) tidak dihitung 100, nilai_akhir_angka NULL dan belum_lengkap',
  (SELECT (sp_hitung_rapor_mapel(s2.siswa, f.pm, 'SAS')).nilai_akhir_angka IS NULL FROM s2, f)
  AND EXISTS (SELECT 1 FROM fn_lm_kurang_rapor((SELECT siswa FROM s2), (SELECT sem FROM f)) l, f
              WHERE l.id_mata_pelajaran = f.mapel AND l.lm_terisi = 1 AND l.lm_rombel = 2));
SELECT pg_temp.cek('K2 BUG-056: siswa 1 (2/2 LM rombel, walau LM3 terdaftar untuk semester lain) tetap lengkap',
  (SELECT (sp_hitung_rapor_mapel(f.siswa, f.pm, 'SAS')).nilai_akhir_angka IS NOT NULL FROM f)
  AND NOT EXISTS (SELECT 1 FROM fn_lm_kurang_rapor((SELECT siswa FROM f), (SELECT sem FROM f)) l, f WHERE l.id_mata_pelajaran = f.mapel));
-- Setelah siswa 2 mengisi LM2, nilai akhir langsung terhitung dan fn_lm_kurang_rapor kosong.
INSERT INTO penilaian_sumatif (id_siswa, id_pengampu, id_semester, jenis_sumatif, id_tujuan_pembelajaran, teknik, nilai)
SELECT s2.siswa, f.pm, f.sem, 'SLM', pg_temp.tp(6), 'TES', 80 FROM s2, f;
SELECT pg_temp.cek('K3 BUG-056: setelah LM2 terisi, siswa 2 terhitung ((100 + 80 + 100) / 3 = 93,33)',
  (SELECT (sp_hitung_rapor_mapel(s2.siswa, f.pm, 'SAS')).nilai_akhir_angka = 93.33 FROM s2, f)
  AND NOT EXISTS (SELECT 1 FROM fn_lm_kurang_rapor((SELECT siswa FROM s2), (SELECT sem FROM f)) l, f WHERE l.id_mata_pelajaran = f.mapel));

-- BUG-080 (ACC-3): indeks unik parsial ux_pengampu_mapel_aktif menolak pengampu aktif kedua pada (mapel, rombel, semester) sama.
RESET ROLE;
CREATE TEMP TABLE g2 AS
SELECT id FROM guru WHERE id <> (SELECT guru FROM f) AND deleted_at IS NULL ORDER BY id LIMIT 1;
SELECT pg_temp.cek('K4 BUG-080: pengampu aktif kedua (guru lain, mapel/rombel/semester sama) ditolak 23505',
  pg_temp.galat(format('INSERT INTO pengampu_mapel (id_guru, id_mata_pelajaran, id_rombel, id_semester, is_active) VALUES (%L, %L, %L, %L, true)',
    (SELECT id FROM g2), (SELECT mapel FROM f), (SELECT rombel FROM f), (SELECT sem FROM f))) = '23505');
SELECT pg_temp.cek('K5 BUG-080: pengampu nonaktif (is_active = false) tetap boleh, tetapi mengaktifkannya saat ada aktif lain ditolak 23505',
  pg_temp.galat(format('INSERT INTO pengampu_mapel (id_guru, id_mata_pelajaran, id_rombel, id_semester, is_active) VALUES (%L, %L, %L, %L, false)',
    (SELECT id FROM g2), (SELECT mapel FROM f), (SELECT rombel FROM f), (SELECT sem FROM f))) = 'OK'
  AND pg_temp.galat(format('UPDATE pengampu_mapel SET is_active = true WHERE id_guru = %L AND id_mata_pelajaran = %L AND id_rombel = %L AND id_semester = %L',
    (SELECT id FROM g2), (SELECT mapel FROM f), (SELECT rombel FROM f), (SELECT sem FROM f))) = '23505');

ROLLBACK;
