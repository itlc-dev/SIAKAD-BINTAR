-- CreateTable
CREATE TABLE "users" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "username" VARCHAR(50) NOT NULL,
    "email" VARCHAR(255),
    "password_hash" VARCHAR(255),
    "nama_lengkap" VARCHAR(150) NOT NULL,
    "no_hp" VARCHAR(20),
    "avatar_url" VARCHAR(500),
    "google_id" VARCHAR(64),
    "auth_provider" VARCHAR(10) NOT NULL DEFAULT 'LOCAL',
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "last_login_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "deleted_at" TIMESTAMPTZ(6),

    CONSTRAINT "users_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "roles" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "nama_role" VARCHAR(30) NOT NULL,
    "deskripsi" VARCHAR(255),
    "level_hierarki" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "roles_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "permissions" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "kode_permission" VARCHAR(100) NOT NULL,
    "modul" VARCHAR(50) NOT NULL,
    "aksi" VARCHAR(30) NOT NULL,
    "deskripsi" VARCHAR(255),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "permissions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "user_roles" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "id_user" UUID NOT NULL,
    "id_role" UUID NOT NULL,
    "id_unit_jenjang" UUID,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "user_roles_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "role_permissions" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "id_role" UUID NOT NULL,
    "id_permission" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "role_permissions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "refresh_tokens" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "id_user" UUID NOT NULL,
    "token_hash" TEXT NOT NULL,
    "device_info" VARCHAR(255),
    "expires_at" TIMESTAMPTZ(6) NOT NULL,
    "is_revoked" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "refresh_tokens_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "unit_jenjang" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "kode_jenjang" VARCHAR(10) NOT NULL,
    "nama_jenjang" VARCHAR(100) NOT NULL,
    "npsn" VARCHAR(20),
    "alamat" VARCHAR(255),
    "kode_kementerian" VARCHAR(30),
    "kepala_sekolah" VARCHAR(150),
    "nip_kepala_sekolah" VARCHAR(30),
    "atribut_spesifik" JSONB NOT NULL DEFAULT '{}',
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "unit_jenjang_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "user_jenjang_access" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "id_user" UUID NOT NULL,
    "id_unit_jenjang" UUID NOT NULL,
    "is_primary" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "user_jenjang_access_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "master_yayasan" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "nama_yayasan" VARCHAR(200) NOT NULL,
    "npy" VARCHAR(30),
    "alamat" VARCHAR(255),
    "telepon" VARCHAR(20),
    "email" VARCHAR(255),
    "website" VARCHAR(255),
    "ketua_yayasan" VARCHAR(150),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "master_yayasan_pkey" PRIMARY KEY ("id")
);

-- CreateTable
-- DIEDIT TANGAN (D30, erd.md §8.4): Prisma tidak bisa membuat tabel berpartisi. Satu-satunya perubahan dari hasil
-- `migrate dev --create-only` adalah klausa PARTITION BY di bawah dan partisi DEFAULT. Jangan hasilkan ulang migrasi
-- ini tanpa menerapkan kembali dua perubahan tersebut. Partisi bulanan dibuat fn_siapkan_partisi_audit() (F1-03).
CREATE TABLE "audit_log" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "id_user" UUID,
    "aksi" VARCHAR(20) NOT NULL,
    "modul" VARCHAR(50),
    "tabel_target" VARCHAR(63),
    "id_record_target" UUID,
    "data_sebelum" JSONB,
    "data_sesudah" JSONB,
    "ip_address" VARCHAR(45),
    "user_agent" VARCHAR(255),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "audit_log_pkey" PRIMARY KEY ("id","created_at")
) PARTITION BY RANGE ("created_at");

-- Penampung baris di luar partisi bulanan, supaya INSERT tidak pernah gagal karena partisi belum dibuat.
CREATE TABLE "audit_log_default" PARTITION OF "audit_log" DEFAULT;

