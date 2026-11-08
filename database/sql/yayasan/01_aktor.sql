-- database/sql/yayasan/01_aktor.sql (F1-03 bagian yayasan, Yosua). Rancangan: spesifikasi-msbd/04 §0, 08 §4. IDEMPOTEN.
-- Konteks aktor diisi backend dengan set_config(..., true) di awal setiap transaksi (TenantPrisma.transaksi, CLAUDE.md §2.3).
-- `true` = lokal transaksi: hilang saat COMMIT/ROLLBACK, jadi tidak bocor ke request lain lewat pool koneksi.
-- app.actor_roles berisi role user YANG BERLAKU di jenjang aktif (role global + role jenjang ini), dipisah koma.
-- Scheduler mengisi aktor SYSTEM. Fungsi di bawah dipakai trigger audit, RLS, dan fungsi definer.
CREATE OR REPLACE FUNCTION schema_yayasan.fn_actor_id() RETURNS uuid
LANGUAGE sql STABLE
SET search_path = pg_catalog, pg_temp
AS $$
  SELECT NULLIF(current_setting('app.actor_id', true), '')::uuid
$$;

CREATE OR REPLACE FUNCTION schema_yayasan.fn_actor_punya_role(VARIADIC p_roles text[]) RETURNS boolean
LANGUAGE sql STABLE
SET search_path = pg_catalog, pg_temp
AS $$
  SELECT COALESCE(string_to_array(NULLIF(current_setting('app.actor_roles', true), ''), ',') && p_roles, false)
$$;
