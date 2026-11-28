-- database/seeds/sintetis/85_multi_unit.sql (Gelombang 0 SSO Internal USL-033, Bayu).
-- Dijalankan SEKALI pada schema_yayasan SETELAH seed jenjang dan SEBELUM 90_aktivasi_demo.sql. IDEMPOTEN.
-- Akun demo multi-unit untuk menguji halaman pemilih unit (`/pilih-unit`) di `siakad.<domain>`, ringkasan akses di
-- `sso.<domain>/aplikasi`, menu "Pindah Unit" di AppShell, dan daftar pegawai lintas jenjang (`GET /pegawai/lintas-jenjang`):
--   * `guru.lintas` : GURU di SMP (utama) dan SMA (+ baris `guru` di schema_smp dan schema_sma)
--   * `admin.smk`   : ADMIN_JENJANG di SMKTR (utama) dan SMKBM
--   * `staf.lintas` : BENDAHARA di SD (utama), KASIR di SMP, STAF_TU di MTS (+ baris `staf` di schema_sd, schema_smp, schema_mts)
-- Kata sandi semua akun sintetis: Siakad#Dev2026 (bcrypt cost 10, nilai tetap). Aktivasi: 90_aktivasi_demo.sql.
-- DILARANG dipakai di produksi: berkas ini menolak jalan tanpa seed.lingkungan = dev atau uji.
DO $$ BEGIN
  IF coalesce(current_setting('seed.lingkungan', true), '') NOT IN ('dev', 'uji') THEN
    RAISE EXCEPTION 'Seed sintetis hanya boleh dijalankan dengan seed.lingkungan = dev atau uji';
  END IF;
END $$;

-- UUID deterministik yang sah menurut RFC 4122 (bit versi 4 dan varian 8): lolos @IsUUID() dan ParseUUIDPipe di API.
CREATE FUNCTION pg_temp.uid(kunci text) RETURNS uuid LANGUAGE sql IMMUTABLE AS
$$ SELECT overlay(overlay(md5(kunci) placing '4' from 13) placing '8' from 17)::uuid $$;

-- ─── 1. Akun pengguna multi-unit (schema_yayasan.users) ────────────────────────────────────────────────────────
-- ON CONFLICT tanpa target: aman bila akun dengan id atau username yang sama sudah ada.
INSERT INTO schema_yayasan.users (id, username, nama_lengkap, password_hash, auth_provider, is_active)
VALUES
  (pg_temp.uid('siakad-sintetis:multi:user:guru.lintas'), 'guru.lintas', 'Heri Gunawan',
   '$2b$10$u/0uNRdFJyCngqd15bUFu.PQUxMSx29T2tb5G9p3TD2EddTw0tp8S', 'LOCAL', true),
  (pg_temp.uid('siakad-sintetis:multi:user:admin.smk'), 'admin.smk', 'Admin SMK Lintas Unit (sintetis)',
   '$2b$10$u/0uNRdFJyCngqd15bUFu.PQUxMSx29T2tb5G9p3TD2EddTw0tp8S', 'LOCAL', true),
  (pg_temp.uid('siakad-sintetis:multi:user:staf.lintas'), 'staf.lintas', 'Suryani Kartika',
   '$2b$10$u/0uNRdFJyCngqd15bUFu.PQUxMSx29T2tb5G9p3TD2EddTw0tp8S', 'LOCAL', true)
ON CONFLICT DO NOTHING;

-- ─── 2. Role per jenjang (schema_yayasan.user_roles) ───────────────────────────────────────────────────────────
INSERT INTO schema_yayasan.user_roles (id_user, id_role, id_unit_jenjang)
SELECT u.id, r.id, uj.id
FROM (VALUES
  ('guru.lintas', 'GURU',          'SMP'),
  ('guru.lintas', 'GURU',          'SMA'),
  ('admin.smk',   'ADMIN_JENJANG', 'SMKTR'),
  ('admin.smk',   'ADMIN_JENJANG', 'SMKBM'),
  ('staf.lintas', 'BENDAHARA',     'SD'),
  ('staf.lintas', 'KASIR',         'SMP'),
  ('staf.lintas', 'STAF_TU',       'MTS')
) AS m(username, nama_role, kode_jenjang)
JOIN schema_yayasan.users u ON u.username = m.username AND u.deleted_at IS NULL
JOIN schema_yayasan.roles r ON r.nama_role = m.nama_role
JOIN schema_yayasan.unit_jenjang uj ON uj.kode_jenjang = m.kode_jenjang
ON CONFLICT (id_user, id_role, id_unit_jenjang) DO NOTHING;

-- ─── 3. Akses multi-jenjang (schema_yayasan.user_jenjang_access) ───────────────────────────────────────────────
-- Satu jenjang utama per user (ux_user_jenjang_access_primary): unit utama disisipkan dulu dan hanya menjadi
-- primary bila user belum memiliki unit utama lain.
INSERT INTO schema_yayasan.user_jenjang_access (id_user, id_unit_jenjang, is_primary)
SELECT u.id, uj.id,
       NOT EXISTS (SELECT 1 FROM schema_yayasan.user_jenjang_access x WHERE x.id_user = u.id AND x.is_primary)