-- CreateTable
CREATE TABLE "storage_objects" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "jenjang_unit" VARCHAR(10),
    "r2_bucket" VARCHAR(63) NOT NULL,
    "r2_object_key" VARCHAR(512) NOT NULL,
    "original_filename" VARCHAR(255) NOT NULL,
    "mime_type" VARCHAR(100) NOT NULL,
    "size_bytes" BIGINT,
    "sha256_hash" CHAR(64),
    "status_berkas" VARCHAR(10) NOT NULL DEFAULT 'PENDING',
    "is_immutable_signed_pdf" BOOLEAN NOT NULL DEFAULT false,
    "modul_asal" VARCHAR(50),
    "id_record_asal" UUID,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "storage_objects_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ppdb_periode" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "id_unit_jenjang" UUID NOT NULL,
    "tahun_ajaran" VARCHAR(9) NOT NULL,
    "nama_periode" VARCHAR(100) NOT NULL,
    "tgl_buka" DATE NOT NULL,
    "tgl_tutup" DATE NOT NULL,
    "kuota" INTEGER NOT NULL DEFAULT 0,
    "status" VARCHAR(15) NOT NULL DEFAULT 'DRAFT',
    "persyaratan" JSONB NOT NULL DEFAULT '[]',
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ppdb_periode_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ppdb_pendaftar" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "id_ppdb_periode" UUID NOT NULL,
    "no_pendaftaran" VARCHAR(30) NOT NULL,
    "nama_lengkap" VARCHAR(150) NOT NULL,
    "nisn" VARCHAR(10),
    "nik_enc" BYTEA,
    "nik_hash" CHAR(64),
    "tempat_lahir" VARCHAR(100),
    "tanggal_lahir" DATE,
    "jenis_kelamin" VARCHAR(1),
    "agama" VARCHAR(20),
    "alamat" TEXT,
    "no_hp_ortu" VARCHAR(20),
    "nama_ayah" VARCHAR(150),
    "nama_ibu" VARCHAR(150),
    "pekerjaan_ayah" VARCHAR(100),
    "pekerjaan_ibu" VARCHAR(100),
    "asal_sekolah" VARCHAR(150),
    "id_alumni_internal" UUID,
    "status_pendaftaran" VARCHAR(20) NOT NULL DEFAULT 'DAFTAR',
    "data_tambahan" JSONB NOT NULL DEFAULT '{}',
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ppdb_pendaftar_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ppdb_berkas" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "id_ppdb_pendaftar" UUID NOT NULL,
    "id_storage_object" UUID NOT NULL,
    "jenis_berkas" VARCHAR(30) NOT NULL,
    "status_verifikasi" VARCHAR(15) NOT NULL DEFAULT 'PENDING',
    "catatan_verifikasi" VARCHAR(255),
    "id_verifikator" UUID,
    "verified_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ppdb_berkas_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ppdb_seleksi" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "id_ppdb_pendaftar" UUID NOT NULL,
    "nilai_seleksi" DECIMAL(5,2),
    "hasil" VARCHAR(15) NOT NULL,
    "catatan" TEXT,
    "id_penilai" UUID,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ppdb_seleksi_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "kurikulum" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "kode" VARCHAR(10) NOT NULL,
    "nama" VARCHAR(100) NOT NULL,
    "jenis_penilaian" VARCHAR(10) NOT NULL,
    "komponen_karakter" VARCHAR(15) NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "kurikulum_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "dimensi_profil" (
    "kode" VARCHAR(15) NOT NULL,
    "nama" VARCHAR(100) NOT NULL,
    "urutan" INTEGER NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "dimensi_profil_pkey" PRIMARY KEY ("kode")
);

-- CreateTable
CREATE TABLE "subdimensi_profil" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "kode_dimensi" VARCHAR(15) NOT NULL,
    "nama" VARCHAR(150) NOT NULL,
    "urutan" INTEGER NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "subdimensi_profil_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "wilayah" (
    "kode" VARCHAR(13) NOT NULL,
    "nama" VARCHAR(100) NOT NULL,
    "tingkat" SMALLINT NOT NULL,
    "kode_induk" VARCHAR(13),

    CONSTRAINT "wilayah_pkey" PRIMARY KEY ("kode")
);

