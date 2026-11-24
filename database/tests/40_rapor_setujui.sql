-- database/tests/40_rapor_setujui.sql (F5-01 lock, F5-06; sprint MVP Putaran 4). Uji untuk database/sql/jenjang/30_lock_guard.sql dan
-- 40_ttd_pdf.sql, termasuk pembatasan hak siakad_app di 95_grants.sql dan kenaikan otomatis KEP-21 saat rapor disetujui.
-- Dijalankan SEBAGAI siakad_app (SET LOCAL ROLE) dengan konteks aktor (app.actor_*) seperti TenantPrisma.transaksi; fixture dan
-- pemeriksaan lintas hak memakai RESET ROLE. Satu transaksi, ROLLBACK. Prasyarat: db:deploy + seed sintetis (rombel Merdeka semester
-- aktif dengan wali kelas, pengampu, nilai sumatif SLM/SAS, akun <jenjang>.kepsek).
--   docker exec -i -e PGOPTIONS="-c search_path=schema_smp" siakad-dev-postgres-1 \
--     psql -U siakad -d siakad_dev -v ON_ERROR_STOP=1 -f - < database/tests/40_rapor_setujui.sql
-- Tidak diuji di sini: pengiriman job PDF dan pdf-worker (backend, bukan SQL).
BEGIN;

CREATE FUNCTION pg_temp.cek(p_nama text, p_ok boolean, p_rinci text DEFAULT '') RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  IF p_ok THEN RAISE NOTICE 'LULUS  %', p_nama;
  ELSE RAISE EXCEPTION 'GAGAL  % %', p_nama, p_rinci; END IF;
END $$;

-- SQLSTATE dari satu pernyataan, atau 'OK'. Kasus yang harus ditolak.
CREATE FUNCTION pg_temp.galat(p_sql text) RETURNS text LANGUAGE plpgsql AS $$
BEGIN
  EXECUTE p_sql;
  RETURN 'OK';
EXCEPTION WHEN OTHERS THEN RETURN SQLSTATE;
END $$;

-- Pesan galat satu pernyataan (kosong bila berhasil).
CREATE FUNCTION pg_temp.pesan(p_sql text) RETURNS text LANGUAGE plpgsql AS $$
BEGIN
  EXECUTE p_sql;
  RETURN '';
EXCEPTION WHEN OTHERS THEN RETURN SQLERRM;
END $$;

-- Ganti aktor transaksi (konteks TenantPrisma.transaksi).
CREATE FUNCTION pg_temp.aktor(p_id uuid, p_roles text) RETURNS void LANGUAGE sql AS $$
  SELECT set_config('app.actor_id', p_id::text, true), set_config('app.actor_roles', p_roles, true), set_config('app.actor_ip', '127.0.0.1', true)
$$;

-- ─── Fixture ─────────────────────────────────────────────────────────────────────────────────────────────────────
-- Rombel Merdeka semester aktif dengan wali kelas dan pengampu; tiga siswa aktif pertama (nomor urut).
CREATE TEMP TABLE f AS
SELECT r.id AS rombel, r.id_semester AS sem, r.id_wali_kelas AS guru_wali, g.id_user AS user_wali,
       (SELECT array_agg(x.id_siswa ORDER BY x.nomor_urut) FROM (
          SELECT ps.id_siswa, ps.nomor_urut FROM penempatan_siswa ps WHERE ps.id_rombel = r.id AND ps.status = 'AKTIF'
          ORDER BY ps.nomor_urut LIMIT 3) x) AS siswa,
       (SELECT u.id FROM schema_yayasan.users u WHERE u.username = lower(replace(current_schema(), 'schema_', '')) || '.kepsek') AS user_kepsek,
       (SELECT g2.id_user FROM guru g2 WHERE g2.id <> r.id_wali_kelas AND g2.id_user IS NOT NULL ORDER BY g2.id LIMIT 1) AS user_guru_lain
FROM rombel r
JOIN semester s ON s.id = r.id_semester AND s.is_active
JOIN guru g ON g.id = r.id_wali_kelas
JOIN schema_yayasan.kurikulum ku ON ku.id = r.id_kurikulum AND ku.jenis_penilaian = 'MERDEKA'
WHERE EXISTS (SELECT 1 FROM pengampu_mapel pm WHERE pm.id_rombel = r.id AND pm.is_active)
ORDER BY r.nama_rombel LIMIT 1;
GRANT SELECT ON f TO siakad_app;

SELECT pg_temp.cek('F0 fixture lengkap (rombel, wali kelas, 3 siswa, kepsek, guru lain)',
  (SELECT rombel IS NOT NULL AND user_wali IS NOT NULL AND cardinality(siswa) = 3 AND user_kepsek IS NOT NULL AND user_guru_lain IS NOT NULL FROM f));

-- Tahun ajaran dan rombel genap, untuk memeriksa kenaikan otomatis (KEP-21).
CREATE TEMP TABLE awal AS
SELECT ps.id_siswa, ps.id_rombel AS rombel_ganjil FROM penempatan_siswa ps, f WHERE ps.id_siswa = ANY (f.siswa) AND ps.status = 'AKTIF';
GRANT SELECT ON awal TO siakad_app;

SELECT pg_temp.aktor((SELECT user_wali FROM f), 'GURU,WALI_KELAS');
SET LOCAL ROLE siakad_app;
SELECT pg_temp.cek('A0 sesi berjalan sebagai siakad_app', current_user = 'siakad_app');

-- ─── A. Ajukan ───────────────────────────────────────────────────────────────────────────────────────────────────
SELECT pg_temp.cek('A1 ajukan sebelum rapor dihitung ditolak BT422 (nilai belum lengkap)',
  pg_temp.galat(format('SELECT sp_ajukan_rapor(%L, %L)', (SELECT siswa[1] FROM f), (SELECT sem FROM f))) = 'BT422');

-- Wali kelas menghitung semua mapel rombelnya (SAS), seperti ADM-20 "Hitung semua".
DO $$
DECLARE pm record;
BEGIN
  FOR pm IN SELECT p.id FROM pengampu_mapel p, f WHERE p.id_rombel = f.rombel AND p.id_semester = f.sem AND p.is_active LOOP
    PERFORM sp_hitung_rapor_rombel(pm.id, 'SAS');
  END LOOP;
END $$;
SELECT pg_temp.cek('A2 fn_kelengkapan_rapor: semua mapel wajib punya nilai akhir SAS',
  (SELECT total > 0 AND total = lengkap FROM fn_kelengkapan_rapor((SELECT siswa[1] FROM f), (SELECT sem FROM f))),
  (SELECT format('%s/%s', lengkap, total) FROM fn_kelengkapan_rapor((SELECT siswa[1] FROM f), (SELECT sem FROM f))));

SELECT pg_temp.aktor((SELECT user_guru_lain FROM f), 'GURU,WALI_KELAS');
SELECT pg_temp.cek('A3 guru lain (bukan wali kelas rombel ini) ditolak BT403',
  pg_temp.galat(format('SELECT sp_ajukan_rapor(%L, %L)', (SELECT siswa[1] FROM f), (SELECT sem FROM f))) = 'BT403');
