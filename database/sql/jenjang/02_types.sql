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

-- ALTER ke tipe yang sama tidak menulis ulang tabel (binary compatible), jadi aman diulang.
ALTER TABLE penilaian_formatif    ALTER COLUMN nilai              TYPE nilai_angka;
ALTER TABLE penilaian_sumatif     ALTER COLUMN nilai              TYPE nilai_angka;
ALTER TABLE penilaian_k13         ALTER COLUMN nilai              TYPE nilai_angka;
ALTER TABLE rapor_intrakurikuler  ALTER COLUMN nilai_akhir_angka  TYPE nilai_angka;
-- D12: kolom nilai subtype K13 juga bertipe nilai_angka.
ALTER TABLE rapor_detail_k13      ALTER COLUMN kkm                TYPE nilai_angka;
ALTER TABLE rapor_detail_k13      ALTER COLUMN nilai_pengetahuan  TYPE nilai_angka;
ALTER TABLE rapor_detail_k13      ALTER COLUMN nilai_keterampilan TYPE nilai_angka;
ALTER TABLE penilaian_kokurikuler ALTER COLUMN skor               TYPE skor_capaian;
