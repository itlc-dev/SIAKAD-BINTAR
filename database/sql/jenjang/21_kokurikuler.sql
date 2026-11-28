-- database/sql/jenjang/21_kokurikuler.sql (F5-01, Vasha). Rancangan: spesifikasi-msbd/04-SQL-RAPOR-KURIKULUM.md §3 (SQL-21).
-- Dijalankan `pnpm db:deploy` pada tiap schema jenjang, setelah 20_rapor.sql (memakai fn_template_deskripsi, fn_sapaan, fn_kalimat).
-- IDEMPOTEN. Semua fungsi memakai SET search_path FROM CURRENT dan kode galat BT4xx.

-- ─── 3a. Rata-rata skor capaian (1-4) per subdimensi profil pada satu semester ─────────────────────────────────────
CREATE OR REPLACE FUNCTION fn_rata_kokurikuler(p_id_siswa uuid, p_id_semester uuid)
RETURNS TABLE (id_subdimensi uuid, nama text, urutan int, rata numeric)
LANGUAGE sql STABLE SET search_path FROM CURRENT AS $$
  SELECT pk.id_subdimensi, sd.nama::text, sd.urutan, AVG(pk.skor)::numeric
  FROM penilaian_kokurikuler pk
  JOIN kegiatan_kokurikuler kg ON kg.id = pk.id_kegiatan AND kg.id_semester = p_id_semester
  JOIN schema_yayasan.subdimensi_profil sd ON sd.id = pk.id_subdimensi
  WHERE pk.id_siswa = p_id_siswa
  GROUP BY pk.id_subdimensi, sd.nama, sd.urutan
$$;
