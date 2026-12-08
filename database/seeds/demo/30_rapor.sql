-- database/seeds/demo/30_rapor.sql: rapor, kokurikuler, dan catatan wali kelas untuk kelas demo B (Merdeka) dan K (K13).
-- Dijalankan pada schema jenjang yang sama dengan 20_cerita_kelas.sql, SESUDAH berkas itu. IDEMPOTEN dan bisa dijalankan ulang
-- sebagai reset: rapor yang masih DIAJUKAN dikembalikan ke DRAFT lalu dihitung dan diajukan lagi. Rapor DISETUJUI tidak disentuh.
--
--   PGOPTIONS="-c search_path=schema_demo -c seed.lingkungan=uji" psql -v ON_ERROR_STOP=1 -f database/seeds/demo/30_rapor.sql
--
-- Hasil: kelas B = 18 dari 24 rapor DIAJUKAN (sisanya DRAFT), kelas K = 16 dari 23 DIAJUKAN. Kepala sekolah menyetujuinya langsung
-- di layar (persetujuan memicu PDF ber-QR dan kenaikan semester otomatis, jadi dilakukan saat demo, bukan di seed).
-- Kelas A sengaja TIDAK dihitung rapornya: SAS Matematika masih kosong dan diinput langsung dulu.

DO $$ BEGIN
  IF coalesce(current_setting('seed.lingkungan', true), '') NOT IN ('dev', 'uji') THEN
    RAISE EXCEPTION 'Skenario demo hanya boleh dijalankan dengan seed.lingkungan = dev atau uji';
  END IF;
  IF current_schema() !~ '^schema_' OR current_schema() = 'schema_yayasan' THEN
    RAISE EXCEPTION 'search_path harus schema jenjang (mis. schema_demo), bukan %', current_schema();
  END IF;
END $$;

CREATE FUNCTION pg_temp.uid(kunci text) RETURNS uuid LANGUAGE sql IMMUTABLE AS
$$ SELECT overlay(overlay(md5(kunci) placing '4' from 13) placing '8' from 17)::uuid $$;
-- Bilangan semu 0 <= x < 1 dari kunci teks (deterministik).
CREATE FUNCTION pg_temp.acak(kunci text) RETURNS float8 LANGUAGE sql IMMUTABLE AS
$$ SELECT ('x' || substr(md5('siakad-demo:' || kunci), 1, 8))::bit(32)::bigint / 4294967296.0 $$;

-- Kelas demo (definisi sama dengan 20_cerita_kelas.sql).
CREATE TEMP TABLE _rb AS
SELECT row_number() OVER (ORDER BY k.tingkat::int, k.program_keahlian NULLS FIRST, r.nama_rombel) AS ord,
       r.id AS id_rombel, r.id_semester, r.id_wali_kelas, r.nama_rombel, k.tingkat, ku.jenis_penilaian
FROM rombel r
JOIN semester s ON s.id = r.id_semester AND s.is_active
JOIN kelas k ON k.id = r.id_kelas
LEFT JOIN schema_yayasan.kurikulum ku ON ku.id = r.id_kurikulum;
CREATE TEMP TABLE _demo (peran text, id_rombel uuid, id_semester uuid, id_wali_kelas uuid, nama_rombel text, tingkat text);
INSERT INTO _demo SELECT 'A', id_rombel, id_semester, id_wali_kelas, nama_rombel, tingkat FROM _rb WHERE ord = 1;
INSERT INTO _demo SELECT 'B', id_rombel, id_semester, id_wali_kelas, nama_rombel, tingkat FROM _rb WHERE ord = 2;
INSERT INTO _demo SELECT 'K', id_rombel, id_semester, id_wali_kelas, nama_rombel, tingkat FROM _rb
 WHERE tingkat::int >= 11 AND jenis_penilaian = 'K13' ORDER BY ord LIMIT 1;

DO $$ BEGIN
  IF (SELECT count(*) FROM _demo WHERE peran IN ('A', 'B')) < 2 THEN
    RAISE EXCEPTION 'Rombel semester aktif tidak ditemukan di %: jalankan seed sintetis dan 20_cerita_kelas.sql dulu', current_schema();
  END IF;
END $$;

