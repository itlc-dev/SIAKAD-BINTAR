-- database/seeds/demo/90_cek_demo.sql: pemeriksaan BACA SAJA sesudah seluruh lapisan demo, sekaligus kartu contekan.
-- Jalankan dengan psql (hasil SELECT tampil di terminal):
--   PGOPTIONS="-c search_path=schema_demo" psql -X -f database/seeds/demo/90_cek_demo.sql
-- Kata sandi semua akun: Siakad#Dev2026. Kolom "status": OK = sesuai harapan, PERIKSA = ada yang tidak sesuai (baca kolom harapan).

CREATE TEMP TABLE _rb AS
SELECT row_number() OVER (ORDER BY k.tingkat::int, k.program_keahlian NULLS FIRST, r.nama_rombel) AS ord,
       r.id AS id_rombel, r.id_semester, r.id_wali_kelas, r.nama_rombel, k.tingkat, ku.jenis_penilaian, ku.kode AS kode_kurikulum
FROM rombel r
JOIN semester s ON s.id = r.id_semester AND s.is_active
JOIN kelas k ON k.id = r.id_kelas
LEFT JOIN schema_yayasan.kurikulum ku ON ku.id = r.id_kurikulum;
CREATE TEMP TABLE _demo (peran text, id_rombel uuid, id_semester uuid, id_wali_kelas uuid, nama_rombel text, kode_kurikulum text);
INSERT INTO _demo SELECT 'A', id_rombel, id_semester, id_wali_kelas, nama_rombel, kode_kurikulum FROM _rb WHERE ord = 1;
INSERT INTO _demo SELECT 'B', id_rombel, id_semester, id_wali_kelas, nama_rombel, kode_kurikulum FROM _rb WHERE ord = 2;
INSERT INTO _demo SELECT 'K', id_rombel, id_semester, id_wali_kelas, nama_rombel, kode_kurikulum FROM _rb
 WHERE tingkat::int >= 11 AND jenis_penilaian = 'K13' ORDER BY ord LIMIT 1;

\echo
\echo '=== 1. KARTU CONTEKAN: AKUN TOKOH & GLOBAL DEMO (kata sandi: Siakad#Dev2026) ==='
SELECT u.username, u.nama_lengkap AS nama,
       string_agg(DISTINCT ro.nama_role, ', ' ORDER BY ro.nama_role) AS peran,
       CASE WHEN u.activated_at IS NULL THEN 'BELUM AKTIF (ganti sandi saat login)' ELSE 'aktif' END AS akun
FROM schema_yayasan.users u
JOIN schema_yayasan.user_roles ur ON ur.id_user = u.id
JOIN schema_yayasan.roles ro ON ro.id = ur.id_role
WHERE u.deleted_at IS NULL
  AND (
    u.username IN ('demo.yayasan', 'demo.superadmin', 'demo.developer', 'demo.pustakawan')
    OR u.username ~ ('^' || lower(replace(current_schema(), 'schema_', '')) || '\.(admin|kepsek|wakasek|bk|tu1|tu2|kasir1|kasir2|bendahara|sekretaris1)$')
    OR u.id IN (SELECT g.id_user FROM guru g JOIN _demo d ON g.id = d.id_wali_kelas)
    OR u.id IN (SELECT g.id_user FROM pengampu_mapel pm JOIN guru g ON g.id = pm.id_guru
                JOIN mata_pelajaran mp ON mp.id = pm.id_mata_pelajaran AND mp.kode_mapel = 'MAT'
                JOIN _demo d ON d.id_rombel = pm.id_rombel AND d.peran = 'A')
  )
GROUP BY u.id, u.username, u.nama_lengkap, u.activated_at
ORDER BY (u.username IN ('demo.yayasan', 'demo.superadmin', 'demo.developer', 'demo.pustakawan')) DESC, u.username;

\echo
\echo '=== 1b. SELURUH AKUN GURU & ORANG TUA UNIT DEMO ==='
SELECT u.username, u.nama_lengkap AS nama,
       string_agg(DISTINCT ro.nama_role, ', ' ORDER BY ro.nama_role) AS peran,
       CASE WHEN u.activated_at IS NULL THEN 'BELUM AKTIF' ELSE 'aktif' END AS akun
FROM schema_yayasan.users u
JOIN schema_yayasan.user_roles ur ON ur.id_user = u.id
JOIN schema_yayasan.roles ro ON ro.id = ur.id_role
WHERE u.deleted_at IS NULL
  AND u.username ~ ('^' || lower(replace(current_schema(), 'schema_', '')) || '\.(guru|ortu)[0-9]+$')
GROUP BY u.id, u.username, u.nama_lengkap, u.activated_at
ORDER BY u.username;

