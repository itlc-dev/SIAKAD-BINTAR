-- database/sql/yayasan/10_storage.sql (F2-05, Yosua). Dijalankan pada schema_yayasan (nama objek tanpa prefiks; search_path dari ?schema=). IDEMPOTEN.
-- Rancangan: API_AND_DB_LOGIC.md §4.1. Tabel storage_objects dan CHECK status ada di migrasi awal dan 05_constraints.sql.
-- Alur status berkas: PENDING (unggah) -> ATTACHED (dipakai record pemilik) atau ORPHANED (gagal atau PENDING lebih dari 24 jam),
-- lalu GC 02:00 WIB menghapus ORPHANED lebih dari 24 jam. Tanpa HTTP, tanpa objek R2 di sini: yang dihapus hanya barisnya.

-- Menandai PENDING yang terlantar lebih dari 24 jam sebagai ORPHANED. Mengembalikan jumlah baris.
CREATE OR REPLACE FUNCTION fn_gc_tandai_orphan() RETURNS integer
LANGUAGE sql SET search_path FROM CURRENT AS $$
  WITH u AS (
    UPDATE storage_objects SET status_berkas = 'ORPHANED', updated_at = now()
    WHERE status_berkas = 'PENDING' AND NOT is_immutable_signed_pdf
      AND created_at < now() - interval '24 hours'
    RETURNING 1
  ) SELECT count(*)::int FROM u
$$;

-- Kandidat hapus: ORPHANED lebih dari 24 jam, bukan PDF bertanda tangan. Paling lama dulu.
CREATE OR REPLACE FUNCTION fn_gc_kandidat(p_limit integer DEFAULT 500) RETURNS SETOF storage_objects
LANGUAGE sql STABLE SET search_path FROM CURRENT AS $$
  SELECT * FROM storage_objects
  WHERE status_berkas = 'ORPHANED' AND NOT is_immutable_signed_pdf
    AND created_at < now() - interval '24 hours'
  ORDER BY created_at
  LIMIT p_limit
$$;

-- PDF bertanda tangan yang sudah ATTACHED tidak bisa diubah atau dihapus oleh siapa pun lewat aplikasi (BT423).
CREATE OR REPLACE FUNCTION fn_guard_signed_pdf() RETURNS trigger
LANGUAGE plpgsql SET search_path FROM CURRENT AS $$
BEGIN
  IF OLD.is_immutable_signed_pdf AND OLD.status_berkas = 'ATTACHED' THEN
    RAISE EXCEPTION 'PDF bertanda tangan bersifat immutable' USING ERRCODE = 'BT423';
  END IF;
  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END $$;

CREATE OR REPLACE TRIGGER trg_guard_signed_pdf
BEFORE UPDATE OR DELETE ON storage_objects
FOR EACH ROW EXECUTE FUNCTION fn_guard_signed_pdf();