-- Aktor untuk fungsi SQL yang memeriksa peran (sp_hitung_rapor_kokurikuler, sp_ajukan_rapor). Hanya berlaku di sesi ini dan
-- dikosongkan lagi di akhir berkas.
SELECT set_config('app.actor_roles', 'SUPER_ADMIN', false),
       set_config('app.actor_id', coalesce(
         (SELECT id::text FROM schema_yayasan.users WHERE username = 'demo.superadmin' AND deleted_at IS NULL),
         (SELECT id::text FROM schema_yayasan.users WHERE username = 'superadmin' AND deleted_at IS NULL)
       ), false);

-- ═══ BLOK 1: kokurikuler tingkat 10 (Kurikulum Merdeka 2025) ════════════════════════════════════════════════════
-- Dua kegiatan, masing-masing dinilai pada tiga subdimensi profil; skor 1-4 per siswa. BINTANG = 4, PERHATIAN = 1-2
-- (dikenali dari nama yang ditetapkan 20_cerita_kelas.sql).
DO $$
DECLARE v_sem uuid; v_tingkat text;
BEGIN
  SELECT id_semester, tingkat INTO v_sem, v_tingkat FROM _demo WHERE peran = 'B';

  INSERT INTO kegiatan_kokurikuler (id, id_semester, id_rombel, tingkat, jenis, urutan_sumatif, nama, deskripsi)
  VALUES
    (pg_temp.uid('demo:kok:1'), v_sem, NULL, v_tingkat, 'LINTAS_DISIPLIN', 1, 'Projek Sekolah Hijau: Bank Sampah dan Kompos',
     'Siswa merancang bank sampah dan pengolahan kompos dari sampah organik kantin sekolah.'),
    (pg_temp.uid('demo:kok:2'), v_sem, NULL, v_tingkat, 'KAIH', 2, 'Gerakan 7 Kebiasaan Anak Indonesia Hebat',
     'Pembiasaan bangun pagi, beribadah, berolahraga, gemar belajar, makan sehat, bermasyarakat, dan tidur cepat.')
  ON CONFLICT (id) DO NOTHING;

  INSERT INTO kegiatan_kokurikuler_subdimensi (id, id_kegiatan, id_subdimensi)
  SELECT pg_temp.uid('demo:kok:sub:' || v.kg || ':' || sd.id), pg_temp.uid('demo:kok:' || v.kg), sd.id
  FROM (VALUES (1, 'IMAN', 3), (1, 'KOLAB', 3), (1, 'KREATIF', 3),
               (2, 'IMAN', 2), (2, 'KOMUNIKASI', 2), (2, 'KOLAB', 1)) AS v(kg, dimensi, urutan)
  JOIN schema_yayasan.subdimensi_profil sd ON sd.kode_dimensi = v.dimensi AND sd.urutan = v.urutan
  ON CONFLICT (id) DO NOTHING;

  INSERT INTO penilaian_kokurikuler (id, id_kegiatan, id_siswa, id_subdimensi, skor)
  SELECT pg_temp.uid('demo:kok:nilai:' || kg.id || ':' || ps.id_siswa || ':' || ks.id_subdimensi),
         kg.id, ps.id_siswa, ks.id_subdimensi,
         CASE WHEN sw.nama_lengkap = 'Aisyah Putri Lubis' THEN 4
              WHEN sw.nama_lengkap = 'Rizky Fajar Nasution' THEN 1 + floor(pg_temp.acak(ps.id_siswa::text || ks.id::text) * 2)::int
              ELSE 2 + floor(pg_temp.acak(ps.id_siswa::text || ks.id::text) * 3)::int END
  FROM kegiatan_kokurikuler kg
  JOIN kegiatan_kokurikuler_subdimensi ks ON ks.id_kegiatan = kg.id
  JOIN penempatan_siswa ps ON ps.status = 'AKTIF' AND ps.id_rombel IN (SELECT id_rombel FROM _demo WHERE peran IN ('A', 'B'))
  JOIN siswa sw ON sw.id = ps.id_siswa
  WHERE kg.id IN (pg_temp.uid('demo:kok:1'), pg_temp.uid('demo:kok:2'))
  ON CONFLICT DO NOTHING;
