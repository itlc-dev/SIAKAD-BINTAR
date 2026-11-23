-- BUG-098 (ACC-4): slot_jam per semester.
-- Slot lama (tanpa semester) disalin ke setiap semester yang ada; jadwal_pelajaran dan absensi_mapel diarahkan ke salinan semesternya
-- (jadwal lewat id_semester, absensi lewat id_semester pengampu); slot lama dihapus. Riwayat tidak berubah isinya, hanya tidak lagi berbagi
-- baris slot dengan semester lain.

-- DropIndex
DROP INDEX "slot_jam_hari_jam_ke_key";

-- AlterTable
ALTER TABLE "slot_jam" ADD COLUMN     "id_semester" UUID;

-- Trigger tumpang tindih versi lama membandingkan semua slot sehari tanpa memandang semester, jadi menolak salinan slot yang jamnya sama
-- dengan slot semester lain. Dimatikan selama penyalinan (bila sudah ada) dan dihidupkan lagi di akhir; aturannya sendiri diperbarui di 15_jadwal.sql.
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'trg_slot_tumpang_tindih' AND tgrelid = 'slot_jam'::regclass) THEN
    ALTER TABLE "slot_jam" DISABLE TRIGGER trg_slot_tumpang_tindih;
  END IF;
END $$;

-- Salin slot lama ke tiap semester
INSERT INTO "slot_jam" ("id", "hari", "jam_ke", "jam_mulai", "jam_selesai", "jenis", "id_semester")
SELECT gen_random_uuid(), o."hari", o."jam_ke", o."jam_mulai", o."jam_selesai", o."jenis", s."id"
FROM "slot_jam" o CROSS JOIN "semester" s
WHERE o."id_semester" IS NULL;

-- Arahkan jadwal dan absensi ke salinan semesternya
UPDATE "jadwal_pelajaran" j SET "id_slot_jam" = n."id"
FROM "slot_jam" o, "slot_jam" n
WHERE o."id" = j."id_slot_jam" AND o."id_semester" IS NULL
  AND n."id_semester" = j."id_semester" AND n."hari" = o."hari" AND n."jam_ke" = o."jam_ke";

UPDATE "absensi_mapel" a SET "id_slot_jam" = n."id"
FROM "slot_jam" o, "pengampu_mapel" pm, "slot_jam" n
WHERE o."id" = a."id_slot_jam" AND o."id_semester" IS NULL AND pm."id" = a."id_pengampu"
  AND n."id_semester" = pm."id_semester" AND n."hari" = o."hari" AND n."jam_ke" = o."jam_ke";

-- Buang slot lama
DELETE FROM "slot_jam" WHERE "id_semester" IS NULL;

DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'trg_slot_tumpang_tindih' AND tgrelid = 'slot_jam'::regclass) THEN
    ALTER TABLE "slot_jam" ENABLE TRIGGER trg_slot_tumpang_tindih;
  END IF;
END $$;

-- AlterTable
ALTER TABLE "slot_jam" ALTER COLUMN "id_semester" SET NOT NULL;

-- CreateIndex
CREATE INDEX "slot_jam_id_semester_idx" ON "slot_jam"("id_semester");

-- CreateIndex
CREATE UNIQUE INDEX "slot_jam_id_semester_hari_jam_ke_key" ON "slot_jam"("id_semester", "hari", "jam_ke");

-- AddForeignKey
ALTER TABLE "slot_jam" ADD CONSTRAINT "slot_jam_id_semester_fkey" FOREIGN KEY ("id_semester") REFERENCES "semester"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
