-- database/sql/jenjang/60_dashboard.sql. Dashboard Jenjang (ADM-01, GET /dashboard/jenjang). Rancangan: USL-030, spesifikasi-msbd/05 Q8-Q12.
-- Dijalankan `pnpm db:deploy` pada tiap schema jenjang (nama objek tanpa prefiks; search_path dari ?schema=). IDEMPOTEN.
--
-- SATU sekolah = satu dashboard: SMKTR dan SMKBM punya dashboard masing-masing (USL-029). Di dalam satu sekolah, rincian dikelompokkan
-- menurut PEMINATAN (kelas.program_keahlian, hanya unit SMK) atau menurut TINGKAT (unit lain).
--
-- fn_dashboard_jenjang(p_tanggal, p_eksekutif): semua angka dihitung di sini, klien hanya menampilkan.
--   p_tanggal    tanggal "hari ini" (bawaan: hari ini WIB). Parameter ada supaya uji deterministik.
--   p_eksekutif  true = tambah angka Kepala Sekolah: rata-rata nilai, total tunggakan, tren kehadiran 7 hari, rapor menunggu.
-- SECURITY INVOKER dan hanya membaca. Tabel nilai dan rapor ber-RLS, jadi dipanggil dari TenantPrisma.transaksi(aktor) (CLAUDE.md §2.4).
--
-- Definisi (disamakan dengan layar sumbernya):
--   siswa_aktif   siswa.status_siswa = 'AKTIF' dan belum dihapus (sama dengan ADM-05 filter aktif).
--   rombel_aktif  rombel aktif pada semester aktif. kelas_aktif = kelas yang is_active.
--   kehadiran     buku harian kelas (absensi_harian, KEP-25) pada p_tanggal, hanya siswa yang AKTIF di rombel semester aktif.
--                 persen_hadir = HADIR / tercatat; null bila belum ada yang tercatat (bukan 0%, supaya "belum diisi" tidak tampak "semua bolos").
--   tunggakan     sisa_tagihan pada tagihan BELUM_BAYAR atau SEBAGIAN, semua semester, siswa yang belum dihapus. Rincian: siswa berpenempatan aktif.
--   rata_nilai    rata-rata nilai_akhir_angka rapor_intrakurikuler pada semester aktif (hanya nilai yang sudah terisi).

-- Siswa AKTIF yang berpenempatan AKTIF di rombel semester p_id_semester, satu baris per siswa, beserta kunci pengelompokannya.
CREATE OR REPLACE FUNCTION fn_dashboard_pen(p_id_semester uuid)
RETURNS TABLE (id_siswa uuid, id_rombel uuid, kunci text, urut int)
LANGUAGE sql STABLE SET search_path FROM CURRENT AS $$
  SELECT ps.id_siswa, r.id,
         CASE WHEN current_schema() IN ('schema_smktr', 'schema_smkbm') THEN COALESCE(k.program_keahlian, 'Tanpa peminatan') ELSE k.tingkat END,
         -- Urutan baris rincian: unit SMK murni abjad peminatan (0 = sama semua), unit lain tingkat menaik.
         CASE WHEN current_schema() IN ('schema_smktr', 'schema_smkbm') THEN 0 WHEN k.tingkat ~ '^[0-9]+$' THEN k.tingkat::int ELSE 99 END
  FROM penempatan_siswa ps
  JOIN rombel r ON r.id = ps.id_rombel AND r.id_semester = p_id_semester AND r.is_active
  JOIN kelas k ON k.id = r.id_kelas
  JOIN siswa s ON s.id = ps.id_siswa AND s.deleted_at IS NULL AND s.status_siswa = 'AKTIF'
  WHERE ps.status = 'AKTIF'
$$;

