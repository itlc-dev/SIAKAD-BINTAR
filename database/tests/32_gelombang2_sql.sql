-- database/tests/32_gelombang2_sql.sql (Gelombang 2 N6-N11, Vasha).
-- Uji verifikasi SQL Gelombang 2: sp_lampirkan_pdf_ttd untuk SURAT (40_ttd_pdf.sql), trigger audit N7/N8 (35_audit.sql),
-- CHECK constraint N7/N8 dan indeks kinerja N6/N7/N8/N11 (05_constraints.sql).
-- Dijalankan sebagai superuser `siakad` pada tiap schema jenjang. Satu transaksi penuh di-ROLLBACK.
--   PGOPTIONS="-c search_path=schema_sd" psql -h 127.0.0.1 -U siakad -d <db> -v ON_ERROR_STOP=1 -f database/tests/32_gelombang2_sql.sql
BEGIN;

CREATE FUNCTION pg_temp.cek(p_nama text, p_ok boolean, p_rinci text DEFAULT '') RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  IF p_ok THEN RAISE NOTICE 'LULUS  %', p_nama;
  ELSE RAISE EXCEPTION 'GAGAL  % %', p_nama, p_rinci; END IF;
END $$;

-- Helper ekspektasi galat: COALESCE agar kasus "seharusnya ditolak tapi berhasil" tidak diam-diam bernilai NULL.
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

-- ─── Fixture mandiri (tanpa bergantung pada seed) ───────────────────────────────────────────────────────────────────
CREATE TEMP TABLE fx AS
SELECT gen_random_uuid() AS id_u_admin,
       gen_random_uuid() AS id_u_pelapor,
       gen_random_uuid() AS id_u_siswa,
       gen_random_uuid() AS id_siswa,
       gen_random_uuid() AS id_tpl,
       gen_random_uuid() AS id_surat,
       gen_random_uuid() AS id_storage_surat,
       gen_random_uuid() AS id_storage_yatim,
       gen_random_uuid() AS id_storage_lain,
       gen_random_uuid() AS id_pengaduan,
       gen_random_uuid() AS id_respon,
       upper(replace(current_schema(), 'schema_', '')) AS jenjang;

INSERT INTO schema_yayasan.users (id, username, nama_lengkap, auth_provider, is_active)
SELECT id_u_admin,   'uji32_adm_' || current_schema(), 'Admin Uji 32',   'LOCAL', true FROM fx
UNION ALL
SELECT id_u_pelapor, 'uji32_pel_' || current_schema(), 'Pelapor Uji 32', 'LOCAL', true FROM fx
UNION ALL
SELECT id_u_siswa,   'uji32_sw_'  || current_schema(), 'Siswa Uji 32',   'LOCAL', true FROM fx;

INSERT INTO siswa (id, id_user, nis, nisn, nama_lengkap, jenis_kelamin, status_siswa, tahun_masuk)
SELECT id_siswa, id_u_siswa, 'UJI32-01', '9932000001', 'Siswa Uji 32', 'L', 'AKTIF', '2026' FROM fx;

-- Pasang identitas aktor agar trigger audit (35_audit.sql) mencatat id_user.
SELECT set_config('app.actor_id', (SELECT id_u_admin::text FROM fx), true),
       set_config('app.actor_roles', 'ADMIN_JENJANG', true);

-- Buat template dan surat digital lalu kunci (meniru alur surat.service.ts tandaTangani).
INSERT INTO template_surat (id, kode_template, nama_template, jenis_surat, template_html, placeholder_fields, is_active)
SELECT id_tpl, 'UJI32_SK_AKTIF', 'Template Uji 32', 'KETERANGAN_AKTIF', '<p>{{nama_siswa}}</p>', '["nama_siswa"]'::jsonb, true FROM fx;

INSERT INTO surat_digital (id, id_template, id_siswa, jenis_surat, data_isian, konten_final, status_surat, is_locked)
SELECT id_surat, id_tpl, id_siswa, 'KETERANGAN_AKTIF', '{"keperluan":"Beasiswa"}'::jsonb, '<p>Siswa Uji 32</p>', 'DRAFT', false FROM fx;

