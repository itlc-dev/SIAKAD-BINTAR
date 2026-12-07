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
CREATE INDEX IF NOT EXISTS ix_storage_gc
  ON storage_objects (status_berkas, created_at) WHERE status_berkas IN ('PENDING', 'ORPHANED');
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM pg_indexes
    WHERE schemaname = current_schema()
      AND indexname = 'ix_storage_rapor_pending'
      AND indexdef LIKE '%''rapor''%'
  ) THEN
    DROP INDEX ix_storage_rapor_pending;
  END IF;
END $$;
CREATE INDEX IF NOT EXISTS ix_storage_rapor_pending
  ON storage_objects (created_at)
  WHERE is_immutable_signed_pdf AND modul_asal = 'RAPOR' AND status_berkas = 'PENDING';

-- Pencarian subtree wilayah: kode LIKE '12.71.%' (D31) dan picker alamat dengan nama ILIKE '%...%' (SK1, trigram).
-- Trigram butuh ekstensi dari 00_extensions.sql (berkas itu berjalan lebih dulu).
CREATE INDEX IF NOT EXISTS ix_wilayah_kode_prefix ON wilayah (kode varchar_pattern_ops);
CREATE INDEX IF NOT EXISTS ix_wilayah_nama_trgm ON wilayah USING gin (nama ext.gin_trgm_ops);
CREATE INDEX IF NOT EXISTS ix_wilayah_induk_nama ON wilayah (kode_induk, nama);

-- Pencarian & otorisasi user / roles / refresh_tokens (opt-audit-2026)
CREATE INDEX IF NOT EXISTS ix_users_nama_trgm ON users USING gin (nama_lengkap ext.gin_trgm_ops) WHERE deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS ix_users_username_trgm ON users USING gin (username ext.gin_trgm_ops) WHERE deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS ix_users_email_trgm ON users USING gin (email ext.gin_trgm_ops) WHERE deleted_at IS NULL AND email IS NOT NULL;
CREATE INDEX IF NOT EXISTS ix_users_username_pola ON users (username varchar_pattern_ops) WHERE deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS ix_users_lower_email_aktif ON users (lower(email)) WHERE deleted_at IS NULL AND email IS NOT NULL;
CREATE INDEX IF NOT EXISTS ix_users_aktif_nama ON users (nama_lengkap, id) WHERE deleted_at IS NULL;

CREATE INDEX IF NOT EXISTS ix_user_roles_unit_user ON user_roles (id_unit_jenjang, id_user);
CREATE INDEX IF NOT EXISTS ix_user_roles_role_user ON user_roles (id_role, id_user);
CREATE INDEX IF NOT EXISTS ix_uja_unit_user ON user_jenjang_access (id_unit_jenjang, id_user);
-- Indeks prefiks kiri yang sepenuhnya tercakup oleh indeks komposit di atas & ux_user_roles_user_role_jenjang.
DROP INDEX IF EXISTS user_roles_id_user_idx;
DROP INDEX IF EXISTS user_roles_id_role_idx;
DROP INDEX IF EXISTS user_jenjang_access_id_unit_jenjang_idx;

CREATE INDEX IF NOT EXISTS ix_refresh_tokens_aktif ON refresh_tokens (id_user, expires_at) WHERE is_revoked = false;

-- PPDB daftar & filter cepat
CREATE INDEX IF NOT EXISTS ix_ppdb_pendaftar_periode_dibuat ON ppdb_pendaftar (id_ppdb_periode, created_at DESC, id DESC);
CREATE INDEX IF NOT EXISTS ix_ppdb_pendaftar_nisn_pola ON ppdb_pendaftar (nisn varchar_pattern_ops) WHERE nisn IS NOT NULL;
CREATE INDEX IF NOT EXISTS ix_ppdb_pendaftar_nomor_pola ON ppdb_pendaftar (no_pendaftaran varchar_pattern_ops);
CREATE INDEX IF NOT EXISTS ix_ppdb_berkas_verifikator ON ppdb_berkas (id_verifikator) WHERE id_verifikator IS NOT NULL;
CREATE INDEX IF NOT EXISTS ix_ppdb_seleksi_penilai ON ppdb_seleksi (id_penilai) WHERE id_penilai IS NOT NULL;

-- ─── CHECK (idempoten tanpa DROP/ACCESS EXCLUSIVE LOCK saat sudah ada) ───────────────────────────────────────────
DO $$
DECLARE
  r text[];
