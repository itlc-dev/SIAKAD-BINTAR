-- CreateEnum
CREATE TYPE "CmsRole" AS ENUM ('SUPER_ADMIN', 'EDITOR', 'OPERATOR_JENJANG');

-- CreateEnum
CREATE TYPE "TipePos" AS ENUM ('BERITA', 'PENGUMUMAN', 'ARTIKEL');

-- CreateEnum
CREATE TYPE "StatusKonten" AS ENUM ('DRAFT', 'TERBIT', 'ARSIP');

-- CreateEnum
CREATE TYPE "TingkatPrestasi" AS ENUM ('KABUPATEN', 'PROVINSI', 'NASIONAL', 'INTERNASIONAL');

-- CreateEnum
CREATE TYPE "KategoriMedia" AS ENUM ('GAMBAR', 'BROSUR');

-- CreateEnum
CREATE TYPE "StatusPublikasi" AS ENUM ('SUKSES', 'GAGAL');

-- CreateTable
CREATE TABLE "cms_users" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "username" VARCHAR(60) NOT NULL,
    "email" VARCHAR(120) NOT NULL,
    "nama_lengkap" VARCHAR(120) NOT NULL,
    "password_hash" VARCHAR(255) NOT NULL,
    "role" "CmsRole" NOT NULL,
    "jenjang_slug" VARCHAR(20),
    "aktif" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "cms_users_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "cms_refresh_tokens" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "id_user" UUID NOT NULL,
    "token_hash" VARCHAR(128) NOT NULL,
    "expires_at" TIMESTAMPTZ(6) NOT NULL,
    "revoked_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "cms_refresh_tokens_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "pengaturan_sekolah" (
    "id" INTEGER NOT NULL DEFAULT 1,
    "nama_yayasan" VARCHAR(150) NOT NULL,
    "subjudul_yayasan" VARCHAR(100) NOT NULL,
    "nama_singkat" VARCHAR(80) NOT NULL,
    "tagline" VARCHAR(160) NOT NULL,
    "logo_url" VARCHAR(255) NOT NULL,
    "hero_judul" VARCHAR(200) NOT NULL,
    "hero_subjudul" TEXT NOT NULL,
    "hero_foto_url" VARCHAR(255) NOT NULL,
    "tentang_judul" VARCHAR(150) NOT NULL,
    "tentang_foto_url" VARCHAR(255) NOT NULL,
    "tentang_paragraf" JSONB NOT NULL,
    "visi" TEXT NOT NULL,
    "misi" JSONB NOT NULL,
    "sejarah" JSONB NOT NULL,
    "sejarah_foto_url" VARCHAR(255) NOT NULL,
    "faq" JSONB NOT NULL,
    "email" VARCHAR(120) NOT NULL,
    "nomor_admin" VARCHAR(40) NOT NULL,
    "alamat" VARCHAR(255) NOT NULL,
    "jam_layanan" VARCHAR(120) NOT NULL,
    "peta_embed_url" VARCHAR(500),
    "tampil_ppdb" BOOLEAN NOT NULL DEFAULT true,
    "ppdb_teks_bilah" VARCHAR(255) NOT NULL,
    "ppdb_judul_cta" VARCHAR(200) NOT NULL,
    "ppdb_deskripsi_cta" TEXT NOT NULL,
    "url_ppdb" VARCHAR(255) NOT NULL,
    "url_lacak_ppdb" VARCHAR(255) NOT NULL,
    "url_siakad" VARCHAR(255) NOT NULL,
    "perlu_publikasi" BOOLEAN NOT NULL DEFAULT true,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "pengaturan_sekolah_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "program_jenjang" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "slug" VARCHAR(20) NOT NULL,
    "kode" VARCHAR(20) NOT NULL,
    "tema_jenjang" VARCHAR(20) NOT NULL,
    "nama" VARCHAR(120) NOT NULL,
    "judul" VARCHAR(150) NOT NULL,
    "ringkas" TEXT NOT NULL,
    "tujuan" TEXT NOT NULL,
    "butir_tujuan" JSONB NOT NULL,
    "peminatan" JSONB NOT NULL,
    "galeri" JSONB NOT NULL,
    "brosur_url" VARCHAR(255),
    "brosur_nama" VARCHAR(150),
    "brosur_ukuran" VARCHAR(40),
    "brosur_preview_url" VARCHAR(255),
    "operator_nama" VARCHAR(120) NOT NULL,
    "operator_wa" VARCHAR(40) NOT NULL,
    "operator_email" VARCHAR(120) NOT NULL,
    "urutan" INTEGER NOT NULL,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "program_jenjang_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "pos" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "slug" VARCHAR(180) NOT NULL,
    "tipe" "TipePos" NOT NULL,
    "judul" VARCHAR(220) NOT NULL,
    "ringkasan" TEXT NOT NULL,
    "isi" TEXT NOT NULL,
    "penulis" VARCHAR(120) NOT NULL,
    "waktu_baca" VARCHAR(40),
    "sampul_url" VARCHAR(255),
    "disematkan" BOOLEAN NOT NULL DEFAULT false,
    "berlaku_sampai" DATE,
    "status" "StatusKonten" NOT NULL DEFAULT 'DRAFT',
    "published_at" TIMESTAMPTZ(6),
    "id_penulis_user" UUID,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,
    "deleted_at" TIMESTAMPTZ(6),

    CONSTRAINT "pos_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "prestasi" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "judul" VARCHAR(220) NOT NULL,
    "nama_peraih" VARCHAR(150) NOT NULL,
    "slug_jenjang" VARCHAR(20) NOT NULL,
    "kode_jenjang" VARCHAR(20) NOT NULL,
    "tingkat" "TingkatPrestasi" NOT NULL,
    "tahun" INTEGER NOT NULL,
    "tanggal" DATE,
    "ringkasan" TEXT NOT NULL DEFAULT '',
    "foto_url" VARCHAR(255),
    "status" "StatusKonten" NOT NULL DEFAULT 'TERBIT',
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,
    "deleted_at" TIMESTAMPTZ(6),

    CONSTRAINT "prestasi_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "fasilitas" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "judul" VARCHAR(150) NOT NULL,
    "gambar_url" VARCHAR(255),
    "jenjang_slugs" TEXT[],
    "urutan" INTEGER NOT NULL DEFAULT 0,
    "aktif" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,
    "deleted_at" TIMESTAMPTZ(6),

    CONSTRAINT "fasilitas_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "media_files" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "nama_asli" VARCHAR(255) NOT NULL,
    "nama_simpan" VARCHAR(255) NOT NULL,
    "mime_type" VARCHAR(100) NOT NULL,
    "ukuran_byte" INTEGER NOT NULL,
    "kategori" "KategoriMedia" NOT NULL,
    "url_publik" VARCHAR(255) NOT NULL,
    "id_pengunggah" UUID,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "media_files_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "riwayat_publikasi" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "id_user" UUID,
    "nama_pemicu" VARCHAR(120) NOT NULL,
    "status" "StatusPublikasi" NOT NULL,
    "jumlah_halaman" INTEGER NOT NULL,
    "durasi_ms" INTEGER NOT NULL,
    "catatan" TEXT,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "riwayat_publikasi_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "cms_users_username_key" ON "cms_users"("username");

-- CreateIndex
CREATE UNIQUE INDEX "cms_users_email_key" ON "cms_users"("email");

-- CreateIndex
CREATE UNIQUE INDEX "cms_refresh_tokens_token_hash_key" ON "cms_refresh_tokens"("token_hash");

-- CreateIndex
CREATE INDEX "cms_refresh_tokens_id_user_idx" ON "cms_refresh_tokens"("id_user");

-- CreateIndex
CREATE UNIQUE INDEX "program_jenjang_slug_key" ON "program_jenjang"("slug");

-- CreateIndex
CREATE UNIQUE INDEX "pos_slug_key" ON "pos"("slug");

-- CreateIndex
CREATE INDEX "pos_tipe_status_deleted_at_idx" ON "pos"("tipe", "status", "deleted_at");

-- CreateIndex
CREATE INDEX "prestasi_slug_jenjang_status_deleted_at_idx" ON "prestasi"("slug_jenjang", "status", "deleted_at");

-- CreateIndex
CREATE INDEX "fasilitas_aktif_deleted_at_urutan_idx" ON "fasilitas"("aktif", "deleted_at", "urutan");

-- CreateIndex
CREATE UNIQUE INDEX "media_files_nama_simpan_key" ON "media_files"("nama_simpan");

-- CreateIndex
CREATE INDEX "media_files_kategori_created_at_idx" ON "media_files"("kategori", "created_at");

-- CreateIndex
CREATE INDEX "riwayat_publikasi_created_at_idx" ON "riwayat_publikasi"("created_at");

-- AddForeignKey
ALTER TABLE "cms_refresh_tokens" ADD CONSTRAINT "cms_refresh_tokens_id_user_fkey" FOREIGN KEY ("id_user") REFERENCES "cms_users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pos" ADD CONSTRAINT "pos_id_penulis_user_fkey" FOREIGN KEY ("id_penulis_user") REFERENCES "cms_users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "media_files" ADD CONSTRAINT "media_files_id_pengunggah_fkey" FOREIGN KEY ("id_pengunggah") REFERENCES "cms_users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "riwayat_publikasi" ADD CONSTRAINT "riwayat_publikasi_id_user_fkey" FOREIGN KEY ("id_user") REFERENCES "cms_users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