SELECT pg_temp.aktor((SELECT user_wali FROM f), 'GURU,WALI_KELAS');
SELECT pg_temp.aktor((SELECT user_kepsek FROM f), 'KEPALA_SEKOLAH');
SELECT pg_temp.cek('A4 kepala sekolah tidak boleh mengajukan (peran WALI_KELAS/admin saja): ditolak BT403',
  pg_temp.galat(format('SELECT sp_ajukan_rapor(%L, %L)', (SELECT siswa[1] FROM f), (SELECT sem FROM f))) = 'BT403');
-- Fixture kehadiran: siswa 1 punya rekap absensi (tahun 2099 supaya tidak bentrok dengan seed) dan belum punya baris rapor_catatan,
-- jadi baris itu dibuat sp_ajukan_rapor pada A5 tanpa wali kelas pernah membuka isian catatan.
RESET ROLE;
INSERT INTO rekap_absensi_bulanan (id_siswa, id_rombel, id_semester, bulan, tahun, total_hadir, total_sakit, total_izin, total_alpha, total_hari_efektif, persentase_kehadiran)
SELECT f.siswa[1], f.rombel, f.sem, m.bulan, 2099, 17, m.sakit, m.izin, m.alpha, 20, 85
FROM f, (VALUES (1, 1, 0, 2), (2, 0, 4, 1)) AS m(bulan, sakit, izin, alpha);
SET LOCAL ROLE siakad_app;
SELECT pg_temp.aktor((SELECT user_wali FROM f), 'GURU,WALI_KELAS');
SELECT pg_temp.cek('A5 wali kelas mengajukan siswa 1: berhasil, jumlah mapel dikembalikan',
  (SELECT sp_ajukan_rapor(siswa[1], sem) > 0 FROM f));
SELECT pg_temp.cek('A6 status DIAJUKAN dan baris rapor_catatan terbentuk otomatis',
  EXISTS (SELECT 1 FROM rapor_catatan c, f WHERE c.id_siswa = f.siswa[1] AND c.id_semester = f.sem AND c.status_rapor = 'DIAJUKAN' AND NOT c.is_locked));
SELECT pg_temp.cek('A6b kehadiran awal rapor = jumlah rekap absensi semester itu, bukan 0 bawaan kolom (PDF rapor membacanya)',
  (SELECT c.sakit + c.izin + c.alpha >= 7 AND c.sakit = k.sakit AND c.izin = k.izin AND c.alpha = k.alpha
   FROM rapor_catatan c, f, LATERAL (SELECT sum(r.total_sakit) AS sakit, sum(r.total_izin) AS izin, sum(r.total_alpha) AS alpha
                                     FROM rekap_absensi_bulanan r WHERE r.id_siswa = f.siswa[1] AND r.id_semester = f.sem) k
   WHERE c.id_siswa = f.siswa[1] AND c.id_semester = f.sem),
  (SELECT format('catatan %s/%s/%s', c.sakit, c.izin, c.alpha) FROM rapor_catatan c, f WHERE c.id_siswa = f.siswa[1] AND c.id_semester = f.sem));
SELECT pg_temp.cek('A7 mengajukan lagi ditolak BT409 (bukan DRAFT)',
  pg_temp.galat(format('SELECT sp_ajukan_rapor(%L, %L)', (SELECT siswa[1] FROM f), (SELECT sem FROM f))) = 'BT409');
-- BUG-055: selama berstatus DIAJUKAN, Hitung satu siswa ditolak BT423 dan Hitung rombel melewatinya (terkunci >= 1).
SELECT pg_temp.cek('A8 BUG-055: sp_hitung_rapor_mapel saat DIAJUKAN ditolak BT423',
  pg_temp.galat(format('SELECT sp_hitung_rapor_mapel(%L, %L, ''SAS'')', (SELECT siswa[1] FROM f),
    (SELECT p.id FROM pengampu_mapel p, f WHERE p.id_rombel = f.rombel AND p.id_semester = f.sem AND p.is_active ORDER BY p.id LIMIT 1))) = 'BT423');
SELECT pg_temp.cek('A9 BUG-055: sp_hitung_rapor_rombel melewati siswa DIAJUKAN (terkunci >= 1)',
  (SELECT (sp_hitung_rapor_rombel((SELECT p.id FROM pengampu_mapel p, f WHERE p.id_rombel = f.rombel AND p.id_semester = f.sem AND p.is_active ORDER BY p.id LIMIT 1), 'SAS') ->> 'terkunci')::int >= 1));

-- ─── B. Hak tabel: status_rapor dan is_locked tidak bisa ditulis aplikasi ───────────────────────────────────────────
SELECT pg_temp.cek('B1 UPDATE langsung status_rapor = DISETUJUI ditolak 42501 (privilese kolom)',
  pg_temp.galat(format('UPDATE rapor_catatan SET status_rapor = ''DISETUJUI'' WHERE id_siswa = %L', (SELECT siswa[1] FROM f))) = '42501');
SELECT pg_temp.cek('B2 UPDATE langsung is_locked ditolak 42501',
  pg_temp.galat(format('UPDATE rapor_catatan SET is_locked = true WHERE id_siswa = %L', (SELECT siswa[1] FROM f))) = '42501');
SELECT pg_temp.cek('B3 wali kelas masih boleh mengisi catatan dan kehadiran (kolom isian); keputusan Ganjil ditolak BT422 (ACC-2)',
  pg_temp.galat(format('UPDATE rapor_catatan SET catatan_wali_kelas = ''Rajin'', sakit = 1, izin = 2, alpha = 0 WHERE id_siswa = %L', (SELECT siswa[1] FROM f))) = 'OK'
  AND pg_temp.galat(format('UPDATE rapor_catatan SET keputusan = ''NAIK'' WHERE id_siswa = %L', (SELECT siswa[1] FROM f))) = 'BT422');
SELECT pg_temp.cek('B4 fn_siapkan_pdf_ttd tidak bisa dipanggil aplikasi (internal): 42501',
  pg_temp.galat(format('SELECT fn_siapkan_pdf_ttd(%L, ''b'', ''k'', ''x.pdf'', ''RAPOR'', %L)', gen_random_uuid(), gen_random_uuid())) = '42501');

SELECT pg_temp.cek('B5 fn_hitung_rapor_merdeka (internal) tidak bisa dipanggil aplikasi dengan argumen bebas: 42501',
  pg_temp.galat('SELECT fn_hitung_rapor_merdeka(pm, k, s, ''SAS'') FROM (SELECT * FROM pengampu_mapel LIMIT 1) pm, (SELECT * FROM kelas LIMIT 1) k, (SELECT * FROM siswa LIMIT 1) s') = '42501');
SELECT pg_temp.cek('B6 sp_hitung_rapor_mapel (pintu masuk resmi) tetap bisa dipanggil aplikasi',
  pg_temp.galat(format('SELECT sp_hitung_rapor_mapel(%L, %L, ''SAS'')', (SELECT siswa[2] FROM f), (SELECT p.id FROM pengampu_mapel p, f WHERE p.id_rombel = f.rombel AND p.id_semester = f.sem AND p.is_active ORDER BY p.id LIMIT 1))) = 'OK');

-- ─── C. Kembalikan ───────────────────────────────────────────────────────────────────────────────────────────────
SELECT pg_temp.cek('C1 wali kelas tidak boleh mengembalikan: BT403',
  pg_temp.galat(format('SELECT sp_kembalikan_rapor(%L, %L, ''x'')', (SELECT siswa[1] FROM f), (SELECT sem FROM f))) = 'BT403');
