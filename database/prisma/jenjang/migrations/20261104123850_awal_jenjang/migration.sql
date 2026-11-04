-- CreateTable
CREATE TABLE "siswa" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "id_user" UUID NOT NULL,
    "nisn" VARCHAR(20),
    "nis" VARCHAR(20) NOT NULL,
    "nama_lengkap" VARCHAR(150) NOT NULL,
    "nama_panggilan" VARCHAR(30),
    "tempat_lahir" VARCHAR(100),
    "tanggal_lahir" DATE,
    "jenis_kelamin" VARCHAR(1) NOT NULL,
    "agama" VARCHAR(20),
    "alamat" TEXT,
    "kode_wilayah" VARCHAR(13),
    "no_hp" VARCHAR(20),
    "email" VARCHAR(255),
    "foto_url" VARCHAR(500),
    "status_siswa" VARCHAR(15) NOT NULL DEFAULT 'AKTIF',
    "tahun_masuk" VARCHAR(4),
    "id_ppdb_pendaftar" UUID,
    "atribut_spesifik" JSONB NOT NULL DEFAULT '{}',
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "deleted_at" TIMESTAMPTZ(6),

    CONSTRAINT "siswa_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "guru" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "id_user" UUID NOT NULL,
    "nip" VARCHAR(30),
    "nuptk" VARCHAR(30),
    "nama_lengkap" VARCHAR(150) NOT NULL,
    "tempat_lahir" VARCHAR(100),
    "tanggal_lahir" DATE,
    "jenis_kelamin" VARCHAR(1),
    "agama" VARCHAR(20),
    "pendidikan_terakhir" VARCHAR(50),
    "jabatan" VARCHAR(100),
    "status_kepegawaian" VARCHAR(30),
    "no_hp" VARCHAR(20),
    "email" VARCHAR(255),
    "foto_url" VARCHAR(500),
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "atribut_spesifik" JSONB NOT NULL DEFAULT '{}',
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "deleted_at" TIMESTAMPTZ(6),

    CONSTRAINT "guru_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "staf" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "id_user" UUID NOT NULL,
    "nip" VARCHAR(30),
    "nama_lengkap" VARCHAR(150) NOT NULL,
    "jabatan" VARCHAR(100),
    "bagian" VARCHAR(100),
    "status_kepegawaian" VARCHAR(30),
    "no_hp" VARCHAR(20),
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "deleted_at" TIMESTAMPTZ(6),

    CONSTRAINT "staf_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "orang_tua" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "id_user" UUID,
    "nik_enc" BYTEA,
    "nik_hash" CHAR(64),
    "nama_lengkap" VARCHAR(150) NOT NULL,
    "hubungan" VARCHAR(20),
    "pekerjaan" VARCHAR(100),
    "pendidikan_terakhir" VARCHAR(50),
    "no_hp" VARCHAR(20),
    "email" VARCHAR(255),
    "alamat" TEXT,
    "penghasilan_bulanan" DECIMAL(15,2),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "orang_tua_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "siswa_ortu" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "id_siswa" UUID NOT NULL,
    "id_orang_tua" UUID NOT NULL,
    "hubungan" VARCHAR(20),
    "is_wali_utama" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "siswa_ortu_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "mutasi_siswa" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "id_siswa" UUID NOT NULL,
    "id_semester" UUID,
    "jenis" VARCHAR(6) NOT NULL,
    "tanggal" DATE NOT NULL,
    "sekolah_asal_tujuan" VARCHAR(200),
    "alasan" TEXT,
    "no_surat" VARCHAR(100),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "mutasi_siswa_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "prestasi_siswa" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "id_siswa" UUID NOT NULL,
    "id_semester" UUID NOT NULL,
    "jenis" VARCHAR(15) NOT NULL,
    "nama" VARCHAR(200) NOT NULL,
    "tingkat" VARCHAR(15) NOT NULL,
    "keterangan" TEXT,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "prestasi_siswa_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "tahun_ajaran" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "kode" VARCHAR(20) NOT NULL,
    "nama" VARCHAR(100) NOT NULL,
    "tgl_mulai" DATE NOT NULL,
    "tgl_selesai" DATE NOT NULL,
    "is_active" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "tahun_ajaran_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "semester" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "id_tahun_ajaran" UUID NOT NULL,
    "semester_ke" INTEGER NOT NULL,
    "nama" VARCHAR(50) NOT NULL,
    "tgl_mulai" DATE NOT NULL,
    "tgl_selesai" DATE NOT NULL,
    "is_active" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "semester_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "kelas" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "id_ruangan" UUID,
    "nama_kelas" VARCHAR(50) NOT NULL,
    "tingkat" VARCHAR(10) NOT NULL,
    "fase" VARCHAR(5),
    "program_keahlian" VARCHAR(50),
    "kapasitas" INTEGER,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "kelas_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "rombel" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "id_kelas" UUID NOT NULL,
    "id_semester" UUID NOT NULL,
    "id_wali_kelas" UUID,
    "id_ruangan" UUID,
    "id_kurikulum" UUID,
    "nama_rombel" VARCHAR(50) NOT NULL,
    "jumlah_siswa" INTEGER NOT NULL DEFAULT 0,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "rombel_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "penempatan_siswa" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "id_siswa" UUID NOT NULL,
    "id_rombel" UUID NOT NULL,
    "nomor_urut" INTEGER,
    "status" VARCHAR(10) NOT NULL DEFAULT 'AKTIF',
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "penempatan_siswa_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "mata_pelajaran" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "id_induk" UUID,
    "kode_mapel" VARCHAR(30) NOT NULL,
    "nama_mapel" VARCHAR(150) NOT NULL,
    "nama_rapor" VARCHAR(150),
    "kelompok_mapel" VARCHAR(10) NOT NULL DEFAULT 'UMUM',
    "tingkat" VARCHAR(10),
    "fase" VARCHAR(5),
    "jam_per_minggu" INTEGER,
    "program_keahlian" VARCHAR(50),
    "urutan_rapor" SMALLINT NOT NULL DEFAULT 0,
    "untuk_agama" VARCHAR(15),
    "is_muatan_lokal" BOOLEAN NOT NULL DEFAULT false,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "atribut_spesifik" JSONB NOT NULL DEFAULT '{}',
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "mata_pelajaran_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "pengampu_mapel" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "id_guru" UUID NOT NULL,
    "id_mata_pelajaran" UUID NOT NULL,
    "id_rombel" UUID NOT NULL,
    "id_semester" UUID NOT NULL,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "pengampu_mapel_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "lingkup_materi" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "id_mata_pelajaran" UUID NOT NULL,
    "kode_lm" VARCHAR(30) NOT NULL,
    "nama_lingkup_materi" VARCHAR(255) NOT NULL,
    "urutan" INTEGER NOT NULL DEFAULT 0,
    "tingkat" VARCHAR(10),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "lingkup_materi_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "tujuan_pembelajaran" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "id_mata_pelajaran" UUID NOT NULL,
    "id_lingkup_materi" UUID,
    "id_guru_pembuat" UUID,
    "id_rombel" UUID,
    "kode_tp" VARCHAR(30) NOT NULL,
    "deskripsi_tp" TEXT NOT NULL,
    "urutan" INTEGER NOT NULL DEFAULT 0,
    "tingkat" VARCHAR(10),
    "fase" VARCHAR(5),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "tujuan_pembelajaran_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "konfigurasi_bobot_nilai" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "id_mata_pelajaran" UUID,
    "id_semester" UUID,
    "tingkat" VARCHAR(10),
    "fase" VARCHAR(5),
    "program_keahlian" VARCHAR(50),
    "bobot_sumatif_lm" DECIMAL(5,2) NOT NULL,
    "bobot_sumatif_akhir" DECIMAL(5,2) NOT NULL,
    "kkm" DECIMAL(5,2),
    "bobot_tambahan" JSONB NOT NULL DEFAULT '{}',
    "metode_nilai_akhir" VARCHAR(20) NOT NULL DEFAULT 'RATA_LM_SAS',
    "sumber_deskripsi" VARCHAR(15) NOT NULL DEFAULT 'SUMATIF_TP',
    "pembulatan" SMALLINT NOT NULL DEFAULT 0,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "konfigurasi_bobot_nilai_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "kurikulum_berlaku" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "id_tahun_ajaran" UUID NOT NULL,
    "tingkat" VARCHAR(10) NOT NULL,
    "program_keahlian" VARCHAR(50),
    "id_kurikulum" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "kurikulum_berlaku_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "interval_predikat" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "id_semester" UUID NOT NULL,
    "id_mata_pelajaran" UUID,
    "tingkat" VARCHAR(10),
    "predikat" VARCHAR(2) NOT NULL,
    "nilai_min" DECIMAL(5,2) NOT NULL,
    "nilai_maks" DECIMAL(5,2) NOT NULL,
    "keterangan" VARCHAR(100),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "interval_predikat_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "template_deskripsi" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "id_mata_pelajaran" UUID,
    "jenis" VARCHAR(12) NOT NULL,
    "frasa_tertinggi" VARCHAR(150) NOT NULL,
    "frasa_terendah" VARCHAR(150) NOT NULL,
    "pakai_sapaan" BOOLEAN NOT NULL DEFAULT true,
    "sapaan" VARCHAR(20) NOT NULL DEFAULT 'Ananda',
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "template_deskripsi_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "siswa_mapel_pilihan" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "id_siswa" UUID NOT NULL,
    "id_mata_pelajaran" UUID NOT NULL,
    "id_semester" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "siswa_mapel_pilihan_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "penilaian_formatif" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "id_siswa" UUID NOT NULL,
    "id_pengampu" UUID NOT NULL,
    "id_tujuan_pembelajaran" UUID NOT NULL,
    "id_semester" UUID NOT NULL,
    "nilai" DECIMAL(5,2) NOT NULL,
    "teknik_penilaian" VARCHAR(30),
    "catatan" TEXT,
    "tanggal_penilaian" DATE,
    "versi" INTEGER NOT NULL DEFAULT 1,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "penilaian_formatif_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "penilaian_sumatif" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "id_siswa" UUID NOT NULL,
    "id_pengampu" UUID NOT NULL,
    "id_lingkup_materi" UUID,
    "id_tujuan_pembelajaran" UUID,
    "id_semester" UUID NOT NULL,
    "jenis_sumatif" VARCHAR(5) NOT NULL,
    "teknik" VARCHAR(8) NOT NULL DEFAULT 'TES',
    "nilai" DECIMAL(5,2) NOT NULL,
    "catatan" TEXT,
    "tanggal_penilaian" DATE,
    "versi" INTEGER NOT NULL DEFAULT 1,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "penilaian_sumatif_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "penilaian_k13" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "id_siswa" UUID NOT NULL,
    "id_pengampu" UUID NOT NULL,
    "id_semester" UUID NOT NULL,
    "aspek" VARCHAR(15) NOT NULL,
    "jenis" VARCHAR(15) NOT NULL,
    "urutan" SMALLINT NOT NULL DEFAULT 1,
    "nilai" DECIMAL(5,2) NOT NULL,
    "versi" INTEGER NOT NULL DEFAULT 1,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "penilaian_k13_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "periode_input_nilai" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "id_semester" UUID NOT NULL,
    "id_rombel" UUID,
    "jenis" VARCHAR(12) NOT NULL,
    "mulai" TIMESTAMPTZ(6) NOT NULL,
    "selesai" TIMESTAMPTZ(6) NOT NULL,
    "dibuat_oleh" UUID,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "periode_input_nilai_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "rapor_intrakurikuler" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "id_siswa" UUID NOT NULL,
    "id_mata_pelajaran" UUID NOT NULL,
    "id_semester" UUID NOT NULL,
    "id_rombel" UUID NOT NULL,
    "id_pengampu" UUID,
    "jenis_kurikulum" VARCHAR(10) NOT NULL,
    "jenis_rapor" VARCHAR(5) NOT NULL DEFAULT 'SAS',
    "sumber" VARCHAR(10) NOT NULL DEFAULT 'HITUNG',
    "nilai_akhir_angka" DECIMAL(5,2),
    "predikat" VARCHAR(2),
    "deskripsi_capaian_otomatis" TEXT,
    "deskripsi_capaian_custom" TEXT,
    "is_locked" BOOLEAN NOT NULL DEFAULT false,
    "id_storage_object_pdf" UUID,
    "locked_at" TIMESTAMPTZ(6),
    "locked_by" UUID,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "rapor_intrakurikuler_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "rapor_detail_k13" (
    "id_rapor" UUID NOT NULL,
    "jenis_kurikulum" VARCHAR(10) NOT NULL DEFAULT 'K13',
    "kkm" DECIMAL(5,2),
    "nilai_pengetahuan" DECIMAL(5,2),
    "predikat_pengetahuan" VARCHAR(2),
    "deskripsi_pengetahuan" TEXT,
    "nilai_keterampilan" DECIMAL(5,2),
    "predikat_keterampilan" VARCHAR(2),
    "deskripsi_keterampilan" TEXT,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "rapor_detail_k13_pkey" PRIMARY KEY ("id_rapor")
);

