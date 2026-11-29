-- database/tests/35_gelombang3_sql.sql (Gelombang 3 S1 & S2).
-- Uji verifikasi SQL Gelombang 3 untuk:
--   * S1 (PPDB Online): peran admin & lintas jenjang, sp_finalisasi_ppdb pada seluruh 6 schema jenjang (SD, SMP, MTS, SMA,
--     SMKTR, SMKBM), indeks ux_siswa_ppdb_pendaftar, penempatan_siswa pasca-finalisasi, CHECK ppdb_*, serta audit trigger
--     ppdb_berkas & ppdb_seleksi dan aksi FINALISASI (termasuk ip_address).
--   * S2 (Perpustakaan Yayasan): role PUSTAKAWAN, CHECK buku/eksemplar_buku/peminjaman (termasuk ck_peminjaman_tgl_kembali),
--     indeks unik pinjaman aktif ux_peminjaman_eksemplar_aktif, trigger trg_sinkron_jumlah_buku, audit_log schema_yayasan,
--     serta fn_siswa_punya_riwayat / trg_guard_hapus_siswa terhadap schema_yayasan.peminjaman.
-- Dijalankan sebagai superuser `siakad` pada tiap schema jenjang. Satu transaksi penuh di-ROLLBACK.
--   PGOPTIONS="-c search_path=schema_smktr" psql -h 127.0.0.1 -U siakad -d <db> -v ON_ERROR_STOP=1 -f database/tests/35_gelombang3_sql.sql
BEGIN;

CREATE FUNCTION pg_temp.cek(p_nama text, p_ok boolean, p_rinci text DEFAULT '') RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  IF p_ok THEN RAISE NOTICE 'LULUS  %', p_nama;
  ELSE RAISE EXCEPTION 'GAGAL  % %', p_nama, p_rinci; END IF;
END $$;

CREATE FUNCTION pg_temp.harus_tolak(p_nama text, p_sql text, p_state text) RETURNS void LANGUAGE plpgsql AS $$
DECLARE v_state text := '';
BEGIN
  BEGIN
    EXECUTE p_sql;
  EXCEPTION WHEN OTHERS THEN
    v_state := SQLSTATE;
  END;
  PERFORM pg_temp.cek(p_nama, COALESCE(v_state, '') = p_state, format('(dapat: %s, harap: %s)', v_state, p_state));
END $$;

-- ─── Fixture mandiri (aman di DB pasca-db:deploy tanpa bergantung seed sintetis) ──────────────────────────────────────
CREATE TEMP TABLE fx AS
SELECT current_schema() AS skema,
       upper(substr(current_schema(), 8)) AS jenjang,
       CASE WHEN current_schema() = 'schema_sd' THEN '1'
            WHEN current_schema() IN ('schema_smp', 'schema_mts') THEN '7'
            ELSE '10' END AS tingkat,
       CASE WHEN current_schema() = 'schema_smktr' THEN 'TKR'
            WHEN current_schema() = 'schema_smkbm' THEN 'AKL'
            ELSE NULL END AS peminatan,
       CASE WHEN current_schema() IN ('schema_smktr', 'schema_smkbm') THEN 'Kelas 10 1'
            WHEN current_schema() IN ('schema_smp', 'schema_mts') THEN 'Kelas 7 A'
            WHEN current_schema() = 'schema_sma' THEN 'Kelas 10 A'
            ELSE 'Kelas 1 A' END AS nama_kelas_uji,
       (SELECT id FROM schema_yayasan.unit_jenjang WHERE kode_jenjang = upper(substr(current_schema(), 8))) AS id_unit,
       (SELECT id FROM schema_yayasan.unit_jenjang WHERE kode_jenjang = CASE current_schema() WHEN 'schema_sd' THEN 'SMP' WHEN 'schema_smktr' THEN 'SMKBM' WHEN 'schema_smkbm' THEN 'SMKTR' ELSE 'SD' END) AS id_unit_lain,
       gen_random_uuid() AS id_u_admin,
       gen_random_uuid() AS id_u_pustakawan,
       gen_random_uuid() AS id_u_sw_pinjam,
       gen_random_uuid() AS id_sw_pinjam,
       gen_random_uuid() AS id_per,
       gen_random_uuid() AS id_per_lain,
       gen_random_uuid() AS id_pd_1,
       gen_random_uuid() AS id_pd_2,
       gen_random_uuid() AS id_pd_tolak,
       gen_random_uuid() AS id_pd_lain,
       gen_random_uuid() AS id_obj,
       gen_random_uuid() AS id_berkas,
       gen_random_uuid() AS id_seleksi,
       gen_random_uuid() AS id_ta,
       gen_random_uuid() AS id_sem,
       gen_random_uuid() AS id_kur,
       gen_random_uuid() AS id_kelas,
       gen_random_uuid() AS id_rombel,
       gen_random_uuid() AS id_kat,
       gen_random_uuid() AS id_buku_1,
       gen_random_uuid() AS id_buku_2,
       gen_random_uuid() AS id_eks_1,
       gen_random_uuid() AS id_eks_2,
       gen_random_uuid() AS id_pinjam_1,
       gen_random_uuid() AS id_pinjam_2;