UPDATE surat_digital
SET no_surat = '001/SKA/UJI32/' || current_schema(),
    status_surat = 'DITANDATANGANI',
    barcode_ttd = repeat('1', 64),
    signed_at = now(),
    is_locked = true
WHERE id = (SELECT id_surat FROM fx);

INSERT INTO schema_yayasan.storage_objects
  (id, jenjang_unit, r2_bucket, r2_object_key, original_filename, mime_type,
   status_berkas, is_immutable_signed_pdf, modul_asal, id_record_asal, updated_at)
SELECT id_storage_surat, jenjang, 'local', lower(jenjang) || '/surat/2026/' || id_storage_surat, 'surat-uji.pdf', 'application/pdf',
       'PENDING', true, 'SURAT', id_surat, now() FROM fx
UNION ALL
SELECT id_storage_yatim, jenjang, 'local', lower(jenjang) || '/surat/2026/' || id_storage_yatim, 'surat-yatim.pdf', 'application/pdf',
       'PENDING', true, 'SURAT', gen_random_uuid(), now() FROM fx
UNION ALL
SELECT id_storage_lain, jenjang, 'local', lower(jenjang) || '/lain/2026/' || id_storage_lain, 'lain.pdf', 'application/pdf',
       'PENDING', true, 'LAINNYA', gen_random_uuid(), now() FROM fx;

GRANT SELECT ON fx TO siakad_app;

-- ─── A. sp_lampirkan_pdf_ttd untuk SURAT + trg_guard_locked (N7) ────────────────────────────────────────────────────
SET LOCAL ROLE siakad_app;
SELECT pg_temp.cek('A1 sp_lampirkan_pdf_ttd untuk SURAT sebagai siakad_app: TRUE',
  (SELECT sp_lampirkan_pdf_ttd(id_storage_surat, repeat('a', 64), 8192) FROM fx));
SELECT pg_temp.cek('A2 surat_digital terisi id_storage_object_pdf dan sha256_hash',
  EXISTS (SELECT 1 FROM surat_digital s, fx WHERE s.id = fx.id_surat AND s.id_storage_object_pdf = fx.id_storage_surat AND s.sha256_hash = repeat('a', 64)));
SELECT pg_temp.cek('A3 storage_objects berubah menjadi ATTACHED dengan sha256 dan size_bytes',
  EXISTS (SELECT 1 FROM schema_yayasan.storage_objects o, fx WHERE o.id = fx.id_storage_surat AND o.status_berkas = 'ATTACHED' AND o.sha256_hash = repeat('a', 64) AND o.size_bytes = 8192));
SELECT pg_temp.cek('A4 sp_lampirkan_pdf_ttd idempoten (panggilan ulang FALSE tanpa galat)',
  (SELECT NOT sp_lampirkan_pdf_ttd(id_storage_surat, repeat('b', 64), 1024) FROM fx));
SELECT pg_temp.harus_tolak('A5 surat_digital terkunci menolak perubahan konten_final (BT423)',
  format('UPDATE surat_digital SET konten_final = ''<p>Ubah</p>'' WHERE id = %L', (SELECT id_surat FROM fx)), 'BT423');
SELECT pg_temp.harus_tolak('A6 surat_digital terkunci menolak penggantian id_storage_object_pdf setelah terisi (BT423)',
  format('UPDATE surat_digital SET id_storage_object_pdf = %L WHERE id = %L', (SELECT id_storage_yatim FROM fx), (SELECT id_surat FROM fx)), 'BT423');
SELECT pg_temp.harus_tolak('A7 surat_digital terkunci menolak DELETE (BT423)',
  format('DELETE FROM surat_digital WHERE id = %L', (SELECT id_surat FROM fx)), 'BT423');
SELECT pg_temp.harus_tolak('A8 sp_lampirkan_pdf_ttd menolak id_record_asal SURAT yang tidak ditemukan (BT404)',
  format('SELECT sp_lampirkan_pdf_ttd(%L, repeat(''c'', 64), 512)', (SELECT id_storage_yatim FROM fx)), 'BT404');