CREATE OR REPLACE FUNCTION fn_dashboard_jenjang(p_tanggal date DEFAULT NULL, p_eksekutif boolean DEFAULT false) RETURNS jsonb
LANGUAGE plpgsql STABLE SET search_path FROM CURRENT AS $$
DECLARE
  v_tgl date := COALESCE(p_tanggal, (now() AT TIME ZONE 'Asia/Jakarta')::date);
  v_sem uuid; v_nama_sem text; v_nama_ta text;
  v_siswa_aktif int; v_guru int; v_kelas int; v_rombel int; v_ditempatkan int;
  v_hari jsonb; v_rincian jsonb; v_pintasan jsonb; v_eks jsonb;
BEGIN
  SELECT s.id, s.nama, ta.nama INTO v_sem, v_nama_sem, v_nama_ta
  FROM semester s JOIN tahun_ajaran ta ON ta.id = s.id_tahun_ajaran
  WHERE s.is_active ORDER BY s.tgl_mulai DESC LIMIT 1;

  SELECT COUNT(*) INTO v_siswa_aktif FROM siswa WHERE deleted_at IS NULL AND status_siswa = 'AKTIF';
  SELECT COUNT(*) INTO v_guru FROM guru WHERE deleted_at IS NULL AND is_active;
  SELECT COUNT(*) INTO v_kelas FROM kelas WHERE is_active;
  SELECT COUNT(*) INTO v_rombel FROM rombel WHERE id_semester = v_sem AND is_active;

  -- Materialisasikan fn_dashboard_pen(v_sem) dan presensi hari ini SEKALI untuk seluruh bagian dashboard.
  WITH pen AS MATERIALIZED (
    SELECT id_siswa, id_rombel, kunci, urut FROM fn_dashboard_pen(v_sem)
  ),
  abs_hari AS MATERIALIZED (
    SELECT a.id, a.id_siswa, a.status_kehadiran
    FROM absensi_harian a
    WHERE a.tanggal = v_tgl AND a.id_siswa IN (SELECT id_siswa FROM pen)
  ),
  rata_kunci AS (
    SELECT p.kunci, round(avg(ri.nilai_akhir_angka), 2) AS rata_nilai
    FROM rapor_intrakurikuler ri
    JOIN pen p ON p.id_siswa = ri.id_siswa
    WHERE p_eksekutif AND ri.id_semester = v_sem AND ri.nilai_akhir_angka IS NOT NULL
    GROUP BY p.kunci
  ),
  tunggak_kunci AS (
    SELECT p.kunci, sum(t.sisa_tagihan) AS tunggakan
    FROM tagihan_spp t
    JOIN pen p ON p.id_siswa = t.id_siswa
    WHERE p_eksekutif AND t.status_tagihan IN ('BELUM_BAYAR', 'SEBAGIAN')
    GROUP BY p.kunci
  ),
  rincian_agg AS (
    SELECT p.kunci, MIN(p.urut) AS urut, COUNT(DISTINCT p.id_siswa) AS siswa, COUNT(DISTINCT p.id_rombel) AS rombel,
           COUNT(a.id) AS tercatat, COUNT(a.id) FILTER (WHERE a.status_kehadiran = 'HADIR') AS hadir
    FROM pen p
    LEFT JOIN abs_hari a ON a.id_siswa = p.id_siswa
    GROUP BY p.kunci
  )
  SELECT
    (SELECT COUNT(*)::int FROM pen),
    (SELECT jsonb_build_object(
              'tanggal', v_tgl, 'tercatat', COUNT(*),
              'hadir', COUNT(*) FILTER (WHERE a.status_kehadiran = 'HADIR'),
              'sakit', COUNT(*) FILTER (WHERE a.status_kehadiran = 'SAKIT'),
              'izin', COUNT(*) FILTER (WHERE a.status_kehadiran = 'IZIN'),
              'alpha', COUNT(*) FILTER (WHERE a.status_kehadiran = 'ALPHA'),
              'tidak_hadir', COUNT(*) FILTER (WHERE a.status_kehadiran <> 'HADIR'),
              'persen_hadir', CASE WHEN COUNT(*) = 0 THEN NULL
                                   ELSE round(100.0 * COUNT(*) FILTER (WHERE a.status_kehadiran = 'HADIR') / COUNT(*), 1) END)
     FROM abs_hari a),
    (SELECT COALESCE(jsonb_agg(
              jsonb_build_object(
                'kunci', x.kunci, 'siswa', x.siswa, 'rombel', x.rombel, 'tercatat', x.tercatat, 'hadir', x.hadir,
                'persen_hadir', CASE WHEN x.tercatat = 0 THEN NULL ELSE round(100.0 * x.hadir / x.tercatat, 1) END)
              || CASE WHEN p_eksekutif THEN jsonb_build_object(
                   'rata_nilai', rk.rata_nilai,
                   'tunggakan', COALESCE(tk.tunggakan, 0))
                      ELSE '{}'::jsonb END
              ORDER BY x.urut, x.kunci), '[]'::jsonb)
     FROM rincian_agg x
     LEFT JOIN rata_kunci rk ON p_eksekutif AND rk.kunci = x.kunci
     LEFT JOIN tunggak_kunci tk ON p_eksekutif AND tk.kunci = x.kunci),
    CASE WHEN p_eksekutif THEN jsonb_build_object(
      'rata_nilai', (SELECT round(avg(nilai_akhir_angka), 2) FROM rapor_intrakurikuler WHERE id_semester = v_sem AND nilai_akhir_angka IS NOT NULL),
      'tunggakan_total', COALESCE((SELECT sum(t.sisa_tagihan) FROM tagihan_spp t JOIN siswa s ON s.id = t.id_siswa AND s.deleted_at IS NULL
                                    WHERE t.status_tagihan IN ('BELUM_BAYAR', 'SEBAGIAN')), 0),
      -- Tren 7 hari terakhir (termasuk hari ini), satu pindai rentang 7 hari + hash join ke pen.
      'tren_kehadiran', (
        SELECT jsonb_agg(
          jsonb_build_object(
            'tanggal', h.tgl,
            'tercatat', COALESCE(d.tercatat, 0),
            'hadir', COALESCE(d.hadir, 0),
            'persen_hadir', CASE WHEN COALESCE(d.tercatat, 0) = 0 THEN NULL ELSE round(100.0 * d.hadir / d.tercatat, 1) END)
          ORDER BY h.tgl)
        FROM generate_series(0, 6) AS g(n)
        CROSS JOIN LATERAL (SELECT v_tgl - 6 + g.n AS tgl) h
        LEFT JOIN (
          SELECT a.tanggal, COUNT(*) AS tercatat, COUNT(*) FILTER (WHERE a.status_kehadiran = 'HADIR') AS hadir
          FROM absensi_harian a
          WHERE p_eksekutif AND a.tanggal BETWEEN v_tgl - 6 AND v_tgl AND a.id_siswa IN (SELECT id_siswa FROM pen)
          GROUP BY a.tanggal
        ) d ON d.tanggal = h.tgl))
    END
  INTO v_ditempatkan, v_hari, v_rincian, v_eks;

  -- Pintasan tugas: AJ melihat kelengkapan data master, KS menambah rapor yang menunggu pengesahan.
  v_pintasan := jsonb_build_object(
    'semester_aktif', v_sem IS NOT NULL,
    'rombel_tanpa_wali', (SELECT COUNT(*) FROM rombel WHERE id_semester = v_sem AND is_active AND id_wali_kelas IS NULL));
  IF p_eksekutif THEN
    v_pintasan := v_pintasan || jsonb_build_object(
      'rapor_menunggu', (SELECT COUNT(*) FROM rapor_catatan WHERE id_semester = v_sem AND status_rapor = 'DIAJUKAN'));
  END IF;

  RETURN jsonb_build_object(
           'tahun_ajaran', v_nama_ta, 'semester', v_nama_sem,
           'kartu', jsonb_build_object('siswa_aktif', v_siswa_aktif, 'guru_aktif', v_guru, 'kelas_aktif', v_kelas, 'rombel_aktif', v_rombel),
           'kehadiran', v_hari, 'pintasan', v_pintasan,
           'dasar_rincian', CASE WHEN current_schema() IN ('schema_smktr', 'schema_smkbm') THEN 'PEMINATAN' ELSE 'TINGKAT' END,
           'rincian', v_rincian, 'belum_ditempatkan', v_siswa_aktif - v_ditempatkan)
         || CASE WHEN p_eksekutif THEN jsonb_build_object('eksekutif', v_eks) ELSE '{}'::jsonb END;
