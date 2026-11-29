-- database/seeds/sintetis/50_penilaian.sql (F1-08, Bayu). Dijalankan pada tiap schema jenjang, SETELAH 10, 20, 30, 40. IDEMPOTEN.
-- Nilai formatif dan sumatif per siswa per pengampu per semester (docs/02_arsitektur/spesifikasi-msbd/10 §2, OVH-K01):
--   penilaian_formatif : 1 nilai per TP                      (8 per siswa per mapel per semester)
--   penilaian_sumatif  : SLM per TP (8) + SAS + STS          (10 per siswa per mapel per semester)
-- Pada skala 1 (1.400 siswa × 14 mapel × 2 semester) ≈ 392.000 baris sumatif dan ≈ 313.000 baris formatif.
-- Sebaran mendekati normal (μ ≈ 78, σ ≈ 9, dibatasi 40-100), ditambah kemampuan dasar per siswa (σ ≈ 5) supaya nilai
-- siswa yang sama berkorelasi antar mapel seperti di Excel. Tidak ada nilai asli.
-- DETERMINISTIK: nilai diturunkan dari md5 kunci baris (bukan random()), jadi sama di tiap laptop dan tiap rencana kueri.
-- Rapor (rapor_intrakurikuler dst.) TIDAK dibuat di sini: dihitung sp_hitung_rapor_rombel (F4-01).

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
CREATE FUNCTION pg_temp.sid(tag text, n bigint) RETURNS uuid LANGUAGE sql STABLE AS
$$ SELECT pg_temp.uid('siakad-sintetis:' || (SELECT jenjang FROM pg_temp._p) || ':' || tag || ':' || n) $$;
-- Bilangan semu 0 <= x < 1 dari kunci teks (deterministik, tidak bergantung urutan eksekusi).
CREATE FUNCTION pg_temp.acak(kunci text) RETURNS float8 LANGUAGE sql IMMUTABLE AS
$$ SELECT ('x' || substr(md5('siakad-sintetis:' || kunci), 1, 8))::bit(32)::bigint / 4294967296.0 $$;
-- ═══════════════════════════════════════════════════════════════════════════════════════════════════════════════

-- Nilai ≈ normal: jumlah 4 acak seragam dikurangi 2 (teorema limit pusat), ×1,73 menormalkan simpangannya ke ≈ 1.
CREATE FUNCTION pg_temp.nilai(kunci text, dasar float8) RETURNS numeric LANGUAGE sql IMMUTABLE AS
$$ SELECT LEAST(100, GREATEST(40, round(78 + dasar + 9 * (pg_temp.acak(kunci || ':1') + pg_temp.acak(kunci || ':2')
                                                         + pg_temp.acak(kunci || ':3') + pg_temp.acak(kunci || ':4') - 2) * 1.73)))::numeric $$;

-- Satu baris per (siswa, pengampu): siswa pada rombel pengampu itu di semester yang sama (melewati rapor mapel yang sudah terkunci agar idempoten setelah riwayat rapor).
CREATE TEMP TABLE _sp AS
SELECT ps.id_siswa, pm.id AS id_pengampu, pm.id_semester, pm.id_mata_pelajaran, k.tingkat, s.tgl_mulai,
       -- kemampuan dasar siswa: normal ≈ (0, 5)
       5 * 1.73 * (pg_temp.acak(ps.id_siswa::text || ':a') + pg_temp.acak(ps.id_siswa::text || ':b')
                 + pg_temp.acak(ps.id_siswa::text || ':c') + pg_temp.acak(ps.id_siswa::text || ':d') - 2) AS dasar
FROM pengampu_mapel pm
JOIN rombel r ON r.id = pm.id_rombel
JOIN kelas k ON k.id = r.id_kelas
JOIN semester s ON s.id = pm.id_semester
JOIN penempatan_siswa ps ON ps.id_rombel = pm.id_rombel AND ps.status = 'AKTIF'
WHERE NOT EXISTS (
  SELECT 1 FROM rapor_intrakurikuler ri
  WHERE ri.id_siswa = ps.id_siswa AND ri.id_semester = pm.id_semester
    AND ri.id_mata_pelajaran = pm.id_mata_pelajaran AND ri.is_locked
);
CREATE INDEX ON _sp (id_mata_pelajaran, tingkat);

