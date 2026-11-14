-- database/seeds/sintetis/75_ujian.sql (F4-07 bagian kartu, Bayu, sprint Putaran 5). Dijalankan pada tiap schema jenjang, SETELAH
-- 10, 20, 30, 65, 70 (butuh semester aktif, penempatan siswa, ruangan, pengampu, tagihan SPP) dan SETELAH db:deploy (butuh
-- 15_jadwal.sql: sp_generate_penempatan, sp_umumkan_penempatan; 10_kasir_kartu.sql: sp_generate_hak_akses). IDEMPOTEN.
-- Isi:
--   1. Satu periode_ujian AKTIF di semester aktif: PTS ganjil.
--      SEMENTARA: kalender ujian sekolah belum diterima (PREREQUISITES_AND_ASSETS.md §2 butir 7). Tanggal 9-20 November 2026 dipilih
--      supaya tunggakan (tagihan SPP jatuh tempo sampai tgl_mulai, API_AND_DB_LOGIC.md §3.1) hanya mencakup Juli-Oktober, yang
--      di seed 70_keuangan sebagian besar LUNAS. Dengan tanggal sesudah 10 November, SPP November (belum dibayar siapa pun di seed)
--      ikut dihitung dan semua siswa terblokir, sehingga demo tidak bisa menunjukkan kartu reguler.
--   2. Dua sesi ujian (07.30-09.30, 10.00-12.00).
--   3. Ruang ujian = semua ruangan jenjang itu, kapasitas_ujian = kapasitas ruangan (trg_ruang_ujian_valid melarang lebih).
--   4. Jadwal ujian per kelompok (tingkat, program_keahlian): tiap mapel yang diampu di kelompok itu diberi satu tanggal kerja dan
--      satu sesi berurutan. Mapel yang tidak muat di rentang periode dilaporkan lewat NOTICE.
--   5. sp_generate_penempatan (CAMPUR) + sp_umumkan_penempatan: nomor peserta, ruang, dan kursi. Tanpa ini GET /ujian/kartu/cetak 409.
--   6. sp_generate_hak_akses: evaluasi kartu semua siswa aktif (BLOCKED atau REGULAR_UNLOCKED menurut tunggakan).
-- Idempoten: periode memakai uid deterministik; sesi, ruang, dan jadwal dilewati bila sudah ada; penempatan dilewati bila sudah
-- DIUMUMKAN; evaluasi kartu aman diulang.

-- ═══ BLOK UMUM (sama di tiap berkas sintetis) ════════════════════════════════════════════════════════════════════════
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
-- ═════════════════════════════════════════════════════════════════════════════════════════════════════════════════════

-- 1. Periode ujian aktif.
INSERT INTO periode_ujian (id, id_semester, jenis_ujian, tgl_mulai, tgl_selesai, is_active)
SELECT pg_temp.uid('siakad-sintetis:' || p.jenjang || ':periode_ujian:PTS:' || s.id), s.id, 'PTS',
       DATE '2026-11-09', DATE '2026-11-20', true
FROM _p p, semester s
WHERE s.is_active
ON CONFLICT (id) DO NOTHING;

CREATE TEMP TABLE _pu AS
SELECT pu.* FROM periode_ujian pu, _p p, semester s
WHERE s.is_active AND pu.id = pg_temp.uid('siakad-sintetis:' || p.jenjang || ':periode_ujian:PTS:' || s.id);

-- 2. Sesi ujian.
INSERT INTO sesi_ujian (id, id_periode_ujian, no_sesi, jam_mulai, jam_selesai)
SELECT pg_temp.uid('siakad-sintetis:sesi_ujian:' || pu.id || ':' || x.no), pu.id, x.no, x.mulai, x.selesai
FROM _pu pu
CROSS JOIN (VALUES (1, TIME '07:30', TIME '09:30'), (2, TIME '10:00', TIME '12:00')) AS x(no, mulai, selesai)
ON CONFLICT (id_periode_ujian, no_sesi) DO NOTHING;

-- 3. Ruang ujian: semua ruangan yang punya kapasitas, diurutkan kode.
INSERT INTO ruang_ujian (id, id_periode_ujian, id_ruangan, kapasitas_ujian, urutan)
SELECT pg_temp.uid('siakad-sintetis:ruang_ujian:' || pu.id || ':' || r.id), pu.id, r.id, r.kapasitas,
       (row_number() OVER (ORDER BY r.kode_ruangan))::smallint
FROM _pu pu
JOIN ruangan r ON coalesce(r.kapasitas, 0) > 0
ON CONFLICT (id_periode_ujian, id_ruangan) DO NOTHING;

