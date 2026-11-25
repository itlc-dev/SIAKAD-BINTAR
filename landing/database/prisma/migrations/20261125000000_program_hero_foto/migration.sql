-- Tambah kolom foto hero kanan halaman program jenjang agar dapat dikelola lewat CMS
ALTER TABLE "program_jenjang" ADD COLUMN "hero_foto_url" VARCHAR(255);

-- Isi nilai bawaan untuk jenjang yang sudah memiliki aset foto hero bawaan
UPDATE "program_jenjang" SET "hero_foto_url" = 'assets/program-hero-sd.jpg' WHERE "slug" = 'sd' AND "hero_foto_url" IS NULL;
UPDATE "program_jenjang" SET "hero_foto_url" = 'assets/program-hero-smp.jpg' WHERE "slug" = 'smp' AND "hero_foto_url" IS NULL;
UPDATE "program_jenjang" SET "hero_foto_url" = 'assets/program-hero-mts.jpg' WHERE "slug" = 'mts' AND "hero_foto_url" IS NULL;
UPDATE "program_jenjang" SET "hero_foto_url" = 'assets/program-hero-sma.jpg' WHERE "slug" = 'sma' AND "hero_foto_url" IS NULL;