END $$;

-- ─── Q5: Progres input nilai per pengampu pada satu semester (ADM-51) ──────────────────────────────────────────────
CREATE OR REPLACE FUNCTION fn_progres_input_nilai(p_id_semester uuid)
RETURNS TABLE (
  id_pengampu uuid,
  id_rombel uuid,
  id_mata_pelajaran uuid,
  id_guru uuid,
  jumlah_siswa bigint,
  lm_total bigint,
  lm_dinilai bigint,
  siswa_ber_sas bigint,
  persen_sas numeric
)
LANGUAGE sql STABLE SET search_path FROM CURRENT AS $$
  WITH pm AS (
    SELECT pm.id, pm.id_rombel, pm.id_mata_pelajaran, pm.id_guru, k.tingkat
    FROM pengampu_mapel pm
    JOIN rombel r ON r.id = pm.id_rombel
    JOIN kelas k ON k.id = r.id_kelas
    WHERE pm.id_semester = p_id_semester AND pm.is_active
  ),
  anggota AS (
    SELECT ps.id_rombel, COUNT(*) AS n
    FROM penempatan_siswa ps
    JOIN siswa s ON s.id = ps.id_siswa AND s.deleted_at IS NULL
    WHERE ps.status = 'AKTIF' AND ps.id_rombel IN (SELECT id_rombel FROM pm)
    GROUP BY ps.id_rombel
  ),
  sumatif AS (
    SELECT s.id_pengampu,
           COUNT(DISTINCT s.id_lingkup_materi) FILTER (WHERE s.jenis_sumatif = 'SLM') AS lm_dinilai,
           COUNT(DISTINCT s.id_siswa)          FILTER (WHERE s.jenis_sumatif = 'SAS') AS siswa_sas
    FROM penilaian_sumatif s
    WHERE s.id_semester = p_id_semester
    GROUP BY s.id_pengampu
  ),
  lm AS (
    SELECT id_mata_pelajaran, tingkat, COUNT(*) AS n
    FROM lingkup_materi
    GROUP BY id_mata_pelajaran, tingkat
  )
  SELECT pm.id, pm.id_rombel, pm.id_mata_pelajaran, pm.id_guru,
         COALESCE(a.n, 0), COALESCE(lm.n, 0), COALESCE(su.lm_dinilai, 0), COALESCE(su.siswa_sas, 0),
         ROUND(100.0 * COALESCE(su.siswa_sas, 0) / NULLIF(a.n, 0), 1)
  FROM pm
  LEFT JOIN anggota a  ON a.id_rombel = pm.id_rombel
  LEFT JOIN sumatif su ON su.id_pengampu = pm.id
  LEFT JOIN lm         ON lm.id_mata_pelajaran = pm.id_mata_pelajaran AND lm.tingkat = pm.tingkat
