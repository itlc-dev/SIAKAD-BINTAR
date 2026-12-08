-- database/seeds/sintetis/05_superadmin.sql (F1-08, Bayu). Dijalankan SEKALI pada schema_yayasan. IDEMPOTEN.
-- Akun demo global untuk dev dan uji: `superadmin` (role SUPER_ADMIN) dan `yayasan` (role YAYASAN, jenjang NULL = global).
-- Kata sandi semua akun sintetis: Siakad#Dev2026 (bcrypt cost 10, dibuat bcryptjs, nilai tetap supaya deterministik).
-- DILARANG dipakai di produksi: berkas ini menolak jalan tanpa seed.lingkungan = dev atau uji.
DO $$ BEGIN
  IF coalesce(current_setting('seed.lingkungan', true), '') NOT IN ('dev', 'uji') THEN
    RAISE EXCEPTION 'Seed sintetis hanya boleh dijalankan dengan seed.lingkungan = dev atau uji';
  END IF;
END $$;
-- UUID deterministik yang sah menurut RFC 4122 (bit versi 4 dan varian 8): lolos @IsUUID() dan ParseUUIDPipe di API.
CREATE FUNCTION pg_temp.uid(kunci text) RETURNS uuid LANGUAGE sql IMMUTABLE AS
$$ SELECT overlay(overlay(md5(kunci) placing '4' from 13) placing '8' from 17)::uuid $$;

INSERT INTO schema_yayasan.users (id, username, nama_lengkap, password_hash, auth_provider, is_active)
VALUES
  (pg_temp.uid('siakad-sintetis:global:user:superadmin'), 'superadmin', 'Super Admin Sistem (sintetis)',
   '$2b$10$u/0uNRdFJyCngqd15bUFu.PQUxMSx29T2tb5G9p3TD2EddTw0tp8S', 'LOCAL', true),
  (pg_temp.uid('siakad-sintetis:global:user:yayasan'), 'yayasan', 'Pengurus Yayasan (sintetis)',
   '$2b$10$u/0uNRdFJyCngqd15bUFu.PQUxMSx29T2tb5G9p3TD2EddTw0tp8S', 'LOCAL', true)
ON CONFLICT (id) DO NOTHING;

INSERT INTO schema_yayasan.user_roles (id_user, id_role, id_unit_jenjang)
SELECT pg_temp.uid('siakad-sintetis:global:user:' || m.username), r.id, NULL
FROM (VALUES ('superadmin', 'SUPER_ADMIN'), ('yayasan', 'YAYASAN')) AS m(username, nama_role)
JOIN schema_yayasan.roles r ON r.nama_role = m.nama_role
ON CONFLICT (id_user, id_role, id_unit_jenjang) DO NOTHING;
