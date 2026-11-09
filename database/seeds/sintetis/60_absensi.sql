-- database/seeds/sintetis/60_absensi.sql (F1-08, Bayu). Dijalankan pada tiap schema jenjang, SETELAH 10, 20, 30. IDEMPOTEN.
-- Absensi harian: 100 hari sekolah (Senin-Jumat) per semester dari tanggal mulai semester = 200 hari per siswa per tahun
-- (docs/02_arsitektur/spesifikasi-msbd/10 §2: 1.400 × 200 = 280.000 baris pada skala 1). Sebaran status: HADIR 92%, SAKIT 3%,
-- IZIN 3%, ALPHA 2%. Pencatat = wali kelas rombel. Rekap bulanan dihitung dari baris harian.
-- Tanggal hanya untuk uji beban: hari pada semester yang belum berjalan pun diisi.
-- DETERMINISTIK: status dan jam diturunkan dari md5 kunci baris (bukan random()).

-- ═══ BLOK UMUM (sama di tiap berkas sintetis) ═══════════════════════════════════════════════════════════════════
DO $$ BEGIN
  IF coalesce(current_setting('seed.lingkungan', true), '') NOT IN ('dev', 'uji') THEN
    RAISE EXCEPTION 'Seed sintetis hanya boleh dijalankan dengan seed.lingkungan = dev atau uji';
  END IF;
  -- Lebar nomor pada username dan kode (lpad memotong angka yang lebih panjang) menyisakan skala sampai 30 (8.400 siswa per jenjang, nomor siswa 4 digit).
  IF coalesce(nullif(current_setting('seed.skala', true), ''), '1')::int NOT BETWEEN 1 AND 30 THEN
    RAISE EXCEPTION 'seed.skala harus 1 sampai 30';
  END IF;
END $$;
-- UUID deterministik yang sah menurut RFC 4122 (bit versi 4 dan varian 8): lolos @IsUUID() dan ParseUUIDPipe di API.
CREATE FUNCTION pg_temp.uid(kunci text) RETURNS uuid LANGUAGE sql IMMUTABLE AS
$$ SELECT overlay(overlay(md5(kunci) placing '4' from 13) placing '8' from 17)::uuid $$;
CREATE TEMP TABLE _p AS
SELECT upper(replace(current_schema(), 'schema_', '')) AS jenjang,
       lower(replace(current_schema(), 'schema_', '')) AS kode,
       greatest(1, coalesce(nullif(current_setting('seed.skala', true), ''), '1')::int) AS skala;
CREATE FUNCTION pg_temp.acak(kunci text) RETURNS float8 LANGUAGE sql IMMUTABLE AS
$$ SELECT ('x' || substr(md5('siakad-sintetis:' || kunci), 1, 8))::bit(32)::bigint / 4294967296.0 $$;
-- ═══════════════════════════════════════════════════════════════════════════════════════════════════════════════

-- 100 hari sekolah pertama tiap semester.
CREATE TEMP TABLE _hari AS
SELECT s.id AS id_semester, g.t::date AS tanggal, row_number() OVER (PARTITION BY s.id ORDER BY g.t) AS urut
FROM semester s
CROSS JOIN LATERAL generate_series(s.tgl_mulai, s.tgl_selesai, interval '1 day') AS g(t)
WHERE extract(isodow FROM g.t) < 6;
DELETE FROM _hari WHERE urut > 100;

INSERT INTO absensi_harian (id, id_siswa, id_rombel, id_guru_pencatat, tanggal, status_kehadiran, jam_masuk, jam_pulang)
SELECT pg_temp.uid('absensi:' || ps.id_siswa || ':' || h.tanggal), ps.id_siswa, ps.id_rombel, r.id_wali_kelas, h.tanggal,
       st.status,
       CASE WHEN st.status = 'HADIR' THEN '07:' || lpad((floor(pg_temp.acak('jm:' || ps.id_siswa || h.tanggal) * 31))::int::text, 2, '0') END,
       CASE WHEN st.status = 'HADIR' THEN '13:' || lpad((floor(pg_temp.acak('jp:' || ps.id_siswa || h.tanggal) * 30))::int::text, 2, '0') END
FROM penempatan_siswa ps
JOIN rombel r ON r.id = ps.id_rombel
JOIN _hari h ON h.id_semester = r.id_semester
CROSS JOIN LATERAL (SELECT CASE
    WHEN x < 0.92 THEN 'HADIR' WHEN x < 0.95 THEN 'SAKIT' WHEN x < 0.98 THEN 'IZIN' ELSE 'ALPHA' END AS status
  FROM (SELECT pg_temp.acak('ab:' || ps.id_siswa || h.tanggal) AS x) q) st
WHERE ps.status = 'AKTIF'
ON CONFLICT DO NOTHING;

-- Rekap per siswa per semester per bulan kalender.
INSERT INTO rekap_absensi_bulanan (id, id_siswa, id_rombel, id_semester, bulan, tahun, total_hadir, total_sakit, total_izin, total_alpha,
                                   total_hari_efektif, persentase_kehadiran)
SELECT pg_temp.uid('rekap:' || a.id_siswa || ':' || r.id_semester || ':' || extract(year FROM a.tanggal) || '-' || extract(month FROM a.tanggal)),
       a.id_siswa, a.id_rombel, r.id_semester, extract(month FROM a.tanggal)::int, extract(year FROM a.tanggal)::int,
       count(*) FILTER (WHERE a.status_kehadiran = 'HADIR'), count(*) FILTER (WHERE a.status_kehadiran = 'SAKIT'),
       count(*) FILTER (WHERE a.status_kehadiran = 'IZIN'),  count(*) FILTER (WHERE a.status_kehadiran = 'ALPHA'),
       count(*), round(100.0 * count(*) FILTER (WHERE a.status_kehadiran = 'HADIR') / count(*), 2)
FROM absensi_harian a
JOIN rombel r ON r.id = a.id_rombel
GROUP BY a.id_siswa, a.id_rombel, r.id_semester, extract(year FROM a.tanggal), extract(month FROM a.tanggal)
ON CONFLICT DO NOTHING;

ANALYZE absensi_harian;