SELECT pg_temp.harus_tolak('A9 sp_lampirkan_pdf_ttd menolak modul_asal selain RAPOR/SURAT (BT422)',
  format('SELECT sp_lampirkan_pdf_ttd(%L, repeat(''d'', 64), 512)', (SELECT id_storage_lain FROM fx)), 'BT422');
RESET ROLE;

-- ─── B. CHECK constraints Gelombang 2 (N7 & N8) ────────────────────────────────────────────────────────────────────
SELECT pg_temp.harus_tolak('B1 template_surat menolak jenis_surat di luar daftar resmi (23514)',
  'INSERT INTO template_surat (kode_template, nama_template, jenis_surat, template_html) VALUES (''UJI32_BAD1'', ''Bad'', ''TIDAK_VALID'', ''<p>x</p>'')', '23514');
SELECT pg_temp.harus_tolak('B2 template_surat menolak placeholder_fields bukan array JSONB (23514)',
  'INSERT INTO template_surat (kode_template, nama_template, jenis_surat, template_html, placeholder_fields) VALUES (''UJI32_BAD2'', ''Bad'', ''LAINNYA'', ''<p>x</p>'', ''{}''::jsonb)', '23514');
SELECT pg_temp.harus_tolak('B3 surat_digital menolak jenis_surat di luar daftar resmi (23514)',
  format('INSERT INTO surat_digital (id_template, jenis_surat) VALUES (%L, ''TIDAK_VALID'')', (SELECT id_tpl FROM fx)), '23514');
SELECT pg_temp.harus_tolak('B4 surat_digital menolak data_isian bukan object JSONB (23514)',
  format('INSERT INTO surat_digital (id_template, jenis_surat, data_isian) VALUES (%L, ''LAINNYA'', ''[]''::jsonb)', (SELECT id_tpl FROM fx)), '23514');
SELECT pg_temp.harus_tolak('B5 surat_digital menolak DITANDATANGANI tanpa is_locked = true (23514)',
  format('INSERT INTO surat_digital (id_template, jenis_surat, status_surat, is_locked) VALUES (%L, ''LAINNYA'', ''DITANDATANGANI'', false)', (SELECT id_tpl FROM fx)), '23514');

INSERT INTO pengaduan (id, id_pelapor, jenis_pengaduan, tujuan_pengaduan, subjek, isi_pengaduan, prioritas, status, is_anonim)
SELECT id_pengaduan, id_u_pelapor, 'AKADEMIK', 'BK', 'Uji Pengaduan 32', 'Isi uji pengaduan lengkap', 'NORMAL', 'BARU', true FROM fx;

UPDATE pengaduan SET tujuan_pengaduan = 'YAYASAN', status = 'DIPROSES' WHERE id = (SELECT id_pengaduan FROM fx);

INSERT INTO pengaduan_respon (id, id_pengaduan, id_responder, isi_respon, tipe_respon)
SELECT id_respon, id_pengaduan, id_u_admin, 'Dieskalasi untuk pengujian', 'ESKALASI' FROM fx;

SELECT pg_temp.harus_tolak('B6 pengaduan menolak prioritas di luar daftar resmi (23514)',
  format('INSERT INTO pengaduan (id_pelapor, jenis_pengaduan, tujuan_pengaduan, subjek, isi_pengaduan, prioritas) VALUES (%L, ''AKADEMIK'', ''BK'', ''Subjek'', ''Isi lengkap'', ''SUPER'')', (SELECT id_u_pelapor FROM fx)), '23514');
SELECT pg_temp.harus_tolak('B7 pengaduan menolak status di luar daftar resmi (23514)',
  format('INSERT INTO pengaduan (id_pelapor, jenis_pengaduan, tujuan_pengaduan, subjek, isi_pengaduan, status) VALUES (%L, ''AKADEMIK'', ''BK'', ''Subjek'', ''Isi lengkap'', ''PENDING'')', (SELECT id_u_pelapor FROM fx)), '23514');
