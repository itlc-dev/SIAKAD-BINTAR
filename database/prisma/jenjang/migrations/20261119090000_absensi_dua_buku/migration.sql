-- AlterTable
ALTER TABLE "rombel" ADD COLUMN     "id_user_sekretaris" UUID;

-- AlterTable
ALTER TABLE "absensi_harian" ADD COLUMN     "id_user_pencatat" UUID;

-- CreateTable
CREATE TABLE "absensi_mapel" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "id_siswa" UUID NOT NULL,
    "id_rombel" UUID NOT NULL,
    "id_pengampu" UUID NOT NULL,
    "id_slot_jam" UUID NOT NULL,
    "tanggal" DATE NOT NULL,
    "status_kehadiran" VARCHAR(10) NOT NULL,
    "alasan" VARCHAR(255),
    "id_user_pencatat" UUID,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "absensi_mapel_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "absensi_mapel_id_rombel_tanggal_idx" ON "absensi_mapel"("id_rombel", "tanggal");

-- CreateIndex
CREATE INDEX "absensi_mapel_id_pengampu_tanggal_idx" ON "absensi_mapel"("id_pengampu", "tanggal");

-- CreateIndex
CREATE INDEX "absensi_mapel_id_slot_jam_idx" ON "absensi_mapel"("id_slot_jam");

-- CreateIndex
CREATE UNIQUE INDEX "absensi_mapel_id_siswa_tanggal_id_slot_jam_key" ON "absensi_mapel"("id_siswa", "tanggal", "id_slot_jam");

-- CreateIndex
CREATE UNIQUE INDEX "ux_rombel_sekretaris" ON "rombel"("id_semester", "id_user_sekretaris");

-- AddForeignKey
ALTER TABLE "absensi_mapel" ADD CONSTRAINT "absensi_mapel_id_siswa_fkey" FOREIGN KEY ("id_siswa") REFERENCES "siswa"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "absensi_mapel" ADD CONSTRAINT "absensi_mapel_id_rombel_fkey" FOREIGN KEY ("id_rombel") REFERENCES "rombel"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "absensi_mapel" ADD CONSTRAINT "absensi_mapel_id_pengampu_fkey" FOREIGN KEY ("id_pengampu") REFERENCES "pengampu_mapel"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "absensi_mapel" ADD CONSTRAINT "absensi_mapel_id_slot_jam_fkey" FOREIGN KEY ("id_slot_jam") REFERENCES "slot_jam"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

