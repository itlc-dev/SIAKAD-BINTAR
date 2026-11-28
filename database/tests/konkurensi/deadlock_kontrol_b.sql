-- database/tests/konkurensi/deadlock_kontrol_b.sql (F4-04, Vasha).
-- Demo kontrol pasangan A (TANPA ORDER BY id): mengunci t2 lalu menunggu lalu mengunci t1 -> memicu 40P01 deadlock detected.
BEGIN;
SELECT id FROM tagihan_spp WHERE id = :'t2'::uuid FOR UPDATE;
SELECT pg_sleep(0.4);
SELECT id FROM tagihan_spp WHERE id = :'t1'::uuid FOR UPDATE;
ROLLBACK;