$$;

-- ─── Q7: Tren rata-rata nilai siswa antar semester (LAG) ───────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION fn_tren_nilai_siswa(p_id_siswa uuid)
RETURNS TABLE (id_semester uuid, semester text, rata numeric, selisih numeric)
LANGUAGE sql STABLE SET search_path FROM CURRENT AS $$
  SELECT sm.id, ta.nama || ' ' || sm.nama,
         ROUND(AVG(r.nilai_akhir_angka), 2),
         ROUND(AVG(r.nilai_akhir_angka) - LAG(AVG(r.nilai_akhir_angka)) OVER (ORDER BY ta.tgl_mulai, sm.semester_ke), 2)
  FROM rapor_intrakurikuler r
  JOIN semester sm ON sm.id = r.id_semester
  JOIN tahun_ajaran ta ON ta.id = sm.id_tahun_ajaran
  WHERE r.id_siswa = p_id_siswa AND r.jenis_rapor = 'SAS' AND r.nilai_akhir_angka IS NOT NULL
  GROUP BY sm.id, ta.nama, sm.nama, ta.tgl_mulai, sm.semester_ke
  ORDER BY ta.tgl_mulai, sm.semester_ke
$$;

-- ─── Q8: Statistik distribusi nilai dan histogram 10 kelas (ADM-01) ───────────────────────────────────────────────
CREATE OR REPLACE FUNCTION fn_statistik_nilai(p_id_semester uuid)
RETURNS TABLE (
  id_mata_pelajaran uuid,
  n bigint,
  rata numeric,
  simpangan numeric,
  q1 double precision,
  median double precision,
  q3 double precision,
  histogram int[]
)
LANGUAGE sql STABLE SET search_path FROM CURRENT AS $$
  WITH n AS (
    SELECT r.id_mata_pelajaran, r.nilai_akhir_angka::float8 AS v,
           LEAST(10, width_bucket(r.nilai_akhir_angka, 0, 100, 10)) AS kelas
    FROM rapor_intrakurikuler r
    WHERE r.id_semester = p_id_semester AND r.jenis_rapor = 'SAS' AND r.nilai_akhir_angka IS NOT NULL
  ),
  hist AS (
    -- Semua 10 kelas selalu muncul (kelas kosong = 0), supaya grafik di frontend tidak bolong.
    SELECT m.id_mata_pelajaran, array_agg(COALESCE(c.jml, 0) ORDER BY g.kelas) AS histogram
    FROM (SELECT DISTINCT id_mata_pelajaran FROM n) m
    CROSS JOIN generate_series(1, 10) AS g(kelas)
    LEFT JOIN (SELECT id_mata_pelajaran, kelas, COUNT(*)::int AS jml FROM n GROUP BY id_mata_pelajaran, kelas) c
           ON c.id_mata_pelajaran = m.id_mata_pelajaran AND c.kelas = g.kelas
    GROUP BY m.id_mata_pelajaran
  )
  SELECT n.id_mata_pelajaran, COUNT(*), ROUND(AVG(v)::numeric, 2), ROUND(stddev_samp(v)::numeric, 2),
         percentile_cont(0.25) WITHIN GROUP (ORDER BY v),
         percentile_cont(0.50) WITHIN GROUP (ORDER BY v),
         percentile_cont(0.75) WITHIN GROUP (ORDER BY v),
         h.histogram
  FROM n
  LEFT JOIN hist h USING (id_mata_pelajaran)
  GROUP BY n.id_mata_pelajaran, h.histogram
