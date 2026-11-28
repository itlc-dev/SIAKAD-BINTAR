-- database/sql/jenjang/22_leger.sql (F4-13, Vasha). Rancangan: spesifikasi-msbd/05-SQL-KUERI-KOMPLEKS.md (Q1-Q4).
-- Dijalankan `pnpm db:deploy` pada tiap schema jenjang (nama objek tanpa prefiks; search_path dari ?schema=). IDEMPOTEN.
-- Semua fungsi dan view di berkas ini bersifat baca-saja (SECURITY INVOKER, SET search_path FROM CURRENT).

-- ─── Q1 & Q2: Leger nilai satu rombel dan peringkat paralel ────────────────────────────────────────────────────────
-- Satu baris per siswa. Kolom mapel dikirim sebagai jsonb {kode_mapel: nilai} agar dinamis mengikuti mapel pilihan/mulok.
-- Rata-rata mengabaikan nilai 0/kosong, sama dengan rumus Excel SMA: JUMLAH / COUNTIF(">0").
CREATE OR REPLACE FUNCTION fn_leger_rombel(p_id_rombel uuid, p_jenis_rapor varchar DEFAULT 'SAS')
RETURNS TABLE (
  nomor_urut int,
  id_siswa uuid,
  nisn varchar,
  nama_lengkap varchar,
  nilai jsonb,
  jumlah numeric,
  rata_rata numeric,
  peringkat bigint,
  peringkat_unik bigint
)
LANGUAGE sql STABLE SET search_path FROM CURRENT AS $$
  WITH r AS (SELECT id, id_semester FROM rombel WHERE id = p_id_rombel),
  per_siswa AS (
    SELECT ps.nomor_urut, s.id AS id_siswa, s.nisn, s.nama_lengkap,
           jsonb_object_agg(mp.kode_mapel, ROUND(ri.nilai_akhir_angka)) FILTER (WHERE ri.id IS NOT NULL) AS nilai,
           SUM(ri.nilai_akhir_angka) AS jumlah,
           SUM(ri.nilai_akhir_angka) / NULLIF(COUNT(*) FILTER (WHERE ri.nilai_akhir_angka > 0), 0) AS rata_rata
    FROM r
    JOIN penempatan_siswa ps ON ps.id_rombel = r.id AND ps.status IN ('AKTIF', 'SELESAI')
    JOIN siswa s ON s.id = ps.id_siswa AND s.deleted_at IS NULL
    LEFT JOIN rapor_intrakurikuler ri
           ON ri.id_siswa = s.id AND ri.id_semester = r.id_semester AND ri.jenis_rapor = p_jenis_rapor
    LEFT JOIN mata_pelajaran mp ON mp.id = ri.id_mata_pelajaran
    GROUP BY ps.nomor_urut, s.id, s.nisn, s.nama_lengkap
  )
  SELECT nomor_urut, id_siswa, nisn, nama_lengkap, COALESCE(nilai, '{}'::jsonb),
         ROUND(jumlah, 2), ROUND(rata_rata, 2),
         RANK()       OVER (ORDER BY jumlah DESC NULLS LAST),
         ROW_NUMBER() OVER (ORDER BY jumlah DESC NULLS LAST, nomor_urut NULLS LAST, nama_lengkap)
  FROM per_siswa
  ORDER BY nomor_urut NULLS LAST, nama_lengkap
$$;

-- Peringkat paralel satu tingkat (lintas semua rombel pada tingkat yang sama dalam satu semester).
CREATE OR REPLACE VIEW v_peringkat_paralel AS
SELECT r.id_semester, k.tingkat, ri.id_siswa, r.id AS id_rombel,
       ROUND(SUM(ri.nilai_akhir_angka), 2) AS jumlah,
       RANK() OVER (PARTITION BY r.id_semester, k.tingkat ORDER BY SUM(ri.nilai_akhir_angka) DESC NULLS LAST) AS peringkat_paralel
