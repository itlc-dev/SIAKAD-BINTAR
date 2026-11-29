-- database/sql/yayasan/05_constraints.sql (F1-01, Yosua). Dijalankan `pnpm db:deploy` SETELAH migrasi Prisma, di schema_yayasan
-- (search_path dari ?schema= pada URL, jadi nama tabel tanpa prefiks). IDEMPOTEN: aman dijalankan berulang.
-- Isi: hal yang tidak bisa ditulis Prisma. DB authoring tidak menjalankan berkas ini, jadi `migrate dev` tidak melihat drift.

-- ─── KEP-04: UNIQUE parsial pada tabel ber-deleted_at ─────────────────────────────────────────────────────────────
-- Akun yang di-soft-delete tidak boleh memblokir username/email/google_id yang sama untuk akun baru.
-- Kode memakai findFirst({ where: { username, deleted_at: null } }), bukan findUnique/upsert pada kolom ini.
CREATE UNIQUE INDEX IF NOT EXISTS ux_users_username  ON users (username)  WHERE deleted_at IS NULL;
CREATE UNIQUE INDEX IF NOT EXISTS ux_users_email     ON users (email)     WHERE deleted_at IS NULL AND email IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS ux_users_google_id ON users (google_id) WHERE deleted_at IS NULL AND google_id IS NOT NULL;

-- ─── D1: peran global (id_unit_jenjang NULL) tidak boleh ganda ───────────────────────────────────────────────────
-- UNIQUE biasa menganggap NULL berbeda, sehingga (user, SUPER_ADMIN, NULL) bisa masuk dua kali. PostgreSQL 15+.
CREATE UNIQUE INDEX IF NOT EXISTS ux_user_roles_user_role_jenjang
  ON user_roles (id_user, id_role, id_unit_jenjang) NULLS NOT DISTINCT;

-- Satu jenjang utama per user.
CREATE UNIQUE INDEX IF NOT EXISTS ux_user_jenjang_access_primary
  ON user_jenjang_access (id_user) WHERE is_primary;

-- ─── Indeks pendukung ────────────────────────────────────────────────────────────────────────────────────────────
-- Pembersih berkas yatim (garbage collector R2): hanya baris yang belum ATTACHED.
CREATE INDEX IF NOT EXISTS ix_storage_objects_belum_terpasang
  ON storage_objects (created_at) WHERE status_berkas <> 'ATTACHED';

-- Pencarian subtree wilayah: kode LIKE '12.71.%' (D31) dan picker alamat dengan nama ILIKE '%...%' (SK1, trigram).
-- Trigram butuh ekstensi dari 00_extensions.sql (berkas itu berjalan lebih dulu).
CREATE INDEX IF NOT EXISTS ix_wilayah_kode_prefix ON wilayah (kode varchar_pattern_ops);
CREATE INDEX IF NOT EXISTS ix_wilayah_nama_trgm ON wilayah USING gin (nama ext.gin_trgm_ops);

-- ─── CHECK ───────────────────────────────────────────────────────────────────────────────────────────────────────
-- Pola: DROP IF EXISTS lalu ADD, karena ADD CONSTRAINT tidak punya IF NOT EXISTS.
ALTER TABLE users DROP CONSTRAINT IF EXISTS ck_users_auth_provider;
ALTER TABLE users ADD  CONSTRAINT ck_users_auth_provider CHECK (auth_provider IN ('LOCAL', 'GOOGLE'));

-- D36 (T2-02): alasan LAINNYA wajib catatan yang tidak kosong, dan admin tidak boleh mereset sandinya sendiri.
ALTER TABLE riwayat_reset_sandi DROP CONSTRAINT IF EXISTS ck_riwayat_reset_catatan;
ALTER TABLE riwayat_reset_sandi ADD  CONSTRAINT ck_riwayat_reset_catatan
  CHECK (alasan <> 'LAINNYA' OR (catatan IS NOT NULL AND btrim(catatan) <> ''));
ALTER TABLE riwayat_reset_sandi DROP CONSTRAINT IF EXISTS ck_riwayat_reset_bukan_diri;
ALTER TABLE riwayat_reset_sandi ADD  CONSTRAINT ck_riwayat_reset_bukan_diri CHECK (id_user_target <> id_admin);

