-- database/sql/yayasan/80_monitor.sql (F4-12, Yosua). Rancangan: spesifikasi-msbd/06 §6, API_AND_DB_LOGIC.md §6.5. IDEMPOTEN.
-- Pemantauan sesi database yang menunggu lock dan PID pemblokirnya.
-- View mentah `v_lock_tunggu` hanya boleh dibaca siakad_owner dan pg_monitor (dicabut dari PUBLIC dan siakad_app di 95_grants.sql).
-- Aplikasi membaca lewat fungsi `fn_lock_tunggu()` SECURITY DEFINER yang memeriksa role SUPER_ADMIN / DEVELOPER (BT403).

CREATE OR REPLACE VIEW schema_yayasan.v_lock_tunggu AS
SELECT tunggu.pid                 AS pid_menunggu,
       tunggu.usename::text       AS user_menunggu,
       now() - tunggu.query_start AS lama_menunggu,
       left(tunggu.query, 120)    AS kueri_menunggu,
       blok.pid                   AS pid_memblokir,
       left(blok.query, 120)      AS kueri_memblokir,
       blok.state::text           AS status_pemblokir
FROM pg_stat_activity tunggu
CROSS JOIN LATERAL unnest(pg_blocking_pids(tunggu.pid)) AS b(pid)
JOIN pg_stat_activity blok ON blok.pid = b.pid
WHERE tunggu.wait_event_type = 'Lock';

REVOKE ALL ON schema_yayasan.v_lock_tunggu FROM PUBLIC;

CREATE OR REPLACE FUNCTION schema_yayasan.fn_lock_tunggu()
RETURNS TABLE (
  pid_menunggu integer,
  user_menunggu text,
  lama_menunggu_ms double precision,
  kueri_menunggu text,
  pid_memblokir integer,
  kueri_memblokir text,
  status_pemblokir text
)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = schema_yayasan, pg_catalog, pg_temp AS $$
BEGIN
  IF NOT schema_yayasan.fn_actor_punya_role('SUPER_ADMIN', 'DEVELOPER') THEN
    RAISE EXCEPTION 'Anda tidak berhak melihat daftar lock tunggu' USING ERRCODE = 'BT403';
  END IF;
  RETURN QUERY
  SELECT v.pid_menunggu,
         v.user_menunggu,
         COALESCE(EXTRACT(EPOCH FROM v.lama_menunggu) * 1000.0, 0)::double precision,
         v.kueri_menunggu,
         v.pid_memblokir,
         v.kueri_memblokir,
         v.status_pemblokir
  FROM schema_yayasan.v_lock_tunggu v;
END $$;

REVOKE ALL ON FUNCTION schema_yayasan.fn_lock_tunggu() FROM PUBLIC;