$$;

-- ─── Q9: Deteksi alpha berturut-turut pada hari efektif (gaps-and-islands, ADM-03) ─────────────────────────────────
CREATE OR REPLACE FUNCTION fn_alpha_beruntun(p_id_rombel uuid, p_dari date, p_sampai date, p_minimal int DEFAULT 3)
RETURNS TABLE (id_siswa uuid, mulai date, selesai date, hari_berturut bigint)
LANGUAGE sql STABLE SET search_path FROM CURRENT AS $$
  WITH anggota AS (
    SELECT ps.id_siswa FROM penempatan_siswa ps WHERE ps.id_rombel = p_id_rombel
  ),
  hari AS (
    SELECT tanggal, ROW_NUMBER() OVER (ORDER BY tanggal) AS ke
    FROM (
      SELECT DISTINCT a.tanggal
      FROM absensi_harian a
      JOIN anggota USING (id_siswa)
      WHERE a.tanggal BETWEEN p_dari AND p_sampai
    ) d
  ),
  alpha AS (
    SELECT a.id_siswa, a.tanggal,
           h.ke - ROW_NUMBER() OVER (PARTITION BY a.id_siswa ORDER BY h.ke) AS pulau
    FROM absensi_harian a
    JOIN anggota USING (id_siswa)
    JOIN hari h ON h.tanggal = a.tanggal
    WHERE a.status_kehadiran = 'ALPHA'
  )
  SELECT id_siswa, MIN(tanggal), MAX(tanggal), COUNT(*)
  FROM alpha
  GROUP BY id_siswa, pulau
  HAVING COUNT(*) >= p_minimal
  ORDER BY COUNT(*) DESC, MIN(tanggal)
