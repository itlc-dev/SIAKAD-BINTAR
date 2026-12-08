-- database/seeds/sintetis/90_aktivasi_demo.sql (sprint MVP Putaran 1, bagian T2-03 "seed akun demo aktif/belum aktif").
-- Dijalankan pada schema_yayasan SETELAH semua seed jenjang. IDEMPOTEN.
-- Sejak T2-04, akun dengan users.activated_at NULL hanya mendapat token terbatas dan wajib ganti sandi. Seed sintetis lama
-- tidak mengisi kolom itu, jadi tanpa berkas ini semua akun demo (termasuk admin) terkunci di halaman ganti sandi.
-- Aturan demo:
--   * semua akun selain SISWA = aktif (admin, kepsek, guru, staf, kasir, orang tua);
--   * akun SISWA = aktif, KECUALI <j>.s0001 s.d. <j>.s0003 yang sengaja dibiarkan belum aktif untuk demo aktivasi
--     (sandi awal tetap Siakad#Dev2026; di produksi sandi awal = tanggal lahir, lihat TAHAP_2_AKUN.md).
DO $$ BEGIN
  IF coalesce(current_setting('seed.lingkungan', true), '') NOT IN ('dev', 'uji') THEN
    RAISE EXCEPTION 'Seed sintetis hanya boleh dijalankan dengan seed.lingkungan = dev atau uji';
  END IF;
END $$;

UPDATE users u
SET activated_at = coalesce(u.activated_at, now())
WHERE u.deleted_at IS NULL
  AND u.activated_at IS NULL
  AND (
    u.username ~ '^(sd|smp|mts|sma|smktr|smkbm|demo)\.'
    OR u.username IN ('superadmin', 'yayasan', 'pustakawan', 'guru.lintas', 'admin.smk', 'staf.lintas')
  )
  AND u.username !~ '^(sd|smp|mts|sma|smktr|smkbm|demo)\.s000[1-3]$';

-- Akun demo belum aktif dikembalikan ke NULL bila sudah pernah diaktifkan (seed ulang = demo bisa diulang).
UPDATE users u
SET activated_at = NULL
WHERE u.username ~ '^(sd|smp|mts|sma|smktr|smkbm|demo)\.s000[1-3]$'
  AND EXISTS (SELECT 1 FROM user_roles ur JOIN roles r ON r.id = ur.id_role WHERE ur.id_user = u.id AND r.nama_role = 'SISWA');
