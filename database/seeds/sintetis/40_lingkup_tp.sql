-- database/seeds/sintetis/40_lingkup_tp.sql (F1-08, Bayu). Dijalankan pada tiap schema jenjang, SETELAH 10. IDEMPOTEN.
-- Lingkup materi dan tujuan pembelajaran (TP) terpusat (id_rombel NULL, id_guru_pembuat NULL) per mapel per tingkat:
-- 4 lingkup materi × 2 TP = 8 TP per (mapel, tingkat), sesuai volume docs/02_arsitektur/spesifikasi-msbd/10 §2 (8 TP + SAS + STS).
-- Teks generik berbasis nama mapel, bukan kurikulum resmi. Mapel kejuruan SMK hanya untuk kelas dengan program yang sama.
-- Tiap lingkup materi memuat TP-nya sendiri, jadi sumatif per TP (trigger trg_sumatif_isi_lm, D17) selalu menemukan lingkup materi.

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
-- ═══════════════════════════════════════════════════════════════════════════════════════════════════════════════

-- (mapel, tingkat) yang berlaku. Nomor urut mapel = urutan_rapor, nomor tingkat = tingkat numerik.
CREATE TEMP TABLE _mt AS
SELECT m.id AS id_mapel, m.nama_mapel, m.urutan_rapor AS m, k.tingkat, k.fase
FROM mata_pelajaran m
JOIN (SELECT DISTINCT tingkat, fase, program_keahlian FROM kelas) k
  ON m.program_keahlian IS NULL OR m.program_keahlian = k.program_keahlian
GROUP BY m.id, m.nama_mapel, m.urutan_rapor, k.tingkat, k.fase;

INSERT INTO lingkup_materi (id, id_mata_pelajaran, kode_lm, nama_lingkup_materi, urutan, tingkat)
SELECT pg_temp.sid('lm', (x.m * 100 + x.tingkat::int) * 10 + lm.n), x.id_mapel, 'LM' || lm.n,
       'Lingkup Materi ' || lm.n || ' ' || x.nama_mapel || ' kelas ' || x.tingkat, lm.n, x.tingkat
FROM _mt x, generate_series(1, 4) AS lm(n)
ON CONFLICT (id) DO NOTHING;

INSERT INTO tujuan_pembelajaran (id, id_mata_pelajaran, id_lingkup_materi, id_guru_pembuat, id_rombel, kode_tp, deskripsi_tp, urutan, tingkat, fase)
SELECT pg_temp.sid('tp', ((x.m * 100 + x.tingkat::int) * 10 + lm.n) * 10 + tp.n), x.id_mapel,
       pg_temp.sid('lm', (x.m * 100 + x.tingkat::int) * 10 + lm.n), NULL, NULL,
       'TP' || lm.n || '.' || tp.n,
       'Peserta didik mampu menunjukkan penguasaan ' || lower(x.nama_mapel) || ' pada lingkup materi ' || lm.n || ' bagian ' || tp.n,
       (lm.n - 1) * 2 + tp.n, x.tingkat, x.fase
FROM _mt x, generate_series(1, 4) AS lm(n), generate_series(1, 2) AS tp(n)
ON CONFLICT (id) DO NOTHING;
