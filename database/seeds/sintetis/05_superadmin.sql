-- database/seeds/sintetis/05_superadmin.sql (F1-08, Bayu). Dijalankan SEKALI pada schema_yayasan. IDEMPOTEN.
-- Akun demo global untuk dev dan uji: `superadmin` (role SUPER_ADMIN, jenjang NULL = global, Delta D1).
-- Kata sandi semua akun sintetis: Siakad#Dev2026 (bcrypt cost 10, dibuat bcryptjs, nilai tetap supaya deterministik).
-- DILARANG dipakai di produksi: berkas ini menolak jalan tanpa seed.lingkungan = dev atau uji.
DO $$ BEGIN
  IF coalesce(current_setting('seed.lingkungan', true), '') NOT IN ('dev', 'uji') THEN
    RAISE EXCEPTION 'Seed sintetis hanya boleh dijalankan dengan seed.lingkungan = dev atau uji';
  END IF;
END $$;

INSERT INTO schema_yayasan.users (id, username, nama_lengkap, password_hash, auth_provider, is_active)
VALUES (md5('siakad-sintetis:global:user:superadmin')::uuid, 'superadmin', 'Super Admin Yayasan (sintetis)',
        '$2b$10$u/0uNRdFJyCngqd15bUFu.PQUxMSx29T2tb5G9p3TD2EddTw0tp8S', 'LOCAL', true)
ON CONFLICT (id) DO NOTHING;

INSERT INTO schema_yayasan.user_roles (id_user, id_role, id_unit_jenjang)
SELECT md5('siakad-sintetis:global:user:superadmin')::uuid, r.id, NULL
FROM schema_yayasan.roles r
WHERE r.nama_role = 'SUPER_ADMIN'
ON CONFLICT (id_user, id_role, id_unit_jenjang) DO NOTHING;