-- CreateTable
CREATE TABLE "rapor_detail_merdeka" (
    "id_rapor" UUID NOT NULL,
    "jenis_kurikulum" VARCHAR(10) NOT NULL DEFAULT 'MERDEKA',
    "rata_lm" DECIMAL(5,2),
    "nilai_sas" DECIMAL(5,2),
    "jumlah_lm" INTEGER NOT NULL DEFAULT 0,
    "id_tp_tertinggi" UUID,
    "id_tp_terendah" UUID,
    "metode_nilai_akhir" VARCHAR(20) NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "rapor_detail_merdeka_pkey" PRIMARY KEY ("id_rapor")
);

-- CreateTable
CREATE TABLE "rapor_p5" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "id_siswa" UUID NOT NULL,
    "id_semester" UUID NOT NULL,
    "id_rombel" UUID NOT NULL,
    "nama_projek" VARCHAR(200) NOT NULL,
    "tema_projek" VARCHAR(200),
    "dimensi_nilai" JSONB NOT NULL DEFAULT '{}',
    "deskripsi_capaian" TEXT,
    "deskripsi_custom" TEXT,
    "is_p5ra" BOOLEAN NOT NULL DEFAULT false,
    "dimensi_ra" JSONB,
    "is_locked" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "rapor_p5_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "rapor_ekstra" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "id_siswa" UUID NOT NULL,
    "id_semester" UUID NOT NULL,
    "id_ekstrakurikuler" UUID,
    "nama_ekstrakurikuler" VARCHAR(100) NOT NULL,
    "predikat" VARCHAR(2),
    "deskripsi" TEXT,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "rapor_ekstra_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "rapor_catatan" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "id_siswa" UUID NOT NULL,
    "id_semester" UUID NOT NULL,
    "id_rombel" UUID NOT NULL,
    "id_wali_kelas" UUID,
    "catatan_wali_kelas" TEXT,
    "sakit" INTEGER NOT NULL DEFAULT 0,
    "izin" INTEGER NOT NULL DEFAULT 0,
    "alpha" INTEGER NOT NULL DEFAULT 0,
    "tinggi_badan" DECIMAL(5,1),
    "berat_badan" DECIMAL(5,1),
    "kondisi_kesehatan" JSONB NOT NULL DEFAULT '{}',
    "keputusan" VARCHAR(10),
    "status_rapor" VARCHAR(10) NOT NULL DEFAULT 'DRAFT',
    "is_locked" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "rapor_catatan_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "rapor_sikap_k13" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "id_siswa" UUID NOT NULL,
    "id_semester" UUID NOT NULL,
    "predikat_spiritual" VARCHAR(2),
    "deskripsi_spiritual" TEXT,
    "predikat_sosial" VARCHAR(2),
    "deskripsi_sosial" TEXT,
    "is_locked" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "rapor_sikap_k13_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ekstrakurikuler" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "nama" VARCHAR(100) NOT NULL,
    "is_wajib" BOOLEAN NOT NULL DEFAULT false,
    "id_pembina" UUID,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ekstrakurikuler_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "pejabat_penandatangan" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "jabatan" VARCHAR(30) NOT NULL,
    "nama" VARCHAR(150) NOT NULL,
    "nip" VARCHAR(30),
    "tgl_mulai" DATE NOT NULL,
    "tgl_selesai" DATE,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "pejabat_penandatangan_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "pengaturan_cetak_rapor" (
    "id_semester" UUID NOT NULL,
    "tempat_cetak" VARCHAR(100),
    "tanggal_cetak" DATE,
    "pakai_watermark" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "pengaturan_cetak_rapor_pkey" PRIMARY KEY ("id_semester")
);

-- CreateTable
CREATE TABLE "kegiatan_kokurikuler" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "id_semester" UUID NOT NULL,
    "id_rombel" UUID,
    "tingkat" VARCHAR(10) NOT NULL,
    "jenis" VARCHAR(15) NOT NULL,
    "urutan_sumatif" SMALLINT NOT NULL,
    "nama" VARCHAR(200) NOT NULL,
    "deskripsi" TEXT,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "kegiatan_kokurikuler_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "kegiatan_kokurikuler_subdimensi" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "id_kegiatan" UUID NOT NULL,
    "id_subdimensi" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "kegiatan_kokurikuler_subdimensi_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "penilaian_kokurikuler" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "id_kegiatan" UUID NOT NULL,
    "id_siswa" UUID NOT NULL,
    "id_subdimensi" UUID NOT NULL,
    "skor" SMALLINT NOT NULL,
    "catatan" TEXT,
    "versi" INTEGER NOT NULL DEFAULT 1,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "penilaian_kokurikuler_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "rapor_kokurikuler" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "id_siswa" UUID NOT NULL,
    "id_semester" UUID NOT NULL,
    "id_rombel" UUID NOT NULL,
    "ringkasan" JSONB NOT NULL DEFAULT '{}',
    "id_subdimensi_tertinggi" UUID,
    "id_subdimensi_terendah" UUID,
    "deskripsi_otomatis" TEXT,
    "deskripsi_custom" TEXT,
    "is_locked" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "rapor_kokurikuler_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "jenis_tagihan" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "kode" VARCHAR(30) NOT NULL,
    "nama" VARCHAR(100) NOT NULL,
    "kategori" VARCHAR(15) NOT NULL,
    "nominal_default" DECIMAL(15,2) NOT NULL DEFAULT 0,
    "is_recurring" BOOLEAN NOT NULL DEFAULT false,
    "frekuensi" VARCHAR(15),
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "jenis_tagihan_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "tagihan_spp" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "id_siswa" UUID NOT NULL,
    "id_semester" UUID NOT NULL,
    "id_jenis_tagihan" UUID NOT NULL,
    "bulan" VARCHAR(10),
    "nominal_tagihan" DECIMAL(15,2) NOT NULL,
    "nominal_diskon" DECIMAL(15,2) NOT NULL DEFAULT 0,
    "total_tagihan" DECIMAL(15,2) NOT NULL,
    "total_dibayar" DECIMAL(15,2) NOT NULL DEFAULT 0,
    "sisa_tagihan" DECIMAL(15,2) NOT NULL,
    "tgl_jatuh_tempo" DATE NOT NULL,
    "status_tagihan" VARCHAR(15) NOT NULL DEFAULT 'BELUM_BAYAR',
    "catatan" TEXT,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "tagihan_spp_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "shift_kasir" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "id_petugas" UUID NOT NULL,
    "waktu_buka" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "waktu_tutup" TIMESTAMPTZ(6),
    "saldo_awal" DECIMAL(15,2) NOT NULL DEFAULT 0,
    "saldo_akhir" DECIMAL(15,2),
    "total_penerimaan" DECIMAL(15,2) NOT NULL DEFAULT 0,
    "status_shift" VARCHAR(10) NOT NULL DEFAULT 'BUKA',
    "catatan_penutupan" TEXT,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "shift_kasir_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "pembayaran" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "id_tagihan" UUID NOT NULL,
    "id_shift_kasir" UUID NOT NULL,
    "no_kwitansi" VARCHAR(50) NOT NULL,
    "nominal_bayar" DECIMAL(15,2) NOT NULL,
    "metode_pembayaran" VARCHAR(20) NOT NULL,
    "no_referensi" VARCHAR(100),
    "catatan" TEXT,
    "id_storage_object_bukti" UUID,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "pembayaran_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "laporan_keuangan_harian" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "id_shift_kasir" UUID NOT NULL,
    "tanggal" DATE NOT NULL,
    "total_tagihan_masuk" DECIMAL(15,2) NOT NULL DEFAULT 0,
    "total_pembayaran" DECIMAL(15,2) NOT NULL DEFAULT 0,
    "jumlah_transaksi" INTEGER NOT NULL DEFAULT 0,
    "rincian_per_jenis" JSONB NOT NULL DEFAULT '{}',
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "laporan_keuangan_harian_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "periode_ujian" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "id_semester" UUID NOT NULL,
    "jenis_ujian" VARCHAR(15) NOT NULL,
    "tgl_mulai" DATE NOT NULL,
    "tgl_selesai" DATE NOT NULL,
    "is_active" BOOLEAN NOT NULL DEFAULT false,
    "status_penempatan" VARCHAR(10) NOT NULL DEFAULT 'BELUM',
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "periode_ujian_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "hak_akses_kartu_ujian" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "id_siswa" UUID NOT NULL,
    "id_periode_ujian" UUID NOT NULL,
    "status_akses" VARCHAR(20) NOT NULL DEFAULT 'BLOCKED',
    "jenis_desain_kartu" VARCHAR(20) NOT NULL DEFAULT 'NONE',
    "batas_waktu_sementara" TIMESTAMPTZ(6),
    "kali_pengajuan_override" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "hak_akses_kartu_ujian_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "riwayat_override_kasir" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "id_hak_akses" UUID NOT NULL,
    "id_shift_kasir" UUID NOT NULL,
    "id_petugas_kasir" UUID NOT NULL,
    "alasan_dispensasi" TEXT NOT NULL,
    "nominal_tunggakan_saat_itu" DECIMAL(15,2) NOT NULL,
    "berlaku_mulai" TIMESTAMPTZ(6) NOT NULL,
    "berlaku_sampai" TIMESTAMPTZ(6) NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "riwayat_override_kasir_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "absensi_harian" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "id_siswa" UUID NOT NULL,
    "id_rombel" UUID NOT NULL,
    "id_guru_pencatat" UUID,
    "tanggal" DATE NOT NULL,
    "status_kehadiran" VARCHAR(10) NOT NULL,
    "jam_masuk" VARCHAR(5),
    "jam_pulang" VARCHAR(5),
    "keterangan" TEXT,
    "id_storage_object_bukti" UUID,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "absensi_harian_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "rekap_absensi_bulanan" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "id_siswa" UUID NOT NULL,
    "id_rombel" UUID NOT NULL,
    "id_semester" UUID NOT NULL,
    "bulan" INTEGER NOT NULL,
    "tahun" INTEGER NOT NULL,
    "total_hadir" INTEGER NOT NULL DEFAULT 0,
    "total_sakit" INTEGER NOT NULL DEFAULT 0,
    "total_izin" INTEGER NOT NULL DEFAULT 0,
    "total_alpha" INTEGER NOT NULL DEFAULT 0,
    "total_hari_efektif" INTEGER NOT NULL DEFAULT 0,
    "persentase_kehadiran" DECIMAL(5,2) NOT NULL DEFAULT 0,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "rekap_absensi_bulanan_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "template_surat" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "kode_template" VARCHAR(50) NOT NULL,
    "nama_template" VARCHAR(150) NOT NULL,
    "jenis_surat" VARCHAR(30) NOT NULL,
    "template_html" TEXT NOT NULL,
    "placeholder_fields" JSONB NOT NULL DEFAULT '[]',
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "template_surat_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "surat_digital" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "id_template" UUID NOT NULL,
    "no_surat" VARCHAR(100),
    "id_siswa" UUID,
    "jenis_surat" VARCHAR(30) NOT NULL,
    "data_isian" JSONB NOT NULL DEFAULT '{}',
    "konten_final" TEXT,
    "status_surat" VARCHAR(15) NOT NULL DEFAULT 'DRAFT',
    "id_penanda_tangan" UUID,
    "barcode_ttd" VARCHAR(100),
    "sha256_hash" VARCHAR(64),
    "id_storage_object_pdf" UUID,
    "is_locked" BOOLEAN NOT NULL DEFAULT false,
    "signed_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "surat_digital_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "arsip_dokumen" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "judul" VARCHAR(255) NOT NULL,
    "kategori" VARCHAR(50) NOT NULL,
    "nomor_dokumen" VARCHAR(100),
    "deskripsi" TEXT,
    "id_storage_object" UUID NOT NULL,
    "id_uploader" UUID NOT NULL,
    "tahun" VARCHAR(4),
    "metadata_tambahan" JSONB NOT NULL DEFAULT '{}',
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "deleted_at" TIMESTAMPTZ(6),

    CONSTRAINT "arsip_dokumen_pkey" PRIMARY KEY ("id")
);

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
    "id_siswa" UUID NOT NULL,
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