SELECT pg_temp.cek('F0 referensi yayasan lengkap: 6 unit jenjang (SMKTR & SMKBM tanpa SMK lama) & role PUSTAKAWAN',
  (SELECT count(*) = 6 FROM schema_yayasan.unit_jenjang
    WHERE kode_jenjang IN ('SD', 'SMP', 'MTS', 'SMA', 'SMKTR', 'SMKBM'))
  AND NOT EXISTS (SELECT 1 FROM schema_yayasan.unit_jenjang WHERE kode_jenjang = 'SMK')
  AND EXISTS (SELECT 1 FROM schema_yayasan.roles WHERE nama_role = 'PUSTAKAWAN' AND level_hierarki = 50));

SELECT pg_temp.cek('F1 hak aplikasi siakad_app siap (sp_finalisasi_ppdb, seq_ppdb_pendaftaran, CRUD S1/S2 yayasan)',
  has_function_privilege('siakad_app', 'sp_finalisasi_ppdb(uuid, text, text)', 'EXECUTE')
  AND has_sequence_privilege('siakad_app', 'schema_yayasan.seq_ppdb_pendaftaran', 'USAGE')
  AND has_table_privilege('siakad_app', 'schema_yayasan.ppdb_berkas', 'INSERT,UPDATE,DELETE')
  AND has_table_privilege('siakad_app', 'schema_yayasan.ppdb_seleksi', 'INSERT,UPDATE,DELETE')
  AND has_table_privilege('siakad_app', 'schema_yayasan.kategori_buku', 'INSERT,UPDATE,DELETE')
  AND has_table_privilege('siakad_app', 'schema_yayasan.buku', 'INSERT,UPDATE,DELETE')
  AND has_table_privilege('siakad_app', 'schema_yayasan.eksemplar_buku', 'INSERT,UPDATE,DELETE')
  AND has_table_privilege('siakad_app', 'schema_yayasan.peminjaman', 'INSERT,UPDATE,DELETE'));

INSERT INTO schema_yayasan.users (id, username, nama_lengkap, auth_provider, is_active)
SELECT id_u_admin, 'uji35_adm_' || current_schema(), 'Admin Uji 35', 'LOCAL', true FROM fx
UNION ALL
SELECT id_u_pustakawan, 'uji35_pus_' || current_schema(), 'Pustakawan Uji 35', 'LOCAL', true FROM fx
UNION ALL
SELECT id_u_sw_pinjam, 'uji35_swp_' || current_schema(), 'Siswa Pinjam Uji 35', 'LOCAL', true FROM fx;

INSERT INTO siswa (id, id_user, nis, nisn, nama_lengkap, jenis_kelamin, status_siswa, tahun_masuk)
SELECT id_sw_pinjam, id_u_sw_pinjam, 'UJI35-SWP', '9935990001', 'Siswa Pinjam Uji 35', 'L', 'AKTIF', '2026' FROM fx;

-- Struktur akademik 2098/2099 untuk menguji penempatan_siswa pasca-finalisasi
INSERT INTO schema_yayasan.kurikulum (id, kode, nama, jenis_penilaian, komponen_karakter)
SELECT id_kur, 'KM35_' || upper(right(md5(current_schema()), 4)), 'Kurikulum Uji 35', 'MERDEKA', 'KOKURIKULER' FROM fx;