EXCEPTION WHEN OTHERS THEN
  RAISE WARNING 'BLOK 1 (kokurikuler) gagal: % [%]', SQLERRM, SQLSTATE;
END $$;

-- ═══ BLOK 2: reset status rapor, lalu catatan wali kelas ════════════════════════════════════════════════════════
-- Rapor B dan K yang masih DIAJUKAN dikembalikan ke DRAFT supaya bisa dihitung ulang. DISETUJUI (terkunci) tidak disentuh.
-- Catatan wali, kehadiran (dari rekap absensi), tinggi/berat badan, dan kondisi kesehatan diisi untuk semua siswa kelas B dan K.
DO $$ BEGIN
  UPDATE rapor_catatan rc SET status_rapor = 'DRAFT', updated_at = now()
  FROM _demo d
  WHERE d.peran IN ('B', 'K') AND rc.id_rombel = d.id_rombel AND rc.id_semester = d.id_semester
    AND rc.status_rapor = 'DIAJUKAN' AND NOT rc.is_locked;

  INSERT INTO rapor_catatan (id, id_siswa, id_semester, id_rombel, id_wali_kelas, catatan_wali_kelas, sakit, izin, alpha,
                             tinggi_badan, berat_badan, kondisi_kesehatan)
  SELECT pg_temp.uid('demo:catatan:' || ps.id_siswa || ':' || d.id_semester), ps.id_siswa, d.id_semester, d.id_rombel, d.id_wali_kelas,
         (ARRAY['Pertahankan semangat belajarmu dan tingkatkan keaktifan di kelas.',
                'Sikap dan kedisiplinanmu sudah baik. Teruslah berlatih agar hasilnya semakin maksimal.',
                'Kamu cukup tekun. Perbanyak latihan soal pada mata pelajaran yang masih perlu ditingkatkan.',
                'Hubunganmu dengan teman-teman sangat baik. Lanjutkan dan bantu temanmu yang kesulitan.',
                'Ada kemajuan yang baik semester ini. Jaga konsistensi hadir dan mengumpulkan tugas tepat waktu.']
         )[1 + floor(pg_temp.acak('cat:' || ps.id_siswa) * 5)::int],
         coalesce(h.s, 0), coalesce(h.i, 0), coalesce(h.a, 0),
         150 + floor(pg_temp.acak('tb:' || ps.id_siswa) * 30)::int, 40 + floor(pg_temp.acak('bb:' || ps.id_siswa) * 25)::int,
         '{"pendengaran": "Baik", "penglihatan": "Baik", "gigi": "Baik"}'::jsonb
  FROM _demo d
  JOIN penempatan_siswa ps ON ps.id_rombel = d.id_rombel AND ps.status = 'AKTIF'
  LEFT JOIN LATERAL (SELECT sum(r.total_sakit)::int AS s, sum(r.total_izin)::int AS i, sum(r.total_alpha)::int AS a
                     FROM rekap_absensi_bulanan r WHERE r.id_siswa = ps.id_siswa AND r.id_semester = d.id_semester) h ON true
  WHERE d.peran IN ('B', 'K')
  ON CONFLICT (id_siswa, id_semester) DO UPDATE
    SET catatan_wali_kelas = EXCLUDED.catatan_wali_kelas, sakit = EXCLUDED.sakit, izin = EXCLUDED.izin, alpha = EXCLUDED.alpha,
        tinggi_badan = EXCLUDED.tinggi_badan, berat_badan = EXCLUDED.berat_badan, kondisi_kesehatan = EXCLUDED.kondisi_kesehatan
    WHERE rapor_catatan.status_rapor = 'DRAFT' AND NOT rapor_catatan.is_locked;
EXCEPTION WHEN OTHERS THEN
  RAISE WARNING 'BLOK 2 (catatan wali kelas) gagal: % [%]', SQLERRM, SQLSTATE;
END $$;