BEGIN
  FOREACH r SLICE 1 IN ARRAY ARRAY[
    ['users',               'ck_users_auth_provider',            $c$auth_provider IN ('LOCAL', 'GOOGLE')$c$],
    ['riwayat_reset_sandi', 'ck_riwayat_reset_catatan',          $c$alasan <> 'LAINNYA' OR (catatan IS NOT NULL AND btrim(catatan) <> '')$c$],
    ['riwayat_reset_sandi', 'ck_riwayat_reset_bukan_diri',       $c$id_user_target <> id_admin$c$],
    ['roles',               'ck_roles_level',                    $c$level_hierarki >= 0$c$],
    ['storage_objects',     'ck_storage_status_berkas',          $c$status_berkas IN ('PENDING', 'ATTACHED', 'ORPHANED')$c$],
    ['storage_objects',     'ck_storage_size',                   $c$size_bytes IS NULL OR size_bytes >= 0$c$],
    ['kurikulum',           'ck_kurikulum_jenis_penilaian',      $c$jenis_penilaian IN ('K13', 'MERDEKA')$c$],
    ['kurikulum',           'ck_kurikulum_komponen_karakter',    $c$komponen_karakter IN ('SIKAP', 'P5', 'KOKURIKULER')$c$],
    ['wilayah',             'ck_wilayah_tingkat',                $c$tingkat BETWEEN 1 AND 4$c$],
    ['ppdb_periode',        'ck_ppdb_periode_status',            $c$status IN ('DRAFT', 'DIBUKA', 'DITUTUP', 'SELESAI')$c$],
    ['ppdb_periode',        'ck_ppdb_periode_tanggal',           $c$tgl_tutup >= tgl_buka$c$],
    ['ppdb_periode',        'ck_ppdb_periode_kuota',             $c$kuota >= 0$c$],
    ['ppdb_pendaftar',      'ck_ppdb_pendaftar_jk',              $c$jenis_kelamin IS NULL OR jenis_kelamin IN ('L', 'P')$c$],
    ['ppdb_pendaftar',      'ck_ppdb_pendaftar_status',          $c$status_pendaftaran IN ('DAFTAR', 'VERIFIKASI', 'DITERIMA', 'DITOLAK', 'DAFTAR_ULANG', 'MUNDUR')$c$],
    ['ppdb_pendaftar',      'ck_ppdb_pendaftar_nik_pasangan',    $c$(nik_enc IS NULL) = (nik_hash IS NULL)$c$],
    ['ppdb_berkas',         'ck_ppdb_berkas_status',             $c$status_verifikasi IN ('PENDING', 'VALID', 'DITOLAK')$c$],
    ['ppdb_seleksi',        'ck_ppdb_seleksi_hasil',             $c$hasil IN ('DITERIMA', 'DITOLAK', 'CADANGAN')$c$],
    ['ppdb_seleksi',        'ck_ppdb_seleksi_nilai',             $c$nilai_seleksi IS NULL OR nilai_seleksi BETWEEN 0 AND 100$c$],
    -- Kalender Akademik (F3-12, R10)
    ['agenda_kalender',     'ck_agenda_kalender_jenis',          $c$jenis IN ('AKADEMIK', 'LIBUR', 'UJIAN', 'KEGIATAN', 'LAINNYA')$c$],
    ['agenda_kalender',     'ck_agenda_kalender_tanggal',        $c$tgl_selesai >= tgl_mulai$c$],
    ['agenda_kalender',     'ck_agenda_kalender_jenjang',        $c$kode_jenjang IS NULL OR kode_jenjang IN ('SD', 'SMP', 'MTS', 'SMA', 'SMKTR', 'SMKBM', 'DEMO')$c$],
    -- Papan Pengumuman (F5-21, R13 / N10)
    ['pengumuman',          'ck_pengumuman_kategori',            $c$kategori IN ('UMUM', 'AKADEMIK', 'KEUANGAN', 'KEGIATAN', 'PENTING')$c$],
    ['pengumuman',          'ck_pengumuman_target_peran',        $c$target_peran IN ('SEMUA', 'GURU', 'SISWA', 'ORANG_TUA')$c$],
    ['pengumuman',          'ck_pengumuman_status',              $c$status IN ('DRAFT', 'TERBIT', 'ARSIP')$c$],
    ['pengumuman',          'ck_pengumuman_jenjang',             $c$kode_jenjang IS NULL OR kode_jenjang IN ('SD', 'SMP', 'MTS', 'SMA', 'SMKTR', 'SMKBM', 'DEMO')$c$],
    ['pengumuman',          'ck_pengumuman_rombel_butuh_jenjang',$c$id_rombel IS NULL OR kode_jenjang IS NOT NULL$c$],
    ['pengumuman',          'ck_pengumuman_kedaluwarsa',         $c$kedaluwarsa_pada IS NULL OR dipublikasikan_pada IS NULL OR kedaluwarsa_pada >= dipublikasikan_pada$c$],
    -- Perpustakaan Yayasan (S2 / F3-04)
    ['buku',                'ck_buku_jumlah',                    $c$jumlah_eksemplar >= 0 AND jumlah_tersedia >= 0 AND jumlah_tersedia <= jumlah_eksemplar$c$],
    ['buku',                'ck_buku_tahun_terbit',              $c$tahun_terbit IS NULL OR tahun_terbit BETWEEN 1900 AND 2100$c$],
    ['eksemplar_buku',      'ck_eksemplar_kondisi',              $c$kondisi IN ('BAIK', 'RUSAK_RINGAN', 'RUSAK_BERAT', 'HILANG')$c$],
    ['eksemplar_buku',      'ck_eksemplar_status',               $c$status IN ('TERSEDIA', 'DIPINJAM', 'HILANG', 'RUSAK')$c$],
    ['peminjaman',          'ck_peminjaman_status',              $c$status_peminjaman IN ('DIPINJAM', 'DIKEMBALIKAN', 'TERLAMBAT', 'HILANG')$c$],
    ['peminjaman',          'ck_peminjaman_denda',               $c$denda >= 0$c$],
    ['peminjaman',          'ck_peminjaman_tanggal',             $c$tgl_wajib_kembali >= tgl_pinjam$c$],
    ['peminjaman',          'ck_peminjaman_tgl_kembali',         $c$tgl_kembali IS NULL OR tgl_kembali >= tgl_pinjam$c$]
  ] LOOP
    IF NOT EXISTS (
      SELECT 1 FROM pg_constraint c
      JOIN pg_namespace n ON n.oid = c.connamespace
      WHERE n.nspname = current_schema()
        AND c.conrelid = to_regclass(format('%I.%I', current_schema(), r[1]))
        AND c.conname = r[2]
    ) THEN
      EXECUTE format('ALTER TABLE %I ADD CONSTRAINT %I CHECK (%s)', r[1], r[2], r[3]);
    END IF;
  END LOOP;
END $$;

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