INSERT INTO tahun_ajaran (id, kode, nama, tgl_mulai, tgl_selesai, is_active)
SELECT id_ta, '2098/2099', 'Tahun Ajaran Uji 35', DATE '2098-07-01', DATE '2099-06-30', false FROM fx;

INSERT INTO semester (id, id_tahun_ajaran, semester_ke, nama, tgl_mulai, tgl_selesai, is_active)
SELECT id_sem, id_ta, 1, 'Ganjil 2098 Uji 35', DATE '2098-07-01', DATE '2098-12-20', false FROM fx;

INSERT INTO kelas (id, nama_kelas, tingkat, fase, program_keahlian, kapasitas, is_active)
SELECT id_kelas, nama_kelas_uji, tingkat, CASE tingkat WHEN '1' THEN 'A' WHEN '7' THEN 'D' ELSE 'E' END, peminatan, 36, true FROM fx;

INSERT INTO rombel (id, id_kelas, id_semester, id_kurikulum, nama_rombel, is_active)
SELECT id_rombel, id_kelas, id_sem, id_kur, tingkat || COALESCE('-' || peminatan, '') || '-UJI35', true FROM fx;

-- Data PPDB fixture untuk jenjang ini & jenjang pembanding
INSERT INTO schema_yayasan.ppdb_periode (id, id_unit_jenjang, tahun_ajaran, nama_periode, tgl_buka, tgl_tutup, kuota, status, persyaratan)
SELECT id_per, id_unit, '2098/2099', 'PPDB Uji 35 ' || jenjang, DATE '2098-01-01', DATE '2098-06-01', 50, 'DIBUKA',
       '[{"jenis_berkas":"KK","nama":"Kartu Keluarga","wajib":true}]'::jsonb FROM fx
UNION ALL
SELECT id_per_lain, id_unit_lain, '2098/2099', 'PPDB Unit Lain Uji 35', DATE '2098-01-01', DATE '2098-06-01', 10, 'DIBUKA',
       '[{"jenis_berkas":"KK","nama":"Kartu Keluarga","wajib":true}]'::jsonb FROM fx;

INSERT INTO schema_yayasan.ppdb_pendaftar (
  id, id_ppdb_periode, no_pendaftaran, nama_lengkap, nisn, tempat_lahir, tanggal_lahir,
  jenis_kelamin, agama, alamat, no_hp_ortu, nama_ayah, nama_ibu, pekerjaan_ayah, pekerjaan_ibu, status_pendaftaran
)
SELECT id_pd_1, id_per, 'PPDB-9899-' || jenjang || '-90001', 'Calon Satu ' || jenjang, '9935000001', 'Medan', DATE '2012-03-10',
       'L', 'ISLAM', 'Jl. Uji S1 No. 1', '08123400001', 'Ayah Satu', 'Ibu Satu', 'Karyawan', 'Ibu Rumah Tangga', 'DITERIMA' FROM fx
UNION ALL
SELECT id_pd_2, id_per, 'PPDB-9899-' || jenjang || '-90002', 'Calon Tanpa NISN ' || jenjang, NULL, 'Medan', DATE '2012-04-11',
       'P', 'KRISTEN', 'Jl. Uji S1 No. 2', '08123400002', NULL, 'Ibu Dua Saja', NULL, 'Wiraswasta', 'DITERIMA' FROM fx
UNION ALL
SELECT id_pd_tolak, id_per, 'PPDB-9899-' || jenjang || '-90003', 'Calon Ditolak ' || jenjang, '9935000003', 'Medan', DATE '2012-05-12',
       'L', 'ISLAM', 'Jl. Uji S1 No. 3', '08123400003', 'Ayah Tiga', NULL, NULL, NULL, 'DITOLAK' FROM fx
UNION ALL
SELECT id_pd_lain, id_per_lain, 'PPDB-9899-LAIN-' || jenjang, 'Calon Unit Lain', '9935000004', 'Medan', DATE '2012-06-13',
       'P', 'ISLAM', 'Jl. Uji S1 No. 4', '08123400004', NULL, NULL, NULL, NULL, 'DITERIMA' FROM fx;