SELECT pg_temp.aktor((SELECT user_kepsek FROM f), 'KEPALA_SEKOLAH');
SELECT pg_temp.cek('C2 kembalikan tanpa catatan: BT422',
  pg_temp.galat(format('SELECT sp_kembalikan_rapor(%L, %L, ''  '')', (SELECT siswa[1] FROM f), (SELECT sem FROM f))) = 'BT422');
SELECT pg_temp.cek('C3 kembalikan dengan catatan berhasil',
  (SELECT sp_kembalikan_rapor(siswa[1], sem, 'Perbaiki catatan wali kelas') FROM f));
-- Pemeriksaan hasil di pernyataan terpisah: satu pernyataan memakai satu snapshot, jadi tidak melihat tulisan fungsi di pernyataan yang sama.
SELECT pg_temp.cek('C3b status kembali DRAFT',
  EXISTS (SELECT 1 FROM rapor_catatan c, f WHERE c.id_siswa = f.siswa[1] AND c.id_semester = f.sem AND c.status_rapor = 'DRAFT'));
SELECT pg_temp.cek('C4 kembalikan lagi ditolak BT409 (sudah DRAFT)',
  pg_temp.galat(format('SELECT sp_kembalikan_rapor(%L, %L, ''lagi'')', (SELECT siswa[1] FROM f), (SELECT sem FROM f))) = 'BT409');
RESET ROLE;
SELECT pg_temp.cek('C5 catatan pengembalian tercatat di audit_log (aksi KEMBALIKAN_RAPOR)',
  EXISTS (SELECT 1 FROM schema_yayasan.audit_log a, f WHERE a.aksi = 'KEMBALIKAN_RAPOR' AND a.id_user = f.user_kepsek
          AND a.data_sesudah ->> 'catatan' = 'Perbaiki catatan wali kelas'));
SET LOCAL ROLE siakad_app;
SELECT pg_temp.aktor((SELECT user_wali FROM f), 'GURU,WALI_KELAS');
SELECT pg_temp.cek('C6 diajukan ulang setelah dikembalikan', (SELECT sp_ajukan_rapor(siswa[1], sem) > 0 FROM f));

-- ─── D. Setujui ──────────────────────────────────────────────────────────────────────────────────────────────────
SELECT pg_temp.cek('D1 wali kelas tidak boleh menyetujui: BT403',
  pg_temp.galat(format('SELECT sp_setujui_rapor(%L, %L, %L, %L, ''berkas'', ''jnj/rapor/x'')', (SELECT siswa[1] FROM f), (SELECT sem FROM f), (SELECT user_wali FROM f), gen_random_uuid())) = 'BT403');
SELECT pg_temp.aktor((SELECT user_kepsek FROM f), 'KEPALA_SEKOLAH');
SELECT pg_temp.cek('D2 p_id_user yang bukan aktor ditolak BT403 (locked_by tidak bisa dipalsukan)',
  pg_temp.galat(format('SELECT sp_setujui_rapor(%L, %L, %L, %L, ''berkas'', ''jnj/rapor/x'')', (SELECT siswa[1] FROM f), (SELECT sem FROM f), (SELECT user_wali FROM f), gen_random_uuid())) = 'BT403');
SELECT pg_temp.cek('D3 siswa 2 belum diajukan (DRAFT/tanpa baris): setujui ditolak BT404 atau BT409',
  pg_temp.galat(format('SELECT sp_setujui_rapor(%L, %L, %L, %L, ''berkas'', ''jnj/rapor/x'')', (SELECT siswa[2] FROM f), (SELECT sem FROM f), (SELECT user_kepsek FROM f), gen_random_uuid())) IN ('BT404', 'BT409'));

RESET ROLE;
CREATE TEMP TABLE st AS SELECT gen_random_uuid() AS id;
GRANT SELECT ON st TO siakad_app;
SET LOCAL ROLE siakad_app;
SELECT pg_temp.cek('D4 kepala sekolah menyetujui siswa 1: berhasil',
  (SELECT sp_setujui_rapor(f.siswa[1], f.sem, f.user_kepsek, st.id, 'berkas', 'smp/rapor/' || st.id::text) > 0 FROM f, st));
SELECT pg_temp.cek('D5 rapor_catatan DISETUJUI dan terkunci; semua rapor_intrakurikuler siswa itu terkunci beserta pengunci',
  EXISTS (SELECT 1 FROM rapor_catatan c, f WHERE c.id_siswa = f.siswa[1] AND c.id_semester = f.sem AND c.status_rapor = 'DISETUJUI' AND c.is_locked)
  AND NOT EXISTS (SELECT 1 FROM rapor_intrakurikuler r, f WHERE r.id_siswa = f.siswa[1] AND r.id_semester = f.sem
                  AND (NOT r.is_locked OR r.locked_by IS DISTINCT FROM f.user_kepsek OR r.locked_at IS NULL)));
SELECT pg_temp.cek('D6 storage_objects: PENDING, immutable, modul RAPOR, menunjuk rapor_catatan',
  EXISTS (SELECT 1 FROM schema_yayasan.storage_objects o, st, rapor_catatan c, f
          WHERE o.id = st.id AND o.status_berkas = 'PENDING' AND o.is_immutable_signed_pdf AND o.modul_asal = 'RAPOR'
            AND o.mime_type = 'application/pdf' AND c.id = o.id_record_asal AND c.id_siswa = f.siswa[1] AND c.id_semester = f.sem));
SELECT pg_temp.cek('D7 K-14 Opsi 1 (BUG-053): siswa tetap AKTIF di rombel semester berjalan sampai Naik Semester',
  (SELECT count(*) FROM penempatan_siswa ps, f WHERE ps.id_siswa = f.siswa[1] AND ps.status = 'AKTIF') = 1
  AND EXISTS (SELECT 1 FROM penempatan_siswa ps, awal a WHERE ps.id_siswa = a.id_siswa AND ps.id_rombel = a.rombel_ganjil AND ps.status = 'AKTIF' AND a.id_siswa = (SELECT siswa[1] FROM f)));
SELECT pg_temp.cek('D8 menyetujui lagi ditolak BT409',
  pg_temp.galat(format('SELECT sp_setujui_rapor(%L, %L, %L, %L, ''berkas'', ''jnj/rapor/y'')', (SELECT siswa[1] FROM f), (SELECT sem FROM f), (SELECT user_kepsek FROM f), gen_random_uuid())) = 'BT409');

-- ─── E. Rapor terkunci tidak bisa diubah dari jalur mana pun (30_lock_guard.sql) ───────────────────────────────────
SELECT pg_temp.aktor((SELECT user_wali FROM f), 'GURU,WALI_KELAS');
SELECT pg_temp.cek('E1 ubah deskripsi custom rapor terkunci: BT423',
  pg_temp.galat(format('UPDATE rapor_intrakurikuler SET deskripsi_capaian_custom = ''ubah'' WHERE id_siswa = %L AND id_semester = %L', (SELECT siswa[1] FROM f), (SELECT sem FROM f))) = 'BT423');
SELECT pg_temp.cek('E2 ubah catatan wali kelas setelah disetujui: BT423 (keputusan tidak bisa diisi belakangan)',
  pg_temp.galat(format('UPDATE rapor_catatan SET catatan_wali_kelas = ''ubah'' WHERE id_siswa = %L AND id_semester = %L', (SELECT siswa[1] FROM f), (SELECT sem FROM f))) = 'BT423');
