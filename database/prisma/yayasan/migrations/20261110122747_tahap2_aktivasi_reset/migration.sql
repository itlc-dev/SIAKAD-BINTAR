-- T2-02 (Tahap 2, USL-012, erd.md §8.4 D36): aktivasi akun dan log reset sandi. Pemilik: Yosua (KEP-17), review Vasha.
-- Dibuat `prisma migrate dev --create-only`; hanya blok backfill di akhir yang ditulis tangan.
-- CHECK tabel riwayat_reset_sandi ada di database/sql/yayasan/05_constraints.sql dan hak append-only di 95_grants.sql,
-- karena DB authoring tidak menjalankan sql/.

-- CreateEnum
CREATE TYPE "alasan_reset_sandi" AS ENUM ('LUPA_SANDI', 'AKUN_TERKUNCI', 'DIDUGA_BOCOR', 'LAINNYA');

-- AlterTable
ALTER TABLE "users" ADD COLUMN     "activated_at" TIMESTAMPTZ(6);

-- CreateTable
CREATE TABLE "riwayat_reset_sandi" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "id_user_target" UUID NOT NULL,
    "id_admin" UUID NOT NULL,
    "alasan" "alasan_reset_sandi" NOT NULL,
    "catatan" TEXT,
    "id_permohonan" UUID,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "riwayat_reset_sandi_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "riwayat_reset_sandi_id_user_target_created_at_idx" ON "riwayat_reset_sandi"("id_user_target", "created_at" DESC);

-- CreateIndex
CREATE INDEX "riwayat_reset_sandi_id_admin_idx" ON "riwayat_reset_sandi"("id_admin");

-- AddForeignKey
ALTER TABLE "riwayat_reset_sandi" ADD CONSTRAINT "riwayat_reset_sandi_id_user_target_fkey" FOREIGN KEY ("id_user_target") REFERENCES "users"("id") ON DELETE NO ACTION ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "riwayat_reset_sandi" ADD CONSTRAINT "riwayat_reset_sandi_id_admin_fkey" FOREIGN KEY ("id_admin") REFERENCES "users"("id") ON DELETE NO ACTION ON UPDATE CASCADE;

-- Backfill (D36, TAHAP_2_AKUN.md §6 butir 3): akun yang sudah punya sandi dianggap sudah aktif. Akun tanpa sandi
-- (hasil impor, USL-010) tetap NULL dan baru bisa login setelah bulk-generate menanam sandi awal.
-- Sengaja di migrasi, bukan di sql/: migrasi berjalan sekali, sedangkan sql/ dijalankan ulang tiap db:deploy dan akan
-- mengaktifkan kembali akun yang sudah direset.
UPDATE "users" SET "activated_at" = "created_at" WHERE "password_hash" IS NOT NULL AND "activated_at" IS NULL;
