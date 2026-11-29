-- database/seeds/sintetis/86_perpustakaan.sql (Gelombang 3 S2 / F3-04, Bayu).
-- Dijalankan SEKALI pada schema_yayasan SETELAH seed jenjang & 85_multi_unit.sql, SEBELUM 90_aktivasi_demo.sql. IDEMPOTEN.
-- Isi (khusus dev/uji, 100% deterministik & fiktif):
--   1. Akun demo global `pustakawan` (role PUSTAKAWAN, jenjang NULL = lintas seluruh unit yayasan; sandi Siakad#Dev2026).
--   2. 12 judul buku awal lintas jenjang SD–SMK pada 10 kategori DDC (40_kategori_buku.sql).
--   3. 36 eksemplar fisik (`PERPUS-0001-01` s.d. `PERPUS-0012-03`); stok `jumlah_eksemplar` & `jumlah_tersedia`
--      disinkronkan otomatis oleh trigger `trg_sinkron_jumlah_buku`.
--   4. 6 transaksi peminjaman lintas jenjang (2 DIPINJAM aktif, 1 DIPINJAM terlambat untuk uji denda & blokir bebas
--      pustaka, 2 DIKEMBALIKAN tepat waktu, 1 DIKEMBALIKAN terlambat dengan denda Rp3.000).
-- DILARANG dipakai di produksi: berkas ini menolak jalan tanpa seed.lingkungan = dev atau uji.
DO $$ BEGIN
  IF coalesce(current_setting('seed.lingkungan', true), '') NOT IN ('dev', 'uji') THEN
    RAISE EXCEPTION 'Seed sintetis hanya boleh dijalankan dengan seed.lingkungan = dev atau uji';
  END IF;
END $$;

-- UUID deterministik yang sah menurut RFC 4122 (bit versi 4 dan varian 8): lolos @IsUUID() dan ParseUUIDPipe di API.
CREATE FUNCTION pg_temp.uid(kunci text) RETURNS uuid LANGUAGE sql IMMUTABLE AS
$$ SELECT overlay(overlay(md5(kunci) placing '4' from 13) placing '8' from 17)::uuid $$;

-- ─── 1. Akun demo global `pustakawan` (role PUSTAKAWAN, jenjang NULL) ──────────────────────────────────────────
INSERT INTO schema_yayasan.users (id, username, nama_lengkap, password_hash, auth_provider, is_active)
VALUES (
  pg_temp.uid('siakad-sintetis:global:user:pustakawan'),
  'pustakawan',
  'Rina Mardiana (Pustakawan Yayasan)',
  '$2b$10$u/0uNRdFJyCngqd15bUFu.PQUxMSx29T2tb5G9p3TD2EddTw0tp8S',
  'LOCAL',
  true
)
ON CONFLICT DO NOTHING;

INSERT INTO schema_yayasan.user_roles (id_user, id_role, id_unit_jenjang)
SELECT u.id, r.id, NULL
FROM schema_yayasan.users u
JOIN schema_yayasan.roles r ON r.nama_role = 'PUSTAKAWAN'
WHERE u.username = 'pustakawan' AND u.deleted_at IS NULL
ON CONFLICT (id_user, id_role, id_unit_jenjang) DO NOTHING;

-- ─── 2. Katalog buku awal (12 judul sintetis lintas jenjang SD–SMK) ────────────────────────────────────────────
INSERT INTO schema_yayasan.buku (id, id_kategori, isbn, judul, pengarang, penerbit, tahun_terbit, lokasi_rak)
SELECT
  pg_temp.uid('siakad-sintetis:perpus:buku:' || b.kode_buku),
  k.id,
  b.isbn,
  b.judul,
  b.pengarang,
  b.penerbit,
  b.tahun_terbit,
  b.lokasi_rak
FROM (VALUES
  ('0001', '000', '978-602-9900-01-1', 'Dasar Informatika dan Literasi Digital',          'Budi Santoso',       'Pustaka Bina Taruna', 2025, 'RAK-A1'),
  ('0002', '100', '978-602-9900-02-8', 'Pendidikan Karakter dan Etika Pelajar',           'Ratna Dewi',         'Pustaka Bina Taruna', 2024, 'RAK-A2'),
  ('0003', '200', '978-602-9900-03-5', 'Pendidikan Agama Islam dan Budi Pekerti',         'Ahmad Fauzi',        'Cahaya Ilmu Nusantara', 2024, 'RAK-B1'),
  ('0004', '300', '978-602-9900-04-2', 'Pendidikan Pancasila untuk SMP dan MTs',          'Siti Aminah',        'Pustaka Bina Taruna', 2025, 'RAK-B2'),
  ('0005', '400', '978-602-9900-05-9', 'Kamus Praktis Bahasa Indonesia dan Inggris',      'Tim Bahasa Yayasan', 'Cahaya Ilmu Nusantara', 2023, 'RAK-C1'),
  ('0006', '500', '978-602-9900-06-6', 'Matematika Dasar Sekolah Dasar Kelas 4-6',        'Hendra Wijaya',      'Pustaka Bina Taruna', 2025, 'RAK-D1'),
  ('0007', '500', '978-602-9900-07-3', 'Fisika dan Kimia Terpadu SMA',                    'Dian Kusuma',        'Cahaya Ilmu Nusantara', 2024, 'RAK-D2'),
  ('0008', '600', '978-602-9900-08-0', 'Teknik Jaringan Komputer dan Telekomunikasi',     'Rizky Pratama',      'Lentera Vokasi',       2025, 'RAK-E1'),
  ('0009', '600', '978-602-9900-09-7', 'Akuntansi Dasar dan Administrasi Bisnis SMK',     'Nadia Putri',        'Lentera Vokasi',       2025, 'RAK-E2'),
  ('0010', '700', '978-602-9900-10-3', 'Seni Budaya Nusantara dan Pendidikan Jasmani',    'Agus Salim',         'Pustaka Bina Taruna', 2023, 'RAK-F1'),
  ('0011', '800', '978-602-9900-11-0', 'Antologi Cerpen Remaja Sumatera Utara',           'Maya Sari',          'Cahaya Ilmu Nusantara', 2024, 'RAK-G1'),
  ('0012', '900', '978-602-9900-12-7', 'Atlas Geografi dan Sejarah Perjuangan Indonesia', 'Wahyu Hidayat',      'Pustaka Bina Taruna', 2024, 'RAK-H1')
) AS b(kode_buku, kode_kategori, isbn, judul, pengarang, penerbit, tahun_terbit, lokasi_rak)
JOIN schema_yayasan.kategori_buku k ON k.kode_kategori = b.kode_kategori
ON CONFLICT (id) DO NOTHING;

-- ─── 3. Eksemplar buku fisik (36 eksemplar: 3 per judul; 1 eksemplar RUSAK pada buku 0010) ────────────────────
INSERT INTO schema_yayasan.eksemplar_buku (id, id_buku, kode_eksemplar, kondisi, status)
SELECT
  pg_temp.uid('siakad-sintetis:perpus:eksemplar:PERPUS-' || b.kode_buku || '-' || lpad(n::text, 2, '0')),
  pg_temp.uid('siakad-sintetis:perpus:buku:' || b.kode_buku),
  'PERPUS-' || b.kode_buku || '-' || lpad(n::text, 2, '0'),
  CASE
    WHEN b.kode_buku = '0010' AND n = 3 THEN 'RUSAK_BERAT'
    WHEN b.kode_buku IN ('0005', '0011') AND n = 2 THEN 'RUSAK_RINGAN'
    ELSE 'BAIK'
  END,
  CASE
    WHEN b.kode_buku = '0010' AND n = 3 THEN 'RUSAK'
    ELSE 'TERSEDIA'
  END
FROM (VALUES
  ('0001'), ('0002'), ('0003'), ('0004'), ('0005'), ('0006'),
  ('0007'), ('0008'), ('0009'), ('0010'), ('0011'), ('0012')
) AS b(kode_buku)
CROSS JOIN generate_series(1, 3) AS n
WHERE EXISTS (SELECT 1 FROM schema_yayasan.buku bk WHERE bk.id = pg_temp.uid('siakad-sintetis:perpus:buku:' || b.kode_buku))
ON CONFLICT (kode_eksemplar) DO NOTHING;

-- ─── 4. Contoh sirkulasi peminjaman lintas jenjang (6 transaksi sintetis) ──────────────────────────────────────
-- Dicocokkan ke user hasil seed jenjang/multi-unit agar tetap aman bila `--jenjang` hanya menjalankan sebagian unit.
INSERT INTO schema_yayasan.peminjaman (
  id, id_peminjam, id_unit_jenjang, id_eksemplar, id_petugas_pinjam, id_petugas_kembali,
  tgl_pinjam, tgl_wajib_kembali, tgl_kembali, status_peminjaman, denda, catatan
)
SELECT
  pg_temp.uid('siakad-sintetis:perpus:peminjaman:' || t.kode_trx),
  u.id,
  uj.id,
  e.id,
  pt.id,
  CASE WHEN t.tgl_kembali IS NOT NULL THEN pt.id ELSE NULL END,
  t.tgl_pinjam,
  t.tgl_wajib_kembali,
  t.tgl_kembali,
  t.status_peminjaman,
  t.denda,
  t.catatan
FROM (VALUES
  -- 2 pinjaman aktif belum jatuh tempo (blokir bebas pustaka, belum denda)
  ('TRX-01', 'smp.s0004',   'SMP',   'PERPUS-0001-03', DATE '2026-11-26', DATE '2026-12-03', NULL::date,        'DIPINJAM',     0.00::numeric,    'Pinjaman reguler 7 hari (aktif)'),
  ('TRX-02', 'guru.lintas', 'SMA',   'PERPUS-0007-03', DATE '2026-11-25', DATE '2026-12-02', NULL::date,        'DIPINJAM',     0.00::numeric,    'Pinjaman bahan ajar guru lintas jenjang'),
  -- 1 pinjaman aktif lewat jatuh tempo (uji hitung denda otomatis saat pengembalian & peringatan bebas pustaka)
  ('TRX-03', 'sma.s0004',   'SMA',   'PERPUS-0003-03', DATE '2026-11-10', DATE '2026-11-17', NULL::date,        'DIPINJAM',     0.00::numeric,    'Melewati batas kembali untuk uji denda otomatis'),
  -- 2 riwayat dikembalikan tepat waktu (bebas pustaka = true)
  ('TRX-04', 'sd.s0004',    'SD',    'PERPUS-0006-02', DATE '2026-11-02', DATE '2026-11-09', DATE '2026-11-08', 'DIKEMBALIKAN', 0.00::numeric,    'Dikembalikan tepat waktu dalam kondisi baik'),
  ('TRX-05', 'smktr.s0004', 'SMKTR', 'PERPUS-0008-02', DATE '2026-11-04', DATE '2026-11-11', DATE '2026-11-11', 'DIKEMBALIKAN', 0.00::numeric,    'Dikembalikan sesuai jadwal'),
  -- 1 riwayat dikembalikan terlambat 3 hari dengan denda Rp3.000 (Rp1.000/hari; status akhir DIKEMBALIKAN sesuai service)
  ('TRX-06', 'mts.s0004',   'MTS',   'PERPUS-0004-02', DATE '2026-10-20', DATE '2026-10-27', DATE '2026-10-30', 'DIKEMBALIKAN', 3000.00::numeric, 'Terlambat 3 hari, denda telah dilunasi')
) AS t(kode_trx, username, kode_jenjang, kode_eksemplar, tgl_pinjam, tgl_wajib_kembali, tgl_kembali, status_peminjaman, denda, catatan)
JOIN schema_yayasan.users u ON u.username = t.username AND u.deleted_at IS NULL
JOIN schema_yayasan.unit_jenjang uj ON uj.kode_jenjang = t.kode_jenjang
JOIN schema_yayasan.eksemplar_buku e ON e.kode_eksemplar = t.kode_eksemplar
LEFT JOIN schema_yayasan.users pt ON pt.username = 'pustakawan' AND pt.deleted_at IS NULL
ON CONFLICT (id) DO NOTHING;

-- Sinkronkan status eksemplar menjadi DIPINJAM hanya untuk eksemplar yang benar-benar sedang dipinjam aktif;
-- trigger `trg_sinkron_jumlah_buku` otomatis memperbarui `buku.jumlah_eksemplar` dan `buku.jumlah_tersedia`.
UPDATE schema_yayasan.eksemplar_buku e
SET status = 'DIPINJAM', updated_at = now()
WHERE e.status = 'TERSEDIA'
  AND EXISTS (
    SELECT 1 FROM schema_yayasan.peminjaman p
    WHERE p.id_eksemplar = e.id AND p.status_peminjaman = 'DIPINJAM'
  );
