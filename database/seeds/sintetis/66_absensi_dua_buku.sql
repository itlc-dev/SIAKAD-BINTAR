-- database/seeds/sintetis/66_absensi_dua_buku.sql (KEP-25 absensi dua buku). Dijalankan pada tiap schema jenjang, SETELAH 10, 20, 30, 60,
-- 65 (butuh rombel, absensi harian, jadwal) dan SETELAH db:deploy (butuh 27_absensi_mapel.sql). IDEMPOTEN.
-- Isi:
--   1. Akun demo sekretaris kelas `<j>.sekretaris1` (role SEKRETARIS_KELAS), ditautkan ke rombel pertama (urut nama) semester aktif
--      yang belum punya sekretaris. Sandi sama dengan akun demo lain (README seeds). Aktivasi: sintetis/90_aktivasi_demo.sql.
--   2. Contoh presensi mapel pada hari sekolah terakhir sampai hari ini (jam pelajaran pertama rombel itu): 6 siswa yang absensi
--      hariannya HADIR. Dua siswa sengaja bertentangan (IZIN dan ALPHA dengan alasan) supaya panel "Perlu Ditinjau" ADM-25 punya
--      contoh; empat lainnya HADIR (tidak bertentangan). Jam pelajaran pertama yang bukan mapel agama dipilih supaya peserta = seluruh rombel.
-- Bila tidak ada rombel, jadwal, atau absensi harian yang cocok, langkah terkait dilewati tanpa galat.

DO $$ BEGIN
  IF coalesce(current_setting('seed.lingkungan', true), '') NOT IN ('dev', 'uji') THEN
    RAISE EXCEPTION 'Seed sintetis hanya boleh dijalankan dengan seed.lingkungan = dev atau uji';
  END IF;
END $$;
CREATE TEMP TABLE _p AS
SELECT upper(replace(current_schema(), 'schema_', '')) AS jenjang, lower(replace(current_schema(), 'schema_', '')) AS kode;

-- 1. Akun sekretaris demo. ON CONFLICT tanpa target: akun dengan username sama (mis. dibuat admin) dibiarkan.
INSERT INTO schema_yayasan.users (id, username, nama_lengkap, password_hash, auth_provider, is_active)
SELECT overlay(overlay(md5('user_sekretaris:' || p.kode) placing '4' from 13) placing '8' from 17)::uuid,
       p.kode || '.sekretaris1', 'Sekretaris Kelas ' || p.jenjang || ' (sintetis)',
       '$2b$10$u/0uNRdFJyCngqd15bUFu.PQUxMSx29T2tb5G9p3TD2EddTw0tp8S', 'LOCAL', true
FROM _p p
ON CONFLICT DO NOTHING;

CREATE TEMP TABLE _akun AS
SELECT u.id FROM schema_yayasan.users u, _p p WHERE u.username = p.kode || '.sekretaris1' AND u.deleted_at IS NULL;

INSERT INTO schema_yayasan.user_roles (id_user, id_role, id_unit_jenjang)
SELECT a.id, r.id, un.id
FROM _akun a, _p p
JOIN schema_yayasan.unit_jenjang un ON un.kode_jenjang = p.jenjang
JOIN schema_yayasan.roles r ON r.nama_role = 'SEKRETARIS_KELAS'
ON CONFLICT (id_user, id_role, id_unit_jenjang) DO NOTHING;

INSERT INTO schema_yayasan.user_jenjang_access (id_user, id_unit_jenjang, is_primary)
SELECT a.id, un.id, true
FROM _akun a, _p p
JOIN schema_yayasan.unit_jenjang un ON un.kode_jenjang = p.jenjang
ON CONFLICT DO NOTHING;

-- Tautan ke rombel: rombel pertama semester aktif yang belum punya sekretaris, kecuali akun ini sudah tertaut di semester itu.
UPDATE rombel
SET id_user_sekretaris = (SELECT id FROM _akun)
WHERE id = (SELECT r.id FROM rombel r JOIN semester s ON s.id = r.id_semester AND s.is_active
            WHERE r.id_user_sekretaris IS NULL
              AND NOT EXISTS (SELECT 1 FROM rombel x WHERE x.id_semester = r.id_semester AND x.id_user_sekretaris = (SELECT id FROM _akun))
            ORDER BY r.nama_rombel LIMIT 1)
  AND EXISTS (SELECT 1 FROM _akun);

-- 2. Presensi mapel contoh: rombel yang ditautkan ke sekretaris demo, hari sekolah terakhir sampai hari ini, jam pelajaran pertama.
CREATE TEMP TABLE _sesi AS
SELECT r.id AS id_rombel, d.tanggal, j.id_pengampu, j.id_slot_jam, g.id_user AS id_user_guru
FROM rombel r
JOIN semester s ON s.id = r.id_semester AND s.is_active
CROSS JOIN LATERAL (SELECT max(t::date) AS tanggal
                    FROM generate_series(s.tgl_mulai, LEAST(s.tgl_selesai, current_date), interval '1 day') t
                    WHERE extract(isodow FROM t) < 6) d
JOIN slot_jam sj ON sj.hari = extract(isodow FROM d.tanggal)::int AND sj.jenis = 'PELAJARAN'
JOIN jadwal_pelajaran j ON j.id_rombel = r.id AND j.id_semester = r.id_semester AND j.id_slot_jam = sj.id
JOIN pengampu_mapel pm ON pm.id = j.id_pengampu
JOIN mata_pelajaran mp ON mp.id = pm.id_mata_pelajaran AND mp.untuk_agama IS NULL
JOIN guru g ON g.id = j.id_guru
WHERE r.id_user_sekretaris = (SELECT id FROM _akun) AND d.tanggal IS NOT NULL
ORDER BY sj.jam_ke
LIMIT 1;

CREATE TEMP TABLE _peserta AS
SELECT row_number() OVER (ORDER BY ps.nomor_urut, ps.id_siswa) AS no, ps.id_siswa
FROM penempatan_siswa ps
JOIN _sesi z ON z.id_rombel = ps.id_rombel
JOIN siswa sw ON sw.id = ps.id_siswa AND sw.deleted_at IS NULL
JOIN absensi_harian h ON h.id_siswa = ps.id_siswa AND h.tanggal = z.tanggal AND h.status_kehadiran = 'HADIR'
WHERE ps.status = 'AKTIF'
ORDER BY ps.nomor_urut, ps.id_siswa
LIMIT 6;

INSERT INTO absensi_mapel (id_siswa, id_rombel, id_pengampu, id_slot_jam, tanggal, status_kehadiran, alasan, id_user_pencatat)
SELECT p.id_siswa, z.id_rombel, z.id_pengampu, z.id_slot_jam, z.tanggal,
       CASE p.no WHEN 1 THEN 'IZIN' WHEN 2 THEN 'ALPHA' ELSE 'HADIR' END,
       CASE p.no WHEN 1 THEN 'Dipanggil guru BK' WHEN 2 THEN 'Tidak ada kabar' END,
       z.id_user_guru
FROM _peserta p, _sesi z
ON CONFLICT (id_siswa, tanggal, id_slot_jam) DO NOTHING;

ANALYZE absensi_mapel;