SELECT pg_temp.cek('E3 ubah nilai sumatif sumber setelah rapor mapel terkunci: BT423 (fn_guard_penilaian)',
  pg_temp.galat(format('UPDATE penilaian_sumatif SET nilai = 10 WHERE id_siswa = %L AND id_semester = %L', (SELECT siswa[1] FROM f), (SELECT sem FROM f))) = 'BT423');
SELECT pg_temp.cek('E4 hapus nilai formatif sumber setelah terkunci: BT423',
  pg_temp.galat(format('DELETE FROM penilaian_formatif WHERE id_siswa = %L AND id_semester = %L', (SELECT siswa[1] FROM f), (SELECT sem FROM f))) = 'BT423');
SELECT pg_temp.cek('E5 hitung ulang satu siswa yang rapornya terkunci: BT423',
  pg_temp.galat(format('SELECT sp_hitung_rapor_mapel(%L, %L, ''SAS'')', (SELECT siswa[1] FROM f),
     (SELECT p.id FROM pengampu_mapel p, f WHERE p.id_rombel = f.rombel AND p.id_semester = f.sem AND p.is_active ORDER BY p.id LIMIT 1))) = 'BT423');
-- Siswa 1 tetap AKTIF di rombel ganjil (K-14 Opsi 1), tetapi rapornya terkunci sehingga dilewati (terkunci >= 1); siswa lain tetap dihitung.
SELECT pg_temp.cek('E6 hitung rombel ganjil: siswa yang tersisa dihitung, rapor siswa 1 yang terkunci dilewati tanpa berubah',
  (SELECT (h ->> 'dihitung')::int >= 1 AND (h ->> 'terkunci')::int >= 1
   FROM (SELECT sp_hitung_rapor_rombel((SELECT p.id FROM pengampu_mapel p, f WHERE p.id_rombel = f.rombel AND p.id_semester = f.sem AND p.is_active ORDER BY p.id LIMIT 1), 'SAS') AS h) x)
  AND NOT EXISTS (SELECT 1 FROM rapor_intrakurikuler r, f WHERE r.id_siswa = f.siswa[1] AND r.id_semester = f.sem AND NOT r.is_locked));
RESET ROLE;
SELECT pg_temp.cek('E7 detail kurikulum rapor terkunci tidak bisa diubah walau oleh pemilik tabel: BT423',
  pg_temp.galat(format('UPDATE rapor_detail_merdeka SET rata_lm = 1 WHERE id_rapor IN (SELECT id FROM rapor_intrakurikuler WHERE id_siswa = %L AND id_semester = %L)', (SELECT siswa[1] FROM f), (SELECT sem FROM f))) = 'BT423');
SELECT pg_temp.cek('E8 hapus rapor terkunci: BT423',
  pg_temp.galat(format('DELETE FROM rapor_intrakurikuler WHERE id_siswa = %L AND id_semester = %L', (SELECT siswa[1] FROM f), (SELECT sem FROM f))) = 'BT423');
-- Siswa 2 (belum disetujui) tetap bisa diubah nilainya: penjaga hanya menyentuh rapor yang terkunci.
SELECT pg_temp.cek('E9 nilai siswa yang rapornya belum terkunci tetap bisa diubah',
  pg_temp.galat(format('UPDATE penilaian_sumatif SET nilai = nilai WHERE id_siswa = %L AND id_semester = %L', (SELECT siswa[2] FROM f), (SELECT sem FROM f))) = 'OK');

-- ─── F. Melampirkan PDF (sp_lampirkan_pdf_ttd) ───────────────────────────────────────────────────────────────────
SET LOCAL ROLE siakad_app;
SELECT pg_temp.aktor((SELECT user_wali FROM f), 'GURU,WALI_KELAS');   -- backend memanggil ini atas nama proses internal, bukan KS
SELECT pg_temp.cek('F1 id objek tidak dikenal: BT404', pg_temp.galat(format('SELECT sp_lampirkan_pdf_ttd(%L, repeat(''a'', 64), 1000)', gen_random_uuid())) = 'BT404');
SELECT pg_temp.cek('F2 lampirkan PDF: TRUE', (SELECT sp_lampirkan_pdf_ttd(st.id, repeat('a', 64), 4096) FROM st));
SELECT pg_temp.cek('F2b objek ATTACHED dengan sha256 dan ukuran',
  EXISTS (SELECT 1 FROM schema_yayasan.storage_objects o, st WHERE o.id = st.id AND o.status_berkas = 'ATTACHED' AND o.sha256_hash = repeat('a', 64) AND o.size_bytes = 4096));
SELECT pg_temp.cek('F3 id PDF tersimpan di semua baris rapor siswa itu',
  NOT EXISTS (SELECT 1 FROM rapor_intrakurikuler r, f, st WHERE r.id_siswa = f.siswa[1] AND r.id_semester = f.sem AND r.id_storage_object_pdf IS DISTINCT FROM st.id));
SELECT pg_temp.cek('F4 lampirkan lagi idempoten: FALSE tanpa galat', (SELECT NOT sp_lampirkan_pdf_ttd(st.id, repeat('b', 64), 1) FROM st));
RESET ROLE;
SELECT pg_temp.cek('F5 PDF ATTACHED immutable: ubah sha256 ditolak BT423 (fn_guard_signed_pdf)',
  pg_temp.galat(format('UPDATE schema_yayasan.storage_objects SET sha256_hash = repeat(''c'', 64) WHERE id = %L', (SELECT id FROM st))) = 'BT423');
SELECT pg_temp.cek('F6 id PDF di rapor terkunci hanya boleh diisi sekali: mengganti ditolak BT423',
  pg_temp.galat(format('UPDATE rapor_intrakurikuler SET id_storage_object_pdf = %L WHERE id_siswa = %L AND id_semester = %L', gen_random_uuid(), (SELECT siswa[1] FROM f), (SELECT sem FROM f))) IN ('BT423', '23503'));

-- ─── G. Semester genap: keputusan wajib (rapor_catatan terkunci setelah disetujui) ─────────────────────────────────
-- Semester fixture disamarkan sebagai genap di dalam transaksi ini (indeks unik semester_ke dilepas, DDL ikut di-ROLLBACK).
DO $$
DECLARE v_idx text;
BEGIN
  SELECT indexname INTO v_idx FROM pg_indexes WHERE schemaname = current_schema() AND tablename = 'semester' AND indexdef ILIKE '%semester_ke%' AND indexdef ILIKE '%UNIQUE%' LIMIT 1;
  IF v_idx IS NOT NULL THEN EXECUTE format('DROP INDEX %I', v_idx); END IF;
END $$;
UPDATE semester SET semester_ke = 2 WHERE id = (SELECT sem FROM f);
UPDATE rapor_catatan SET keputusan = NULL, status_rapor = 'DRAFT' WHERE id_siswa = (SELECT siswa[3] FROM f) AND id_semester = (SELECT sem FROM f);
SET LOCAL ROLE siakad_app;
SELECT pg_temp.aktor((SELECT user_wali FROM f), 'GURU,WALI_KELAS');
SELECT pg_temp.cek('G1 siswa 3 (semester genap, keputusan kosong): ajukan ditolak BT422 karena keputusan atau nilai belum ada',
  pg_temp.galat(format('SELECT sp_ajukan_rapor(%L, %L)', (SELECT siswa[3] FROM f), (SELECT sem FROM f))) = 'BT422');
