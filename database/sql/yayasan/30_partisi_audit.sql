-- database/sql/yayasan/30_partisi_audit.sql (F1-03 bagian yayasan, Yosua). Rancangan: spesifikasi-msbd/10 §5, erd.md D30. IDEMPOTEN.
-- Tabel induk audit_log dibuat migrasi awal (PARTITION BY RANGE (created_at) + partisi DEFAULT, diedit tangan).
-- Indeks B-Tree (tabel_target, id_record_target, created_at) dan (id_user, created_at) sudah dibuat Prisma di migrasi
-- (ix_audit_record, audit_log_id_user_created_at_idx). Di sini hanya BRIN waktu (kecil, cocok untuk data append-only).
CREATE INDEX IF NOT EXISTS ix_audit_waktu ON schema_yayasan.audit_log USING brin (created_at);
CREATE INDEX IF NOT EXISTS ix_audit_created_id ON schema_yayasan.audit_log (created_at DESC, id DESC);
CREATE INDEX IF NOT EXISTS ix_audit_modul_created ON schema_yayasan.audit_log (modul, created_at DESC);
CREATE INDEX IF NOT EXISTS ix_audit_aksi_created ON schema_yayasan.audit_log (aksi, created_at DESC);
CREATE INDEX IF NOT EXISTS ix_audit_tabel_created ON schema_yayasan.audit_log (tabel_target, created_at DESC) WHERE tabel_target IS NOT NULL;

-- Membuat partisi bulan ini + N bulan ke depan. Dipanggil job `audit-partisi` (tanggal 1) dan di akhir file ini.
-- SECURITY DEFINER: scheduler berjalan sebagai siakad_app yang tidak boleh CREATE TABLE, tetapi fungsi ini dimiliki
-- siakad_owner (bukan superuser). search_path dikunci supaya objek palsu di schema lain tidak bisa disisipkan.
-- Partisi baru dicabut dari siakad_app (selain lewat tabel induk): audit append-only, tidak boleh diubah lewat partisi.
-- Batas partisi selalu tengah malam WIB (Asia/Jakarta) agar konsisten dengan partisi produksi yang sudah ada.
CREATE OR REPLACE FUNCTION schema_yayasan.fn_siapkan_partisi_audit(p_bulan_ke_depan int DEFAULT 3) RETURNS int
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = schema_yayasan, pg_catalog, pg_temp
AS $$
DECLARE
  b date;
  awal timestamptz;
  akhir timestamptz;
  nama text;
  n int := 0;
BEGIN
  IF p_bulan_ke_depan < 0 OR p_bulan_ke_depan > 24 THEN
    RAISE EXCEPTION 'p_bulan_ke_depan harus 0..24, diterima %', p_bulan_ke_depan;
  END IF;
  FOR b IN
    SELECT d::date
    FROM generate_series((date_trunc('month', now() AT TIME ZONE 'Asia/Jakarta'))::date,
                         ((date_trunc('month', now() AT TIME ZONE 'Asia/Jakarta'))::date + make_interval(months => p_bulan_ke_depan))::date,
                         interval '1 month') AS d
  LOOP
    awal := b::timestamp AT TIME ZONE 'Asia/Jakarta';
    akhir := (b + interval '1 month')::timestamp AT TIME ZONE 'Asia/Jakarta';
    nama := 'audit_log_' || to_char(b, 'YYYY_MM');
    IF to_regclass(format('schema_yayasan.%I', nama)) IS NULL THEN
      EXECUTE format('CREATE TABLE schema_yayasan.%I PARTITION OF schema_yayasan.audit_log FOR VALUES FROM (%L) TO (%L)',
                     nama, awal, akhir);
      IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'siakad_app') THEN
        EXECUTE format('REVOKE ALL ON schema_yayasan.%I FROM siakad_app', nama);
      END IF;
      n := n + 1;
    END IF;
  END LOOP;
  RETURN n;
END
$$;

SELECT schema_yayasan.fn_siapkan_partisi_audit(3);