\echo
\echo '=== 2. KELAS DEMO ==='
SELECT d.peran, d.nama_rombel AS rombel, d.kode_kurikulum AS kurikulum, u.username AS wali_kelas, u.nama_lengkap AS nama_wali,
       (SELECT count(*) FROM penempatan_siswa ps WHERE ps.id_rombel = d.id_rombel AND ps.status = 'AKTIF') AS siswa
FROM _demo d
JOIN guru g ON g.id = d.id_wali_kelas
JOIN schema_yayasan.users u ON u.id = g.id_user
ORDER BY d.peran;

\echo
\echo '=== 3. SISWA CERITA (kelas A) ==='
SELECT ps.nomor_urut AS urut, u.username, sw.nama_lengkap AS nama,
       CASE WHEN u.activated_at IS NULL THEN 'BELUM AKTIF' ELSE 'aktif' END AS akun,
       (SELECT round(100.0 * count(*) FILTER (WHERE a.status_kehadiran = 'HADIR') / nullif(count(*), 0), 1)
          FROM absensi_harian a WHERE a.id_siswa = sw.id) AS "hadir_%",
       (SELECT round(avg(n.nilai), 1) FROM penilaian_sumatif n WHERE n.id_siswa = sw.id AND n.id_semester = d.id_semester) AS rata_sumatif,
       (SELECT coalesce(sum(t.sisa_tagihan), 0) FROM tagihan_spp t
         WHERE t.id_siswa = sw.id AND t.status_tagihan IN ('BELUM_BAYAR', 'SEBAGIAN')
           AND t.tgl_jatuh_tempo <= (SELECT tgl_mulai FROM periode_ujian WHERE is_active LIMIT 1)) AS tunggakan_spp,
       (SELECT h.status_akses FROM hak_akses_kartu_ujian h JOIN periode_ujian p ON p.id = h.id_periode_ujian AND p.is_active
         WHERE h.id_siswa = sw.id) AS kartu_ujian
FROM penempatan_siswa ps
JOIN _demo d ON d.id_rombel = ps.id_rombel AND d.peran = 'A'
JOIN siswa sw ON sw.id = ps.id_siswa
JOIN schema_yayasan.users u ON u.id = sw.id_user
WHERE ps.status = 'AKTIF'
  AND sw.nama_lengkap IN ('Aisyah Putri Lubis', 'Dimas Aditya Pratama', 'Rizky Fajar Nasution', 'Nabila Citra Hasibuan', 'Kevin Galih Siregar')
ORDER BY ps.nomor_urut;

\echo
\echo '=== 4. SISWA LAIN BERKARTU BLOCKED (calon dispensasi langsung di kasir) ==='
SELECT u.username, sw.nama_lengkap AS nama, r.nama_rombel AS rombel,
       (SELECT coalesce(sum(t.sisa_tagihan), 0) FROM tagihan_spp t
         WHERE t.id_siswa = sw.id AND t.status_tagihan IN ('BELUM_BAYAR', 'SEBAGIAN')
           AND t.tgl_jatuh_tempo <= p.tgl_mulai) AS tunggakan
FROM hak_akses_kartu_ujian h
JOIN periode_ujian p ON p.id = h.id_periode_ujian AND p.is_active
JOIN siswa sw ON sw.id = h.id_siswa
JOIN schema_yayasan.users u ON u.id = sw.id_user
JOIN penempatan_siswa ps ON ps.id_siswa = sw.id AND ps.status = 'AKTIF'
JOIN rombel r ON r.id = ps.id_rombel
WHERE h.status_akses = 'BLOCKED' AND sw.nama_lengkap <> 'Nabila Citra Hasibuan'
ORDER BY r.nama_rombel, sw.nama_lengkap
LIMIT 6;