SELECT pg_temp.cek('G2 pesan menyebut keputusan bila nilai sudah lengkap',
  (SELECT total = lengkap FROM fn_kelengkapan_rapor((SELECT siswa[3] FROM f), (SELECT sem FROM f)))
  AND pg_temp.pesan(format('SELECT sp_ajukan_rapor(%L, %L)', (SELECT siswa[3] FROM f), (SELECT sem FROM f))) ILIKE '%keputusan%');
SELECT pg_temp.cek('G3 dengan keputusan terisi: ajukan berhasil',
  pg_temp.galat(format('INSERT INTO rapor_catatan (id_siswa, id_semester, id_rombel, keputusan) VALUES (%L, %L, %L, ''NAIK'') ON CONFLICT (id_siswa, id_semester) DO UPDATE SET keputusan = ''NAIK''',
    (SELECT siswa[3] FROM f), (SELECT sem FROM f), (SELECT rombel FROM f))) = 'OK'
  AND pg_temp.galat(format('SELECT sp_ajukan_rapor(%L, %L)', (SELECT siswa[3] FROM f), (SELECT sem FROM f))) = 'OK');
SELECT pg_temp.cek('G4a keputusan dikosongkan setelah diajukan (kolom isian, masih boleh)',
  pg_temp.galat(format('UPDATE rapor_catatan SET keputusan = NULL WHERE id_siswa = %L AND id_semester = %L', (SELECT siswa[3] FROM f), (SELECT sem FROM f))) = 'OK');
SELECT pg_temp.aktor((SELECT user_kepsek FROM f), 'KEPALA_SEKOLAH');
SELECT pg_temp.cek('G4 setujui tanpa keputusan ditolak BT422 (diperiksa ulang saat setujui)',
  pg_temp.galat(format('SELECT sp_setujui_rapor(%L, %L, %L, %L, ''berkas'', ''jnj/rapor/z'')', (SELECT siswa[3] FROM f), (SELECT sem FROM f), (SELECT user_kepsek FROM f), gen_random_uuid())) = 'BT422');

-- ─── H. Buka persetujuan (sp_buka_persetujuan_rapor: koreksi keputusan oleh ADMIN_JENJANG) ─────────────────────────
SELECT pg_temp.aktor((SELECT user_kepsek FROM f), 'KEPALA_SEKOLAH');
SELECT pg_temp.cek('H1 kepala sekolah tidak boleh membuka persetujuan: BT403',
  pg_temp.galat(format('SELECT sp_buka_persetujuan_rapor(%L, %L, ''Salah keputusan'')', (SELECT siswa[1] FROM f), (SELECT sem FROM f))) = 'BT403');
SELECT pg_temp.aktor((SELECT user_kepsek FROM f), 'ADMIN_JENJANG');
SELECT pg_temp.cek('H2 alasan kosong ditolak BT422',
  pg_temp.galat(format('SELECT sp_buka_persetujuan_rapor(%L, %L, ''   '')', (SELECT siswa[1] FROM f), (SELECT sem FROM f))) = 'BT422');
SELECT pg_temp.cek('H3 status selain DISETUJUI ditolak BT409',
  pg_temp.galat(format('SELECT sp_buka_persetujuan_rapor(%L, %L, ''Koreksi'')', (SELECT siswa[3] FROM f), (SELECT sem FROM f))) = 'BT409');
-- K-14 Opsi 1 (BUG-053): sebelum Naik Semester siswa 1 belum dipindahkan, sehingga pembukaan langsung mengembalikan DRAFT (pemindahan TIDAK_ADA).
SELECT pg_temp.cek('H5 admin membuka persetujuan siswa 1 (sebelum Naik Semester): pemindahan TIDAK_ADA',
  (SELECT sp_buka_persetujuan_rapor(siswa[1], sem, 'Salah pilih keputusan') ->> 'pemindahan' FROM f) = 'TIDAK_ADA');
SELECT pg_temp.cek('H6 status kembali DRAFT, is_locked false, id PDF dilepas, penempatan kembali AKTIF di rombel asal',
  EXISTS (SELECT 1 FROM rapor_catatan c, f WHERE c.id_siswa = f.siswa[1] AND c.id_semester = f.sem AND c.status_rapor = 'DRAFT' AND NOT c.is_locked)
  AND NOT EXISTS (SELECT 1 FROM rapor_intrakurikuler r, f WHERE r.id_siswa = f.siswa[1] AND r.id_semester = f.sem AND (r.is_locked OR r.id_storage_object_pdf IS NOT NULL))
  AND (SELECT id_rombel FROM penempatan_siswa, f WHERE id_siswa = f.siswa[1] AND status = 'AKTIF') = (SELECT rombel FROM f));
RESET ROLE;
SELECT pg_temp.cek('H7 PDF lama tetap ATTACHED (immutable), audit_log BUKA_RAPOR tercatat, dan trigger lock aktif kembali',
  EXISTS (SELECT 1 FROM schema_yayasan.storage_objects o, st WHERE o.id = st.id AND o.status_berkas = 'ATTACHED')
  AND EXISTS (SELECT 1 FROM schema_yayasan.audit_log a, rapor_catatan c, f
              WHERE a.aksi = 'BUKA_RAPOR' AND a.id_record_target = c.id AND c.id_siswa = f.siswa[1] AND c.id_semester = f.sem)
  AND NOT EXISTS (SELECT 1 FROM pg_trigger t JOIN pg_class cl ON cl.oid = t.tgrelid JOIN pg_namespace ns ON ns.oid = cl.relnamespace
                  WHERE ns.nspname = current_schema() AND t.tgname = 'trg_guard_locked' AND t.tgenabled <> 'O'));

-- ─── I. BUG-115: hanya rapor DISETUJUI paling akhir yang boleh dibuka; tujuan dicari di semester LANGSUNG sesudahnya ───────
-- Keadaan akhir disusun langsung (tanpa memicu KEP-21) dengan session_replication_role = replica, lalu dikembalikan ke origin
-- sebelum fungsi diuji. Urutan semester memakai tgl_mulai karena G menyamarkan semester fixture menjadi semester_ke = 2.
--   siswa 2 (skenario B): Ganjil dan Genap sudah DISETUJUI, siswa sudah naik dan AKTIF di rombel semester tahun ajaran berikutnya.
--   siswa 3 (skenario A): Ganjil dan Genap sudah DISETUJUI, Genap berkeputusan LULUS, siswa berstatus LULUS.
RESET ROLE;
SET LOCAL session_replication_role = replica;
-- Pastikan rombel genap padanan ada untuk fixture I (sejak K-14 Opsi 1, D4 tidak lagi membuat rombel genap secara dini).
INSERT INTO rombel (id_kelas, id_semester, id_kurikulum, nama_rombel, is_active)
SELECT r1.id_kelas, g.id, r1.id_kurikulum, r1.nama_rombel, true
FROM f
JOIN semester s1 ON s1.id = f.sem
JOIN LATERAL (SELECT s2.id FROM semester s2 WHERE s2.tgl_mulai > s1.tgl_mulai ORDER BY s2.tgl_mulai LIMIT 1) g ON true
JOIN rombel r1 ON r1.id = f.rombel
WHERE NOT EXISTS (SELECT 1 FROM rombel rg WHERE rg.id_semester = g.id AND rg.id_kelas = r1.id_kelas AND rg.nama_rombel = r1.nama_rombel);
CREATE TEMP TABLE i AS
SELECT f.siswa[2] AS s_b, f.siswa[3] AS s_a, f.sem AS sem_ganjil, f.rombel AS rombel_ganjil,
       g.id AS sem_genap, rg.id AS rombel_genap,
       gen_random_uuid() AS ta_baru, gen_random_uuid() AS sem_baru, gen_random_uuid() AS rombel_baru
