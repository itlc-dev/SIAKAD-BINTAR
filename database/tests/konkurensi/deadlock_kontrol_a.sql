-- database/tests/konkurensi/deadlock_kontrol_a.sql (F4-04, Vasha).
-- Demo kontrol (TANPA ORDER BY id): mengunci t1 lalu menunggu lalu mengunci t2 -> memicu 40P01 deadlock detected.
BEGIN;
SELECT id FROM tagihan_spp WHERE id = :'t1'::uuid FOR UPDATE;
SELECT pg_sleep(0.4);
SELECT id FROM tagihan_spp WHERE id = :'t2'::uuid FOR UPDATE;
ROLLBACK;