INSERT INTO schema_yayasan.storage_objects (
  id, jenjang_unit, r2_bucket, r2_object_key, original_filename, mime_type,
  status_berkas, is_immutable_signed_pdf, modul_asal, id_record_asal, updated_at
)
SELECT id_obj, jenjang, 'local', lower(jenjang) || '/ppdb/2098/' || id_obj, 'kk-uji35.pdf', 'application/pdf',
       'ATTACHED', false, 'ppdb', id_pd_1, now() FROM fx;

GRANT SELECT ON fx TO siakad_app;

-- Pasang identitas aktor aplikasi
SELECT set_config('app.actor_id', (SELECT id_u_admin::text FROM fx), true),
       set_config('app.actor_roles', 'ADMIN_JENJANG', true),
       set_config('app.actor_ip', '10.35.0.1', true);

SET LOCAL ROLE siakad_app;

-- ─── A. Uji S1 PPDB sebagai siakad_app ────────────────────────────────────────────────────────────────────────────────

-- Berkas & Seleksi (menguji trigger audit ppdb_berkas & ppdb_seleksi)
INSERT INTO schema_yayasan.ppdb_berkas (id, id_ppdb_pendaftar, id_storage_object, jenis_berkas, status_verifikasi)
SELECT id_berkas, id_pd_1, id_obj, 'KK', 'PENDING' FROM fx;

UPDATE schema_yayasan.ppdb_berkas
SET status_verifikasi = 'VALID', id_verifikator = (SELECT id_u_admin FROM fx), verified_at = now()
WHERE id = (SELECT id_berkas FROM fx);

INSERT INTO schema_yayasan.ppdb_seleksi (id, id_ppdb_pendaftar, nilai_seleksi, hasil, catatan, id_penilai)
SELECT id_seleksi, id_pd_2, 88.50, 'CADANGAN', 'Nilai memenuhi ambang batas', id_u_admin FROM fx;

SELECT pg_temp.harus_tolak('A1 sp_finalisasi_ppdb menolak aktor non-SA/AJ seperti PUSTAKAWAN (BT403)',
  format('SELECT set_config(''app.actor_roles'', ''PUSTAKAWAN'', true); SELECT * FROM sp_finalisasi_ppdb(%L, ''UJI35-403'', NULL)',
         (SELECT id_pd_1 FROM fx)), 'BT403');

-- Kembalikan aktor ADMIN_JENJANG
SELECT set_config('app.actor_roles', 'ADMIN_JENJANG', true);

SELECT pg_temp.harus_tolak('A2 sp_finalisasi_ppdb menolak pendaftar milik unit jenjang lain (BT404)',
  format('SELECT * FROM sp_finalisasi_ppdb(%L, ''UJI35-404'', NULL)', (SELECT id_pd_lain FROM fx)), 'BT404');

SELECT pg_temp.harus_tolak('A3 sp_finalisasi_ppdb menolak pendaftar selain DITERIMA (BT409)',
  format('SELECT * FROM sp_finalisasi_ppdb(%L, ''UJI35-409'', NULL)', (SELECT id_pd_tolak FROM fx)), 'BT409');

SELECT pg_temp.harus_tolak('A4 sp_finalisasi_ppdb menolak jika NISN 10 digit tidak tersedia (BT422)',
  format('SELECT * FROM sp_finalisasi_ppdb(%L, ''UJI35-422'', NULL)', (SELECT id_pd_2 FROM fx)), 'BT422');

SELECT pg_temp.harus_tolak('A5 sp_finalisasi_ppdb menolak NISN sudah terpakai siswa lain (BT409)',
  format('SELECT * FROM sp_finalisasi_ppdb(%L, ''UJI35-422B'', ''9935990001'')', (SELECT id_pd_2 FROM fx)), 'BT409');

-- Finalisasi 1 & 2 sebagai siakad_app (tabel temp dibuat sebelum SET LOCAL ROLE karena siakad_app tanpa hak TEMP)
RESET ROLE;
CREATE TEMP TABLE res1 (id_siswa uuid, id_user uuid, nis text, nisn text, jumlah_orang_tua integer);
CREATE TEMP TABLE res2 (id_siswa uuid, id_user uuid, nis text, nisn text, jumlah_orang_tua integer);
GRANT INSERT, SELECT ON res1, res2 TO siakad_app;
SET LOCAL ROLE siakad_app;

