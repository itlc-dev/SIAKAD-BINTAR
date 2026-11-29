-- Deskripsi capaian K13 custom terpisah untuk Pengetahuan dan Keterampilan (tidak terhapus saat hitung ulang rapor).
ALTER TABLE "rapor_detail_k13" ADD COLUMN "deskripsi_pengetahuan_custom" TEXT;
ALTER TABLE "rapor_detail_k13" ADD COLUMN "deskripsi_keterampilan_custom" TEXT;