\echo
\echo '=== 5. PEMERIKSAAN PANGGUNG ==='
WITH x(no, pemeriksaan, nilai, min, maks, harapan) AS (VALUES
  (1,  'Absensi harian kelas A, hari ini dan sesudahnya',
        (SELECT count(*) FROM absensi_harian a JOIN _demo d ON d.id_rombel = a.id_rombel AND d.peran = 'A' WHERE a.tanggal >= current_date), 0, 0, '0 (diisi langsung)'),
  (2,  'Nilai SAS Matematika kelas A',
        (SELECT count(*) FROM penilaian_sumatif ps JOIN pengampu_mapel pm ON pm.id = ps.id_pengampu
           JOIN mata_pelajaran mp ON mp.id = pm.id_mata_pelajaran AND mp.kode_mapel = 'MAT'
           JOIN _demo d ON d.id_rombel = pm.id_rombel AND d.peran = 'A' WHERE ps.jenis_sumatif = 'SAS' AND ps.id_semester = d.id_semester), 0, 0, '0 (Pak Budi menginput)'),
  (3,  'Nilai SAS Matematika kelas LAIN',
        (SELECT count(*) FROM penilaian_sumatif ps JOIN pengampu_mapel pm ON pm.id = ps.id_pengampu
           JOIN mata_pelajaran mp ON mp.id = pm.id_mata_pelajaran AND mp.kode_mapel = 'MAT'
           WHERE ps.jenis_sumatif = 'SAS' AND pm.id_rombel NOT IN (SELECT id_rombel FROM _demo WHERE peran = 'A')), 1, 1000000, '> 0'),
  (4,  'Konflik buku harian vs buku mapel (kelas A)',
        (SELECT count(*) FROM absensi_mapel m JOIN absensi_harian h ON h.id_siswa = m.id_siswa AND h.tanggal = m.tanggal
           WHERE m.id_rombel = (SELECT id_rombel FROM _demo WHERE peran = 'A') AND h.status_kehadiran = 'HADIR' AND m.status_kehadiran IN ('IZIN', 'ALPHA')), 2, 100, '>= 2 (panel Perlu Ditinjau)'),
  (5,  'Kartu BLOCKED: Nabila (TUNGGAKAN)',
        (SELECT count(*) FROM hak_akses_kartu_ujian h JOIN siswa sw ON sw.id = h.id_siswa JOIN periode_ujian p ON p.id = h.id_periode_ujian AND p.is_active
          WHERE sw.nama_lengkap = 'Nabila Citra Hasibuan' AND h.status_akses = 'BLOCKED'), 1, 1, '1'),
  (6,  'Kartu TEMPORARY_OVERRIDE: Kevin (DISPENSASI)',
        (SELECT count(*) FROM hak_akses_kartu_ujian h JOIN siswa sw ON sw.id = h.id_siswa JOIN periode_ujian p ON p.id = h.id_periode_ujian AND p.is_active
          WHERE sw.nama_lengkap = 'Kevin Galih Siregar' AND h.status_akses = 'TEMPORARY_OVERRIDE' AND h.batas_waktu_sementara > now()), 1, 1, '1'),
  (7,  'Siswa lain berkartu BLOCKED (untuk dispensasi langsung)',
        (SELECT count(*) FROM hak_akses_kartu_ujian h JOIN siswa sw ON sw.id = h.id_siswa JOIN periode_ujian p ON p.id = h.id_periode_ujian AND p.is_active
          WHERE h.status_akses = 'BLOCKED' AND sw.nama_lengkap <> 'Nabila Citra Hasibuan'), 1, 1000, '>= 1'),
  (8,  'Rapor kelas B berstatus DIAJUKAN',
        (SELECT count(*) FROM rapor_catatan rc JOIN _demo d ON d.id_rombel = rc.id_rombel AND d.id_semester = rc.id_semester AND d.peran = 'B' WHERE rc.status_rapor = 'DIAJUKAN'), 1, 1000, '18'),
  (9,  'Rapor kelas K (K13) berstatus DIAJUKAN',
        (SELECT count(*) FROM rapor_catatan rc JOIN _demo d ON d.id_rombel = rc.id_rombel AND d.id_semester = rc.id_semester AND d.peran = 'K' WHERE rc.status_rapor = 'DIAJUKAN'), 1, 1000, '16'),
  (10, 'Rapor kokurikuler (kelas A dan B)',
        (SELECT count(*) FROM rapor_kokurikuler rk JOIN _demo d ON d.id_rombel = rk.id_rombel AND d.peran IN ('A', 'B')), 1, 1000, '48'),
  (11, 'Rombel kurikulum KM_2025 / K13',
        (SELECT count(*) FROM _rb WHERE tingkat = '10' AND kode_kurikulum = 'KM_2025') * 100 + (SELECT count(*) FROM _rb WHERE tingkat::int >= 11 AND kode_kurikulum = 'K13'), 408, 408, '408 (4 rombel KM_2025 tingkat 10, 8 rombel K13 tingkat 11-12)'),
  (12, 'Periode input nilai (HARIAN, STS, SAS, KOKURIKULER)',
        (SELECT count(*) FROM periode_input_nilai), 4, 100, '>= 4'),
  (13, 'Ekstrakurikuler',          (SELECT count(*) FROM ekstrakurikuler), 6, 100, '>= 6'),
  (14, 'Agenda kalender akademik', (SELECT count(*) FROM schema_yayasan.agenda_kalender), 14, 1000, '>= 14'),
  (15, 'Pengumuman',               (SELECT count(*) FROM schema_yayasan.pengumuman), 9, 1000, '>= 9'),
  (16, 'Pengaduan',                (SELECT count(*) FROM pengaduan), 4, 1000, '>= 4'),
  (17, 'Surat (DRAFT dan DIAJUKAN)', (SELECT count(*) FROM surat_digital WHERE status_surat IN ('DRAFT', 'DIAJUKAN')), 2, 1000, '>= 2'),
  (18, 'Mutasi siswa',            (SELECT count(*) FROM mutasi_siswa), 1, 1000, '>= 1'),
  (19, 'Prestasi siswa',          (SELECT count(*) FROM prestasi_siswa), 4, 1000, '>= 4'),
  (20, 'Inventaris aset',         (SELECT count(*) FROM inventaris_aset WHERE deleted_at IS NULL), 8, 1000, '>= 8'),
  (21, 'Riwayat dispensasi',      (SELECT count(*) FROM riwayat_override_kasir), 1, 1000, '>= 1'),
  (22, 'Buku perpustakaan (yayasan)', (SELECT count(*) FROM schema_yayasan.buku), 12, 10000, '>= 12'),
  (23, 'Pendaftar PPDB (yayasan)',    (SELECT count(*) FROM schema_yayasan.ppdb_pendaftar), 4, 10000, '>= 4'),
  (24, 'Nama unit',               (SELECT count(*) FROM schema_yayasan.unit_jenjang WHERE nama_jenjang = 'Sekolah Demo SIAKAD' AND is_active), 1, 1, '1 ("Sekolah Demo SIAKAD", aktif)'),
  (25, 'Pendaftar PPDB unit demo',    (SELECT count(*) FROM schema_yayasan.ppdb_pendaftar p JOIN schema_yayasan.ppdb_periode r ON r.id = p.id_ppdb_periode
                                         JOIN schema_yayasan.unit_jenjang u ON u.id = r.id_unit_jenjang
                                         WHERE u.kode_jenjang = upper(replace(current_schema(), 'schema_', ''))), 4, 1000, '>= 4'),
  (26, 'Akun global demo aktif (yayasan, superadmin, developer, pustakawan)',
        (SELECT count(*) FROM schema_yayasan.users u
          WHERE u.username IN ('demo.yayasan', 'demo.superadmin', 'demo.developer', 'demo.pustakawan')
            AND u.deleted_at IS NULL AND u.is_active AND u.activated_at IS NOT NULL), 4, 4, '4'),
  (27, 'Cakupan role sistem pada akun demo.*',
        (SELECT count(DISTINCT r.nama_role)
           FROM schema_yayasan.users u
           JOIN schema_yayasan.user_roles ur ON ur.id_user = u.id
           JOIN schema_yayasan.roles r ON r.id = ur.id_role
          WHERE u.deleted_at IS NULL AND u.username LIKE 'demo.%'), 16, 16, '16 (seluruh ROLE_LIST)'),
  (28, 'Siswa kembar nama di schema demo',
        (SELECT count(*) FROM (SELECT nama_lengkap FROM siswa WHERE deleted_at IS NULL GROUP BY nama_lengkap HAVING count(*) > 1) t), 0, 0, '0 (semua unik)'),
  (29, 'Guru kembar nama di schema demo',
        (SELECT count(*) FROM (SELECT nama_lengkap FROM guru WHERE deleted_at IS NULL GROUP BY nama_lengkap HAVING count(*) > 1) t), 0, 0, '0 (semua unik)'),
  (30, 'Guru dan siswa kembar nama',
        (SELECT count(*) FROM guru g JOIN siswa s ON lower(s.nama_lengkap) = lower(g.nama_lengkap)
          WHERE g.deleted_at IS NULL AND s.deleted_at IS NULL), 0, 0, '0'),
  (31, 'Orang tua kembar nama per hubungan',
        (SELECT count(*) FROM (SELECT hubungan, nama_lengkap FROM orang_tua GROUP BY hubungan, nama_lengkap HAVING count(*) > 1) t), 0, 0, '0 (semua unik)'),
  (32, 'Akun demo.* masih bertuliskan (sintetis)',
        (SELECT count(*) FROM schema_yayasan.users WHERE deleted_at IS NULL AND username LIKE 'demo.%' AND nama_lengkap ILIKE '%sintetis%'), 0, 0, '0'),
  (33, 'Akun ortu demo sinkron dengan orang_tua',
        (SELECT count(*) FROM orang_tua o JOIN schema_yayasan.users u ON u.id = o.id_user
          WHERE u.deleted_at IS NULL AND u.username ~ ('^' || lower(replace(current_schema(), 'schema_', '')) || '\.ortu[0-9]{3}$')
            AND u.nama_lengkap = o.nama_lengkap), 5, 1000, '5')
)
SELECT no, pemeriksaan, nilai, harapan, CASE WHEN nilai BETWEEN min AND maks THEN 'OK' ELSE 'PERIKSA' END AS status
FROM x ORDER BY no;
