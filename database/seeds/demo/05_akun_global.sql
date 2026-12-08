-- database/seeds/demo/05_akun_global.sql: akun demo tingkat yayasan & layanan lintas unit di schema_yayasan.
-- Dijalankan SEKALI pada schema_yayasan (search_path bebas). IDEMPOTEN.
-- Kata sandi semua akun demo: Siakad#Dev2026 (bcrypt cost 10, nilai tetap).
-- Hanya menulis akun berawalan `demo.` (demo.yayasan, demo.superadmin, demo.developer, demo.pustakawan); TIDAK menyentuh akun produksi
-- (`superadmin.yayasan`, `dev.siakad`, `admin.*`) maupun akun sintetis jenjang nyata (`superadmin`, `yayasan`, `pustakawan`).

DO $$ BEGIN
  IF coalesce(current_setting('seed.lingkungan', true), '') NOT IN ('dev', 'uji') THEN
    RAISE EXCEPTION 'Seed demo hanya boleh dijalankan dengan seed.lingkungan = dev atau uji';
  END IF;
END $$;

CREATE FUNCTION pg_temp.uid(kunci text) RETURNS uuid LANGUAGE sql IMMUTABLE AS
$$ SELECT overlay(overlay(md5(kunci) placing '4' from 13) placing '8' from 17)::uuid $$;

-- ─── 1. Akun global demo ──────────────────────────────────────────────────────────────────────────────────────
INSERT INTO schema_yayasan.users (id, username, nama_lengkap, password_hash, auth_provider, is_active, activated_at)
VALUES
  (pg_temp.uid('demo:global:user:demo.yayasan'), 'demo.yayasan', 'Darman Hutagalung, M.M.',
   '$2b$10$u/0uNRdFJyCngqd15bUFu.PQUxMSx29T2tb5G9p3TD2EddTw0tp8S', 'LOCAL', true, now()),
  (pg_temp.uid('demo:global:user:demo.superadmin'), 'demo.superadmin', 'Hendra Situmorang, S.Kom.',
   '$2b$10$u/0uNRdFJyCngqd15bUFu.PQUxMSx29T2tb5G9p3TD2EddTw0tp8S', 'LOCAL', true, now()),
  (pg_temp.uid('demo:global:user:demo.developer'), 'demo.developer', 'Bintang Panggabean, S.T.',
   '$2b$10$u/0uNRdFJyCngqd15bUFu.PQUxMSx29T2tb5G9p3TD2EddTw0tp8S', 'LOCAL', true, now()),
  (pg_temp.uid('demo:global:user:demo.pustakawan'), 'demo.pustakawan', 'Melati Sihombing, S.IP.',
   '$2b$10$u/0uNRdFJyCngqd15bUFu.PQUxMSx29T2tb5G9p3TD2EddTw0tp8S', 'LOCAL', true, now())
ON CONFLICT DO NOTHING;

-- Pastikan nama & status aktif konsisten jika akun sudah ada dari seed demo sebelumnya.
UPDATE schema_yayasan.users u
SET nama_lengkap = v.nama,
    is_active = true,
    activated_at = coalesce(u.activated_at, now())
FROM (VALUES
  ('demo.yayasan',    'Darman Hutagalung, M.M.'),
  ('demo.superadmin', 'Hendra Situmorang, S.Kom.'),
  ('demo.developer',  'Bintang Panggabean, S.T.'),
  ('demo.pustakawan', 'Melati Sihombing, S.IP.')
) AS v(username, nama)
WHERE u.username = v.username
  AND u.deleted_at IS NULL
  AND (u.nama_lengkap IS DISTINCT FROM v.nama OR NOT u.is_active OR u.activated_at IS NULL);

-- ─── 2. Role global (id_unit_jenjang = NULL) ─────────────────────────────────────────────────────────────────
-- Lepas role SUPER_ADMIN lama dari demo.yayasan (migrasi seed lama agar YAYASAN dan SUPER_ADMIN terpisah bersih).
DELETE FROM schema_yayasan.user_roles ur
USING schema_yayasan.users u, schema_yayasan.roles r
WHERE ur.id_user = u.id
  AND ur.id_role = r.id
  AND u.username = 'demo.yayasan'
  AND r.nama_role = 'SUPER_ADMIN';

INSERT INTO schema_yayasan.user_roles (id_user, id_role, id_unit_jenjang)
SELECT u.id, r.id, NULL
FROM (VALUES
  ('demo.yayasan',    'YAYASAN'),
  ('demo.superadmin', 'SUPER_ADMIN'),
  ('demo.developer',  'DEVELOPER'),
  ('demo.pustakawan', 'PUSTAKAWAN')
) AS m(username, nama_role)
JOIN schema_yayasan.users u ON u.username = m.username AND u.deleted_at IS NULL
JOIN schema_yayasan.roles r ON r.nama_role = m.nama_role
ON CONFLICT (id_user, id_role, id_unit_jenjang) DO NOTHING;

-- ─── 3. Akses unit demo untuk demo.developer (hanya unit DEMO, tanpa menyentuh unit nyata) ─────────────────────
INSERT INTO schema_yayasan.user_jenjang_access (id_user, id_unit_jenjang, is_primary)
SELECT u.id, uj.id,
       NOT EXISTS (SELECT 1 FROM schema_yayasan.user_jenjang_access x WHERE x.id_user = u.id AND x.is_primary)
FROM schema_yayasan.users u
JOIN schema_yayasan.unit_jenjang uj ON uj.kode_jenjang = 'DEMO'
WHERE u.username = 'demo.developer' AND u.deleted_at IS NULL
ON CONFLICT (id_user, id_unit_jenjang) DO NOTHING;