-- CreateTable
CREATE TABLE "kategori_aset" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "nama_kategori" VARCHAR(100) NOT NULL,
    "kode_kategori" VARCHAR(20) NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "kategori_aset_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ruangan" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "kode_ruangan" VARCHAR(20) NOT NULL,
    "nama_ruangan" VARCHAR(100) NOT NULL,
    "jenis_ruangan" VARCHAR(30),
    "kapasitas" INTEGER,
    "lantai" VARCHAR(10),
    "kondisi" VARCHAR(15),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ruangan_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "inventaris_aset" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "id_kategori" UUID NOT NULL,
    "id_ruangan" UUID,
    "kode_aset" VARCHAR(50) NOT NULL,
    "nama_aset" VARCHAR(200) NOT NULL,
    "merk" VARCHAR(100),
    "tahun_perolehan" INTEGER,
    "harga_perolehan" DECIMAL(15,2),
    "sumber_dana" VARCHAR(50),
    "kondisi" VARCHAR(15) NOT NULL DEFAULT 'BAIK',
    "status" VARCHAR(15) NOT NULL DEFAULT 'AKTIF',
    "catatan" TEXT,
    "id_storage_object_foto" UUID,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "deleted_at" TIMESTAMPTZ(6),

    CONSTRAINT "inventaris_aset_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "pemeliharaan_aset" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "id_aset" UUID NOT NULL,
    "id_penanggung_jawab" UUID,
    "tanggal" DATE NOT NULL,
    "jenis_pemeliharaan" VARCHAR(30) NOT NULL,
    "deskripsi" TEXT,
    "biaya" DECIMAL(15,2),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "pemeliharaan_aset_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "pengaduan" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "id_pelapor" UUID NOT NULL,
    "id_penanganan" UUID,
    "jenis_pengaduan" VARCHAR(30) NOT NULL,
    "tujuan_pengaduan" VARCHAR(10) NOT NULL,
    "subjek" VARCHAR(200) NOT NULL,
    "isi_pengaduan" TEXT NOT NULL,
    "prioritas" VARCHAR(10) NOT NULL DEFAULT 'NORMAL',
    "status" VARCHAR(15) NOT NULL DEFAULT 'BARU',
    "is_anonim" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "pengaduan_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "pengaduan_respon" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "id_pengaduan" UUID NOT NULL,
    "id_responder" UUID NOT NULL,
    "isi_respon" TEXT NOT NULL,
    "tipe_respon" VARCHAR(15) NOT NULL DEFAULT 'BALASAN',
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "pengaduan_respon_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "pkl_mitra" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "nama_perusahaan" VARCHAR(200) NOT NULL,
    "alamat" VARCHAR(255),
    "bidang_usaha" VARCHAR(100),
    "contact_person" VARCHAR(150),
    "no_telepon" VARCHAR(20),
    "email" VARCHAR(255),
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "pkl_mitra_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "pkl_penempatan" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "id_siswa" UUID NOT NULL,
    "id_pkl_mitra" UUID NOT NULL,
    "id_guru_pembimbing" UUID,
    "id_semester" UUID NOT NULL,
    "program_keahlian" VARCHAR(50),
    "tgl_mulai" DATE NOT NULL,
    "tgl_selesai" DATE,
    "nilai_pkl" DECIMAL(5,2),
    "predikat" VARCHAR(2),
    "catatan_mitra" TEXT,
    "catatan_pembimbing" TEXT,
    "status" VARCHAR(15) NOT NULL DEFAULT 'BERJALAN',
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "pkl_penempatan_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ukk_skema" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "kode_skema" VARCHAR(30) NOT NULL,
    "nama_skema" VARCHAR(200) NOT NULL,
    "program_keahlian" VARCHAR(50) NOT NULL,
    "tingkat" VARCHAR(10),
    "tahun" INTEGER,
    "deskripsi" TEXT,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ukk_skema_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ukk_peserta" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "id_siswa" UUID NOT NULL,
    "id_ukk_skema" UUID NOT NULL,
    "id_semester" UUID NOT NULL,
    "id_penguji_internal" UUID,
    "id_penguji_eksternal" UUID,
    "nilai_praktik" DECIMAL(5,2),
    "nilai_teori" DECIMAL(5,2),
    "nilai_akhir" DECIMAL(5,2),
    "predikat" VARCHAR(2),
    "status" VARCHAR(15) NOT NULL DEFAULT 'TERDAFTAR',
    "catatan" TEXT,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ukk_peserta_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "slot_jam" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "hari" SMALLINT NOT NULL,
    "jam_ke" SMALLINT NOT NULL,
    "jam_mulai" TIME(6) NOT NULL,
    "jam_selesai" TIME(6) NOT NULL,
    "jenis" VARCHAR(10) NOT NULL DEFAULT 'PELAJARAN',
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "slot_jam_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "jadwal_pelajaran" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "id_semester" UUID NOT NULL,
    "id_pengampu" UUID NOT NULL,
    "id_guru" UUID NOT NULL,
    "id_rombel" UUID NOT NULL,
    "id_slot_jam" UUID NOT NULL,
    "id_ruangan" UUID,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "jadwal_pelajaran_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "sesi_ujian" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "id_periode_ujian" UUID NOT NULL,
    "no_sesi" SMALLINT NOT NULL,
    "jam_mulai" TIME(6) NOT NULL,
    "jam_selesai" TIME(6) NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "sesi_ujian_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "jadwal_ujian" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "id_periode_ujian" UUID NOT NULL,
    "id_sesi_ujian" UUID NOT NULL,
    "tanggal" DATE NOT NULL,
    "id_mata_pelajaran" UUID NOT NULL,
    "tingkat" VARCHAR(10) NOT NULL,
    "program_keahlian" VARCHAR(50),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "jadwal_ujian_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ruang_ujian" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "id_periode_ujian" UUID NOT NULL,
    "id_ruangan" UUID NOT NULL,
    "kapasitas_ujian" INTEGER NOT NULL,
    "urutan" SMALLINT NOT NULL DEFAULT 0,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ruang_ujian_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "peserta_ujian" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "id_periode_ujian" UUID NOT NULL,
    "id_siswa" UUID NOT NULL,
    "no_peserta" VARCHAR(30) NOT NULL,
    "id_ruang_ujian" UUID NOT NULL,
    "no_kursi" SMALLINT NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "peserta_ujian_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "pengawas_ujian" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "id_periode_ujian" UUID NOT NULL,
    "id_ruang_ujian" UUID NOT NULL,
    "id_sesi_ujian" UUID NOT NULL,
    "tanggal" DATE NOT NULL,
    "id_guru" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "pengawas_ujian_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "import_batch" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "jenis" VARCHAR(30) NOT NULL,
    "nama_berkas" VARCHAR(255) NOT NULL,
    "status" VARCHAR(12) NOT NULL DEFAULT 'DIUNGGAH',
    "total_baris" INTEGER NOT NULL DEFAULT 0,
    "baris_gagal" INTEGER NOT NULL DEFAULT 0,
    "id_pengunggah" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "import_batch_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "import_baris" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "id_batch" UUID NOT NULL,
    "no_baris" INTEGER NOT NULL,
    "data" JSONB NOT NULL,
    "galat" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "import_baris_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "outbox_event" (
    "id" BIGSERIAL NOT NULL,
    "jenis" VARCHAR(30) NOT NULL,
    "payload" JSONB NOT NULL,
    "dibuat_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "diklaim_sampai" TIMESTAMPTZ(6),
    "dikirim_at" TIMESTAMPTZ(6),
    "percobaan" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "outbox_event_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "siswa_id_user_idx" ON "siswa"("id_user");