SELECT pg_temp.harus_tolak('B8 pengaduan_respon menolak tipe_respon di luar daftar resmi (23514)',
  format('INSERT INTO pengaduan_respon (id_pengaduan, id_responder, isi_respon, tipe_respon) VALUES (%L, %L, ''Halo'', ''KOMENTAR'')', (SELECT id_pengaduan FROM fx), (SELECT id_u_admin FROM fx)), '23514');

-- ─── C. Jejak audit (35_audit.sql) untuk tabel Gelombang 2 (N7 & N8) ────────────────────────────────────────────────
SELECT pg_temp.cek('C1 audit_log mencatat INSERT template_surat dengan id_user aktor',
  EXISTS (SELECT 1 FROM schema_yayasan.audit_log a, fx WHERE a.modul = current_schema() AND a.tabel_target = 'template_surat' AND a.id_record_target = fx.id_tpl AND a.aksi = 'INSERT' AND a.id_user = fx.id_u_admin));
SELECT pg_temp.cek('C2 audit_log mencatat INSERT dan UPDATE surat_digital',
  EXISTS (SELECT 1 FROM schema_yayasan.audit_log a, fx WHERE a.modul = current_schema() AND a.tabel_target = 'surat_digital' AND a.id_record_target = fx.id_surat AND a.aksi = 'INSERT')
  AND EXISTS (SELECT 1 FROM schema_yayasan.audit_log a, fx WHERE a.modul = current_schema() AND a.tabel_target = 'surat_digital' AND a.id_record_target = fx.id_surat AND a.aksi = 'UPDATE' AND a.data_sesudah ->> 'status_surat' = 'DITANDATANGANI'));
SELECT pg_temp.cek('C3 audit_log mencatat INSERT dan UPDATE eskalasi pengaduan',
  EXISTS (SELECT 1 FROM schema_yayasan.audit_log a, fx WHERE a.modul = current_schema() AND a.tabel_target = 'pengaduan' AND a.id_record_target = fx.id_pengaduan AND a.aksi = 'INSERT')
  AND EXISTS (SELECT 1 FROM schema_yayasan.audit_log a, fx WHERE a.modul = current_schema() AND a.tabel_target = 'pengaduan' AND a.id_record_target = fx.id_pengaduan AND a.aksi = 'UPDATE' AND a.data_sesudah ->> 'tujuan_pengaduan' = 'YAYASAN'));
SELECT pg_temp.cek('C4 audit_log mencatat INSERT pengaduan_respon',
  EXISTS (SELECT 1 FROM schema_yayasan.audit_log a, fx WHERE a.modul = current_schema() AND a.tabel_target = 'pengaduan_respon' AND a.id_record_target = fx.id_respon AND a.aksi = 'INSERT'));

-- ─── D. Indeks Gelombang 2 (N6, N7, N8, N11) terpasang di schema aktif ──────────────────────────────────────────────
SELECT pg_temp.cek('D1 indeks N6 mutasi_siswa terpasang (2 indeks)',
  (SELECT count(*) FROM pg_indexes WHERE schemaname = current_schema() AND tablename = 'mutasi_siswa'
    AND indexname IN ('ix_mutasi_siswa_riwayat', 'ix_mutasi_siswa_daftar')) = 2);
SELECT pg_temp.cek('D2 indeks N7 template_surat & surat_digital terpasang (3 indeks)',
  (SELECT count(*) FROM pg_indexes WHERE schemaname = current_schema()
    AND indexname IN ('ix_template_surat_daftar', 'ix_surat_digital_status_created', 'ix_surat_digital_siswa_ttd')) = 3);
SELECT pg_temp.cek('D3 indeks N8 pengaduan & pengaduan_respon terpasang (3 indeks)',
  (SELECT count(*) FROM pg_indexes WHERE schemaname = current_schema()
    AND indexname IN ('ix_pengaduan_pelapor_created', 'ix_pengaduan_tujuan_status_created', 'ix_pengaduan_respon_linimasa')) = 3);
SELECT pg_temp.cek('D4 indeks N11 direktori tendik guru & staf terpasang (2 indeks)',
  (SELECT count(*) FROM pg_indexes WHERE schemaname = current_schema()
    AND indexname IN ('ix_guru_direktori_aktif', 'ix_staf_direktori_aktif')) = 2);

ROLLBACK;
