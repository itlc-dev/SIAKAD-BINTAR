-- database/sql/jenjang/02_types.sql (F1-03 jenjang, Vasha). Rancangan: erd.md §8.5.
-- Dijalankan `pnpm db:deploy` SETELAH migrasi Prisma, untuk tiap schema jenjang (search_path dari ?schema= pada URL, jadi
-- nama objek tanpa prefiks). IDEMPOTEN. Prisma tidak mengenal domain, jadi kolom dibuat Prisma sebagai numeric(5,2)/smallint
-- lalu dialihkan ke domain di sini. DB authoring (siakad_authoring) tidak menjalankan berkas ini, jadi `migrate dev` tidak
-- melihat drift. Jika migrasi Prisma berikutnya mengubah kolom ini, domain hilang dan berkas ini memasangnya lagi saat db:deploy.

-- Nilai rapor/penilaian 0-100 (dua desimal) dan skor capaian kokurikuler 1-4.
DO $$ BEGIN
  CREATE DOMAIN nilai_angka AS numeric(5,2) CHECK (VALUE >= 0 AND VALUE <= 100);
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE DOMAIN skor_capaian AS smallint CHECK (VALUE BETWEEN 1 AND 4);
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- Hanya kolom yang belum memakai domain yang di-ALTER. ALTER tanpa syarat gagal begitu ada view di atas kolomnya
-- (v_rapor_intrakurikuler, 20_rapor.sql): "cannot alter type of a column used by a view or rule". Jika migrasi Prisma mengubah
-- kolom ini, migrasi itu harus DROP VIEW lebih dulu; 20_rapor.sql membuatnya lagi saat db:deploy.
DO $$
DECLARE k record;
BEGIN
  FOR k IN
    SELECT * FROM (VALUES
      ('penilaian_formatif',    'nilai',              'nilai_angka'),
      ('penilaian_sumatif',     'nilai',              'nilai_angka'),
      ('penilaian_k13',         'nilai',              'nilai_angka'),
      ('rapor_intrakurikuler',  'nilai_akhir_angka',  'nilai_angka'),
      -- D12: kolom nilai subtype K13 juga bertipe nilai_angka.
      ('rapor_detail_k13',      'kkm',                'nilai_angka'),
      ('rapor_detail_k13',      'nilai_pengetahuan',  'nilai_angka'),
      ('rapor_detail_k13',      'nilai_keterampilan', 'nilai_angka'),
      ('penilaian_kokurikuler', 'skor',               'skor_capaian')
    ) AS v(tabel, kolom, domain)
  LOOP
    IF NOT EXISTS (SELECT 1 FROM information_schema.columns c
                   WHERE c.table_schema = current_schema() AND c.table_name = k.tabel AND c.column_name = k.kolom
                     AND c.domain_name = k.domain) THEN
      EXECUTE format('ALTER TABLE %I ALTER COLUMN %I TYPE %I', k.tabel, k.kolom, k.domain);
    END IF;
  END LOOP;
END $$;
