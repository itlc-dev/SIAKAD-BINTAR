-- database/tests/50_keamanan.sql (uji keamanan 1-3, syarat G1)
-- Spesifikasi: docs/02_arsitektur/spesifikasi-msbd/08 §9. Dijalankan SEBAGAI siakad_app (bukan owner, bukan superuser):
--   psql -v ON_ERROR_STOP=1 -U siakad_app -d <db> -f database/tests/50_keamanan.sql
-- Tiap uji harus ditolak dengan SQLSTATE 42501 (insufficient_privilege). Uji gagal bila UPDATE/DELETE diizinkan
-- (tanpa error) atau gagal karena alasan lain. Semua perubahan dibatalkan (ROLLBACK) lewat pengecualian di akhir blok.
-- Jangan melonggarkan harapan di sini; perbaiki 95_grants.sql (milik Yosua) bila uji gagal.

\set ON_ERROR_STOP on
SELECT current_user AS dijalankan_sebagai \gset
\echo Dijalankan sebagai: :dijalankan_sebagai
DO $$ BEGIN
  IF current_user <> 'siakad_app' THEN
    RAISE EXCEPTION 'Uji harus dijalankan sebagai siakad_app, bukan %', current_user;
  END IF;
END $$;

-- Pembantu: jalankan perintah, harapkan 42501. Mengembalikan teks pesan galat.
CREATE TEMP TABLE hasil_uji (no int, nama text, lulus boolean, rincian text);
GRANT ALL ON hasil_uji TO PUBLIC;

CREATE FUNCTION pg_temp.harap_ditolak(p_no int, p_nama text, p_sql text) RETURNS void
LANGUAGE plpgsql AS $$
BEGIN
  BEGIN
    EXECUTE p_sql;
    INSERT INTO hasil_uji VALUES (p_no, p_nama, false, 'DIIZINKAN (seharusnya permission denied)');
  EXCEPTION
    WHEN insufficient_privilege THEN
      INSERT INTO hasil_uji VALUES (p_no, p_nama, true, SQLERRM);
    WHEN OTHERS THEN
      INSERT INTO hasil_uji VALUES (p_no, p_nama, false, 'Galat lain ' || SQLSTATE || ': ' || SQLERRM);
  END;
END $$;

-- Uji 1: tagihan_spp.sisa_tagihan hanya boleh berubah lewat fungsi SQL.
SELECT pg_temp.harap_ditolak(1, 'UPDATE tagihan_spp SET sisa_tagihan = 0 (schema_sd)',
  'UPDATE schema_sd.tagihan_spp SET sisa_tagihan = 0');
-- Uji 2: nilai rapor dikunci lewat privilese kolom.
SELECT pg_temp.harap_ditolak(2, 'UPDATE rapor_intrakurikuler SET nilai_akhir_angka = 100 (schema_sd)',
  'UPDATE schema_sd.rapor_intrakurikuler SET nilai_akhir_angka = 100');
-- Uji 3: audit_log append-only.
SELECT pg_temp.harap_ditolak(3, 'DELETE FROM schema_yayasan.audit_log',
  'DELETE FROM schema_yayasan.audit_log');

-- Perluasan (bukan bagian spesifikasi 1-3, tetap harus ditolak): schema jenjang lain.
SELECT pg_temp.harap_ditolak((10 + n)::int, format('UPDATE tagihan_spp SET sisa_tagihan = 0 (schema_%s)', s),
  format('UPDATE schema_%s.tagihan_spp SET sisa_tagihan = 0', s))
FROM unnest(ARRAY['smp','mts','sma','smk']) WITH ORDINALITY AS t(s, n);
SELECT pg_temp.harap_ditolak((20 + n)::int, format('UPDATE rapor_intrakurikuler SET nilai_akhir_angka = 100 (schema_%s)', s),
  format('UPDATE schema_%s.rapor_intrakurikuler SET nilai_akhir_angka = 100', s))
FROM unnest(ARRAY['smp','mts','sma','smk']) WITH ORDINALITY AS t(s, n);
SELECT pg_temp.harap_ditolak(30, 'UPDATE schema_yayasan.audit_log',
  'UPDATE schema_yayasan.audit_log SET aksi = aksi');
SELECT pg_temp.harap_ditolak(31, 'TRUNCATE schema_yayasan.audit_log', 'TRUNCATE schema_yayasan.audit_log');

SELECT no, CASE WHEN lulus THEN 'LULUS' ELSE 'GAGAL' END AS status, nama, rincian FROM hasil_uji ORDER BY no;

DO $$
DECLARE gagal int;
BEGIN
  SELECT count(*) INTO gagal FROM hasil_uji WHERE NOT lulus;
  IF gagal > 0 THEN RAISE EXCEPTION 'Uji keamanan GAGAL: % dari % uji', gagal, (SELECT count(*) FROM hasil_uji); END IF;
  RAISE NOTICE 'Uji keamanan LULUS: % uji', (SELECT count(*) FROM hasil_uji);
END $$;