ALTER TABLE roles DROP CONSTRAINT IF EXISTS ck_roles_level;
ALTER TABLE roles ADD  CONSTRAINT ck_roles_level CHECK (level_hierarki >= 0);

ALTER TABLE storage_objects DROP CONSTRAINT IF EXISTS ck_storage_status_berkas;
ALTER TABLE storage_objects ADD  CONSTRAINT ck_storage_status_berkas CHECK (status_berkas IN ('PENDING', 'ATTACHED', 'ORPHANED'));
ALTER TABLE storage_objects DROP CONSTRAINT IF EXISTS ck_storage_size;
ALTER TABLE storage_objects ADD  CONSTRAINT ck_storage_size CHECK (size_bytes IS NULL OR size_bytes >= 0);

ALTER TABLE kurikulum DROP CONSTRAINT IF EXISTS ck_kurikulum_jenis_penilaian;
ALTER TABLE kurikulum ADD  CONSTRAINT ck_kurikulum_jenis_penilaian CHECK (jenis_penilaian IN ('K13', 'MERDEKA'));
ALTER TABLE kurikulum DROP CONSTRAINT IF EXISTS ck_kurikulum_komponen_karakter;
ALTER TABLE kurikulum ADD  CONSTRAINT ck_kurikulum_komponen_karakter CHECK (komponen_karakter IN ('SIKAP', 'P5', 'KOKURIKULER'));

ALTER TABLE wilayah DROP CONSTRAINT IF EXISTS ck_wilayah_tingkat;
ALTER TABLE wilayah ADD  CONSTRAINT ck_wilayah_tingkat CHECK (tingkat BETWEEN 1 AND 4);

-- SEMENTARA: daftar status PPDB di bawah belum didefinisikan ERD (erd.md hanya menulis "varchar"). Disusun dari alur
-- API_AND_DB_LOGIC.md §1 (daftar, verifikasi berkas, seleksi, diterima). Pemilik: Yosua. Batas akhir ganti: sebelum F2-xx PPDB.
ALTER TABLE ppdb_periode DROP CONSTRAINT IF EXISTS ck_ppdb_periode_status;
ALTER TABLE ppdb_periode ADD  CONSTRAINT ck_ppdb_periode_status CHECK (status IN ('DRAFT', 'DIBUKA', 'DITUTUP', 'SELESAI'));
ALTER TABLE ppdb_periode DROP CONSTRAINT IF EXISTS ck_ppdb_periode_tanggal;
ALTER TABLE ppdb_periode ADD  CONSTRAINT ck_ppdb_periode_tanggal CHECK (tgl_tutup >= tgl_buka);
ALTER TABLE ppdb_periode DROP CONSTRAINT IF EXISTS ck_ppdb_periode_kuota;
ALTER TABLE ppdb_periode ADD  CONSTRAINT ck_ppdb_periode_kuota CHECK (kuota >= 0);

ALTER TABLE ppdb_pendaftar DROP CONSTRAINT IF EXISTS ck_ppdb_pendaftar_jk;
ALTER TABLE ppdb_pendaftar ADD  CONSTRAINT ck_ppdb_pendaftar_jk CHECK (jenis_kelamin IS NULL OR jenis_kelamin IN ('L', 'P'));
ALTER TABLE ppdb_pendaftar DROP CONSTRAINT IF EXISTS ck_ppdb_pendaftar_status;
ALTER TABLE ppdb_pendaftar ADD  CONSTRAINT ck_ppdb_pendaftar_status
  CHECK (status_pendaftaran IN ('DAFTAR', 'VERIFIKASI', 'DITERIMA', 'DITOLAK', 'DAFTAR_ULANG', 'MUNDUR'));
-- NIK polos dilarang masuk (D29): nik_enc dan nik_hash harus datang berpasangan.
ALTER TABLE ppdb_pendaftar DROP CONSTRAINT IF EXISTS ck_ppdb_pendaftar_nik_pasangan;
ALTER TABLE ppdb_pendaftar ADD  CONSTRAINT ck_ppdb_pendaftar_nik_pasangan CHECK ((nik_enc IS NULL) = (nik_hash IS NULL));

ALTER TABLE ppdb_berkas DROP CONSTRAINT IF EXISTS ck_ppdb_berkas_status;
ALTER TABLE ppdb_berkas ADD  CONSTRAINT ck_ppdb_berkas_status CHECK (status_verifikasi IN ('PENDING', 'VALID', 'DITOLAK'));