FROM (VALUES
  ('guru.lintas', 'SMP'),
  ('admin.smk',   'SMKTR'),
  ('staf.lintas', 'SD')
) AS p(username, kode_jenjang)
JOIN schema_yayasan.users u ON u.username = p.username AND u.deleted_at IS NULL
JOIN schema_yayasan.unit_jenjang uj ON uj.kode_jenjang = p.kode_jenjang
ON CONFLICT (id_user, id_unit_jenjang) DO NOTHING;

INSERT INTO schema_yayasan.user_jenjang_access (id_user, id_unit_jenjang, is_primary)
SELECT u.id, uj.id, false
FROM (VALUES
  ('guru.lintas', 'SMA'),
  ('admin.smk',   'SMKBM'),
  ('staf.lintas', 'SMP'),
  ('staf.lintas', 'MTS')
) AS s(username, kode_jenjang)
JOIN schema_yayasan.users u ON u.username = s.username AND u.deleted_at IS NULL
JOIN schema_yayasan.unit_jenjang uj ON uj.kode_jenjang = s.kode_jenjang
ON CONFLICT (id_user, id_unit_jenjang) DO NOTHING;

-- ─── 4. Profil guru & staf pada schema jenjang terkait ─────────────────────────────────────────────────────────
-- Dijaga to_regclass() agar tetap aman bila dijalankan pada DB uji dengan sebagian schema jenjang saja.
DO $$
DECLARE
  v_guru uuid;
  v_staf uuid;
BEGIN
  SELECT id INTO v_guru FROM schema_yayasan.users WHERE username = 'guru.lintas' AND deleted_at IS NULL;
  IF v_guru IS NOT NULL THEN
    IF to_regclass('schema_smp.guru') IS NOT NULL THEN
      INSERT INTO schema_smp.guru (
        id, id_user, nip, nuptk, nama_lengkap, tempat_lahir, tanggal_lahir, jenis_kelamin, agama,
        pendidikan_terakhir, jabatan, status_kepegawaian, no_hp, is_active
      )
      VALUES (
        pg_temp.uid('siakad-sintetis:multi:guru:guru.lintas:SMP'), v_guru,
        '999990000000000001', '9999900000000001', 'Heri Gunawan', 'MEDAN', DATE '1984-05-14', 'L', 'ISLAM',
        'S1', 'Guru Mata Pelajaran', 'GTY', '081299990001', true
      )
      ON CONFLICT DO NOTHING;
    END IF;

    IF to_regclass('schema_sma.guru') IS NOT NULL THEN
      INSERT INTO schema_sma.guru (
        id, id_user, nip, nuptk, nama_lengkap, tempat_lahir, tanggal_lahir, jenis_kelamin, agama,
        pendidikan_terakhir, jabatan, status_kepegawaian, no_hp, is_active
      )
      VALUES (
        pg_temp.uid('siakad-sintetis:multi:guru:guru.lintas:SMA'), v_guru,
        '999990000000000001', '9999900000000001', 'Heri Gunawan', 'MEDAN', DATE '1984-05-14', 'L', 'ISLAM',
        'S1', 'Guru Mata Pelajaran', 'GTY', '081299990001', true
      )
      ON CONFLICT DO NOTHING;
    END IF;
  END IF;

  SELECT id INTO v_staf FROM schema_yayasan.users WHERE username = 'staf.lintas' AND deleted_at IS NULL;
  IF v_staf IS NOT NULL THEN
    IF to_regclass('schema_sd.staf') IS NOT NULL THEN
      INSERT INTO schema_sd.staf (id, id_user, nip, nama_lengkap, jabatan, bagian, status_kepegawaian, no_hp, is_active)
      SELECT pg_temp.uid('siakad-sintetis:multi:staf:staf.lintas:SD'), v_staf, NULL, 'Suryani Kartika',
             'Bendahara', 'Keuangan', 'GTY', '081399990002', true
      WHERE NOT EXISTS (SELECT 1 FROM schema_sd.staf WHERE id_user = v_staf AND deleted_at IS NULL)
      ON CONFLICT (id) DO NOTHING;
    END IF;

    IF to_regclass('schema_smp.staf') IS NOT NULL THEN
      INSERT INTO schema_smp.staf (id, id_user, nip, nama_lengkap, jabatan, bagian, status_kepegawaian, no_hp, is_active)
      SELECT pg_temp.uid('siakad-sintetis:multi:staf:staf.lintas:SMP'), v_staf, NULL, 'Suryani Kartika',
             'Kasir', 'Keuangan', 'GTY', '081399990002', true
      WHERE NOT EXISTS (SELECT 1 FROM schema_smp.staf WHERE id_user = v_staf AND deleted_at IS NULL)
      ON CONFLICT (id) DO NOTHING;
    END IF;

    IF to_regclass('schema_mts.staf') IS NOT NULL THEN
      INSERT INTO schema_mts.staf (id, id_user, nip, nama_lengkap, jabatan, bagian, status_kepegawaian, no_hp, is_active)
      SELECT pg_temp.uid('siakad-sintetis:multi:staf:staf.lintas:MTS'), v_staf, NULL, 'Suryani Kartika',
             'Staf TU', 'Tata Usaha', 'GTY', '081399990002', true
      WHERE NOT EXISTS (SELECT 1 FROM schema_mts.staf WHERE id_user = v_staf AND deleted_at IS NULL)
      ON CONFLICT (id) DO NOTHING;
    END IF;
  END IF;
END $$;