-- CreateIndex
CREATE INDEX "users_nama_lengkap_idx" ON "users"("nama_lengkap");

-- CreateIndex
CREATE UNIQUE INDEX "roles_nama_role_key" ON "roles"("nama_role");

-- CreateIndex
CREATE UNIQUE INDEX "permissions_kode_permission_key" ON "permissions"("kode_permission");

-- CreateIndex
CREATE INDEX "permissions_modul_idx" ON "permissions"("modul");

-- CreateIndex
CREATE INDEX "user_roles_id_user_idx" ON "user_roles"("id_user");

-- CreateIndex
CREATE INDEX "user_roles_id_role_idx" ON "user_roles"("id_role");

-- CreateIndex
CREATE INDEX "role_permissions_id_permission_idx" ON "role_permissions"("id_permission");

-- CreateIndex
CREATE UNIQUE INDEX "role_permissions_id_role_id_permission_key" ON "role_permissions"("id_role", "id_permission");

-- CreateIndex
CREATE UNIQUE INDEX "refresh_tokens_token_hash_key" ON "refresh_tokens"("token_hash");

-- CreateIndex
CREATE INDEX "refresh_tokens_id_user_idx" ON "refresh_tokens"("id_user");

-- CreateIndex
CREATE INDEX "refresh_tokens_expires_at_idx" ON "refresh_tokens"("expires_at");

-- CreateIndex
CREATE UNIQUE INDEX "unit_jenjang_kode_jenjang_key" ON "unit_jenjang"("kode_jenjang");

-- CreateIndex
CREATE INDEX "user_jenjang_access_id_unit_jenjang_idx" ON "user_jenjang_access"("id_unit_jenjang");

-- CreateIndex
CREATE UNIQUE INDEX "user_jenjang_access_id_user_id_unit_jenjang_key" ON "user_jenjang_access"("id_user", "id_unit_jenjang");

-- CreateIndex
CREATE INDEX "ix_audit_record" ON "audit_log"("tabel_target", "id_record_target", "created_at");

-- CreateIndex
CREATE INDEX "audit_log_id_user_created_at_idx" ON "audit_log"("id_user", "created_at");

-- CreateIndex
CREATE UNIQUE INDEX "storage_objects_r2_object_key_key" ON "storage_objects"("r2_object_key");

-- CreateIndex
CREATE INDEX "storage_objects_modul_asal_id_record_asal_idx" ON "storage_objects"("modul_asal", "id_record_asal");

-- CreateIndex
CREATE INDEX "ppdb_periode_id_unit_jenjang_tahun_ajaran_idx" ON "ppdb_periode"("id_unit_jenjang", "tahun_ajaran");

-- CreateIndex
CREATE UNIQUE INDEX "ppdb_pendaftar_no_pendaftaran_key" ON "ppdb_pendaftar"("no_pendaftaran");

-- CreateIndex
CREATE INDEX "ppdb_pendaftar_id_ppdb_periode_status_pendaftaran_idx" ON "ppdb_pendaftar"("id_ppdb_periode", "status_pendaftaran");

-- CreateIndex
CREATE INDEX "ppdb_pendaftar_nisn_idx" ON "ppdb_pendaftar"("nisn");

-- CreateIndex
CREATE UNIQUE INDEX "ppdb_pendaftar_id_ppdb_periode_nik_hash_key" ON "ppdb_pendaftar"("id_ppdb_periode", "nik_hash");

-- CreateIndex
CREATE INDEX "ppdb_berkas_id_storage_object_idx" ON "ppdb_berkas"("id_storage_object");

-- CreateIndex
CREATE UNIQUE INDEX "ppdb_berkas_id_ppdb_pendaftar_jenis_berkas_key" ON "ppdb_berkas"("id_ppdb_pendaftar", "jenis_berkas");