ALTER TABLE ppdb_seleksi DROP CONSTRAINT IF EXISTS ck_ppdb_seleksi_hasil;
ALTER TABLE ppdb_seleksi ADD  CONSTRAINT ck_ppdb_seleksi_hasil CHECK (hasil IN ('DITERIMA', 'DITOLAK', 'CADANGAN'));
ALTER TABLE ppdb_seleksi DROP CONSTRAINT IF EXISTS ck_ppdb_seleksi_nilai;
ALTER TABLE ppdb_seleksi ADD  CONSTRAINT ck_ppdb_seleksi_nilai CHECK (nilai_seleksi IS NULL OR nilai_seleksi BETWEEN 0 AND 100);

-- ─── Kalender Akademik (F3-12, R10) ──────────────────────────────────────────────────────────────────────────────
ALTER TABLE agenda_kalender DROP CONSTRAINT IF EXISTS ck_agenda_kalender_jenis;
ALTER TABLE agenda_kalender ADD  CONSTRAINT ck_agenda_kalender_jenis CHECK (jenis IN ('AKADEMIK', 'LIBUR', 'UJIAN', 'KEGIATAN', 'LAINNYA'));
ALTER TABLE agenda_kalender DROP CONSTRAINT IF EXISTS ck_agenda_kalender_tanggal;
ALTER TABLE agenda_kalender ADD  CONSTRAINT ck_agenda_kalender_tanggal CHECK (tgl_selesai >= tgl_mulai);
ALTER TABLE agenda_kalender DROP CONSTRAINT IF EXISTS ck_agenda_kalender_jenjang;
ALTER TABLE agenda_kalender ADD  CONSTRAINT ck_agenda_kalender_jenjang
  CHECK (kode_jenjang IS NULL OR kode_jenjang IN ('SD', 'SMP', 'MTS', 'SMA', 'SMKTR', 'SMKBM', 'DEMO'));

-- ─── Papan Pengumuman (F5-21, R13 / N10) ─────────────────────────────────────────────────────────────────────────
ALTER TABLE pengumuman DROP CONSTRAINT IF EXISTS ck_pengumuman_kategori;
ALTER TABLE pengumuman ADD  CONSTRAINT ck_pengumuman_kategori CHECK (kategori IN ('UMUM', 'AKADEMIK', 'KEUANGAN', 'KEGIATAN', 'PENTING'));
ALTER TABLE pengumuman DROP CONSTRAINT IF EXISTS ck_pengumuman_target_peran;
ALTER TABLE pengumuman ADD  CONSTRAINT ck_pengumuman_target_peran CHECK (target_peran IN ('SEMUA', 'GURU', 'SISWA', 'ORANG_TUA'));
ALTER TABLE pengumuman DROP CONSTRAINT IF EXISTS ck_pengumuman_status;
ALTER TABLE pengumuman ADD  CONSTRAINT ck_pengumuman_status CHECK (status IN ('DRAFT', 'TERBIT', 'ARSIP'));
ALTER TABLE pengumuman DROP CONSTRAINT IF EXISTS ck_pengumuman_jenjang;
ALTER TABLE pengumuman ADD  CONSTRAINT ck_pengumuman_jenjang
  CHECK (kode_jenjang IS NULL OR kode_jenjang IN ('SD', 'SMP', 'MTS', 'SMA', 'SMKTR', 'SMKBM', 'DEMO'));
ALTER TABLE pengumuman DROP CONSTRAINT IF EXISTS ck_pengumuman_rombel_butuh_jenjang;
ALTER TABLE pengumuman ADD  CONSTRAINT ck_pengumuman_rombel_butuh_jenjang CHECK (id_rombel IS NULL OR kode_jenjang IS NOT NULL);
ALTER TABLE pengumuman DROP CONSTRAINT IF EXISTS ck_pengumuman_kedaluwarsa;
ALTER TABLE pengumuman ADD  CONSTRAINT ck_pengumuman_kedaluwarsa
  CHECK (kedaluwarsa_pada IS NULL OR dipublikasikan_pada IS NULL OR kedaluwarsa_pada >= dipublikasikan_pada);