$$;

-- ─── Q10: Kohort siswa per angkatan (ADM-01, YAY-01) ──────────────────────────────────────────────────────────────
CREATE OR REPLACE VIEW v_kohort_angkatan AS
WITH pernah_tinggal AS (
  SELECT DISTINCT rc.id_siswa FROM rapor_catatan rc WHERE rc.keputusan = 'TINGGAL'
)
SELECT s.tahun_masuk AS angkatan,
       COUNT(*)                                                                                   AS masuk,
       COUNT(*) FILTER (WHERE s.status_siswa = 'AKTIF')                                           AS aktif,
       COUNT(*) FILTER (WHERE s.status_siswa = 'LULUS')                                           AS lulus,
       COUNT(*) FILTER (WHERE s.status_siswa IN ('PINDAH', 'KELUAR'))                             AS keluar,
       COUNT(pt.id_siswa)                                                                         AS pernah_tinggal_kelas,
       ROUND(100.0 * COUNT(*) FILTER (WHERE s.status_siswa IN ('AKTIF', 'LULUS')) / NULLIF(COUNT(*), 0), 1) AS persen_bertahan
FROM siswa s
LEFT JOIN pernah_tinggal pt ON pt.id_siswa = s.id
WHERE s.deleted_at IS NULL
GROUP BY s.tahun_masuk;

-- ─── Q11: Kalender kehadiran sebulan per rombel tanpa Minggu (ADM-26) ──────────────────────────────────────────────
CREATE OR REPLACE FUNCTION fn_kalender_absensi(p_id_rombel uuid, p_bulan date)
RETURNS TABLE (nomor_urut int, nama_lengkap varchar, pola text, sakit bigint, izin bigint, alpha bigint)
LANGUAGE sql STABLE SET search_path FROM CURRENT AS $$
  SELECT ps.nomor_urut, s.nama_lengkap,
         string_agg(COALESCE(left(a.status_kehadiran, 1), '.'), '' ORDER BY d.tgl),
         COUNT(*) FILTER (WHERE a.status_kehadiran = 'SAKIT'),
         COUNT(*) FILTER (WHERE a.status_kehadiran = 'IZIN'),
         COUNT(*) FILTER (WHERE a.status_kehadiran = 'ALPHA')
  FROM penempatan_siswa ps
  JOIN siswa s ON s.id = ps.id_siswa AND s.deleted_at IS NULL
  CROSS JOIN generate_series(
    date_trunc('month', p_bulan),
    date_trunc('month', p_bulan) + interval '1 month - 1 day',
    interval '1 day'
  ) AS d(tgl)
  LEFT JOIN absensi_harian a ON a.id_siswa = s.id AND a.tanggal = d.tgl::date
  WHERE ps.id_rombel = p_id_rombel AND extract(isodow FROM d.tgl) < 7
  GROUP BY ps.nomor_urut, s.id, s.nama_lengkap
  ORDER BY ps.nomor_urut NULLS LAST, s.nama_lengkap
$$;

-- siakad_app tidak mendapat EXECUTE otomatis (95_grants.sql mencabut dari PUBLIC), sama dengan 70_import.sql dan 71_import_dapodik.sql.
DO $grant$
DECLARE s text := current_schema();
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'siakad_app') THEN
    EXECUTE format(
      'GRANT EXECUTE ON FUNCTION %1$I.fn_dashboard_pen(uuid), %1$I.fn_dashboard_jenjang(date, boolean), '
      || '%1$I.fn_progres_input_nilai(uuid), %1$I.fn_tren_nilai_siswa(uuid), %1$I.fn_statistik_nilai(uuid), '
      || '%1$I.fn_alpha_beruntun(uuid, date, date, integer), %1$I.fn_kalender_absensi(uuid, date) TO siakad_app',
      s
    );
    EXECUTE format('GRANT SELECT ON %1$I.v_kohort_angkatan TO siakad_app', s);
  END IF;
END
$grant$;