-- ═══ BLOK 3: hitung rapor semua mapel kelas B dan K (sp_hitung_rapor_rombel per pengampu) ══════════════════════════
DO $$
DECLARE r record; v jsonb; v_pengampu int := 0; v_belum int := 0; v_dihitung int := 0;
BEGIN
  FOR r IN SELECT pm.id FROM pengampu_mapel pm JOIN _demo d ON d.id_rombel = pm.id_rombel AND d.id_semester = pm.id_semester
           WHERE d.peran IN ('B', 'K') ORDER BY d.peran, pm.id LOOP
    BEGIN
      v := sp_hitung_rapor_rombel(r.id, 'SAS');
      v_pengampu := v_pengampu + 1;
      v_dihitung := v_dihitung + (v ->> 'dihitung')::int;
      v_belum := v_belum + (v ->> 'belum_lengkap')::int;
    EXCEPTION WHEN OTHERS THEN
      RAISE WARNING 'BLOK 3: hitung rapor pengampu % gagal: % [%]', r.id, SQLERRM, SQLSTATE;
    END;
  END LOOP;
  RAISE NOTICE 'BLOK 3: % pengampu diproses, % rapor mapel dihitung, % belum lengkap', v_pengampu, v_dihitung, v_belum;
END $$;

-- ═══ BLOK 4: rapor kokurikuler kelas A dan B ════════════════════════════════════════════════════════════════════
DO $$
DECLARE r record; v_ok int := 0;
BEGIN
  FOR r IN SELECT ps.id_siswa, d.id_semester, d.id_rombel
           FROM _demo d JOIN penempatan_siswa ps ON ps.id_rombel = d.id_rombel AND ps.status = 'AKTIF'
           WHERE d.peran IN ('A', 'B') ORDER BY d.peran, ps.nomor_urut LOOP
    BEGIN
      PERFORM sp_hitung_rapor_kokurikuler(r.id_siswa, r.id_semester, r.id_rombel);
      v_ok := v_ok + 1;
    EXCEPTION WHEN OTHERS THEN
      RAISE WARNING 'BLOK 4: kokurikuler siswa % gagal: % [%]', r.id_siswa, SQLERRM, SQLSTATE;
    END;
  END LOOP;
  RAISE NOTICE 'BLOK 4: % rapor kokurikuler dihitung', v_ok;
END $$;

-- ═══ BLOK 5: ajukan rapor (18 pertama kelas B, 16 pertama kelas K); sisanya tetap DRAFT ═════════════════════════════
DO $$
DECLARE r record; v_ok int := 0; v_gagal int := 0; v_pesan text;
BEGIN
  FOR r IN SELECT d.peran, ps.id_siswa, d.id_semester, ps.nomor_urut
           FROM _demo d JOIN penempatan_siswa ps ON ps.id_rombel = d.id_rombel AND ps.status = 'AKTIF'
           WHERE (d.peran = 'B' AND ps.nomor_urut <= 18) OR (d.peran = 'K' AND ps.nomor_urut <= 16)
           ORDER BY d.peran, ps.nomor_urut LOOP
    BEGIN
      PERFORM sp_ajukan_rapor(r.id_siswa, r.id_semester);
      v_ok := v_ok + 1;
    EXCEPTION WHEN OTHERS THEN
      v_gagal := v_gagal + 1;
      IF v_pesan IS NULL THEN v_pesan := SQLERRM; END IF;
    END;
  END LOOP;
  RAISE NOTICE 'BLOK 5: % rapor DIAJUKAN, % gagal%', v_ok, v_gagal, CASE WHEN v_pesan IS NULL THEN '' ELSE ' (contoh: ' || v_pesan || ')' END;
  IF v_gagal > 0 THEN RAISE WARNING 'BLOK 5: % pengajuan rapor gagal. Contoh: %', v_gagal, v_pesan; END IF;
END $$;

-- Aktor dikosongkan lagi.
SELECT set_config('app.actor_roles', '', false), set_config('app.actor_id', '', false);

-- ═══ RINGKASAN ══════════════════════════════════════════════════════════════════════════════════════════════════
DO $$
DECLARE r record;
BEGIN
  FOR r IN SELECT d.peran, d.nama_rombel, rc.status_rapor, count(*) AS n
           FROM _demo d JOIN rapor_catatan rc ON rc.id_rombel = d.id_rombel AND rc.id_semester = d.id_semester
           GROUP BY d.peran, d.nama_rombel, rc.status_rapor ORDER BY d.peran, rc.status_rapor LOOP
    RAISE NOTICE 'Kelas % (%): % rapor %', r.peran, r.nama_rombel, r.n, r.status_rapor;
  END LOOP;
END $$;
