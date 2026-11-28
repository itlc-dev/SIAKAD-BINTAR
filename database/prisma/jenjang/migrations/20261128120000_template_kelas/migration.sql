-- Template akhiran/paralel nama kelas per jenjang (ADM-11: dropdown nama kelas mengikuti template).

-- CreateTable
CREATE TABLE "template_kelas" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "nama_template" VARCHAR(30) NOT NULL,
    "urutan" INTEGER NOT NULL DEFAULT 0,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "template_kelas_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "template_kelas_nama_template_key" ON "template_kelas"("nama_template");

-- CreateIndex
CREATE INDEX "template_kelas_is_active_urutan_idx" ON "template_kelas"("is_active", "urutan");
