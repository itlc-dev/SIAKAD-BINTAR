-- database/seeds/sintetis/67_jadwal_sabtu.sql (revisi sekolah: jadwal Sabtu di SIAKAD siswa). Dijalankan pada tiap schema jenjang,
-- SETELAH 65_jadwal.sql dan 66_absensi_dua_buku.sql, dan SETELAH db:deploy (butuh sp_simpan_jadwal). IDEMPOTEN.
-- Isi:
--   1. slot_jam hari ke-6 (Sabtu): jam ke-1..4, 07.00-09.40, 40 menit, semuanya PELAJARAN (hari pendek, tanpa istirahat).
--   2. Tiap rombel semester AKTIF yang belum punya jadwal Sabtu: sampai 4 jam pelajarannya DIPINDAHKAN dari hari Senin-Jumat ke
--      slot Sabtu lewat sp_simpan_jadwal (mode ubah), jadi jumlah jam tiap pengampu tidak berubah dan beban guru ADM-41 tetap sama.
--      Satu pengampu paling banyak satu jam per Sabtu; pemilihan diacak secara DETERMINISTIK (md5), bukan random().
--      Jam yang bentrok (guru mengajar di rombel lain pada slot itu) dilewati, bukan menggagalkan seed.
--      Jadwal yang sudah dipakai catatan absensi mapel (pengampu + slot sama) tidak dipindahkan, supaya data demo KEP-25 utuh.
-- SEMENTARA: pola hari Sabtu (4 jam, 07.00-09.40) tebakan sampai sekolah menyerahkan bel sekolah resmi; admin dapat mengubahnya
-- lewat ADM-40 dan ADM-41.

DO $$ BEGIN
  IF coalesce(current_setting('seed.lingkungan', true), '') NOT IN ('dev', 'uji') THEN
    RAISE EXCEPTION 'Seed sintetis hanya boleh dijalankan dengan seed.lingkungan = dev atau uji';
  END IF;
END $$;
CREATE FUNCTION pg_temp.uid(kunci text) RETURNS uuid LANGUAGE sql IMMUTABLE AS
$$ SELECT overlay(overlay(md5(kunci) placing '4' from 13) placing '8' from 17)::uuid $$;
CREATE FUNCTION pg_temp.acak(kunci text) RETURNS float8 LANGUAGE sql IMMUTABLE AS
$$ SELECT ('x' || substr(md5('siakad-sintetis:' || kunci), 1, 8))::bit(32)::bigint / 4294967296.0 $$;

-- 1. Slot Sabtu. Dilewati per baris bila (hari, jam_ke) sudah ada atau rentangnya bertumpuk (mis. admin sudah membuatnya di ADM-40).
INSERT INTO slot_jam (id, id_semester, hari, jam_ke, jam_mulai, jam_selesai, jenis)
SELECT pg_temp.uid('slot:' || lower(replace(current_schema(), 'schema_', '')) || ':' || sa.id || ':6:' || t.jam_ke), sa.id, 6, t.jam_ke, t.mulai, t.selesai, 'PELAJARAN'
FROM semester sa, (VALUES
  (1, time '07:00', time '07:40'), (2, time '07:40', time '08:20'),
  (3, time '08:20', time '09:00'), (4, time '09:00', time '09:40')
) AS t(jam_ke, mulai, selesai)
WHERE sa.is_active
  AND NOT EXISTS (SELECT 1 FROM slot_jam s
                  WHERE s.id_semester = sa.id AND s.hari = 6 AND (s.jam_ke = t.jam_ke OR (s.jam_mulai < t.selesai AND s.jam_selesai > t.mulai)));
-- Semester lain ikut mendapat slot Sabtu (jam bel per semester, BUG-098).
SELECT sp_salin_slot_semester(a.id, s.id) FROM semester a, semester s WHERE a.is_active AND s.id <> a.id;

-- 2. Pindahkan sebagian jam ke Sabtu.
DO $$
DECLARE
  v_sem uuid;
  v_rombel record;
  v_sab record;
  v_jadwal uuid;
  v_dipindah int := 0;
  v_lewat int := 0;
BEGIN
  SELECT id INTO v_sem FROM semester WHERE is_active;
  IF v_sem IS NULL THEN
    RAISE NOTICE '67_jadwal_sabtu: tidak ada semester aktif di %, dilewati', current_schema();
    RETURN;
  END IF;

  FOR v_rombel IN
    SELECT rb.id FROM rombel rb
    WHERE EXISTS (SELECT 1 FROM jadwal_pelajaran j WHERE j.id_semester = v_sem AND j.id_rombel = rb.id)
      AND NOT EXISTS (SELECT 1 FROM jadwal_pelajaran j JOIN slot_jam s ON s.id = j.id_slot_jam
                      WHERE j.id_semester = v_sem AND j.id_rombel = rb.id AND s.hari = 6)
    ORDER BY rb.id
  LOOP
    FOR v_sab IN SELECT id FROM slot_jam WHERE id_semester = v_sem AND hari = 6 AND jenis = 'PELAJARAN' ORDER BY jam_ke LOOP
      SELECT j.id INTO v_jadwal
      FROM jadwal_pelajaran j
      JOIN slot_jam s ON s.id = j.id_slot_jam
      WHERE j.id_semester = v_sem AND j.id_rombel = v_rombel.id AND s.hari BETWEEN 1 AND 5
        -- satu pengampu paling banyak satu jam di hari Sabtu
        AND NOT EXISTS (SELECT 1 FROM jadwal_pelajaran j2 JOIN slot_jam s2 ON s2.id = j2.id_slot_jam
                        WHERE j2.id_pengampu = j.id_pengampu AND s2.hari = 6)
        -- guru bebas pada slot Sabtu ini
        AND NOT EXISTS (SELECT 1 FROM jadwal_pelajaran j3
                        WHERE j3.id_semester = v_sem AND j3.id_slot_jam = v_sab.id AND j3.id_guru = j.id_guru)
        -- jangan sentuh jam yang sudah punya catatan absensi mapel
        AND NOT EXISTS (SELECT 1 FROM absensi_mapel am WHERE am.id_pengampu = j.id_pengampu AND am.id_slot_jam = j.id_slot_jam)
      ORDER BY pg_temp.acak('sabtu:' || j.id || ':' || v_sab.id)
      LIMIT 1;
      IF v_jadwal IS NULL THEN
        v_lewat := v_lewat + 1;
        CONTINUE;
      END IF;
      BEGIN
        PERFORM sp_simpan_jadwal(v_jadwal, NULL, v_sab.id, NULL);
        v_dipindah := v_dipindah + 1;
      EXCEPTION WHEN OTHERS THEN
        v_lewat := v_lewat + 1; -- bentrok ruang atau rombel: dilewati
      END;
    END LOOP;
  END LOOP;
  RAISE NOTICE '67_jadwal_sabtu %: % jam dipindah ke Sabtu, % slot Sabtu tidak terisi', current_schema(), v_dipindah, v_lewat;
END $$;

ANALYZE slot_jam;
ANALYZE jadwal_pelajaran;