-- ─── Perpustakaan Yayasan (S2 / F3-04) ───────────────────────────────────────────────────────────────────────────
ALTER TABLE buku DROP CONSTRAINT IF EXISTS ck_buku_jumlah;
ALTER TABLE buku ADD  CONSTRAINT ck_buku_jumlah CHECK (jumlah_eksemplar >= 0 AND jumlah_tersedia >= 0 AND jumlah_tersedia <= jumlah_eksemplar);
ALTER TABLE buku DROP CONSTRAINT IF EXISTS ck_buku_tahun_terbit;
ALTER TABLE buku ADD  CONSTRAINT ck_buku_tahun_terbit CHECK (tahun_terbit IS NULL OR tahun_terbit BETWEEN 1900 AND 2100);
ALTER TABLE eksemplar_buku DROP CONSTRAINT IF EXISTS ck_eksemplar_kondisi;
ALTER TABLE eksemplar_buku ADD  CONSTRAINT ck_eksemplar_kondisi CHECK (kondisi IN ('BAIK', 'RUSAK_RINGAN', 'RUSAK_BERAT', 'HILANG'));
ALTER TABLE eksemplar_buku DROP CONSTRAINT IF EXISTS ck_eksemplar_status;
ALTER TABLE eksemplar_buku ADD  CONSTRAINT ck_eksemplar_status CHECK (status IN ('TERSEDIA', 'DIPINJAM', 'HILANG', 'RUSAK'));
ALTER TABLE peminjaman DROP CONSTRAINT IF EXISTS ck_peminjaman_status;
ALTER TABLE peminjaman ADD  CONSTRAINT ck_peminjaman_status CHECK (status_peminjaman IN ('DIPINJAM', 'DIKEMBALIKAN', 'TERLAMBAT', 'HILANG'));
ALTER TABLE peminjaman DROP CONSTRAINT IF EXISTS ck_peminjaman_denda;
ALTER TABLE peminjaman ADD  CONSTRAINT ck_peminjaman_denda CHECK (denda >= 0);
ALTER TABLE peminjaman DROP CONSTRAINT IF EXISTS ck_peminjaman_tanggal;
ALTER TABLE peminjaman ADD  CONSTRAINT ck_peminjaman_tanggal CHECK (tgl_wajib_kembali >= tgl_pinjam);
ALTER TABLE peminjaman DROP CONSTRAINT IF EXISTS ck_peminjaman_tgl_kembali;
ALTER TABLE peminjaman ADD  CONSTRAINT ck_peminjaman_tgl_kembali CHECK (tgl_kembali IS NULL OR tgl_kembali >= tgl_pinjam);
CREATE UNIQUE INDEX IF NOT EXISTS ux_peminjaman_eksemplar_aktif
  ON peminjaman (id_eksemplar) WHERE tgl_kembali IS NULL;

-- Trigger sinkronisasi jumlah_eksemplar & jumlah_tersedia di schema_yayasan.buku (menutup celah S9 di ADM-31).
CREATE OR REPLACE FUNCTION schema_yayasan.fn_sinkron_jumlah_buku() RETURNS trigger
LANGUAGE plpgsql SET search_path = schema_yayasan, pg_catalog, pg_temp AS $$
DECLARE
  v_ids uuid[] := ARRAY[]::uuid[];
  v_id uuid;
BEGIN
  IF TG_OP IN ('UPDATE', 'DELETE') THEN v_ids := array_append(v_ids, OLD.id_buku); END IF;
  IF TG_OP IN ('INSERT', 'UPDATE') THEN v_ids := array_append(v_ids, NEW.id_buku); END IF;
  FOR v_id IN SELECT DISTINCT x FROM unnest(v_ids) AS x WHERE x IS NOT NULL LOOP
    UPDATE schema_yayasan.buku b
    SET jumlah_eksemplar = (SELECT COUNT(*)::int FROM schema_yayasan.eksemplar_buku e WHERE e.id_buku = v_id),
        jumlah_tersedia  = (SELECT COUNT(*)::int FROM schema_yayasan.eksemplar_buku e WHERE e.id_buku = v_id AND e.status = 'TERSEDIA'),
        updated_at       = now()
    WHERE b.id = v_id;
  END LOOP;
  RETURN NULL;
END $$;

CREATE OR REPLACE TRIGGER trg_sinkron_jumlah_buku
AFTER INSERT OR UPDATE OF status, id_buku OR DELETE ON schema_yayasan.eksemplar_buku
FOR EACH ROW EXECUTE FUNCTION schema_yayasan.fn_sinkron_jumlah_buku();
