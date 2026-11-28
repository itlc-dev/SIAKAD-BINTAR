-- database/tests/konkurensi/bayar_multi_a.sql (F4-04, Vasha).
-- Klien A membayar 2 tagihan (urutan masukan t1 lalu t2), selalu mengurutkan kunci berdasarkan id menaik (ORDER BY id)
-- sehingga tidak pernah deadlock walau klien B mengirim urutan terbalik (t2 lalu t1).
BEGIN;
SELECT set_config('app.actor_id', :'actor', true);
SELECT set_config('app.actor_roles', 'KASIR', true);
DO $$
DECLARE
  v_t uuid;
  v_t1 uuid := current_setting('uji.t1')::uuid;
  v_t2 uuid := current_setting('uji.t2')::uuid;
  v_shift uuid := current_setting('uji.shift')::uuid;
  v_petugas uuid := current_setting('uji.petugas')::uuid;
BEGIN
  FOR v_t IN SELECT id FROM tagihan_spp WHERE id IN (v_t1, v_t2) ORDER BY id LOOP
    PERFORM sp_bayar_tagihan(v_t, v_shift, v_petugas, 25000, 'TUNAI');
  END LOOP;
END $$;
COMMIT;