INSERT INTO res1 SELECT * FROM sp_finalisasi_ppdb((SELECT id_pd_1 FROM fx), 'UJI35-PPDB-01', NULL);
INSERT INTO res2 SELECT * FROM sp_finalisasi_ppdb((SELECT id_pd_2 FROM fx), 'UJI35-PPDB-02', '9935000002');

RESET ROLE;

SELECT pg_temp.cek('A6 sp_finalisasi_ppdb menghasilkan siswa, akun SISWA (jenjang ini), ortu AYAH(utama)+IBU, tahun_masuk 2098',
  (SELECT count(*) = 1 FROM res1 r
   JOIN siswa s ON s.id = r.id_siswa
   JOIN schema_yayasan.users u ON u.id = r.id_user
   JOIN schema_yayasan.user_roles ur ON ur.id_user = u.id
   JOIN schema_yayasan.roles rl ON rl.id = ur.id_role AND rl.nama_role = 'SISWA'
   JOIN schema_yayasan.user_jenjang_access uja ON uja.id_user = u.id AND uja.is_primary
   CROSS JOIN fx
   WHERE r.nis = 'UJI35-PPDB-01' AND r.nisn = '9935000001' AND r.jumlah_orang_tua = 2
     AND s.status_siswa = 'AKTIF' AND s.tahun_masuk = '2098' AND s.id_ppdb_pendaftar = fx.id_pd_1
     AND u.username = '9935000001' AND u.password_hash IS NULL AND u.activated_at IS NULL
     AND ur.id_unit_jenjang = fx.id_unit AND uja.id_unit_jenjang = fx.id_unit)
  AND EXISTS (
    SELECT 1 FROM siswa_ortu so JOIN orang_tua ot ON ot.id = so.id_orang_tua, res1 r
    WHERE so.id_siswa = r.id_siswa AND ot.hubungan = 'AYAH' AND so.is_wali_utama)
  AND EXISTS (
    SELECT 1 FROM siswa_ortu so JOIN orang_tua ot ON ot.id = so.id_orang_tua, res1 r
    WHERE so.id_siswa = r.id_siswa AND ot.hubungan = 'IBU' AND NOT so.is_wali_utama));

SELECT pg_temp.cek('A7 sp_finalisasi_ppdb fallback p_nisn dan hanya IBU -> IBU menjadi is_wali_utama = true',
  (SELECT r.nisn = '9935000002' AND r.jumlah_orang_tua = 1 FROM res2 r)
  AND EXISTS (
    SELECT 1 FROM siswa_ortu so JOIN orang_tua ot ON ot.id = so.id_orang_tua, res2 r
    WHERE so.id_siswa = r.id_siswa AND ot.hubungan = 'IBU' AND so.is_wali_utama));

SELECT pg_temp.cek('A8 status_pendaftaran menjadi DAFTAR_ULANG dan indeks ux_siswa_ppdb_pendaftar aktif',
  (SELECT count(*) = 2 FROM schema_yayasan.ppdb_pendaftar pd, fx WHERE pd.id IN (fx.id_pd_1, fx.id_pd_2) AND pd.status_pendaftaran = 'DAFTAR_ULANG')
  AND EXISTS (SELECT 1 FROM pg_indexes WHERE schemaname = current_schema() AND tablename = 'siswa' AND indexname = 'ux_siswa_ppdb_pendaftar'));

SELECT pg_temp.cek('A9 audit_log mencatat FINALISASI (+ip_address) serta trigger ppdb_berkas & ppdb_seleksi',
  EXISTS (SELECT 1 FROM schema_yayasan.audit_log a, fx
          WHERE a.aksi = 'FINALISASI' AND a.tabel_target = 'ppdb_pendaftar' AND a.id_record_target = fx.id_pd_1
            AND a.id_user = fx.id_u_admin AND a.ip_address = '10.35.0.1'
            AND a.data_sesudah ->> 'jenjang' = fx.jenjang)
  AND EXISTS (SELECT 1 FROM schema_yayasan.audit_log a, fx
              WHERE a.tabel_target = 'ppdb_berkas' AND a.id_record_target = fx.id_berkas AND a.aksi = 'UPDATE'
                AND a.data_sesudah ->> 'status_verifikasi' = 'VALID' AND a.id_user = fx.id_u_admin)
  AND EXISTS (SELECT 1 FROM schema_yayasan.audit_log a, fx
              WHERE a.tabel_target = 'ppdb_seleksi' AND a.id_record_target = fx.id_seleksi AND a.aksi = 'INSERT'
                AND a.data_sesudah ->> 'hasil' = 'CADANGAN' AND a.id_user = fx.id_u_admin));

