-- database/seeds/sintetis/65_jadwal.sql (F4-08, Bayu, sprint Putaran 2). Dijalankan pada tiap schema jenjang, SETELAH 10, 20, 30
-- (butuh semester, rombel, ruangan, pengampu_mapel) dan SETELAH db:deploy (butuh 15_jadwal.sql: sp_simpan_jadwal). IDEMPOTEN.
-- Isi:
--   1. slot_jam (bel sekolah) Senin-Jumat. Senin-Kamis: jam ke-1..4 pelajaran, jam ke-5 istirahat, jam ke-6..9 pelajaran
--      (8 jam pelajaran × 40 menit, 07.00-12.40). Jumat lebih pendek: jam ke-6..7 saja (07.00-11.20). Total 38 slot pelajaran.
--      jam_ke berurutan termasuk istirahat karena (hari, jam_ke) unik dan grid ADM-41 diurutkan jam_ke.
--   2. jadwal_pelajaran semester AKTIF untuk semua rombel, disusun lewat sp_simpan_jadwal sehingga aturan bentrok guru/rombel/
--      ruang dan kapasitas ruang ikut teruji. Ruang = ruang induk rombel (id_ruangan NULL).
-- SEMENTARA: mata_pelajaran.jam_per_minggu belum diisi data sekolah, jadi tiap pengampu mendapat COALESCE(jam_per_minggu, 2) jam.
-- Penyusunan greedy berputaran (putaran ke-k memasang jam ke-k tiap pengampu), memilih slot pada hari yang belum berisi
-- pengampu itu lebih dulu; urutan dalam satu hari diacak secara DETERMINISTIK (md5, bukan random()). Pengampu yang tidak
-- mendapat slot dilaporkan lewat NOTICE, tidak menggagalkan seed.
-- Idempoten pada tingkat semester: bila semester aktif sudah punya jadwal (seed sebelumnya atau isian admin), langkah 2 dilewati.
-- id jadwal dibuat sp_simpan_jadwal (gen_random_uuid), jadi berbeda antar-database; slot_jam memakai uid deterministik.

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

-- 1. Slot jam semester aktif (jam bel per semester, BUG-098); semester lain mendapat salinannya di akhir langkah ini. Dilewati per baris
--    bila (hari, jam_ke) sudah ada atau rentangnya bertumpuk dengan slot buatan admin (trg_slot_tumpang_tindih akan menolak), jadi aman
--    dijalankan ulang di database yang slotnya sudah diubah lewat ADM-40.
INSERT INTO slot_jam (id, id_semester, hari, jam_ke, jam_mulai, jam_selesai, jenis)
SELECT pg_temp.uid('slot:' || p.kode || ':' || sa.id || ':' || h || ':' || t.jam_ke), sa.id, h, t.jam_ke, t.mulai, t.selesai, t.jenis
FROM _p p
JOIN semester sa ON sa.is_active
CROSS JOIN generate_series(1, 5) AS h
CROSS JOIN (VALUES
  (1, time '07:00', time '07:40', 'PELAJARAN'), (2, time '07:40', time '08:20', 'PELAJARAN'),
  (3, time '08:20', time '09:00', 'PELAJARAN'), (4, time '09:00', time '09:40', 'PELAJARAN'),
  (5, time '09:40', time '10:00', 'ISTIRAHAT'),
  (6, time '10:00', time '10:40', 'PELAJARAN'), (7, time '10:40', time '11:20', 'PELAJARAN'),
  (8, time '11:20', time '12:00', 'PELAJARAN'), (9, time '12:00', time '12:40', 'PELAJARAN')
) AS t(jam_ke, mulai, selesai, jenis)
WHERE NOT (h = 5 AND t.jam_ke > 7)
  AND NOT EXISTS (SELECT 1 FROM slot_jam s
                  WHERE s.id_semester = sa.id AND s.hari = h AND (s.jam_ke = t.jam_ke OR (s.jam_mulai < t.selesai AND s.jam_selesai > t.mulai)))
ORDER BY h, t.jam_ke;
-- Semester lain (mis. Genap) memakai jam bel yang sama; sp_salin_slot_semester hanya menambah yang belum ada.
SELECT sp_salin_slot_semester(a.id, s.id) FROM semester a, semester s WHERE a.is_active AND s.id <> a.id;

-- 2. Jadwal pelajaran semester aktif.
DO $$
DECLARE
  v_sem uuid;
  v_maks int;
  r record;
  v_slot uuid;
  v_dibuat int := 0;
  v_gagal int := 0;
BEGIN
  SELECT id INTO v_sem FROM semester WHERE is_active;
  IF v_sem IS NULL THEN
    RAISE NOTICE '65_jadwal: tidak ada semester aktif di %, jadwal dilewati', current_schema();
    RETURN;
  END IF;
  IF EXISTS (SELECT 1 FROM jadwal_pelajaran WHERE id_semester = v_sem) THEN
    RAISE NOTICE '65_jadwal: semester aktif % sudah punya jadwal, dilewati', current_schema();
    RETURN;
  END IF;

  SELECT max(coalesce(mp.jam_per_minggu, 2)) INTO v_maks
  FROM pengampu_mapel pm JOIN mata_pelajaran mp ON mp.id = pm.id_mata_pelajaran
  WHERE pm.id_semester = v_sem AND pm.is_active;

  FOR k IN 1 .. coalesce(v_maks, 0) LOOP
    FOR r IN
      SELECT pm.id, pm.id_guru, pm.id_rombel
      FROM pengampu_mapel pm
      JOIN mata_pelajaran mp ON mp.id = pm.id_mata_pelajaran
      JOIN rombel rb ON rb.id = pm.id_rombel
      WHERE pm.id_semester = v_sem AND pm.is_active AND coalesce(mp.jam_per_minggu, 2) >= k
      ORDER BY pg_temp.acak('urut:' || pm.id || ':' || k)
    LOOP
      SELECT s.id INTO v_slot
      FROM slot_jam s
      WHERE s.jenis = 'PELAJARAN' AND s.id_semester = v_sem
        AND NOT EXISTS (SELECT 1 FROM jadwal_pelajaran j
                        WHERE j.id_semester = v_sem AND j.id_slot_jam = s.id AND (j.id_guru = r.id_guru OR j.id_rombel = r.id_rombel))
      ORDER BY (SELECT count(*) FROM jadwal_pelajaran j JOIN slot_jam s2 ON s2.id = j.id_slot_jam
                WHERE j.id_pengampu = r.id AND s2.hari = s.hari),
               pg_temp.acak('slot:' || r.id || ':' || s.id)
      LIMIT 1;
      IF v_slot IS NULL THEN
        v_gagal := v_gagal + 1;
        CONTINUE;
      END IF;
      PERFORM sp_simpan_jadwal(NULL, r.id, v_slot, NULL);
      v_dibuat := v_dibuat + 1;
    END LOOP;
  END LOOP;
  RAISE NOTICE '65_jadwal %: % jadwal dibuat, % jam pengampu tidak mendapat slot', current_schema(), v_dibuat, v_gagal;
END $$;

ANALYZE slot_jam;
ANALYZE jadwal_pelajaran;