-- CreateIndex
CREATE INDEX "siswa_nama_lengkap_idx" ON "siswa"("nama_lengkap");

-- CreateIndex
CREATE INDEX "siswa_status_siswa_idx" ON "siswa"("status_siswa");

-- CreateIndex
CREATE INDEX "guru_id_user_idx" ON "guru"("id_user");

-- CreateIndex
CREATE INDEX "guru_nama_lengkap_idx" ON "guru"("nama_lengkap");

-- CreateIndex
CREATE INDEX "staf_id_user_idx" ON "staf"("id_user");

-- CreateIndex
CREATE INDEX "orang_tua_id_user_idx" ON "orang_tua"("id_user");

-- CreateIndex
CREATE INDEX "orang_tua_nik_hash_idx" ON "orang_tua"("nik_hash");

-- CreateIndex
CREATE INDEX "siswa_ortu_id_orang_tua_idx" ON "siswa_ortu"("id_orang_tua");

-- CreateIndex
CREATE UNIQUE INDEX "siswa_ortu_id_siswa_id_orang_tua_key" ON "siswa_ortu"("id_siswa", "id_orang_tua");

-- CreateIndex
CREATE INDEX "mutasi_siswa_id_siswa_idx" ON "mutasi_siswa"("id_siswa");

-- CreateIndex
CREATE INDEX "mutasi_siswa_id_semester_idx" ON "mutasi_siswa"("id_semester");

-- CreateIndex
CREATE INDEX "prestasi_siswa_id_siswa_idx" ON "prestasi_siswa"("id_siswa");

-- CreateIndex
CREATE INDEX "prestasi_siswa_id_semester_idx" ON "prestasi_siswa"("id_semester");

-- CreateIndex
CREATE UNIQUE INDEX "tahun_ajaran_kode_key" ON "tahun_ajaran"("kode");

-- CreateIndex
CREATE UNIQUE INDEX "semester_id_tahun_ajaran_semester_ke_key" ON "semester"("id_tahun_ajaran", "semester_ke");

-- CreateIndex
CREATE INDEX "kelas_id_ruangan_idx" ON "kelas"("id_ruangan");

-- CreateIndex
CREATE INDEX "kelas_tingkat_idx" ON "kelas"("tingkat");

-- CreateIndex
CREATE INDEX "rombel_id_kelas_idx" ON "rombel"("id_kelas");

-- CreateIndex
CREATE INDEX "rombel_id_semester_idx" ON "rombel"("id_semester");

-- CreateIndex
CREATE INDEX "ix_rombel_wali" ON "rombel"("id_wali_kelas");

-- CreateIndex
CREATE INDEX "rombel_id_ruangan_idx" ON "rombel"("id_ruangan");

-- CreateIndex
CREATE INDEX "rombel_id_kurikulum_idx" ON "rombel"("id_kurikulum");

-- CreateIndex
CREATE INDEX "penempatan_siswa_id_rombel_idx" ON "penempatan_siswa"("id_rombel");

-- CreateIndex
CREATE UNIQUE INDEX "penempatan_siswa_id_siswa_id_rombel_key" ON "penempatan_siswa"("id_siswa", "id_rombel");

-- CreateIndex
CREATE UNIQUE INDEX "mata_pelajaran_kode_mapel_key" ON "mata_pelajaran"("kode_mapel");

-- CreateIndex
CREATE INDEX "mata_pelajaran_id_induk_idx" ON "mata_pelajaran"("id_induk");

-- CreateIndex
CREATE INDEX "ix_pengampu_guru" ON "pengampu_mapel"("id_guru");

-- CreateIndex
CREATE INDEX "pengampu_mapel_id_mata_pelajaran_idx" ON "pengampu_mapel"("id_mata_pelajaran");

-- CreateIndex
CREATE INDEX "pengampu_mapel_id_rombel_id_semester_idx" ON "pengampu_mapel"("id_rombel", "id_semester");

-- CreateIndex
CREATE UNIQUE INDEX "pengampu_mapel_id_guru_id_mata_pelajaran_id_rombel_id_semes_key" ON "pengampu_mapel"("id_guru", "id_mata_pelajaran", "id_rombel", "id_semester");

-- CreateIndex
CREATE INDEX "lingkup_materi_id_mata_pelajaran_idx" ON "lingkup_materi"("id_mata_pelajaran");

-- CreateIndex
CREATE INDEX "tujuan_pembelajaran_id_mata_pelajaran_idx" ON "tujuan_pembelajaran"("id_mata_pelajaran");

-- CreateIndex
CREATE INDEX "tujuan_pembelajaran_id_lingkup_materi_idx" ON "tujuan_pembelajaran"("id_lingkup_materi");

-- CreateIndex
CREATE INDEX "tujuan_pembelajaran_id_rombel_idx" ON "tujuan_pembelajaran"("id_rombel");

-- CreateIndex
CREATE INDEX "konfigurasi_bobot_nilai_id_mata_pelajaran_idx" ON "konfigurasi_bobot_nilai"("id_mata_pelajaran");

-- CreateIndex
CREATE INDEX "konfigurasi_bobot_nilai_id_semester_idx" ON "konfigurasi_bobot_nilai"("id_semester");

-- CreateIndex
CREATE INDEX "kurikulum_berlaku_id_tahun_ajaran_idx" ON "kurikulum_berlaku"("id_tahun_ajaran");

-- CreateIndex
CREATE INDEX "kurikulum_berlaku_id_kurikulum_idx" ON "kurikulum_berlaku"("id_kurikulum");

-- CreateIndex
CREATE INDEX "interval_predikat_id_semester_idx" ON "interval_predikat"("id_semester");

-- CreateIndex
CREATE INDEX "interval_predikat_id_mata_pelajaran_idx" ON "interval_predikat"("id_mata_pelajaran");

-- CreateIndex
CREATE INDEX "template_deskripsi_id_mata_pelajaran_idx" ON "template_deskripsi"("id_mata_pelajaran");

-- CreateIndex
CREATE INDEX "siswa_mapel_pilihan_id_mata_pelajaran_idx" ON "siswa_mapel_pilihan"("id_mata_pelajaran");

-- CreateIndex
CREATE INDEX "siswa_mapel_pilihan_id_semester_idx" ON "siswa_mapel_pilihan"("id_semester");

-- CreateIndex
CREATE UNIQUE INDEX "siswa_mapel_pilihan_id_siswa_id_mata_pelajaran_id_semester_key" ON "siswa_mapel_pilihan"("id_siswa", "id_mata_pelajaran", "id_semester");

-- CreateIndex
CREATE INDEX "penilaian_formatif_id_siswa_id_tujuan_pembelajaran_id_semes_idx" ON "penilaian_formatif"("id_siswa", "id_tujuan_pembelajaran", "id_semester");

-- CreateIndex
CREATE INDEX "penilaian_formatif_id_pengampu_idx" ON "penilaian_formatif"("id_pengampu");

-- CreateIndex
CREATE INDEX "penilaian_formatif_id_semester_idx" ON "penilaian_formatif"("id_semester");

-- CreateIndex
CREATE INDEX "ix_sumatif_semester" ON "penilaian_sumatif"("id_semester", "id_pengampu", "jenis_sumatif");

-- CreateIndex
CREATE INDEX "ix_sumatif_siswa" ON "penilaian_sumatif"("id_siswa", "id_pengampu", "id_semester");

-- CreateIndex
CREATE INDEX "penilaian_sumatif_id_lingkup_materi_idx" ON "penilaian_sumatif"("id_lingkup_materi");

-- CreateIndex
CREATE INDEX "penilaian_sumatif_id_tujuan_pembelajaran_idx" ON "penilaian_sumatif"("id_tujuan_pembelajaran");

-- CreateIndex
CREATE INDEX "penilaian_k13_id_pengampu_idx" ON "penilaian_k13"("id_pengampu");

-- CreateIndex
CREATE INDEX "penilaian_k13_id_semester_idx" ON "penilaian_k13"("id_semester");

-- CreateIndex
CREATE UNIQUE INDEX "uq_penilaian_k13" ON "penilaian_k13"("id_siswa", "id_pengampu", "id_semester", "aspek", "jenis", "urutan");

-- CreateIndex
CREATE INDEX "periode_input_nilai_id_semester_idx" ON "periode_input_nilai"("id_semester");

-- CreateIndex
CREATE INDEX "periode_input_nilai_id_rombel_idx" ON "periode_input_nilai"("id_rombel");

-- CreateIndex
CREATE INDEX "ix_rapor_leger" ON "rapor_intrakurikuler"("id_semester", "jenis_rapor", "id_siswa");

-- CreateIndex
CREATE INDEX "rapor_intrakurikuler_id_rombel_idx" ON "rapor_intrakurikuler"("id_rombel");

-- CreateIndex
CREATE INDEX "rapor_intrakurikuler_id_mata_pelajaran_idx" ON "rapor_intrakurikuler"("id_mata_pelajaran");

-- CreateIndex
CREATE INDEX "rapor_intrakurikuler_id_pengampu_idx" ON "rapor_intrakurikuler"("id_pengampu");

-- CreateIndex
CREATE UNIQUE INDEX "rapor_intrakurikuler_id_jenis_kurikulum_key" ON "rapor_intrakurikuler"("id", "jenis_kurikulum");

-- CreateIndex
CREATE UNIQUE INDEX "rapor_intrakurikuler_id_siswa_id_mata_pelajaran_id_semester_key" ON "rapor_intrakurikuler"("id_siswa", "id_mata_pelajaran", "id_semester", "jenis_rapor");

-- CreateIndex
CREATE UNIQUE INDEX "rapor_detail_k13_id_rapor_jenis_kurikulum_key" ON "rapor_detail_k13"("id_rapor", "jenis_kurikulum");