FROM f
JOIN semester s1 ON s1.id = f.sem
JOIN LATERAL (SELECT s2.id FROM semester s2 WHERE s2.tgl_mulai > s1.tgl_mulai ORDER BY s2.tgl_mulai LIMIT 1) g ON true
JOIN rombel r1 ON r1.id = f.rombel
JOIN rombel rg ON rg.id_semester = g.id AND rg.id_kelas = r1.id_kelas AND rg.nama_rombel = r1.nama_rombel;
GRANT SELECT ON i TO siakad_app;
SELECT pg_temp.cek('I0 fixture: semester genap dan rombel genap tersedia',
  (SELECT count(*) = 1 AND bool_and(sem_genap IS NOT NULL AND rombel_genap IS NOT NULL) FROM i));

INSERT INTO tahun_ajaran (id, kode, nama, tgl_mulai, tgl_selesai, is_active)
SELECT ta_baru, '2099/2100', 'Uji BUG-115', DATE '2099-07-01', DATE '2100-06-30', false FROM i;
INSERT INTO semester (id, id_tahun_ajaran, semester_ke, nama, tgl_mulai, tgl_selesai, is_active)
SELECT sem_baru, ta_baru, 1, 'Ganjil 2099', DATE '2099-07-01', DATE '2099-12-31', false FROM i;
INSERT INTO rombel (id, id_kelas, id_semester, id_kurikulum, nama_rombel, is_active)
SELECT i.rombel_baru, r.id_kelas, i.sem_baru, r.id_kurikulum, 'UJI-115', true FROM i JOIN rombel r ON r.id = i.rombel_ganjil;

-- Skenario B: siswa 2 sudah di rombel semester baru; penempatan Ganjil dan Genap SELESAI.
UPDATE penempatan_siswa SET status = 'SELESAI' WHERE id_siswa = (SELECT s_b FROM i) AND id_rombel = (SELECT rombel_ganjil FROM i);
INSERT INTO penempatan_siswa (id_siswa, id_rombel, status)
SELECT s_b, rombel_genap, 'SELESAI' FROM i UNION ALL SELECT s_b, rombel_baru, 'AKTIF' FROM i;
-- Skenario A: siswa 3 LULUS; penempatan Ganjil dan Genap SELESAI, tidak ada penempatan AKTIF.
UPDATE penempatan_siswa SET status = 'SELESAI' WHERE id_siswa = (SELECT s_a FROM i) AND id_rombel = (SELECT rombel_ganjil FROM i);
INSERT INTO penempatan_siswa (id_siswa, id_rombel, status) SELECT s_a, rombel_genap, 'SELESAI' FROM i;
UPDATE siswa SET status_siswa = 'LULUS' WHERE id = (SELECT s_a FROM i);
INSERT INTO rapor_catatan (id_siswa, id_semester, id_rombel, status_rapor, is_locked, keputusan)
SELECT s, sem, rom, 'DISETUJUI', true, kep
FROM i, LATERAL (VALUES (s_b, sem_ganjil, rombel_ganjil, NULL::varchar), (s_b, sem_genap, rombel_genap, 'NAIK'),
                        (s_a, sem_ganjil, rombel_ganjil, NULL::varchar), (s_a, sem_genap, rombel_genap, 'LULUS')) AS v(s, sem, rom, kep)
ON CONFLICT (id_siswa, id_semester) DO UPDATE SET status_rapor = 'DISETUJUI', is_locked = true, keputusan = EXCLUDED.keputusan, id_rombel = EXCLUDED.id_rombel;
SET LOCAL session_replication_role = origin;

SET LOCAL ROLE siakad_app;
SELECT pg_temp.aktor((SELECT user_kepsek FROM f), 'ADMIN_JENJANG');
SELECT pg_temp.cek('I1 skenario B: siswa sudah naik ke tahun ajaran berikutnya, buka Ganjil ditolak BT409 (penempatan terbaru tidak boleh terhapus)',
  pg_temp.galat(format('SELECT sp_buka_persetujuan_rapor(%L, %L, ''Koreksi'')', (SELECT s_b FROM i), (SELECT sem_ganjil FROM i))) = 'BT409');
SELECT pg_temp.cek('I2 skenario A: siswa LULUS dengan rapor Genap DISETUJUI, buka Ganjil ditolak BT409 (alumni tidak boleh hidup lagi)',
  pg_temp.galat(format('SELECT sp_buka_persetujuan_rapor(%L, %L, ''Koreksi'')', (SELECT s_a FROM i), (SELECT sem_ganjil FROM i))) = 'BT409');
RESET ROLE;
SELECT pg_temp.cek('I3 setelah penolakan: siswa 2 masih AKTIF di rombel semester baru, siswa 3 masih LULUS, rapor Ganjil tetap DISETUJUI',
  EXISTS (SELECT 1 FROM penempatan_siswa p, i WHERE p.id_siswa = i.s_b AND p.id_rombel = i.rombel_baru AND p.status = 'AKTIF')
  AND (SELECT status_siswa FROM siswa, i WHERE siswa.id = i.s_a) = 'LULUS'
  AND (SELECT count(*) FROM rapor_catatan c, i WHERE c.id_siswa IN (i.s_a, i.s_b) AND c.id_semester = i.sem_ganjil AND c.status_rapor = 'DISETUJUI' AND c.is_locked) = 2);

-- Rapor DISETUJUI paling akhir tetap bisa dibuka, dan yang dibatalkan hanya tujuan langsungnya.
SET LOCAL ROLE siakad_app;
SELECT pg_temp.aktor((SELECT user_kepsek FROM f), 'ADMIN_JENJANG');
SELECT pg_temp.cek('I4 buka Genap siswa 3 (rapor paling akhir, LULUS): hasil LULUS_DIBATALKAN',
  (SELECT sp_buka_persetujuan_rapor(s_a, sem_genap, 'Salah keputusan LULUS') ->> 'pemindahan' FROM i) = 'LULUS_DIBATALKAN');
SELECT pg_temp.cek('I5 buka Genap siswa 2 (rapor paling akhir, NAIK): hasil DIBATALKAN',
  (SELECT sp_buka_persetujuan_rapor(s_b, sem_genap, 'Salah keputusan NAIK') ->> 'pemindahan' FROM i) = 'DIBATALKAN');
RESET ROLE;
SELECT pg_temp.cek('I6 siswa 3 AKTIF lagi di rombel Genap, rombel Ganjil tetap SELESAI, rapor Genap DRAFT',
  (SELECT status_siswa FROM siswa, i WHERE siswa.id = i.s_a) = 'AKTIF'
  AND (SELECT count(*) FROM penempatan_siswa p, i WHERE p.id_siswa = i.s_a AND p.status = 'AKTIF') = 1
  AND EXISTS (SELECT 1 FROM penempatan_siswa p, i WHERE p.id_siswa = i.s_a AND p.id_rombel = i.rombel_genap AND p.status = 'AKTIF')
  AND EXISTS (SELECT 1 FROM penempatan_siswa p, i WHERE p.id_siswa = i.s_a AND p.id_rombel = i.rombel_ganjil AND p.status = 'SELESAI')
  AND EXISTS (SELECT 1 FROM rapor_catatan c, i WHERE c.id_siswa = i.s_a AND c.id_semester = i.sem_genap AND c.status_rapor = 'DRAFT' AND NOT c.is_locked));