-- TP per (mapel, tingkat), dengan lingkup materinya.
CREATE TEMP TABLE _tp AS
SELECT id AS id_tp, id_lingkup_materi, id_mata_pelajaran, tingkat, urutan FROM tujuan_pembelajaran
WHERE id_rombel IS NULL AND id_guru_pembuat IS NULL;
CREATE INDEX ON _tp (id_mata_pelajaran, tingkat);

-- ON CONFLICT DO NOTHING tanpa target: unique index NULLS NOT DISTINCT (ux_penilaian_*_sel, KEP-03) ikut menjaga idempotensi.
INSERT INTO penilaian_formatif (id, id_siswa, id_pengampu, id_tujuan_pembelajaran, id_semester, nilai, teknik_penilaian, tanggal_penilaian)
SELECT pg_temp.uid('formatif:' || x.id_siswa || ':' || x.id_pengampu || ':' || t.id_tp),
       x.id_siswa, x.id_pengampu, t.id_tp, x.id_semester,
       pg_temp.nilai('f:' || x.id_siswa || ':' || x.id_pengampu || ':' || t.id_tp, x.dasar), 'KUIS',
       x.tgl_mulai + 14 + (t.urutan * 9) + (floor(pg_temp.acak('tf:' || x.id_siswa || t.id_tp) * 5))::int
FROM _sp x
JOIN _tp t ON t.id_mata_pelajaran = x.id_mata_pelajaran AND t.tingkat = x.tingkat
ON CONFLICT DO NOTHING;

INSERT INTO penilaian_sumatif (id, id_siswa, id_pengampu, id_lingkup_materi, id_tujuan_pembelajaran, id_semester, jenis_sumatif, teknik, nilai, tanggal_penilaian)
SELECT pg_temp.uid('slm:' || x.id_siswa || ':' || x.id_pengampu || ':' || t.id_tp),
       x.id_siswa, x.id_pengampu, t.id_lingkup_materi, t.id_tp, x.id_semester, 'SLM',
       CASE WHEN pg_temp.acak('tk:' || x.id_siswa || t.id_tp) < 0.8 THEN 'TES' ELSE 'NON_TES' END,
       pg_temp.nilai('s:' || x.id_siswa || ':' || x.id_pengampu || ':' || t.id_tp, x.dasar),
       x.tgl_mulai + 21 + (t.urutan * 9) + (floor(pg_temp.acak('ts:' || x.id_siswa || t.id_tp) * 5))::int
FROM _sp x
JOIN _tp t ON t.id_mata_pelajaran = x.id_mata_pelajaran AND t.tingkat = x.tingkat
ON CONFLICT DO NOTHING;

-- STS (sekitar bulan ke-3) dan SAS (akhir semester): tanpa lingkup materi dan TP (CHECK ck_sumatif_konsistensi).
INSERT INTO penilaian_sumatif (id, id_siswa, id_pengampu, id_lingkup_materi, id_tujuan_pembelajaran, id_semester, jenis_sumatif, teknik, nilai, tanggal_penilaian)
SELECT pg_temp.uid(j.jenis || ':' || x.id_siswa || ':' || x.id_pengampu),
       x.id_siswa, x.id_pengampu, NULL, NULL, x.id_semester, j.jenis, 'TES',
       pg_temp.nilai(j.jenis || ':' || x.id_siswa || ':' || x.id_pengampu, x.dasar),
       x.tgl_mulai + j.hari
FROM _sp x, (VALUES ('STS', 75), ('SAS', 150)) AS j(jenis, hari)
ON CONFLICT DO NOTHING;

-- Nilai & sikap Kurikulum 2013 (K13) untuk rombel berkurikulum K13 (mis. kelas 11-12 SMA/SMKTR/SMKBM).
CREATE TEMP TABLE _sp_k13 AS
SELECT x.id_siswa, x.id_pengampu, x.id_semester, x.dasar
FROM _sp x
JOIN pengampu_mapel pm ON pm.id = x.id_pengampu
JOIN rombel r ON r.id = pm.id_rombel
JOIN schema_yayasan.kurikulum ku ON ku.id = r.id_kurikulum AND ku.jenis_penilaian = 'K13'
JOIN mata_pelajaran mp ON mp.id = x.id_mata_pelajaran
JOIN siswa sw ON sw.id = x.id_siswa
WHERE mp.untuk_agama IS NULL OR mp.untuk_agama = sw.agama;