-- CreateIndex
CREATE INDEX "rapor_detail_merdeka_id_tp_tertinggi_idx" ON "rapor_detail_merdeka"("id_tp_tertinggi");

-- CreateIndex
CREATE INDEX "rapor_detail_merdeka_id_tp_terendah_idx" ON "rapor_detail_merdeka"("id_tp_terendah");

-- CreateIndex
CREATE UNIQUE INDEX "rapor_detail_merdeka_id_rapor_jenis_kurikulum_key" ON "rapor_detail_merdeka"("id_rapor", "jenis_kurikulum");

-- CreateIndex
CREATE INDEX "rapor_p5_id_siswa_id_semester_idx" ON "rapor_p5"("id_siswa", "id_semester");

-- CreateIndex
CREATE INDEX "rapor_p5_id_rombel_idx" ON "rapor_p5"("id_rombel");

-- CreateIndex
CREATE INDEX "rapor_ekstra_id_siswa_id_semester_idx" ON "rapor_ekstra"("id_siswa", "id_semester");

-- CreateIndex
CREATE INDEX "rapor_ekstra_id_ekstrakurikuler_idx" ON "rapor_ekstra"("id_ekstrakurikuler");

-- CreateIndex
CREATE INDEX "rapor_catatan_id_rombel_idx" ON "rapor_catatan"("id_rombel");

-- CreateIndex
CREATE INDEX "rapor_catatan_id_wali_kelas_idx" ON "rapor_catatan"("id_wali_kelas");

-- CreateIndex
CREATE UNIQUE INDEX "rapor_catatan_id_siswa_id_semester_key" ON "rapor_catatan"("id_siswa", "id_semester");

-- CreateIndex
CREATE INDEX "rapor_sikap_k13_id_semester_idx" ON "rapor_sikap_k13"("id_semester");

-- CreateIndex
CREATE UNIQUE INDEX "rapor_sikap_k13_id_siswa_id_semester_key" ON "rapor_sikap_k13"("id_siswa", "id_semester");

-- CreateIndex
CREATE UNIQUE INDEX "ekstrakurikuler_nama_key" ON "ekstrakurikuler"("nama");

-- CreateIndex
CREATE INDEX "ekstrakurikuler_id_pembina_idx" ON "ekstrakurikuler"("id_pembina");

-- CreateIndex
CREATE INDEX "kegiatan_kokurikuler_id_semester_idx" ON "kegiatan_kokurikuler"("id_semester");

-- CreateIndex
CREATE INDEX "kegiatan_kokurikuler_id_rombel_idx" ON "kegiatan_kokurikuler"("id_rombel");

-- CreateIndex
CREATE INDEX "kegiatan_kokurikuler_subdimensi_id_subdimensi_idx" ON "kegiatan_kokurikuler_subdimensi"("id_subdimensi");

-- CreateIndex
CREATE UNIQUE INDEX "kegiatan_kokurikuler_subdimensi_id_kegiatan_id_subdimensi_key" ON "kegiatan_kokurikuler_subdimensi"("id_kegiatan", "id_subdimensi");

-- CreateIndex
CREATE INDEX "penilaian_kokurikuler_id_siswa_idx" ON "penilaian_kokurikuler"("id_siswa");

-- CreateIndex
CREATE INDEX "penilaian_kokurikuler_id_subdimensi_idx" ON "penilaian_kokurikuler"("id_subdimensi");

-- CreateIndex
CREATE UNIQUE INDEX "uq_penilaian_kokurikuler" ON "penilaian_kokurikuler"("id_kegiatan", "id_siswa", "id_subdimensi");

-- CreateIndex
CREATE INDEX "rapor_kokurikuler_id_semester_idx" ON "rapor_kokurikuler"("id_semester");

-- CreateIndex
CREATE INDEX "rapor_kokurikuler_id_rombel_idx" ON "rapor_kokurikuler"("id_rombel");

-- CreateIndex
CREATE UNIQUE INDEX "rapor_kokurikuler_id_siswa_id_semester_key" ON "rapor_kokurikuler"("id_siswa", "id_semester");

-- CreateIndex
CREATE UNIQUE INDEX "jenis_tagihan_kode_key" ON "jenis_tagihan"("kode");

-- CreateIndex
CREATE INDEX "tagihan_spp_id_siswa_id_semester_status_tagihan_idx" ON "tagihan_spp"("id_siswa", "id_semester", "status_tagihan");

-- CreateIndex
CREATE INDEX "tagihan_spp_id_semester_idx" ON "tagihan_spp"("id_semester");

-- CreateIndex
CREATE INDEX "tagihan_spp_id_jenis_tagihan_idx" ON "tagihan_spp"("id_jenis_tagihan");

-- CreateIndex
CREATE INDEX "shift_kasir_id_petugas_status_shift_idx" ON "shift_kasir"("id_petugas", "status_shift");

-- CreateIndex
CREATE UNIQUE INDEX "pembayaran_no_kwitansi_key" ON "pembayaran"("no_kwitansi");

-- CreateIndex
CREATE INDEX "pembayaran_id_tagihan_idx" ON "pembayaran"("id_tagihan");

-- CreateIndex
CREATE INDEX "pembayaran_id_shift_kasir_idx" ON "pembayaran"("id_shift_kasir");

-- CreateIndex
CREATE INDEX "laporan_keuangan_harian_id_shift_kasir_idx" ON "laporan_keuangan_harian"("id_shift_kasir");

-- CreateIndex
CREATE INDEX "laporan_keuangan_harian_tanggal_idx" ON "laporan_keuangan_harian"("tanggal");

-- CreateIndex
CREATE INDEX "periode_ujian_id_semester_idx" ON "periode_ujian"("id_semester");

-- CreateIndex
CREATE INDEX "hak_akses_kartu_ujian_id_periode_ujian_idx" ON "hak_akses_kartu_ujian"("id_periode_ujian");

-- CreateIndex
CREATE UNIQUE INDEX "hak_akses_kartu_ujian_id_siswa_id_periode_ujian_key" ON "hak_akses_kartu_ujian"("id_siswa", "id_periode_ujian");

-- CreateIndex
CREATE INDEX "riwayat_override_kasir_id_hak_akses_idx" ON "riwayat_override_kasir"("id_hak_akses");

-- CreateIndex
CREATE INDEX "riwayat_override_kasir_id_shift_kasir_idx" ON "riwayat_override_kasir"("id_shift_kasir");

-- CreateIndex
CREATE INDEX "riwayat_override_kasir_id_petugas_kasir_idx" ON "riwayat_override_kasir"("id_petugas_kasir");

-- CreateIndex
CREATE INDEX "absensi_harian_id_rombel_tanggal_idx" ON "absensi_harian"("id_rombel", "tanggal");

-- CreateIndex
CREATE INDEX "ix_absensi_tanggal" ON "absensi_harian"("tanggal", "status_kehadiran");

-- CreateIndex
CREATE INDEX "absensi_harian_id_guru_pencatat_idx" ON "absensi_harian"("id_guru_pencatat");

-- CreateIndex
CREATE UNIQUE INDEX "absensi_harian_id_siswa_tanggal_key" ON "absensi_harian"("id_siswa", "tanggal");

-- CreateIndex
CREATE INDEX "rekap_absensi_bulanan_id_rombel_idx" ON "rekap_absensi_bulanan"("id_rombel");

-- CreateIndex
CREATE INDEX "rekap_absensi_bulanan_id_semester_idx" ON "rekap_absensi_bulanan"("id_semester");

-- CreateIndex
CREATE UNIQUE INDEX "rekap_absensi_bulanan_id_siswa_id_semester_bulan_tahun_key" ON "rekap_absensi_bulanan"("id_siswa", "id_semester", "bulan", "tahun");

-- CreateIndex
CREATE UNIQUE INDEX "template_surat_kode_template_key" ON "template_surat"("kode_template");

-- CreateIndex
CREATE UNIQUE INDEX "surat_digital_no_surat_key" ON "surat_digital"("no_surat");

-- CreateIndex
CREATE INDEX "surat_digital_id_template_idx" ON "surat_digital"("id_template");

-- CreateIndex
CREATE INDEX "surat_digital_id_siswa_idx" ON "surat_digital"("id_siswa");

-- CreateIndex
CREATE INDEX "surat_digital_id_penanda_tangan_idx" ON "surat_digital"("id_penanda_tangan");

-- CreateIndex
CREATE INDEX "arsip_dokumen_kategori_tahun_idx" ON "arsip_dokumen"("kategori", "tahun");

-- CreateIndex
CREATE INDEX "arsip_dokumen_id_uploader_idx" ON "arsip_dokumen"("id_uploader");

-- CreateIndex
CREATE UNIQUE INDEX "kategori_buku_kode_kategori_key" ON "kategori_buku"("kode_kategori");

-- CreateIndex
CREATE INDEX "buku_id_kategori_idx" ON "buku"("id_kategori");

-- CreateIndex
CREATE INDEX "buku_judul_idx" ON "buku"("judul");

-- CreateIndex
CREATE UNIQUE INDEX "eksemplar_buku_kode_eksemplar_key" ON "eksemplar_buku"("kode_eksemplar");

-- CreateIndex
CREATE INDEX "eksemplar_buku_id_buku_idx" ON "eksemplar_buku"("id_buku");

-- CreateIndex
CREATE INDEX "peminjaman_id_siswa_status_peminjaman_idx" ON "peminjaman"("id_siswa", "status_peminjaman");

-- CreateIndex
CREATE INDEX "peminjaman_id_eksemplar_idx" ON "peminjaman"("id_eksemplar");

-- CreateIndex
CREATE INDEX "peminjaman_id_petugas_pinjam_idx" ON "peminjaman"("id_petugas_pinjam");

-- CreateIndex
CREATE INDEX "peminjaman_id_petugas_kembali_idx" ON "peminjaman"("id_petugas_kembali");

-- CreateIndex
CREATE UNIQUE INDEX "kategori_aset_kode_kategori_key" ON "kategori_aset"("kode_kategori");

-- CreateIndex
CREATE UNIQUE INDEX "ruangan_kode_ruangan_key" ON "ruangan"("kode_ruangan");

-- CreateIndex
CREATE INDEX "inventaris_aset_id_kategori_idx" ON "inventaris_aset"("id_kategori");

-- CreateIndex
CREATE INDEX "inventaris_aset_id_ruangan_idx" ON "inventaris_aset"("id_ruangan");

-- CreateIndex
CREATE INDEX "pemeliharaan_aset_id_aset_idx" ON "pemeliharaan_aset"("id_aset");

