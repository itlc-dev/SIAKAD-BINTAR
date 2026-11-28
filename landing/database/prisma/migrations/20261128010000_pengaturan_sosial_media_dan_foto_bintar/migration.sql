-- AlterTable: tambah tautan media sosial footer pada pengaturan_sekolah
ALTER TABLE "pengaturan_sekolah"
  ADD COLUMN IF NOT EXISTS "sosial_whatsapp" VARCHAR(255) NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS "sosial_facebook" VARCHAR(255) NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS "sosial_instagram" VARCHAR(255) NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS "sosial_youtube" VARCHAR(255) NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS "sosial_tiktok" VARCHAR(255) NOT NULL DEFAULT '';

-- Perbarui foto bawaan bagian Tentang Bina Taruna Jaya di beranda ke foto-bintar.jpeg
UPDATE "pengaturan_sekolah"
SET "tentang_foto_url" = 'assets/foto-bintar.jpeg',
    "perlu_publikasi" = true
WHERE "id" = 1 AND "tentang_foto_url" = 'assets/foto-sekolah.jpeg';
