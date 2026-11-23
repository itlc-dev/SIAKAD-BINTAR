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

-- ─── B. Hak tabel: status_rapor dan is_locked tidak bisa ditulis aplikasi ───────────────────────────────────────────
SELECT pg_temp.cek('B1 UPDATE langsung status_rapor = DISETUJUI ditolak 42501 (privilese kolom)',
  pg_temp.galat(format('UPDATE rapor_catatan SET status_rapor = ''DISETUJUI'' WHERE id_siswa = %L', (SELECT siswa[1] FROM f))) = '42501');
SELECT pg_temp.cek('B2 UPDATE langsung is_locked ditolak 42501',
  pg_temp.galat(format('UPDATE rapor_catatan SET is_locked = true WHERE id_siswa = %L', (SELECT siswa[1] FROM f))) = '42501');
SELECT pg_temp.cek('B3 wali kelas masih boleh mengisi catatan, kehadiran, dan keputusan (kolom isian)',
  pg_temp.galat(format('UPDATE rapor_catatan SET catatan_wali_kelas = ''Rajin'', sakit = 1, izin = 2, alpha = 0, keputusan = ''NAIK'' WHERE id_siswa = %L', (SELECT siswa[1] FROM f))) = 'OK');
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
SELECT pg_temp.cek('D7 KEP-21: siswa pindah ke rombel semester genap, penempatan ganjil SELESAI (tanpa kode kenaikan di service)',
  (SELECT count(*) FROM penempatan_siswa ps, f WHERE ps.id_siswa = f.siswa[1] AND ps.status = 'AKTIF') = 1
  AND EXISTS (SELECT 1 FROM penempatan_siswa ps, awal a WHERE ps.id_siswa = a.id_siswa AND ps.id_rombel = a.rombel_ganjil AND ps.status = 'SELESAI' AND a.id_siswa = (SELECT siswa[1] FROM f))
  AND EXISTS (SELECT 1 FROM penempatan_siswa ps JOIN rombel r ON r.id = ps.id_rombel JOIN semester s ON s.id = r.id_semester, f
              WHERE ps.id_siswa = f.siswa[1] AND ps.status = 'AKTIF' AND s.semester_ke = 2));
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
-- Siswa 1 sudah pindah ke rombel genap (KEP-21), jadi hitung rombel lama tidak lagi menyentuhnya; siswa lain tetap dihitung.
SELECT pg_temp.cek('E6 hitung rombel ganjil: siswa yang tersisa dihitung, rapor siswa 1 yang terkunci tidak berubah',
  (SELECT (h ->> 'dihitung')::int >= 1 AND (h ->> 'terkunci')::int = 0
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
-- Bila siswa sudah punya absensi di rombel tujuan, pembukaan ditolak BT409.
RESET ROLE;
INSERT INTO absensi_harian (id_siswa, id_rombel, tanggal, status_kehadiran)
SELECT f.siswa[1], ps.id_rombel, DATE '2099-01-15', 'HADIR'
FROM f JOIN penempatan_siswa ps ON ps.id_siswa = f.siswa[1] AND ps.status = 'AKTIF' AND ps.id_rombel <> f.rombel;
SET LOCAL ROLE siakad_app;
SELECT pg_temp.aktor((SELECT user_kepsek FROM f), 'ADMIN_JENJANG');
SELECT pg_temp.cek('H4 siswa sudah punya absensi di rombel tujuan -> ditolak BT409',
  pg_temp.galat(format('SELECT sp_buka_persetujuan_rapor(%L, %L, ''Koreksi'')', (SELECT siswa[1] FROM f), (SELECT sem FROM f))) = 'BT409');
RESET ROLE;
DELETE FROM absensi_harian WHERE id_siswa = (SELECT siswa[1] FROM f) AND tanggal = DATE '2099-01-15';
SET LOCAL ROLE siakad_app;
SELECT pg_temp.aktor((SELECT user_kepsek FROM f), 'ADMIN_JENJANG');
SELECT pg_temp.cek('H5 admin membuka persetujuan siswa 1: pemindahan dibatalkan',
  (SELECT sp_buka_persetujuan_rapor(siswa[1], sem, 'Salah pilih keputusan') ->> 'pemindahan' FROM f) = 'DIBATALKAN');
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

ROLLBACK;