-- CreateIndex
CREATE INDEX "pemeliharaan_aset_id_penanggung_jawab_idx" ON "pemeliharaan_aset"("id_penanggung_jawab");

-- CreateIndex
CREATE INDEX "pengaduan_id_pelapor_idx" ON "pengaduan"("id_pelapor");

-- CreateIndex
CREATE INDEX "pengaduan_id_penanganan_idx" ON "pengaduan"("id_penanganan");

-- CreateIndex
CREATE INDEX "pengaduan_tujuan_pengaduan_status_idx" ON "pengaduan"("tujuan_pengaduan", "status");

-- CreateIndex
CREATE INDEX "pengaduan_respon_id_pengaduan_idx" ON "pengaduan_respon"("id_pengaduan");

-- CreateIndex
CREATE INDEX "pkl_penempatan_id_siswa_idx" ON "pkl_penempatan"("id_siswa");

-- CreateIndex
CREATE INDEX "pkl_penempatan_id_pkl_mitra_idx" ON "pkl_penempatan"("id_pkl_mitra");

-- CreateIndex
CREATE INDEX "pkl_penempatan_id_guru_pembimbing_idx" ON "pkl_penempatan"("id_guru_pembimbing");

-- CreateIndex
CREATE INDEX "pkl_penempatan_id_semester_idx" ON "pkl_penempatan"("id_semester");

-- CreateIndex
CREATE UNIQUE INDEX "ukk_skema_kode_skema_key" ON "ukk_skema"("kode_skema");

-- CreateIndex
CREATE INDEX "ukk_peserta_id_ukk_skema_idx" ON "ukk_peserta"("id_ukk_skema");

-- CreateIndex
CREATE INDEX "ukk_peserta_id_semester_idx" ON "ukk_peserta"("id_semester");

-- CreateIndex
CREATE INDEX "ukk_peserta_id_penguji_internal_idx" ON "ukk_peserta"("id_penguji_internal");

-- CreateIndex
CREATE UNIQUE INDEX "ukk_peserta_id_siswa_id_ukk_skema_id_semester_key" ON "ukk_peserta"("id_siswa", "id_ukk_skema", "id_semester");

-- CreateIndex
CREATE UNIQUE INDEX "slot_jam_hari_jam_ke_key" ON "slot_jam"("hari", "jam_ke");

-- CreateIndex
CREATE INDEX "jadwal_pelajaran_id_rombel_id_semester_idx" ON "jadwal_pelajaran"("id_rombel", "id_semester");

-- CreateIndex
CREATE INDEX "jadwal_pelajaran_id_guru_id_semester_idx" ON "jadwal_pelajaran"("id_guru", "id_semester");

-- CreateIndex
CREATE INDEX "jadwal_pelajaran_id_pengampu_idx" ON "jadwal_pelajaran"("id_pengampu");

-- CreateIndex
CREATE INDEX "jadwal_pelajaran_id_slot_jam_idx" ON "jadwal_pelajaran"("id_slot_jam");

-- CreateIndex
CREATE INDEX "jadwal_pelajaran_id_ruangan_idx" ON "jadwal_pelajaran"("id_ruangan");

-- CreateIndex
CREATE UNIQUE INDEX "sesi_ujian_id_periode_ujian_no_sesi_key" ON "sesi_ujian"("id_periode_ujian", "no_sesi");

-- CreateIndex
CREATE INDEX "jadwal_ujian_id_periode_ujian_idx" ON "jadwal_ujian"("id_periode_ujian");

-- CreateIndex
CREATE INDEX "jadwal_ujian_id_sesi_ujian_idx" ON "jadwal_ujian"("id_sesi_ujian");

-- CreateIndex
CREATE INDEX "jadwal_ujian_id_mata_pelajaran_idx" ON "jadwal_ujian"("id_mata_pelajaran");

-- CreateIndex
CREATE INDEX "ruang_ujian_id_ruangan_idx" ON "ruang_ujian"("id_ruangan");

-- CreateIndex
CREATE UNIQUE INDEX "ruang_ujian_id_periode_ujian_id_ruangan_key" ON "ruang_ujian"("id_periode_ujian", "id_ruangan");

-- CreateIndex
CREATE INDEX "peserta_ujian_id_siswa_idx" ON "peserta_ujian"("id_siswa");

-- CreateIndex
CREATE UNIQUE INDEX "peserta_ujian_id_periode_ujian_id_siswa_key" ON "peserta_ujian"("id_periode_ujian", "id_siswa");

-- CreateIndex
CREATE UNIQUE INDEX "peserta_ujian_id_periode_ujian_no_peserta_key" ON "peserta_ujian"("id_periode_ujian", "no_peserta");

-- CreateIndex
CREATE UNIQUE INDEX "peserta_ujian_id_ruang_ujian_no_kursi_key" ON "peserta_ujian"("id_ruang_ujian", "no_kursi");

-- CreateIndex
CREATE INDEX "pengawas_ujian_id_ruang_ujian_idx" ON "pengawas_ujian"("id_ruang_ujian");

-- CreateIndex
CREATE INDEX "pengawas_ujian_id_sesi_ujian_idx" ON "pengawas_ujian"("id_sesi_ujian");

-- CreateIndex
CREATE INDEX "pengawas_ujian_id_guru_idx" ON "pengawas_ujian"("id_guru");

-- CreateIndex
CREATE UNIQUE INDEX "pengawas_ujian_id_periode_ujian_tanggal_id_sesi_ujian_id_gu_key" ON "pengawas_ujian"("id_periode_ujian", "tanggal", "id_sesi_ujian", "id_guru");

-- CreateIndex
CREATE INDEX "import_batch_status_idx" ON "import_batch"("status");

-- CreateIndex
CREATE UNIQUE INDEX "import_baris_id_batch_no_baris_key" ON "import_baris"("id_batch", "no_baris");