-- 4. Jadwal ujian per kelompok (tingkat, program_keahlian). Slot = (tanggal kerja, sesi) berurutan.
WITH kelompok AS (
  SELECT DISTINCT k.tingkat, k.program_keahlian, pm.id_mata_pelajaran
  FROM rombel r
  JOIN semester s ON s.id = r.id_semester AND s.is_active
  JOIN kelas k ON k.id = r.id_kelas
  JOIN pengampu_mapel pm ON pm.id_rombel = r.id AND pm.is_active
), urut AS (
  SELECT kl.*, row_number() OVER (PARTITION BY kl.tingkat, kl.program_keahlian ORDER BY kl.id_mata_pelajaran) AS n
  FROM kelompok kl
), slot AS (
  SELECT row_number() OVER (ORDER BY d, su.no_sesi) AS n, d::date AS tanggal, su.id AS id_sesi
  FROM _pu pu
  CROSS JOIN generate_series(pu.tgl_mulai, pu.tgl_selesai, interval '1 day') AS d
  JOIN sesi_ujian su ON su.id_periode_ujian = pu.id
  WHERE extract(isodow FROM d) < 6
)
INSERT INTO jadwal_ujian (id, id_periode_ujian, id_sesi_ujian, tanggal, id_mata_pelajaran, tingkat, program_keahlian)
SELECT pg_temp.uid('siakad-sintetis:jadwal_ujian:' || pu.id || ':' || u.tingkat || ':' || coalesce(u.program_keahlian, '-') || ':'
                   || u.id_mata_pelajaran),
       pu.id, sl.id_sesi, sl.tanggal, u.id_mata_pelajaran, u.tingkat, u.program_keahlian
FROM urut u
JOIN slot sl ON sl.n = u.n
CROSS JOIN _pu pu
WHERE NOT EXISTS (SELECT 1 FROM jadwal_ujian j
                  WHERE j.id_periode_ujian = pu.id AND j.tingkat = u.tingkat
                    AND coalesce(j.program_keahlian, '') = coalesce(u.program_keahlian, '')
                    AND j.id_mata_pelajaran = u.id_mata_pelajaran)
ON CONFLICT (id) DO NOTHING;

-- 5 dan 6. Penempatan, pengumuman, dan evaluasi kartu.
DO $$
DECLARE
  v_pu periode_ujian;
  v_kursi integer;
  v_peserta integer;
  v_tak_muat integer;
  v_n integer;
BEGIN
  SELECT pu.* INTO v_pu FROM periode_ujian pu WHERE pu.id = (SELECT id FROM _pu);
  IF NOT FOUND THEN
    RAISE NOTICE '75_ujian: semester aktif tidak ada di %, dilewati', current_schema();
    RETURN;
  END IF;

  SELECT count(*) INTO v_tak_muat FROM (
    SELECT DISTINCT k.tingkat, k.program_keahlian, pm.id_mata_pelajaran
    FROM rombel r JOIN semester s ON s.id = r.id_semester AND s.is_active
    JOIN kelas k ON k.id = r.id_kelas JOIN pengampu_mapel pm ON pm.id_rombel = r.id AND pm.is_active
  ) x WHERE NOT EXISTS (SELECT 1 FROM jadwal_ujian j WHERE j.id_periode_ujian = v_pu.id AND j.tingkat = x.tingkat
                          AND coalesce(j.program_keahlian, '') = coalesce(x.program_keahlian, '')
                          AND j.id_mata_pelajaran = x.id_mata_pelajaran);
  IF v_tak_muat > 0 THEN
    RAISE NOTICE '75_ujian: % mapel tidak muat di rentang periode % dan tidak dijadwalkan', v_tak_muat, current_schema();
  END IF;

  IF v_pu.status_penempatan <> 'DIUMUMKAN' THEN
    SELECT coalesce(sum(kapasitas_ujian), 0) INTO v_kursi FROM ruang_ujian WHERE id_periode_ujian = v_pu.id;
    SELECT count(*) INTO v_peserta FROM fn_kandidat_peserta(v_pu.id);
    IF v_kursi < v_peserta THEN
      RAISE NOTICE '75_ujian: kursi % kurang dari peserta % di %, penempatan dilewati', v_kursi, v_peserta, current_schema();
    ELSE
      PERFORM sp_generate_penempatan(v_pu.id, 'CAMPUR');
      PERFORM sp_umumkan_penempatan(v_pu.id);
    END IF;
  END IF;

  v_n := sp_generate_hak_akses(v_pu.id);
  RAISE NOTICE '75_ujian: % kartu dievaluasi di %', v_n, current_schema();
END $$;
