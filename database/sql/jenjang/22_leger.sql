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