SELECT pg_temp.cek('I7 siswa 2: penempatan semester baru (tujuan langsung) terhapus, AKTIF lagi di rombel Genap, rapor Genap DRAFT',
  NOT EXISTS (SELECT 1 FROM penempatan_siswa p, i WHERE p.id_siswa = i.s_b AND p.id_rombel = i.rombel_baru)
  AND (SELECT count(*) FROM penempatan_siswa p, i WHERE p.id_siswa = i.s_b AND p.status = 'AKTIF') = 1
  AND EXISTS (SELECT 1 FROM penempatan_siswa p, i WHERE p.id_siswa = i.s_b AND p.id_rombel = i.rombel_genap AND p.status = 'AKTIF')
  AND EXISTS (SELECT 1 FROM rapor_catatan c, i WHERE c.id_siswa = i.s_b AND c.id_semester = i.sem_genap AND c.status_rapor = 'DRAFT' AND NOT c.is_locked));

-- ─── J. BUG-052: nilai rapor basi ditolak saat ajukan maupun setujui sampai Hitung ulang dijalankan ──────────────────
-- Siswa 1 kembali DRAFT setelah H5 (di rombel ganjil, semester disamarkan genap di G sehingga punya keputusan).
RESET ROLE;
UPDATE rapor_catatan SET keputusan = 'NAIK' WHERE id_siswa = (SELECT siswa[1] FROM f) AND id_semester = (SELECT sem FROM f);
CREATE TEMP TABLE j_pm AS
SELECT p.id AS pm, p.id_mata_pelajaran AS mapel FROM pengampu_mapel p, f
WHERE p.id_rombel = f.rombel AND p.id_semester = f.sem AND p.is_active
  AND EXISTS (SELECT 1 FROM penilaian_sumatif ps WHERE ps.id_siswa = f.siswa[1] AND ps.id_pengampu = p.id AND ps.id_semester = f.sem AND ps.jenis_sumatif = 'SAS')
ORDER BY p.id LIMIT 1;
GRANT SELECT ON j_pm TO siakad_app;
SET LOCAL ROLE siakad_app;
SELECT pg_temp.aktor((SELECT user_wali FROM f), 'GURU,WALI_KELAS');
-- Ubah nilai SAS siswa 1 tanpa menekan Hitung ulang: fn_rapor_basi mendeteksi, sp_ajukan_rapor menolak BT422.
UPDATE penilaian_sumatif s SET nilai = CASE WHEN s.nilai >= 50 THEN 10 ELSE 90 END
FROM f, j_pm WHERE s.id_siswa = f.siswa[1] AND s.id_pengampu = j_pm.pm AND s.id_semester = f.sem AND s.jenis_sumatif = 'SAS';
SELECT pg_temp.cek('J1 BUG-052: fn_rapor_basi mendeteksi mapel yang nilai sumbernya diubah tanpa Hitung ulang',
  EXISTS (SELECT 1 FROM fn_rapor_basi((SELECT siswa[1] FROM f), (SELECT sem FROM f)) b, j_pm WHERE b.id_mata_pelajaran = j_pm.mapel));
SELECT pg_temp.cek('J2 BUG-052: sp_ajukan_rapor menolak BT422 bila ada nilai rapor basi',
  pg_temp.galat(format('SELECT sp_ajukan_rapor(%L, %L)', (SELECT siswa[1] FROM f), (SELECT sem FROM f))) = 'BT422');
-- Setelah Hitung ulang, fn_rapor_basi kosong dan sp_ajukan_rapor berhasil.
SELECT sp_hitung_rapor_rombel((SELECT pm FROM j_pm), 'SAS');
SELECT pg_temp.cek('J3 BUG-052: setelah Hitung ulang, fn_rapor_basi kosong dan ajukan berhasil',
  NOT EXISTS (SELECT 1 FROM fn_rapor_basi((SELECT siswa[1] FROM f), (SELECT sem FROM f)))
  AND (SELECT sp_ajukan_rapor(siswa[1], sem) > 0 FROM f));
-- Bila guru mengubah nilai sumber SETELAH diajukan (sebelum dikunci), sp_setujui_rapor juga menolak BT422.
UPDATE penilaian_sumatif s SET nilai = CASE WHEN s.nilai >= 50 THEN 20 ELSE 85 END
FROM f, j_pm WHERE s.id_siswa = f.siswa[1] AND s.id_pengampu = j_pm.pm AND s.id_semester = f.sem AND s.jenis_sumatif = 'SAS';
SELECT pg_temp.aktor((SELECT user_kepsek FROM f), 'KEPALA_SEKOLAH');
SELECT pg_temp.cek('J4 BUG-052: sp_setujui_rapor menolak BT422 bila nilai sumber berubah saat DIAJUKAN',
  pg_temp.galat(format('SELECT sp_setujui_rapor(%L, %L, %L, %L, ''berkas'', ''jnj/rapor/basi'')',
    (SELECT siswa[1] FROM f), (SELECT sem FROM f), (SELECT user_kepsek FROM f), gen_random_uuid())) = 'BT422');

-- ─── J5-J8. BUG-056: menghapus satu LM siswa 1 (sementara siswa lain masih punya 4 LM) ditolak BT422 saat ajukan dan setujui ──
-- Hapus satu LM milik siswa 1 di j_pm, lalu pulihkan nilai SLM itu agar bagian L tetap berjalan normal.
RESET ROLE;
CREATE TEMP TABLE j_slm_bak AS
SELECT s.* FROM penilaian_sumatif s, f, j_pm
WHERE s.id_siswa = f.siswa[1] AND s.id_pengampu = j_pm.pm AND s.id_semester = f.sem AND s.jenis_sumatif = 'SLM'
  AND s.id_lingkup_materi = (
    SELECT ps.id_lingkup_materi FROM penilaian_sumatif ps
    WHERE ps.id_siswa = f.siswa[1] AND ps.id_pengampu = j_pm.pm AND ps.id_semester = f.sem AND ps.jenis_sumatif = 'SLM'
    ORDER BY ps.id_lingkup_materi LIMIT 1
  );
GRANT SELECT ON j_slm_bak TO siakad_app;
SET LOCAL ROLE siakad_app;
SELECT pg_temp.aktor((SELECT user_kepsek FROM f), 'KEPALA_SEKOLAH');
DELETE FROM penilaian_sumatif s USING j_slm_bak b WHERE s.id = b.id;
SELECT pg_temp.cek('J5 BUG-056: sp_setujui_rapor menolak BT422 menyebut Lingkup materi saat satu LM siswa 1 kosong',
  pg_temp.galat(format('SELECT sp_setujui_rapor(%L, %L, %L, %L, ''berkas'', ''jnj/rapor/lm'')',
    (SELECT siswa[1] FROM f), (SELECT sem FROM f), (SELECT user_kepsek FROM f), gen_random_uuid())) = 'BT422'
  AND pg_temp.pesan(format('SELECT sp_setujui_rapor(%L, %L, %L, %L, ''berkas'', ''jnj/rapor/lm'')',
    (SELECT siswa[1] FROM f), (SELECT sem FROM f), (SELECT user_kepsek FROM f), gen_random_uuid())) ILIKE '%Lingkup materi%');