INSERT INTO penilaian_k13 (id, id_siswa, id_pengampu, id_semester, aspek, jenis, urutan, nilai)
SELECT pg_temp.uid('k13:' || x.id_siswa || ':' || x.id_pengampu || ':' || k.aspek || ':' || k.jenis || ':' || k.urutan),
       x.id_siswa, x.id_pengampu, x.id_semester, k.aspek, k.jenis, k.urutan,
       pg_temp.nilai('k13:' || x.id_siswa || ':' || x.id_pengampu || ':' || k.jenis || ':' || k.urutan, x.dasar)
FROM _sp_k13 x,
     (VALUES
       ('PENGETAHUAN',  'HARIAN',     1),
       ('PENGETAHUAN',  'HARIAN',     2),
       ('PENGETAHUAN',  'HARIAN',     3),
       ('PENGETAHUAN',  'PTS',        1),
       ('PENGETAHUAN',  'PAS',        1),
       ('KETERAMPILAN', 'PRAKTIK',    1),
       ('KETERAMPILAN', 'PRODUK',     1),
       ('KETERAMPILAN', 'PROYEK',     1),
       ('KETERAMPILAN', 'PORTOFOLIO', 1)
     ) AS k(aspek, jenis, urutan)
ON CONFLICT DO NOTHING;

INSERT INTO rapor_sikap_k13 (id, id_siswa, id_semester, predikat_spiritual, deskripsi_spiritual, predikat_sosial, deskripsi_sosial)
SELECT pg_temp.uid('sikap-k13:' || sk.id_siswa || ':' || sk.id_semester),
       sk.id_siswa,
       sk.id_semester,
       CASE WHEN pg_temp.acak('sikap-sp:' || sk.id_siswa || ':' || sk.id_semester) < 0.35 THEN 'SB' ELSE 'B' END,
       CASE WHEN pg_temp.acak('sikap-sp:' || sk.id_siswa || ':' || sk.id_semester) < 0.35
            THEN 'Sangat baik dalam berdoa sebelum dan sesudah belajar, menjalankan ibadah sesuai agama yang dianut, serta bersyukur atas nikmat yang diberikan.'
            ELSE 'Baik dalam berdoa sebelum dan sesudah belajar serta taat menjalankan ibadah sesuai agama yang dianut.'
       END,
       CASE WHEN pg_temp.acak('sikap-so:' || sk.id_siswa || ':' || sk.id_semester) < 0.35 THEN 'SB' ELSE 'B' END,
       CASE WHEN pg_temp.acak('sikap-so:' || sk.id_siswa || ':' || sk.id_semester) < 0.35
            THEN 'Sangat baik dalam bersikap jujur, disiplin, bertanggung jawab, santun, peduli, dan percaya diri dalam berinteraksi di lingkungan sekolah.'
            ELSE 'Baik dalam bersikap disiplin, bertanggung jawab, santun, serta mampu bekerja sama dengan teman di lingkungan sekolah.'
       END
FROM (
  SELECT DISTINCT ps.id_siswa, r.id_semester
  FROM penempatan_siswa ps
  JOIN rombel r ON r.id = ps.id_rombel
  JOIN schema_yayasan.kurikulum ku ON ku.id = r.id_kurikulum AND ku.jenis_penilaian = 'K13'
  WHERE ps.status = 'AKTIF'
    AND NOT EXISTS (
      SELECT 1 FROM rapor_sikap_k13 rs
      WHERE rs.id_siswa = ps.id_siswa AND rs.id_semester = r.id_semester AND rs.is_locked
    )
    AND NOT EXISTS (
      SELECT 1 FROM rapor_catatan rc
      WHERE rc.id_siswa = ps.id_siswa AND rc.id_semester = r.id_semester AND rc.is_locked
    )
) sk
ON CONFLICT DO NOTHING;

ANALYZE penilaian_formatif;
ANALYZE penilaian_sumatif;
ANALYZE penilaian_k13;
ANALYZE rapor_sikap_k13;
