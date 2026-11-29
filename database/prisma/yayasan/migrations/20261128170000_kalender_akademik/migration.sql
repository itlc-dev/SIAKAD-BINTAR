-- F3-12 (R10): tabel agenda_kalender di schema_yayasan (Yosua).
-- CreateTable
CREATE TABLE "agenda_kalender" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "judul" VARCHAR(200) NOT NULL,
    "deskripsi" TEXT,
    "jenis" VARCHAR(20) NOT NULL DEFAULT 'AKADEMIK',
    "tgl_mulai" DATE NOT NULL,
    "tgl_selesai" DATE NOT NULL,
    "kode_jenjang" VARCHAR(10),
    "tahun_ajaran" VARCHAR(9),
    "warna" VARCHAR(20),
    "dibuat_oleh" UUID,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "agenda_kalender_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "agenda_kalender_tgl_mulai_tgl_selesai_idx" ON "agenda_kalender"("tgl_mulai", "tgl_selesai");

-- CreateIndex
CREATE INDEX "agenda_kalender_kode_jenjang_tgl_mulai_idx" ON "agenda_kalender"("kode_jenjang", "tgl_mulai");

-- CreateIndex
CREATE INDEX "agenda_kalender_tahun_ajaran_idx" ON "agenda_kalender"("tahun_ajaran");

-- AddForeignKey
ALTER TABLE "agenda_kalender" ADD CONSTRAINT "agenda_kalender_dibuat_oleh_fkey" FOREIGN KEY ("dibuat_oleh") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