FROM rapor_intrakurikuler ri
JOIN rombel r ON r.id = ri.id_rombel
JOIN kelas k ON k.id = r.id_kelas
WHERE ri.jenis_rapor = 'SAS'
GROUP BY r.id_semester, k.tingkat, ri.id_siswa, r.id;

-- ─── Q3: Pratinjau TP tertinggi dan terendah satu rombel sekaligus (set-based) ─────────────────────────────────────
CREATE OR REPLACE FUNCTION fn_pratinjau_deskripsi(p_id_pengampu uuid)
RETURNS TABLE (
  id_siswa uuid,
  id_tp_tertinggi uuid,
  rata_tertinggi numeric,
  id_tp_terendah uuid,
  rata_terendah numeric
)
LANGUAGE sql STABLE SET search_path FROM CURRENT AS $$
  WITH rata AS (
    SELECT s.id_siswa, s.id_tujuan_pembelajaran AS id_tp, tp.urutan, AVG(s.nilai) AS rata
    FROM penilaian_sumatif s
    JOIN tujuan_pembelajaran tp ON tp.id = s.id_tujuan_pembelajaran
    WHERE s.id_pengampu = p_id_pengampu
      AND s.jenis_sumatif = 'SLM'
      AND s.id_tujuan_pembelajaran IS NOT NULL
    GROUP BY s.id_siswa, s.id_tujuan_pembelajaran, tp.urutan
  ),
  tinggi AS (SELECT DISTINCT ON (id_siswa) id_siswa, id_tp, rata FROM rata ORDER BY id_siswa, rata DESC, urutan),
  rendah AS (SELECT DISTINCT ON (id_siswa) id_siswa, id_tp, rata FROM rata ORDER BY id_siswa, rata ASC,  urutan)
  SELECT t.id_siswa, t.id_tp, ROUND(t.rata, 2), r.id_tp, ROUND(r.rata, 2)
  FROM tinggi t
  JOIN rendah r USING (id_siswa)
$$;

-- ─── Q4: Urutan mata pelajaran di rapor (induk -> anak) dengan CTE rekursif ────────────────────────────────────────
CREATE OR REPLACE VIEW v_urutan_mapel_rapor AS
WITH RECURSIVE pohon (id, id_induk, nama, kelompok_mapel, urutan_rapor, kedalaman) AS (
  SELECT mp.id, mp.id_induk, COALESCE(mp.nama_rapor, mp.nama_mapel), mp.kelompok_mapel, mp.urutan_rapor, 1
  FROM mata_pelajaran mp
  WHERE mp.id_induk IS NULL AND mp.is_active
  UNION ALL
  SELECT c.id, c.id_induk, COALESCE(c.nama_rapor, c.nama_mapel), c.kelompok_mapel, c.urutan_rapor, p.kedalaman + 1
  FROM mata_pelajaran c
  JOIN pohon p ON c.id_induk = p.id
  WHERE c.is_active
) SEARCH DEPTH FIRST BY urutan_rapor, id SET jalur_pohon
SELECT id, id_induk, nama, kelompok_mapel, kedalaman,
       array_position(ARRAY['UMUM', 'PILIHAN', 'KEJURUAN', 'MULOK'], kelompok_mapel::text) AS urutan_kelompok,
       ROW_NUMBER() OVER (ORDER BY jalur_pohon)::int AS urutan_pohon
FROM pohon;

-- siakad_app tidak mendapat EXECUTE otomatis (95_grants.sql mencabut dari PUBLIC), ikuti pola 60_dashboard.sql.
DO $grant$
DECLARE s text := current_schema();
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'siakad_app') THEN
    EXECUTE format(
      'GRANT EXECUTE ON FUNCTION %1$I.fn_leger_rombel(uuid, character varying), %1$I.fn_pratinjau_deskripsi(uuid) TO siakad_app',
      s
    );
    EXECUTE format('GRANT SELECT ON %1$I.v_peringkat_paralel, %1$I.v_urutan_mapel_rapor TO siakad_app', s);
  END IF;
END
$grant$;