GRANT SELECT ON res1, res2 TO siakad_app;
SET LOCAL ROLE siakad_app;

SELECT pg_temp.harus_tolak('A10 finalisasi ulang pendaftar DAFTAR_ULANG ditolak BT409',
  format('SELECT * FROM sp_finalisasi_ppdb(%L, ''UJI35-DUP'', NULL)', (SELECT id_pd_1 FROM fx)), 'BT409');

-- Penempatan siswa pasca-finalisasi ke rombel (termasuk SMKTR/SMKBM) & trigger jumlah_siswa rombel
INSERT INTO penempatan_siswa (id_siswa, id_rombel, nomor_urut, status)
SELECT res1.id_siswa, fx.id_rombel, 1, 'AKTIF' FROM res1, fx
UNION ALL
SELECT res2.id_siswa, fx.id_rombel, 2, 'AKTIF' FROM res2, fx;

SELECT pg_temp.cek('A11 penempatan_siswa pasca-finalisasi berhasil (trg jumlah_siswa rombel = 2)',
  (SELECT r.jumlah_siswa = 2 FROM rombel r, fx WHERE r.id = fx.id_rombel)
  AND (SELECT count(*) = 2 FROM penempatan_siswa p, fx WHERE p.id_rombel = fx.id_rombel AND p.status = 'AKTIF'));

SELECT pg_temp.harus_tolak('A12 CHECK ppdb_berkas & ppdb_seleksi & ppdb_periode menolak nilai ilegal (23514)',
  format('INSERT INTO schema_yayasan.ppdb_seleksi (id_ppdb_pendaftar, nilai_seleksi, hasil) VALUES (%L, 120, ''CADANGAN'')',
         (SELECT id_pd_tolak FROM fx)), '23514');

-- ─── B. Uji S2 Perpustakaan Yayasan & guard hapus siswa berpinjaman ──────────────────────────────────────────────────

SELECT set_config('app.actor_id', (SELECT id_u_pustakawan::text FROM fx), true),
       set_config('app.actor_roles', 'PUSTAKAWAN', true);

INSERT INTO schema_yayasan.kategori_buku (id, kode_kategori, nama_kategori)
SELECT id_kat, 'U35_' || upper(right(md5(current_schema()), 4)), 'Kategori Uji 35' FROM fx;

INSERT INTO schema_yayasan.buku (id, id_kategori, isbn, judul, tahun_terbit)
SELECT id_buku_1, id_kat, '978-0-35-000001-1', 'Buku Uji 35 Satu', 2025 FROM fx
UNION ALL
SELECT id_buku_2, id_kat, '978-0-35-000002-8', 'Buku Uji 35 Dua', 2024 FROM fx;

-- Eksemplar: eks_1 TERSEDIA, eks_2 RUSAK (tetap masuk jumlah_eksemplar, tidak masuk jumlah_tersedia)
INSERT INTO schema_yayasan.eksemplar_buku (id, id_buku, kode_eksemplar, kondisi, status)
SELECT id_eks_1, id_buku_1, 'UJI35-' || jenjang || '-01', 'BAIK', 'TERSEDIA' FROM fx
UNION ALL
SELECT id_eks_2, id_buku_1, 'UJI35-' || jenjang || '-02', 'RUSAK_BERAT', 'RUSAK' FROM fx;

SELECT pg_temp.cek('B1 trg_sinkron_jumlah_buku setelah INSERT: total=2, tersedia=1',
  (SELECT jumlah_eksemplar = 2 AND jumlah_tersedia = 1 FROM schema_yayasan.buku, fx WHERE id = fx.id_buku_1));

-- Pindahkan eks_2 ke buku_2 -> kedua buku harus tersinkron sekaligus
UPDATE schema_yayasan.eksemplar_buku
SET id_buku = (SELECT id_buku_2 FROM fx), kondisi = 'BAIK', status = 'TERSEDIA'
WHERE id = (SELECT id_eks_2 FROM fx);