-- AddForeignKey
ALTER TABLE "siswa_ortu" ADD CONSTRAINT "siswa_ortu_id_siswa_fkey" FOREIGN KEY ("id_siswa") REFERENCES "siswa"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "siswa_ortu" ADD CONSTRAINT "siswa_ortu_id_orang_tua_fkey" FOREIGN KEY ("id_orang_tua") REFERENCES "orang_tua"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "mutasi_siswa" ADD CONSTRAINT "mutasi_siswa_id_siswa_fkey" FOREIGN KEY ("id_siswa") REFERENCES "siswa"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "mutasi_siswa" ADD CONSTRAINT "mutasi_siswa_id_semester_fkey" FOREIGN KEY ("id_semester") REFERENCES "semester"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "prestasi_siswa" ADD CONSTRAINT "prestasi_siswa_id_siswa_fkey" FOREIGN KEY ("id_siswa") REFERENCES "siswa"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "prestasi_siswa" ADD CONSTRAINT "prestasi_siswa_id_semester_fkey" FOREIGN KEY ("id_semester") REFERENCES "semester"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "semester" ADD CONSTRAINT "semester_id_tahun_ajaran_fkey" FOREIGN KEY ("id_tahun_ajaran") REFERENCES "tahun_ajaran"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "kelas" ADD CONSTRAINT "kelas_id_ruangan_fkey" FOREIGN KEY ("id_ruangan") REFERENCES "ruangan"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "rombel" ADD CONSTRAINT "rombel_id_kelas_fkey" FOREIGN KEY ("id_kelas") REFERENCES "kelas"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "rombel" ADD CONSTRAINT "rombel_id_semester_fkey" FOREIGN KEY ("id_semester") REFERENCES "semester"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "rombel" ADD CONSTRAINT "rombel_id_wali_kelas_fkey" FOREIGN KEY ("id_wali_kelas") REFERENCES "guru"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "rombel" ADD CONSTRAINT "rombel_id_ruangan_fkey" FOREIGN KEY ("id_ruangan") REFERENCES "ruangan"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "penempatan_siswa" ADD CONSTRAINT "penempatan_siswa_id_siswa_fkey" FOREIGN KEY ("id_siswa") REFERENCES "siswa"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "penempatan_siswa" ADD CONSTRAINT "penempatan_siswa_id_rombel_fkey" FOREIGN KEY ("id_rombel") REFERENCES "rombel"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "mata_pelajaran" ADD CONSTRAINT "mata_pelajaran_id_induk_fkey" FOREIGN KEY ("id_induk") REFERENCES "mata_pelajaran"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pengampu_mapel" ADD CONSTRAINT "pengampu_mapel_id_guru_fkey" FOREIGN KEY ("id_guru") REFERENCES "guru"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pengampu_mapel" ADD CONSTRAINT "pengampu_mapel_id_mata_pelajaran_fkey" FOREIGN KEY ("id_mata_pelajaran") REFERENCES "mata_pelajaran"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pengampu_mapel" ADD CONSTRAINT "pengampu_mapel_id_rombel_fkey" FOREIGN KEY ("id_rombel") REFERENCES "rombel"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pengampu_mapel" ADD CONSTRAINT "pengampu_mapel_id_semester_fkey" FOREIGN KEY ("id_semester") REFERENCES "semester"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "lingkup_materi" ADD CONSTRAINT "lingkup_materi_id_mata_pelajaran_fkey" FOREIGN KEY ("id_mata_pelajaran") REFERENCES "mata_pelajaran"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tujuan_pembelajaran" ADD CONSTRAINT "tujuan_pembelajaran_id_mata_pelajaran_fkey" FOREIGN KEY ("id_mata_pelajaran") REFERENCES "mata_pelajaran"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tujuan_pembelajaran" ADD CONSTRAINT "tujuan_pembelajaran_id_lingkup_materi_fkey" FOREIGN KEY ("id_lingkup_materi") REFERENCES "lingkup_materi"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tujuan_pembelajaran" ADD CONSTRAINT "tujuan_pembelajaran_id_guru_pembuat_fkey" FOREIGN KEY ("id_guru_pembuat") REFERENCES "guru"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tujuan_pembelajaran" ADD CONSTRAINT "tujuan_pembelajaran_id_rombel_fkey" FOREIGN KEY ("id_rombel") REFERENCES "rombel"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "konfigurasi_bobot_nilai" ADD CONSTRAINT "konfigurasi_bobot_nilai_id_mata_pelajaran_fkey" FOREIGN KEY ("id_mata_pelajaran") REFERENCES "mata_pelajaran"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "konfigurasi_bobot_nilai" ADD CONSTRAINT "konfigurasi_bobot_nilai_id_semester_fkey" FOREIGN KEY ("id_semester") REFERENCES "semester"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "kurikulum_berlaku" ADD CONSTRAINT "kurikulum_berlaku_id_tahun_ajaran_fkey" FOREIGN KEY ("id_tahun_ajaran") REFERENCES "tahun_ajaran"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "interval_predikat" ADD CONSTRAINT "interval_predikat_id_semester_fkey" FOREIGN KEY ("id_semester") REFERENCES "semester"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "interval_predikat" ADD CONSTRAINT "interval_predikat_id_mata_pelajaran_fkey" FOREIGN KEY ("id_mata_pelajaran") REFERENCES "mata_pelajaran"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "template_deskripsi" ADD CONSTRAINT "template_deskripsi_id_mata_pelajaran_fkey" FOREIGN KEY ("id_mata_pelajaran") REFERENCES "mata_pelajaran"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "siswa_mapel_pilihan" ADD CONSTRAINT "siswa_mapel_pilihan_id_siswa_fkey" FOREIGN KEY ("id_siswa") REFERENCES "siswa"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "siswa_mapel_pilihan" ADD CONSTRAINT "siswa_mapel_pilihan_id_mata_pelajaran_fkey" FOREIGN KEY ("id_mata_pelajaran") REFERENCES "mata_pelajaran"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "siswa_mapel_pilihan" ADD CONSTRAINT "siswa_mapel_pilihan_id_semester_fkey" FOREIGN KEY ("id_semester") REFERENCES "semester"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "penilaian_formatif" ADD CONSTRAINT "penilaian_formatif_id_siswa_fkey" FOREIGN KEY ("id_siswa") REFERENCES "siswa"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "penilaian_formatif" ADD CONSTRAINT "penilaian_formatif_id_pengampu_fkey" FOREIGN KEY ("id_pengampu") REFERENCES "pengampu_mapel"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "penilaian_formatif" ADD CONSTRAINT "penilaian_formatif_id_tujuan_pembelajaran_fkey" FOREIGN KEY ("id_tujuan_pembelajaran") REFERENCES "tujuan_pembelajaran"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "penilaian_formatif" ADD CONSTRAINT "penilaian_formatif_id_semester_fkey" FOREIGN KEY ("id_semester") REFERENCES "semester"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "penilaian_sumatif" ADD CONSTRAINT "penilaian_sumatif_id_siswa_fkey" FOREIGN KEY ("id_siswa") REFERENCES "siswa"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "penilaian_sumatif" ADD CONSTRAINT "penilaian_sumatif_id_pengampu_fkey" FOREIGN KEY ("id_pengampu") REFERENCES "pengampu_mapel"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "penilaian_sumatif" ADD CONSTRAINT "penilaian_sumatif_id_lingkup_materi_fkey" FOREIGN KEY ("id_lingkup_materi") REFERENCES "lingkup_materi"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "penilaian_sumatif" ADD CONSTRAINT "penilaian_sumatif_id_tujuan_pembelajaran_fkey" FOREIGN KEY ("id_tujuan_pembelajaran") REFERENCES "tujuan_pembelajaran"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "penilaian_sumatif" ADD CONSTRAINT "penilaian_sumatif_id_semester_fkey" FOREIGN KEY ("id_semester") REFERENCES "semester"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "penilaian_k13" ADD CONSTRAINT "penilaian_k13_id_siswa_fkey" FOREIGN KEY ("id_siswa") REFERENCES "siswa"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "penilaian_k13" ADD CONSTRAINT "penilaian_k13_id_pengampu_fkey" FOREIGN KEY ("id_pengampu") REFERENCES "pengampu_mapel"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "penilaian_k13" ADD CONSTRAINT "penilaian_k13_id_semester_fkey" FOREIGN KEY ("id_semester") REFERENCES "semester"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "periode_input_nilai" ADD CONSTRAINT "periode_input_nilai_id_semester_fkey" FOREIGN KEY ("id_semester") REFERENCES "semester"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "periode_input_nilai" ADD CONSTRAINT "periode_input_nilai_id_rombel_fkey" FOREIGN KEY ("id_rombel") REFERENCES "rombel"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "rapor_intrakurikuler" ADD CONSTRAINT "rapor_intrakurikuler_id_siswa_fkey" FOREIGN KEY ("id_siswa") REFERENCES "siswa"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "rapor_intrakurikuler" ADD CONSTRAINT "rapor_intrakurikuler_id_mata_pelajaran_fkey" FOREIGN KEY ("id_mata_pelajaran") REFERENCES "mata_pelajaran"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "rapor_intrakurikuler" ADD CONSTRAINT "rapor_intrakurikuler_id_semester_fkey" FOREIGN KEY ("id_semester") REFERENCES "semester"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "rapor_intrakurikuler" ADD CONSTRAINT "rapor_intrakurikuler_id_rombel_fkey" FOREIGN KEY ("id_rombel") REFERENCES "rombel"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "rapor_intrakurikuler" ADD CONSTRAINT "rapor_intrakurikuler_id_pengampu_fkey" FOREIGN KEY ("id_pengampu") REFERENCES "pengampu_mapel"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "rapor_detail_k13" ADD CONSTRAINT "rapor_detail_k13_id_rapor_jenis_kurikulum_fkey" FOREIGN KEY ("id_rapor", "jenis_kurikulum") REFERENCES "rapor_intrakurikuler"("id", "jenis_kurikulum") ON DELETE CASCADE ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "rapor_detail_merdeka" ADD CONSTRAINT "rapor_detail_merdeka_id_rapor_jenis_kurikulum_fkey" FOREIGN KEY ("id_rapor", "jenis_kurikulum") REFERENCES "rapor_intrakurikuler"("id", "jenis_kurikulum") ON DELETE CASCADE ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "rapor_detail_merdeka" ADD CONSTRAINT "rapor_detail_merdeka_id_tp_tertinggi_fkey" FOREIGN KEY ("id_tp_tertinggi") REFERENCES "tujuan_pembelajaran"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "rapor_detail_merdeka" ADD CONSTRAINT "rapor_detail_merdeka_id_tp_terendah_fkey" FOREIGN KEY ("id_tp_terendah") REFERENCES "tujuan_pembelajaran"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "rapor_p5" ADD CONSTRAINT "rapor_p5_id_siswa_fkey" FOREIGN KEY ("id_siswa") REFERENCES "siswa"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "rapor_p5" ADD CONSTRAINT "rapor_p5_id_semester_fkey" FOREIGN KEY ("id_semester") REFERENCES "semester"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "rapor_p5" ADD CONSTRAINT "rapor_p5_id_rombel_fkey" FOREIGN KEY ("id_rombel") REFERENCES "rombel"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "rapor_ekstra" ADD CONSTRAINT "rapor_ekstra_id_siswa_fkey" FOREIGN KEY ("id_siswa") REFERENCES "siswa"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "rapor_ekstra" ADD CONSTRAINT "rapor_ekstra_id_semester_fkey" FOREIGN KEY ("id_semester") REFERENCES "semester"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "rapor_ekstra" ADD CONSTRAINT "rapor_ekstra_id_ekstrakurikuler_fkey" FOREIGN KEY ("id_ekstrakurikuler") REFERENCES "ekstrakurikuler"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "rapor_catatan" ADD CONSTRAINT "rapor_catatan_id_siswa_fkey" FOREIGN KEY ("id_siswa") REFERENCES "siswa"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "rapor_catatan" ADD CONSTRAINT "rapor_catatan_id_semester_fkey" FOREIGN KEY ("id_semester") REFERENCES "semester"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "rapor_catatan" ADD CONSTRAINT "rapor_catatan_id_rombel_fkey" FOREIGN KEY ("id_rombel") REFERENCES "rombel"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "rapor_catatan" ADD CONSTRAINT "rapor_catatan_id_wali_kelas_fkey" FOREIGN KEY ("id_wali_kelas") REFERENCES "guru"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "rapor_sikap_k13" ADD CONSTRAINT "rapor_sikap_k13_id_siswa_fkey" FOREIGN KEY ("id_siswa") REFERENCES "siswa"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "rapor_sikap_k13" ADD CONSTRAINT "rapor_sikap_k13_id_semester_fkey" FOREIGN KEY ("id_semester") REFERENCES "semester"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ekstrakurikuler" ADD CONSTRAINT "ekstrakurikuler_id_pembina_fkey" FOREIGN KEY ("id_pembina") REFERENCES "guru"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pengaturan_cetak_rapor" ADD CONSTRAINT "pengaturan_cetak_rapor_id_semester_fkey" FOREIGN KEY ("id_semester") REFERENCES "semester"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "kegiatan_kokurikuler" ADD CONSTRAINT "kegiatan_kokurikuler_id_semester_fkey" FOREIGN KEY ("id_semester") REFERENCES "semester"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "kegiatan_kokurikuler" ADD CONSTRAINT "kegiatan_kokurikuler_id_rombel_fkey" FOREIGN KEY ("id_rombel") REFERENCES "rombel"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "kegiatan_kokurikuler_subdimensi" ADD CONSTRAINT "kegiatan_kokurikuler_subdimensi_id_kegiatan_fkey" FOREIGN KEY ("id_kegiatan") REFERENCES "kegiatan_kokurikuler"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "penilaian_kokurikuler" ADD CONSTRAINT "penilaian_kokurikuler_id_kegiatan_fkey" FOREIGN KEY ("id_kegiatan") REFERENCES "kegiatan_kokurikuler"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "penilaian_kokurikuler" ADD CONSTRAINT "penilaian_kokurikuler_id_siswa_fkey" FOREIGN KEY ("id_siswa") REFERENCES "siswa"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "rapor_kokurikuler" ADD CONSTRAINT "rapor_kokurikuler_id_siswa_fkey" FOREIGN KEY ("id_siswa") REFERENCES "siswa"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "rapor_kokurikuler" ADD CONSTRAINT "rapor_kokurikuler_id_semester_fkey" FOREIGN KEY ("id_semester") REFERENCES "semester"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "rapor_kokurikuler" ADD CONSTRAINT "rapor_kokurikuler_id_rombel_fkey" FOREIGN KEY ("id_rombel") REFERENCES "rombel"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tagihan_spp" ADD CONSTRAINT "tagihan_spp_id_siswa_fkey" FOREIGN KEY ("id_siswa") REFERENCES "siswa"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tagihan_spp" ADD CONSTRAINT "tagihan_spp_id_semester_fkey" FOREIGN KEY ("id_semester") REFERENCES "semester"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tagihan_spp" ADD CONSTRAINT "tagihan_spp_id_jenis_tagihan_fkey" FOREIGN KEY ("id_jenis_tagihan") REFERENCES "jenis_tagihan"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "shift_kasir" ADD CONSTRAINT "shift_kasir_id_petugas_fkey" FOREIGN KEY ("id_petugas") REFERENCES "staf"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pembayaran" ADD CONSTRAINT "pembayaran_id_tagihan_fkey" FOREIGN KEY ("id_tagihan") REFERENCES "tagihan_spp"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pembayaran" ADD CONSTRAINT "pembayaran_id_shift_kasir_fkey" FOREIGN KEY ("id_shift_kasir") REFERENCES "shift_kasir"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "laporan_keuangan_harian" ADD CONSTRAINT "laporan_keuangan_harian_id_shift_kasir_fkey" FOREIGN KEY ("id_shift_kasir") REFERENCES "shift_kasir"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "periode_ujian" ADD CONSTRAINT "periode_ujian_id_semester_fkey" FOREIGN KEY ("id_semester") REFERENCES "semester"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "hak_akses_kartu_ujian" ADD CONSTRAINT "hak_akses_kartu_ujian_id_siswa_fkey" FOREIGN KEY ("id_siswa") REFERENCES "siswa"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "hak_akses_kartu_ujian" ADD CONSTRAINT "hak_akses_kartu_ujian_id_periode_ujian_fkey" FOREIGN KEY ("id_periode_ujian") REFERENCES "periode_ujian"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "riwayat_override_kasir" ADD CONSTRAINT "riwayat_override_kasir_id_hak_akses_fkey" FOREIGN KEY ("id_hak_akses") REFERENCES "hak_akses_kartu_ujian"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "riwayat_override_kasir" ADD CONSTRAINT "riwayat_override_kasir_id_shift_kasir_fkey" FOREIGN KEY ("id_shift_kasir") REFERENCES "shift_kasir"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "riwayat_override_kasir" ADD CONSTRAINT "riwayat_override_kasir_id_petugas_kasir_fkey" FOREIGN KEY ("id_petugas_kasir") REFERENCES "staf"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "absensi_harian" ADD CONSTRAINT "absensi_harian_id_siswa_fkey" FOREIGN KEY ("id_siswa") REFERENCES "siswa"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "absensi_harian" ADD CONSTRAINT "absensi_harian_id_rombel_fkey" FOREIGN KEY ("id_rombel") REFERENCES "rombel"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "absensi_harian" ADD CONSTRAINT "absensi_harian_id_guru_pencatat_fkey" FOREIGN KEY ("id_guru_pencatat") REFERENCES "guru"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "rekap_absensi_bulanan" ADD CONSTRAINT "rekap_absensi_bulanan_id_siswa_fkey" FOREIGN KEY ("id_siswa") REFERENCES "siswa"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "rekap_absensi_bulanan" ADD CONSTRAINT "rekap_absensi_bulanan_id_rombel_fkey" FOREIGN KEY ("id_rombel") REFERENCES "rombel"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "rekap_absensi_bulanan" ADD CONSTRAINT "rekap_absensi_bulanan_id_semester_fkey" FOREIGN KEY ("id_semester") REFERENCES "semester"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "surat_digital" ADD CONSTRAINT "surat_digital_id_template_fkey" FOREIGN KEY ("id_template") REFERENCES "template_surat"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "surat_digital" ADD CONSTRAINT "surat_digital_id_siswa_fkey" FOREIGN KEY ("id_siswa") REFERENCES "siswa"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "surat_digital" ADD CONSTRAINT "surat_digital_id_penanda_tangan_fkey" FOREIGN KEY ("id_penanda_tangan") REFERENCES "guru"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "buku" ADD CONSTRAINT "buku_id_kategori_fkey" FOREIGN KEY ("id_kategori") REFERENCES "kategori_buku"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "eksemplar_buku" ADD CONSTRAINT "eksemplar_buku_id_buku_fkey" FOREIGN KEY ("id_buku") REFERENCES "buku"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "peminjaman" ADD CONSTRAINT "peminjaman_id_siswa_fkey" FOREIGN KEY ("id_siswa") REFERENCES "siswa"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "peminjaman" ADD CONSTRAINT "peminjaman_id_eksemplar_fkey" FOREIGN KEY ("id_eksemplar") REFERENCES "eksemplar_buku"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "peminjaman" ADD CONSTRAINT "peminjaman_id_petugas_pinjam_fkey" FOREIGN KEY ("id_petugas_pinjam") REFERENCES "staf"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "peminjaman" ADD CONSTRAINT "peminjaman_id_petugas_kembali_fkey" FOREIGN KEY ("id_petugas_kembali") REFERENCES "staf"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "inventaris_aset" ADD CONSTRAINT "inventaris_aset_id_kategori_fkey" FOREIGN KEY ("id_kategori") REFERENCES "kategori_aset"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "inventaris_aset" ADD CONSTRAINT "inventaris_aset_id_ruangan_fkey" FOREIGN KEY ("id_ruangan") REFERENCES "ruangan"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pemeliharaan_aset" ADD CONSTRAINT "pemeliharaan_aset_id_aset_fkey" FOREIGN KEY ("id_aset") REFERENCES "inventaris_aset"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pemeliharaan_aset" ADD CONSTRAINT "pemeliharaan_aset_id_penanggung_jawab_fkey" FOREIGN KEY ("id_penanggung_jawab") REFERENCES "staf"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pengaduan" ADD CONSTRAINT "pengaduan_id_penanganan_fkey" FOREIGN KEY ("id_penanganan") REFERENCES "guru"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pengaduan_respon" ADD CONSTRAINT "pengaduan_respon_id_pengaduan_fkey" FOREIGN KEY ("id_pengaduan") REFERENCES "pengaduan"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pkl_penempatan" ADD CONSTRAINT "pkl_penempatan_id_siswa_fkey" FOREIGN KEY ("id_siswa") REFERENCES "siswa"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pkl_penempatan" ADD CONSTRAINT "pkl_penempatan_id_pkl_mitra_fkey" FOREIGN KEY ("id_pkl_mitra") REFERENCES "pkl_mitra"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pkl_penempatan" ADD CONSTRAINT "pkl_penempatan_id_guru_pembimbing_fkey" FOREIGN KEY ("id_guru_pembimbing") REFERENCES "guru"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pkl_penempatan" ADD CONSTRAINT "pkl_penempatan_id_semester_fkey" FOREIGN KEY ("id_semester") REFERENCES "semester"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ukk_peserta" ADD CONSTRAINT "ukk_peserta_id_siswa_fkey" FOREIGN KEY ("id_siswa") REFERENCES "siswa"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ukk_peserta" ADD CONSTRAINT "ukk_peserta_id_ukk_skema_fkey" FOREIGN KEY ("id_ukk_skema") REFERENCES "ukk_skema"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ukk_peserta" ADD CONSTRAINT "ukk_peserta_id_semester_fkey" FOREIGN KEY ("id_semester") REFERENCES "semester"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ukk_peserta" ADD CONSTRAINT "ukk_peserta_id_penguji_internal_fkey" FOREIGN KEY ("id_penguji_internal") REFERENCES "guru"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "jadwal_pelajaran" ADD CONSTRAINT "jadwal_pelajaran_id_semester_fkey" FOREIGN KEY ("id_semester") REFERENCES "semester"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "jadwal_pelajaran" ADD CONSTRAINT "jadwal_pelajaran_id_pengampu_fkey" FOREIGN KEY ("id_pengampu") REFERENCES "pengampu_mapel"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "jadwal_pelajaran" ADD CONSTRAINT "jadwal_pelajaran_id_guru_fkey" FOREIGN KEY ("id_guru") REFERENCES "guru"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "jadwal_pelajaran" ADD CONSTRAINT "jadwal_pelajaran_id_rombel_fkey" FOREIGN KEY ("id_rombel") REFERENCES "rombel"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "jadwal_pelajaran" ADD CONSTRAINT "jadwal_pelajaran_id_slot_jam_fkey" FOREIGN KEY ("id_slot_jam") REFERENCES "slot_jam"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "jadwal_pelajaran" ADD CONSTRAINT "jadwal_pelajaran_id_ruangan_fkey" FOREIGN KEY ("id_ruangan") REFERENCES "ruangan"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sesi_ujian" ADD CONSTRAINT "sesi_ujian_id_periode_ujian_fkey" FOREIGN KEY ("id_periode_ujian") REFERENCES "periode_ujian"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "jadwal_ujian" ADD CONSTRAINT "jadwal_ujian_id_periode_ujian_fkey" FOREIGN KEY ("id_periode_ujian") REFERENCES "periode_ujian"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "jadwal_ujian" ADD CONSTRAINT "jadwal_ujian_id_sesi_ujian_fkey" FOREIGN KEY ("id_sesi_ujian") REFERENCES "sesi_ujian"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "jadwal_ujian" ADD CONSTRAINT "jadwal_ujian_id_mata_pelajaran_fkey" FOREIGN KEY ("id_mata_pelajaran") REFERENCES "mata_pelajaran"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ruang_ujian" ADD CONSTRAINT "ruang_ujian_id_periode_ujian_fkey" FOREIGN KEY ("id_periode_ujian") REFERENCES "periode_ujian"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ruang_ujian" ADD CONSTRAINT "ruang_ujian_id_ruangan_fkey" FOREIGN KEY ("id_ruangan") REFERENCES "ruangan"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "peserta_ujian" ADD CONSTRAINT "peserta_ujian_id_periode_ujian_fkey" FOREIGN KEY ("id_periode_ujian") REFERENCES "periode_ujian"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "peserta_ujian" ADD CONSTRAINT "peserta_ujian_id_siswa_fkey" FOREIGN KEY ("id_siswa") REFERENCES "siswa"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "peserta_ujian" ADD CONSTRAINT "peserta_ujian_id_ruang_ujian_fkey" FOREIGN KEY ("id_ruang_ujian") REFERENCES "ruang_ujian"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pengawas_ujian" ADD CONSTRAINT "pengawas_ujian_id_periode_ujian_fkey" FOREIGN KEY ("id_periode_ujian") REFERENCES "periode_ujian"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pengawas_ujian" ADD CONSTRAINT "pengawas_ujian_id_ruang_ujian_fkey" FOREIGN KEY ("id_ruang_ujian") REFERENCES "ruang_ujian"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pengawas_ujian" ADD CONSTRAINT "pengawas_ujian_id_sesi_ujian_fkey" FOREIGN KEY ("id_sesi_ujian") REFERENCES "sesi_ujian"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pengawas_ujian" ADD CONSTRAINT "pengawas_ujian_id_guru_fkey" FOREIGN KEY ("id_guru") REFERENCES "guru"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "import_baris" ADD CONSTRAINT "import_baris_id_batch_fkey" FOREIGN KEY ("id_batch") REFERENCES "import_batch"("id") ON DELETE CASCADE ON UPDATE CASCADE;
