-- database/tests/konkurensi/bayar_ganda.sql (F4-04, Vasha). Rancangan: spesifikasi-msbd/06-TRANSAKSI-KONKURENSI.md §7.
-- 20 klien bersamaan membayar tagihan Rp 300.000 masing-masing Rp 50.000 via sp_bayar_tagihan.
-- Harapan: tepat 6 transaksi sukses, sisanya ditolak BT409, sisa_tagihan = 0, ck_tagihan_saldo tidak pernah dilanggar.
BEGIN;
SELECT set_config('app.actor_id', ':actor', true);
SELECT set_config('app.actor_roles', 'KASIR', true);
SELECT sp_bayar_tagihan(':tagihan'::uuid, ':shift'::uuid, ':petugas'::uuid, 50000, 'TUNAI');
COMMIT;