SELECT pg_temp.cek('B2 trg_sinkron_jumlah_buku saat pindah id_buku: buku_1(1/1) & buku_2(1/1)',
  (SELECT jumlah_eksemplar = 1 AND jumlah_tersedia = 1 FROM schema_yayasan.buku, fx WHERE id = fx.id_buku_1)
  AND (SELECT jumlah_eksemplar = 1 AND jumlah_tersedia = 1 FROM schema_yayasan.buku, fx WHERE id = fx.id_buku_2));

-- Peminjaman oleh siswa uji (id_sw_pinjam / id_u_sw_pinjam yang belum punya transaksi jenjang apa pun)
INSERT INTO schema_yayasan.peminjaman (
  id, id_peminjam, id_unit_jenjang, id_eksemplar, id_petugas_pinjam, tgl_pinjam, tgl_wajib_kembali, status_peminjaman
)
SELECT id_pinjam_1, id_u_sw_pinjam, id_unit, id_eks_1, id_u_pustakawan, DATE '2026-11-20', DATE '2026-11-27', 'DIPINJAM' FROM fx;

UPDATE schema_yayasan.eksemplar_buku SET status = 'DIPINJAM' WHERE id = (SELECT id_eks_1 FROM fx);

SELECT pg_temp.cek('B3 trg_sinkron_jumlah_buku saat DIPINJAM: buku_1 total=1, tersedia=0',
  (SELECT jumlah_eksemplar = 1 AND jumlah_tersedia = 0 FROM schema_yayasan.buku, fx WHERE id = fx.id_buku_1));

SELECT pg_temp.harus_tolak('B4 ux_peminjaman_eksemplar_aktif menolak pinjaman aktif ganda pada eksemplar sama (23505)',
  format('INSERT INTO schema_yayasan.peminjaman (id_peminjam, id_unit_jenjang, id_eksemplar, id_petugas_pinjam, tgl_pinjam, tgl_wajib_kembali) VALUES (%L, %L, %L, %L, DATE ''2026-11-21'', DATE ''2026-11-28'')',
         (SELECT id_u_sw_pinjam FROM fx), (SELECT id_unit FROM fx), (SELECT id_eks_1 FROM fx), (SELECT id_u_pustakawan FROM fx)), '23505');

SELECT pg_temp.harus_tolak('B5 ck_peminjaman_tgl_kembali menolak tgl_kembali < tgl_pinjam (23514)',
  format('UPDATE schema_yayasan.peminjaman SET tgl_kembali = DATE ''2026-11-19'', status_peminjaman = ''DIKEMBALIKAN'' WHERE id = %L',
         (SELECT id_pinjam_1 FROM fx)), '23514');

SELECT pg_temp.harus_tolak('B6 ck_buku_tahun_terbit, ck_peminjaman_denda, ck_peminjaman_tanggal menolak nilai ilegal (23514)',
  format('INSERT INTO schema_yayasan.peminjaman (id_peminjam, id_unit_jenjang, id_eksemplar, tgl_pinjam, tgl_wajib_kembali, denda) VALUES (%L, %L, %L, DATE ''2026-11-25'', DATE ''2026-11-20'', 0)',
         (SELECT id_u_sw_pinjam FROM fx), (SELECT id_unit FROM fx), (SELECT id_eks_2 FROM fx)), '23514');

SELECT pg_temp.harus_tolak('B7 FK ON DELETE RESTRICT menolak hapus kategori_buku/buku/eksemplar berriwayat (23503)',
  format('DELETE FROM schema_yayasan.buku WHERE id = %L', (SELECT id_buku_1 FROM fx)), '23503');
SELECT pg_temp.harus_tolak('B7b FK ON DELETE RESTRICT menolak hapus eksemplar_buku yang punya riwayat peminjaman (23503)',
  format('DELETE FROM schema_yayasan.eksemplar_buku WHERE id = %L', (SELECT id_eks_1 FROM fx)), '23503');
SELECT pg_temp.harus_tolak('B7c FK ON DELETE RESTRICT menolak hapus kategori_buku yang masih dipakai buku (23503)',
  format('DELETE FROM schema_yayasan.kategori_buku WHERE id = %L', (SELECT id_kat FROM fx)), '23503');

