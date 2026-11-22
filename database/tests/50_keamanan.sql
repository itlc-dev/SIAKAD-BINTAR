-- database/tests/50_keamanan.sql (uji keamanan 1-3, syarat G1)
-- Spesifikasi: docs/02_arsitektur/spesifikasi-msbd/08 §9. Dijalankan SEBAGAI siakad_app (bukan owner, bukan superuser):
--   psql -v ON_ERROR_STOP=1 -U siakad_app -d <db> -f database/tests/50_keamanan.sql
-- Tiap uji harus ditolak dengan SQLSTATE 42501 (insufficient_privilege). Uji gagal bila UPDATE/DELETE diizinkan
-- (tanpa error) atau gagal karena alasan lain. Tidak memakai tabel TEMP: database ber-bootstrap mencabut hak TEMP
-- dari PUBLIC (00_bootstrap.sql), jadi hasil dikumpulkan di variabel plpgsql dan dicetak lewat NOTICE.
-- Jangan melonggarkan harapan di sini; perbaiki 95_grants.sql (milik Yosua) bila uji gagal.

\set ON_ERROR_STOP on

DO $$
DECLARE
  u record;
  total int := 0;
  gagal int := 0;
  status text;
  rincian text;
BEGIN
  IF current_user <> 'siakad_app' THEN
    RAISE EXCEPTION 'Uji harus dijalankan sebagai siakad_app, bukan %', current_user;
  END IF;
  RAISE NOTICE 'Dijalankan sebagai: %', current_user;

  FOR u IN
    SELECT * FROM (
      -- Spesifikasi 08 §9, uji 1-3.
      VALUES
        (1, 'UPDATE tagihan_spp SET sisa_tagihan = 0 (schema_sd)', 'UPDATE schema_sd.tagihan_spp SET sisa_tagihan = 0'),
        (2, 'UPDATE rapor_intrakurikuler SET nilai_akhir_angka = 100 (schema_sd)', 'UPDATE schema_sd.rapor_intrakurikuler SET nilai_akhir_angka = 100'),
        (3, 'DELETE FROM schema_yayasan.audit_log', 'DELETE FROM schema_yayasan.audit_log'),
        -- Perluasan (bukan bagian spesifikasi 1-3, tetap harus ditolak).
        (30, 'UPDATE schema_yayasan.audit_log', 'UPDATE schema_yayasan.audit_log SET aksi = aksi'),
        (31, 'TRUNCATE schema_yayasan.audit_log', 'TRUNCATE schema_yayasan.audit_log'),
        -- Tahap 2 (T2-02): riwayat reset sandi append-only, siakad_app hanya boleh INSERT dan SELECT (95_grants.sql yayasan).
        (32, 'UPDATE schema_yayasan.riwayat_reset_sandi', 'UPDATE schema_yayasan.riwayat_reset_sandi SET catatan = catatan'),
        (33, 'DELETE FROM schema_yayasan.riwayat_reset_sandi', 'DELETE FROM schema_yayasan.riwayat_reset_sandi'),
        (34, 'TRUNCATE schema_yayasan.riwayat_reset_sandi', 'TRUNCATE schema_yayasan.riwayat_reset_sandi')
    ) AS v(no, nama, perintah)
    UNION ALL
    SELECT 10 + n::int, format('UPDATE tagihan_spp SET sisa_tagihan = 0 (schema_%s)', s),
           format('UPDATE schema_%s.tagihan_spp SET sisa_tagihan = 0', s)
    FROM unnest(ARRAY['smp','mts','sma','smktr','smkbm']) WITH ORDINALITY AS t(s, n)
    UNION ALL
    SELECT 20 + n::int, format('UPDATE rapor_intrakurikuler SET nilai_akhir_angka = 100 (schema_%s)', s),
           format('UPDATE schema_%s.rapor_intrakurikuler SET nilai_akhir_angka = 100', s)
    FROM unnest(ARRAY['smp','mts','sma','smktr','smkbm']) WITH ORDINALITY AS t(s, n)
    ORDER BY 1
  LOOP
    total := total + 1;
    BEGIN
      EXECUTE u.perintah;
      status := 'GAGAL';
      rincian := 'DIIZINKAN (seharusnya permission denied)';
      gagal := gagal + 1;
    EXCEPTION
      WHEN insufficient_privilege THEN
        status := 'LULUS';
        rincian := SQLERRM;
      WHEN OTHERS THEN
        status := 'GAGAL';
        rincian := 'Galat lain ' || SQLSTATE || ': ' || SQLERRM;
        gagal := gagal + 1;
    END;
    RAISE NOTICE '% uji % | % | %', status, u.no, u.nama, rincian;
  END LOOP;

  IF gagal > 0 THEN
    RAISE EXCEPTION 'Uji keamanan GAGAL: % dari % uji', gagal, total;
  END IF;
  RAISE NOTICE 'Uji keamanan LULUS: % uji', total;
END $$;