-- CreateIndex
CREATE INDEX "ppdb_seleksi_id_ppdb_pendaftar_idx" ON "ppdb_seleksi"("id_ppdb_pendaftar");

-- CreateIndex
CREATE UNIQUE INDEX "kurikulum_kode_key" ON "kurikulum"("kode");

-- CreateIndex
CREATE UNIQUE INDEX "subdimensi_profil_kode_dimensi_urutan_key" ON "subdimensi_profil"("kode_dimensi", "urutan");

-- CreateIndex
CREATE INDEX "wilayah_kode_induk_idx" ON "wilayah"("kode_induk");

-- AddForeignKey
ALTER TABLE "user_roles" ADD CONSTRAINT "user_roles_id_user_fkey" FOREIGN KEY ("id_user") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "user_roles" ADD CONSTRAINT "user_roles_id_role_fkey" FOREIGN KEY ("id_role") REFERENCES "roles"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "user_roles" ADD CONSTRAINT "user_roles_id_unit_jenjang_fkey" FOREIGN KEY ("id_unit_jenjang") REFERENCES "unit_jenjang"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "role_permissions" ADD CONSTRAINT "role_permissions_id_role_fkey" FOREIGN KEY ("id_role") REFERENCES "roles"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "role_permissions" ADD CONSTRAINT "role_permissions_id_permission_fkey" FOREIGN KEY ("id_permission") REFERENCES "permissions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "refresh_tokens" ADD CONSTRAINT "refresh_tokens_id_user_fkey" FOREIGN KEY ("id_user") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "user_jenjang_access" ADD CONSTRAINT "user_jenjang_access_id_user_fkey" FOREIGN KEY ("id_user") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "user_jenjang_access" ADD CONSTRAINT "user_jenjang_access_id_unit_jenjang_fkey" FOREIGN KEY ("id_unit_jenjang") REFERENCES "unit_jenjang"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "audit_log" ADD CONSTRAINT "audit_log_id_user_fkey" FOREIGN KEY ("id_user") REFERENCES "users"("id") ON DELETE NO ACTION ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ppdb_periode" ADD CONSTRAINT "ppdb_periode_id_unit_jenjang_fkey" FOREIGN KEY ("id_unit_jenjang") REFERENCES "unit_jenjang"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ppdb_pendaftar" ADD CONSTRAINT "ppdb_pendaftar_id_ppdb_periode_fkey" FOREIGN KEY ("id_ppdb_periode") REFERENCES "ppdb_periode"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ppdb_berkas" ADD CONSTRAINT "ppdb_berkas_id_ppdb_pendaftar_fkey" FOREIGN KEY ("id_ppdb_pendaftar") REFERENCES "ppdb_pendaftar"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ppdb_berkas" ADD CONSTRAINT "ppdb_berkas_id_storage_object_fkey" FOREIGN KEY ("id_storage_object") REFERENCES "storage_objects"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ppdb_berkas" ADD CONSTRAINT "ppdb_berkas_id_verifikator_fkey" FOREIGN KEY ("id_verifikator") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ppdb_seleksi" ADD CONSTRAINT "ppdb_seleksi_id_ppdb_pendaftar_fkey" FOREIGN KEY ("id_ppdb_pendaftar") REFERENCES "ppdb_pendaftar"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ppdb_seleksi" ADD CONSTRAINT "ppdb_seleksi_id_penilai_fkey" FOREIGN KEY ("id_penilai") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "subdimensi_profil" ADD CONSTRAINT "subdimensi_profil_kode_dimensi_fkey" FOREIGN KEY ("kode_dimensi") REFERENCES "dimensi_profil"("kode") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "wilayah" ADD CONSTRAINT "wilayah_kode_induk_fkey" FOREIGN KEY ("kode_induk") REFERENCES "wilayah"("kode") ON DELETE RESTRICT ON UPDATE CASCADE;
