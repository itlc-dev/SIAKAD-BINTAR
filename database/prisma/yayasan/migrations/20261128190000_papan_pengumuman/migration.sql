-- F5-21 (R13 / N10): tabel pengumuman di schema_yayasan (ACC Yosua).
-- CreateTable
CREATE TABLE "pengumuman" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "judul" VARCHAR(200) NOT NULL,
    "isi" TEXT NOT NULL,
    "kategori" VARCHAR(20) NOT NULL DEFAULT 'UMUM',
    "target_peran" VARCHAR(15) NOT NULL DEFAULT 'SEMUA',
    "kode_jenjang" VARCHAR(10),
    "id_rombel" UUID,
    "disematkan" BOOLEAN NOT NULL DEFAULT false,
    "status" VARCHAR(10) NOT NULL DEFAULT 'TERBIT',
    "dipublikasikan_pada" TIMESTAMPTZ(6),
    "kedaluwarsa_pada" TIMESTAMPTZ(6),
    "dibuat_oleh" UUID,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "pengumuman_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "pengumuman_status_disematkan_dipublikasikan_pada_idx" ON "pengumuman"("status", "disematkan", "dipublikasikan_pada");

-- CreateIndex
CREATE INDEX "pengumuman_kode_jenjang_status_dipublikasikan_pada_idx" ON "pengumuman"("kode_jenjang", "status", "dipublikasikan_pada");

-- CreateIndex
CREATE INDEX "pengumuman_kode_jenjang_id_rombel_idx" ON "pengumuman"("kode_jenjang", "id_rombel");

-- AddForeignKey
ALTER TABLE "pengumuman" ADD CONSTRAINT "pengumuman_dibuat_oleh_fkey" FOREIGN KEY ("dibuat_oleh") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