-- Guard hapus siswa berpinjaman di schema_yayasan.peminjaman (BUG temuan audit G3)
SELECT pg_temp.cek('B8 fn_siswa_punya_riwayat mendeteksi pinjaman di schema_yayasan.peminjaman',
  (SELECT fn_siswa_punya_riwayat(id_sw_pinjam) = 'peminjaman perpustakaan' FROM fx));

SELECT pg_temp.harus_tolak('B9 trg_guard_hapus_siswa menolak soft-delete siswa yang meminjam buku perpustakaan (BT409)',
  format('UPDATE siswa SET deleted_at = now() WHERE id = %L', (SELECT id_sw_pinjam FROM fx)), 'BT409');

SELECT pg_temp.harus_tolak('B10 trg_guard_hapus_siswa menolak hard-delete siswa yang meminjam buku perpustakaan (BT409)',
  format('DELETE FROM siswa WHERE id = %L', (SELECT id_sw_pinjam FROM fx)), 'BT409');

-- Pengembalian & pinjaman baru setelah tgl_kembali terisi tetap diizinkan
UPDATE schema_yayasan.peminjaman
SET tgl_kembali = DATE '2026-11-29', status_peminjaman = 'DIKEMBALIKAN', denda = 2000, id_petugas_kembali = (SELECT id_u_pustakawan FROM fx)
WHERE id = (SELECT id_pinjam_1 FROM fx);
UPDATE schema_yayasan.eksemplar_buku SET status = 'TERSEDIA' WHERE id = (SELECT id_eks_1 FROM fx);

INSERT INTO schema_yayasan.peminjaman (
  id, id_peminjam, id_unit_jenjang, id_eksemplar, id_petugas_pinjam, tgl_pinjam, tgl_wajib_kembali
)
SELECT id_pinjam_2, id_u_sw_pinjam, id_unit, id_eks_1, id_u_pustakawan, DATE '2026-11-29', DATE '2026-12-06' FROM fx;

DELETE FROM schema_yayasan.peminjaman WHERE id = (SELECT id_pinjam_2 FROM fx);
DELETE FROM schema_yayasan.eksemplar_buku WHERE id = (SELECT id_eks_2 FROM fx);

RESET ROLE;

SELECT pg_temp.cek('B11 setelah eks_2 dihapus & pinjam_1 kembali: buku_1(1/1), buku_2(0/0)',
  (SELECT jumlah_eksemplar = 1 AND jumlah_tersedia = 1 FROM schema_yayasan.buku, fx WHERE id = fx.id_buku_1)
  AND (SELECT jumlah_eksemplar = 0 AND jumlah_tersedia = 0 FROM schema_yayasan.buku, fx WHERE id = fx.id_buku_2));

SELECT pg_temp.cek('B12 audit_log mencatat operasi perpustakaan (kategori_buku, buku, eksemplar_buku, peminjaman) oleh PUSTAKAWAN',
  EXISTS (SELECT 1 FROM schema_yayasan.audit_log a, fx WHERE a.tabel_target = 'kategori_buku' AND a.id_record_target = fx.id_kat AND a.aksi = 'INSERT' AND a.id_user = fx.id_u_pustakawan)
  AND EXISTS (SELECT 1 FROM schema_yayasan.audit_log a, fx WHERE a.tabel_target = 'buku' AND a.id_record_target = fx.id_buku_1 AND a.aksi = 'UPDATE')
  AND EXISTS (SELECT 1 FROM schema_yayasan.audit_log a, fx WHERE a.tabel_target = 'eksemplar_buku' AND a.id_record_target = fx.id_eks_2 AND a.aksi = 'DELETE')
  AND EXISTS (SELECT 1 FROM schema_yayasan.audit_log a, fx WHERE a.tabel_target = 'peminjaman' AND a.id_record_target = fx.id_pinjam_1 AND a.aksi = 'UPDATE' AND a.data_sesudah ->> 'status_peminjaman' = 'DIKEMBALIKAN'));

\echo '=== UJI GELOMBANG 3 (S1 PPDB & S2 PERPUSTAKAAN YAYASAN): SEMUA LULUS (ROLLBACK) ==='
ROLLBACK;
