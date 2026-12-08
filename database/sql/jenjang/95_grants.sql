-- database/sql/jenjang/95_grants.sql (F1-03, tahap 1, Yosua). Rancangan: spesifikasi-msbd/08 §2. IDEMPOTEN.
-- Dijalankan untuk tiap schema jenjang oleh deploy.mjs (search_path dari ?schema= pada URL, jadi current_schema()).
-- Wajib nomor terakhir. Tahap 1 = hak dasar. TAHAP 1b (G1, feat/db-grants-g1) = irisan privilese kolom yang dituntut uji keamanan
-- no. 1-2 (spesifikasi-msbd/08 §9): tabel uang dan rapor tidak bisa ditulis siakad_app. TAHAP 2 (F4-01, H8) menambah di berkas ini:
-- sisa privilese kolom (rapor_catatan, rapor_kokurikuler, dst.) dan loop SECURITY DEFINER beserta fungsi penulisnya
-- (sp_bayar_tagihan, sp_hitung_rapor_*, dst.; spesifikasi-msbd/08 §3, menunggu KEP-10).
-- Jika role siakad_app belum ada (bootstrap belum dijalankan), berkas dilewati dengan NOTICE.
DO $grants$
DECLARE
  s text := current_schema();
  f text;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'siakad_app') THEN
    RAISE NOTICE 'siakad_app belum ada (bootstrap belum dijalankan): 95_grants.sql dilewati untuk %', s;
    RETURN;
  END IF;
  EXECUTE format('REVOKE ALL ON SCHEMA %I FROM PUBLIC', s);
  EXECUTE format('GRANT USAGE ON SCHEMA %I TO siakad_app, siakad_backup, siakad_replikasi', s);
  EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA %I TO siakad_app', s);
  EXECUTE format('GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA %I TO siakad_app', s);
  EXECUTE format('GRANT SELECT ON ALL TABLES IN SCHEMA %I TO siakad_replikasi', s);
  EXECUTE format('ALTER DEFAULT PRIVILEGES FOR ROLE siakad_owner IN SCHEMA %I GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO siakad_app', s);
  EXECUTE format('ALTER DEFAULT PRIVILEGES FOR ROLE siakad_owner IN SCHEMA %I REVOKE EXECUTE ON FUNCTIONS FROM PUBLIC', s);

  -- TAHAP 1b. HARUS setelah GRANT ... ON ALL TABLES di atas (berkas ini dijalankan ulang tiap db:deploy dan GRANT itu
  -- mengembalikan DML penuh). Pola: cabut hak tabel dulu, baru beri hak per kolom; REVOKE UPDATE (kolom) tidak berpengaruh
  -- selama hak UPDATE tingkat tabel masih ada, dan REVOKE tingkat tabel ikut mencabut hak kolomnya.
  -- Tabel uang dan status kartu: aplikasi hanya membaca (CLAUDE.md §7.3 no. 8). Semua tulisan lewat fungsi SECURITY DEFINER
  -- (F4-01). Belum ada modul kasir yang menulis ke tabel ini. Seed dan data impor dijalankan sebagai siakad_owner (db:deploy).
  EXECUTE format('REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON %I.tagihan_spp, %I.pembayaran, %I.hak_akses_kartu_ujian, %I.riwayat_override_kasir FROM siakad_app', s, s, s, s);
  -- Rapor: nilai, predikat, dan lock hanya lewat sp_hitung_* dan sp_setujui_rapor. Aplikasi hanya boleh mengubah deskripsi custom.
  EXECUTE format('REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON %I.rapor_intrakurikuler, %I.rapor_detail_merdeka, %I.rapor_detail_k13 FROM siakad_app', s, s, s);
  EXECUTE format('GRANT UPDATE (deskripsi_capaian_custom, updated_at) ON %I.rapor_intrakurikuler TO siakad_app', s);
  EXECUTE format('GRANT UPDATE (deskripsi_pengetahuan_custom, deskripsi_keterampilan_custom, updated_at) ON %I.rapor_detail_k13 TO siakad_app', s);
  -- Sikap K13: wali kelas hanya mengisi predikat dan deskripsi spiritual/sosial; is_locked hanya lewat sp_setujui_rapor / sp_buka_persetujuan_rapor.
  EXECUTE format('REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON %I.rapor_sikap_k13 FROM siakad_app', s);
  EXECUTE format('GRANT INSERT (id_siswa, id_semester, predikat_spiritual, deskripsi_spiritual, predikat_sosial, deskripsi_sosial) ON %I.rapor_sikap_k13 TO siakad_app', s);
  EXECUTE format('GRANT UPDATE (predikat_spiritual, deskripsi_spiritual, predikat_sosial, deskripsi_sosial, updated_at) ON %I.rapor_sikap_k13 TO siakad_app', s);
  -- Putaran 4: catatan rapor. Wali kelas hanya mengisi kolom isian; status_rapor dan is_locked berubah lewat sp_ajukan_rapor,
  -- sp_kembalikan_rapor, sp_setujui_rapor (40_ttd_pdf.sql). Tanpa ini aplikasi bisa menulis status_rapor = 'DISETUJUI' langsung
  -- dan memicu kenaikan otomatis (KEP-21) tanpa pemeriksaan kelengkapan nilai atau penguncian.
  EXECUTE format('REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON %I.rapor_catatan FROM siakad_app', s);
  EXECUTE format('GRANT INSERT (id_siswa, id_semester, id_rombel, id_wali_kelas, catatan_wali_kelas, sakit, izin, alpha, tinggi_badan, berat_badan, kondisi_kesehatan, keputusan) ON %I.rapor_catatan TO siakad_app', s);
  EXECUTE format('GRANT UPDATE (catatan_wali_kelas, sakit, izin, alpha, tinggi_badan, berat_badan, kondisi_kesehatan, keputusan, updated_at) ON %I.rapor_catatan TO siakad_app', s);

  -- Putaran 5 (USL-023 opsi A): kunci Idempotency-Key hanya disisipkan dan dibaca dalam transaksi pembayaran, lalu dihapus
  -- setelah TTL 24 jam. Tidak pernah diubah, jadi UPDATE/TRUNCATE dicabut dari hak tahap 1.
  IF to_regclass(format('%I.idempotency_key', s)) IS NOT NULL THEN
    EXECUTE format('REVOKE UPDATE, TRUNCATE ON %I.idempotency_key FROM siakad_app', s);
  END IF;

  -- F3-05: finalisasi PPDB (users + siswa + orang tua dalam satu transaksi). Pembatasan aktor ada di dalam fungsi (BT403).
  -- Fungsi lain ditambahkan oleh loop SECURITY DEFINER tahap 2 (F4-01); satu baris ini berdiri sendiri sampai saat itu.
  EXECUTE format('REVOKE ALL ON FUNCTION %I.sp_finalisasi_ppdb(uuid, text, text) FROM PUBLIC', s);
  EXECUTE format('GRANT EXECUTE ON FUNCTION %I.sp_finalisasi_ppdb(uuid, text, text) TO siakad_app', s);

  -- Sprint MVP (CLAUDE.md §0): fungsi yang dipanggil aplikasi sebagai siakad_app. Default privilege di atas mencabut EXECUTE dari
  -- PUBLIC untuk setiap fungsi baru, jadi tiap fungsi (termasuk helper fn_* yang dipanggil fungsi SECURITY INVOKER) wajib
  -- disebut di sini. Fungsi yang belum ada di-skip (to_regprocedure NULL), jadi daftar boleh mendahului berkas SQL-nya.
  -- Putaran berikutnya MENAMBAH baris di daftar ini (nilai, rapor, kasir/kartu), bukan menulis GRANT terpisah.
  FOREACH f IN ARRAY ARRAY[
    -- 15_jadwal.sql (F3-01; dipakai modul jadwal F4-08 dan ujian F4-07)
    'sp_simpan_jadwal(uuid, uuid, uuid, uuid)', 'sp_generate_penempatan(uuid, character varying)', 'sp_umumkan_penempatan(uuid)',
    'sp_pindah_peserta(uuid, uuid, uuid, integer)', 'fn_prefix_peserta(uuid)', 'fn_kandidat_peserta(uuid)',
    'sp_hapus_periode_ujian(uuid)', 'sp_tukar_jadwal(uuid, uuid)', 'sp_simpan_susunan_hari(uuid, integer, jsonb)', 'sp_salin_slot_semester(uuid, uuid)',
    -- 24_kenaikan.sql (K-14 naik semester & kenaikan serentak). Helper ikut di-GRANT karena dipanggil dari trigger/service atas nama siakad_app.
    'fn_cek_keputusan(uuid, uuid, character varying)', 'fn_hari_semester(uuid)',
    'fn_semester_berikutnya(uuid)', 'fn_semester_lampau(uuid)', 'fn_kesiapan_naik_semester()', 'sp_naik_semester(uuid)',
    'sp_aktifkan_tahun_ajaran(uuid, uuid, text)', 'sp_aktifkan_semester(uuid, text)',
    'sp_salin_jadwal_rombel(uuid, uuid)', 'sp_salin_jadwal_semester(uuid, uuid)', 'sp_kenaikan_kelas(uuid, uuid, uuid)', 'sp_salin_rombel_semester(uuid, uuid)', 'sp_naikkan_siswa(uuid, uuid)',
    'sp_kenaikan_otomatis(uuid)', 'fn_kelas_naik(uuid)', 'fn_rombel_tujuan(uuid, uuid, uuid)', 'fn_tingkat_akhir()',
    'fn_fase_tingkat(integer)',
    -- 26_rekap_absensi.sql (F3-03: PUT absensi, job malam, koreksi manual)
    'sp_hitung_rekap_absensi(uuid, integer, integer, uuid[])',
    -- Putaran 3: 20_rapor.sql (F4-09). fn_hitung_rapor_*, sp_hitung_rapor_* SECURITY DEFINER di berkasnya (menulis tabel rapor).
    'sp_hitung_rapor_rombel(uuid, character varying)', 'sp_hitung_rapor_mapel(uuid, uuid, character varying)',
    'fn_konfigurasi_bobot(pengampu_mapel, kelas)', 'fn_predikat(numeric, uuid, character varying, uuid)',
    'fn_kalimat(text, text, text)', 'fn_sapaan(template_deskripsi, siswa)', 'fn_template_deskripsi(character varying, uuid)',
    'fn_rata_per_tp(uuid, uuid, uuid, character varying)',
    -- Putaran 4: 40_ttd_pdf.sql (F5-01, F5-06). Semua SECURITY DEFINER di berkasnya; fn_siapkan_pdf_ttd hanya dipanggil fungsi lain
    -- (tidak di-GRANT). Pembatasan aktor (BT403) ada di dalam fungsi.
    'fn_kelengkapan_rapor(uuid, uuid)', 'fn_rapor_basi(uuid, uuid)', 'fn_lm_kurang_rapor(uuid, uuid)', 'sp_ajukan_rapor(uuid, uuid)', 'sp_kembalikan_rapor(uuid, uuid, text)', 'sp_buka_persetujuan_rapor(uuid, uuid, text)',
    'sp_setujui_rapor(uuid, uuid, uuid, uuid, character varying, character varying)',
    'sp_lampirkan_pdf_ttd(uuid, character varying, bigint)',
    -- Putaran 5: 10_kasir_kartu.sql (F4-01). Penulis uang SECURITY DEFINER di berkasnya; aktor diperiksa di dalam fungsi (BT403).
    -- fn_petugas_milik_aktor dan trg_tagihan_evaluasi_kartu hanya dipanggil fungsi/trigger lain (tidak di-GRANT).
    'fn_tunggakan_spp(uuid, uuid)', 'fn_evaluasi_kartu(uuid, uuid)',
    'sp_bayar_tagihan(uuid, uuid, uuid, numeric, character varying, character varying, text, uuid)',
    'sp_override_kartu(uuid, uuid, uuid, uuid, text, timestamp with time zone)', 'fn_expire_kartu_override()',
    'sp_generate_hak_akses(uuid)', 'sp_generate_tagihan(uuid, uuid, character varying, date, uuid)',
    'sp_ubah_diskon(uuid, numeric, text)',
    -- 55_nik.sql (F3-10): enkripsi & baca NIK orang tua beraudit.
    'sp_simpan_nik_ortu(uuid, text, text, text)', 'fn_baca_nik_ortu(uuid, text)',
    -- 30_lock_guard.sql: pemeriksaan riwayat transaksi sebelum penghapusan siswa.
    'fn_siswa_punya_riwayat(uuid)'
  ] LOOP
    IF to_regprocedure(format('%I.%s', s, f)) IS NOT NULL THEN
      EXECUTE format('GRANT EXECUTE ON FUNCTION %I.%s TO siakad_app', s, f);
    END IF;
  END LOOP;

  -- Putaran 4 (temuan tinjauan): fn_hitung_rapor_merdeka dan fn_hitung_rapor_k13 SECURITY DEFINER menerima baris pengampu, kelas, dan
  -- siswa sebagai argumen. Bila siakad_app boleh memanggilnya langsung, argumen bisa dirakit bebas dan melewati pemeriksaan agama,
  -- kurikulum, dan rombel di sp_hitung_rapor_mapel. Fungsi ini internal: hanya dipanggil sp_hitung_rapor_mapel (berjalan sebagai
  -- pemilik, tanpa GRANT). REVOKE eksplisit menarik hak dari database yang sudah ter-deploy dengan GRANT Putaran 3.
  FOREACH f IN ARRAY ARRAY[
    'fn_hitung_rapor_merdeka(pengampu_mapel, kelas, siswa, character varying)',
    'fn_hitung_rapor_k13(pengampu_mapel, kelas, siswa, character varying)'
  ] LOOP
    IF to_regprocedure(format('%I.%s', s, f)) IS NOT NULL THEN
      EXECUTE format('REVOKE EXECUTE ON FUNCTION %I.%s FROM siakad_app', s, f);
    END IF;
  END LOOP;
END
$grants$;
