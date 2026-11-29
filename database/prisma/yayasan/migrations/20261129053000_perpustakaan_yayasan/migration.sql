-- S2 / F3-04: katalog dan sirkulasi Perpustakaan Yayasan terpusat di schema_yayasan (lintas jenjang SD-SMK).
-- CreateTable
CREATE TABLE "kategori_buku" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "nama_kategori" VARCHAR(100) NOT NULL,
    "kode_kategori" VARCHAR(20) NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "kategori_buku_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "buku" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "id_kategori" UUID NOT NULL,
    "isbn" VARCHAR(20),
    "judul" VARCHAR(255) NOT NULL,
    "pengarang" VARCHAR(150),
    "penerbit" VARCHAR(150),
    "tahun_terbit" INTEGER,
    "jumlah_eksemplar" INTEGER NOT NULL DEFAULT 0,
    "jumlah_tersedia" INTEGER NOT NULL DEFAULT 0,
    "lokasi_rak" VARCHAR(50),
    "foto_url" VARCHAR(500),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "buku_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "eksemplar_buku" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "id_buku" UUID NOT NULL,
    "kode_eksemplar" VARCHAR(50) NOT NULL,
    "kondisi" VARCHAR(15) NOT NULL DEFAULT 'BAIK',
    "status" VARCHAR(15) NOT NULL DEFAULT 'TERSEDIA',
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "eksemplar_buku_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "peminjaman" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "id_peminjam" UUID NOT NULL,
    "id_unit_jenjang" UUID,
    "id_eksemplar" UUID NOT NULL,
    "id_petugas_pinjam" UUID,
    "id_petugas_kembali" UUID,
    "tgl_pinjam" DATE NOT NULL,
    "tgl_wajib_kembali" DATE NOT NULL,
    "tgl_kembali" DATE,
    "status_peminjaman" VARCHAR(15) NOT NULL DEFAULT 'DIPINJAM',
    "denda" DECIMAL(15,2) NOT NULL DEFAULT 0,
    "catatan" TEXT,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "peminjaman_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "kategori_buku_kode_kategori_key" ON "kategori_buku"("kode_kategori");
CREATE INDEX "buku_id_kategori_idx" ON "buku"("id_kategori");
CREATE INDEX "buku_judul_idx" ON "buku"("judul");
CREATE INDEX "buku_isbn_idx" ON "buku"("isbn");
CREATE UNIQUE INDEX "eksemplar_buku_kode_eksemplar_key" ON "eksemplar_buku"("kode_eksemplar");
CREATE INDEX "eksemplar_buku_id_buku_idx" ON "eksemplar_buku"("id_buku");
CREATE INDEX "eksemplar_buku_status_idx" ON "eksemplar_buku"("status");
CREATE INDEX "peminjaman_id_peminjam_status_peminjaman_idx" ON "peminjaman"("id_peminjam", "status_peminjaman");
CREATE INDEX "peminjaman_id_unit_jenjang_status_peminjaman_idx" ON "peminjaman"("id_unit_jenjang", "status_peminjaman");
CREATE INDEX "peminjaman_id_eksemplar_idx" ON "peminjaman"("id_eksemplar");
CREATE INDEX "peminjaman_status_peminjaman_tgl_wajib_kembali_idx" ON "peminjaman"("status_peminjaman", "tgl_wajib_kembali");

-- AddForeignKey
ALTER TABLE "buku" ADD CONSTRAINT "buku_id_kategori_fkey" FOREIGN KEY ("id_kategori") REFERENCES "kategori_buku"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "eksemplar_buku" ADD CONSTRAINT "eksemplar_buku_id_buku_fkey" FOREIGN KEY ("id_buku") REFERENCES "buku"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "peminjaman" ADD CONSTRAINT "peminjaman_id_peminjam_fkey" FOREIGN KEY ("id_peminjam") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "peminjaman" ADD CONSTRAINT "peminjaman_id_unit_jenjang_fkey" FOREIGN KEY ("id_unit_jenjang") REFERENCES "unit_jenjang"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "peminjaman" ADD CONSTRAINT "peminjaman_id_eksemplar_fkey" FOREIGN KEY ("id_eksemplar") REFERENCES "eksemplar_buku"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "peminjaman" ADD CONSTRAINT "peminjaman_id_petugas_pinjam_fkey" FOREIGN KEY ("id_petugas_pinjam") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "peminjaman" ADD CONSTRAINT "peminjaman_id_petugas_kembali_fkey" FOREIGN KEY ("id_petugas_kembali") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