SELECT pg_temp.cek('J6 BUG-056: kembalikan lalu ajukan dengan LM kurang tetap ditolak BT422 menyebut Lingkup materi',
  (SELECT sp_kembalikan_rapor(siswa[1], sem, 'Cek LM') FROM f));
SELECT pg_temp.aktor((SELECT user_wali FROM f), 'GURU,WALI_KELAS');
SELECT sp_hitung_rapor_rombel((SELECT pm FROM j_pm), 'SAS');
SELECT pg_temp.cek('J7 BUG-056: setelah Hitung ulang, NA menjadi NULL dan sp_ajukan_rapor menolak BT422 menyebut Lingkup materi',
  EXISTS (SELECT 1 FROM rapor_intrakurikuler r, f, j_pm WHERE r.id_siswa = f.siswa[1] AND r.id_mata_pelajaran = j_pm.mapel AND r.id_semester = f.sem AND r.jenis_rapor = 'SAS' AND r.nilai_akhir_angka IS NULL)
  AND pg_temp.galat(format('SELECT sp_ajukan_rapor(%L, %L)', (SELECT siswa[1] FROM f), (SELECT sem FROM f))) = 'BT422'
  AND pg_temp.pesan(format('SELECT sp_ajukan_rapor(%L, %L)', (SELECT siswa[1] FROM f), (SELECT sem FROM f))) ILIKE '%Lingkup materi%');
-- Pulihkan SLM siswa 1, hitung ulang, dan ajukan lagi agar bagian L menerima siswa 1 dalam status DIAJUKAN seperti semula.
INSERT INTO penilaian_sumatif (id, id_siswa, id_pengampu, id_lingkup_materi, id_tujuan_pembelajaran, id_semester, jenis_sumatif, teknik, nilai, tanggal_penilaian)
SELECT id, id_siswa, id_pengampu, id_lingkup_materi, id_tujuan_pembelajaran, id_semester, jenis_sumatif, teknik, nilai, tanggal_penilaian FROM j_slm_bak;
SELECT sp_hitung_rapor_rombel((SELECT pm FROM j_pm), 'SAS');
SELECT pg_temp.cek('J8 BUG-056: setelah LM dipulihkan dan Hitung ulang, ajukan berhasil kembali',
  (SELECT sp_ajukan_rapor(siswa[1], sem) > 0 FROM f));

-- ─── L. BUG-117 (K-13): periode SAS ditutup memblokir catatan, deskripsi, hitung, dan ajukan; KS tetap bisa kembalikan & setujui ──
RESET ROLE;
INSERT INTO periode_input_nilai (id_semester, id_rombel, jenis, mulai, selesai)
SELECT sem, rombel, 'SAS', now() - interval '10 days', now() - interval '1 day' FROM f;
SET LOCAL ROLE siakad_app;
SELECT pg_temp.aktor((SELECT user_kepsek FROM f), 'KEPALA_SEKOLAH');
SELECT pg_temp.cek('L1 BUG-117: kepala sekolah tetap dapat mengembalikan rapor walau periode SAS ditutup',
  (SELECT sp_kembalikan_rapor(siswa[1], sem, 'Kembalikan saat periode tutup') FROM f));
SELECT pg_temp.aktor((SELECT user_wali FROM f), 'GURU,WALI_KELAS');
SELECT pg_temp.cek('L2 BUG-117: periode SAS ditutup memblokir wali kelas untuk catatan, deskripsi, hitung, dan ajukan (BT423)',
  pg_temp.galat(format('UPDATE rapor_catatan SET catatan_wali_kelas = ''coba'' WHERE id_siswa = %L AND id_semester = %L', (SELECT siswa[1] FROM f), (SELECT sem FROM f))) = 'BT423'
  AND pg_temp.galat(format('UPDATE rapor_intrakurikuler SET deskripsi_capaian_custom = ''coba'' WHERE id_siswa = %L AND id_semester = %L', (SELECT siswa[1] FROM f), (SELECT sem FROM f))) = 'BT423'
  AND pg_temp.galat(format('SELECT sp_hitung_rapor_rombel(%L, ''SAS'')', (SELECT pm FROM j_pm))) = 'BT423'
  AND pg_temp.galat(format('SELECT sp_ajukan_rapor(%L, %L)', (SELECT siswa[1] FROM f), (SELECT sem FROM f))) = 'BT423');
SELECT pg_temp.aktor((SELECT user_kepsek FROM f), 'ADMIN_JENJANG');
SELECT pg_temp.cek('L3 BUG-117: admin tanpa alasan ditolak BT422 untuk catatan dan ajukan saat periode SAS ditutup',
  pg_temp.galat(format('UPDATE rapor_catatan SET catatan_wali_kelas = ''tanpa alasan'' WHERE id_siswa = %L AND id_semester = %L', (SELECT siswa[1] FROM f), (SELECT sem FROM f))) = 'BT422'
  AND pg_temp.galat(format('SELECT sp_ajukan_rapor(%L, %L)', (SELECT siswa[1] FROM f), (SELECT sem FROM f))) = 'BT422');
SELECT set_config('app.alasan_override_periode', 'Koreksi dan pengajuan susulan disetujui kepala sekolah', true);
SELECT pg_temp.cek('L4 BUG-117: admin dengan alasan berhasil hitung ulang, ubah catatan, dan ajukan rapor saat periode SAS ditutup',
  pg_temp.galat(format('SELECT sp_hitung_rapor_rombel(%L, ''SAS'')', (SELECT pm FROM j_pm))) = 'OK'
  AND pg_temp.galat(format('UPDATE rapor_catatan SET catatan_wali_kelas = ''Catatan susulan'' WHERE id_siswa = %L AND id_semester = %L', (SELECT siswa[1] FROM f), (SELECT sem FROM f))) = 'OK'
  AND (SELECT sp_ajukan_rapor(siswa[1], sem) > 0 FROM f));
SELECT set_config('app.alasan_override_periode', '', true), set_config('app.override_periode_logged', '', true);
SELECT pg_temp.aktor((SELECT user_kepsek FROM f), 'KEPALA_SEKOLAH');
SELECT pg_temp.cek('L5 BUG-117: kepala sekolah tetap dapat menyetujui rapor walau periode SAS sudah ditutup',
  (SELECT sp_setujui_rapor(siswa[1], sem, user_kepsek, gen_random_uuid(), 'berkas', 'jnj/rapor/tutup') > 0 FROM f));

-- ─── K. BUG-114: setelah semester berganti ke Genap, sp_buka_persetujuan_rapor pada semester lampau ditolak BT423 ────
RESET ROLE;
SELECT set_config('app.naik_semester', 'on', true);
UPDATE semester SET is_active = false WHERE id = (SELECT sem FROM f);
UPDATE semester SET is_active = true WHERE id = (SELECT sem_genap FROM i);
SELECT set_config('app.naik_semester', '', true);
SET LOCAL ROLE siakad_app;
SELECT pg_temp.aktor((SELECT user_kepsek FROM f), 'ADMIN_JENJANG');
SELECT pg_temp.cek('K1 BUG-114: sp_buka_persetujuan_rapor pada semester lampau ditolak BT423',
  pg_temp.galat(format('SELECT sp_buka_persetujuan_rapor(%L, %L, ''Koreksi terlambat'')', (SELECT s_b FROM i), (SELECT sem_ganjil FROM i))) = 'BT423');

ROLLBACK;
