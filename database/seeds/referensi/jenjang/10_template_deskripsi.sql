-- database/seeds/referensi/jenjang/10_template_deskripsi.sql (F1-08, Bayu). Dijalankan pada tiap schema_{sd|smp|mts|sma|smktr|smkbm}.
-- IDEMPOTEN. Template default jenjang (id_mata_pelajaran NULL) untuk deskripsi rapor otomatis (erd.md §8.4 D20).
-- Frasa per mapel diatur sekolah lewat PUT /kurikulum/template-deskripsi; baris ini hanya titik awal.
-- Sumber frasa: docs/02_arsitektur/spesifikasi-msbd/01-TEMUAN-REFERENSI.md §2 (sheet DESKRIPSI) dan §3.3 (kokurikuler 2025).
--
-- SEMENTARA: frasa INTRA mengikuti contoh Excel ("menunjukkan penguasaan dalam" / "sudah berkembang dalam"); sekolah
-- memakai frasa berbeda per mapel, jadi nilai ini ditinjau Nabil bersama sekolah. Jenis EKSTRA dan CATATAN sengaja
-- tidak diisi: tidak ada frasa sumber di Excel yang sudah dianalisis.
-- Keunikan (COALESCE(id_mata_pelajaran, nol), jenis) ditulis sebagai indeks ekspresi, jadi dijaga dengan NOT EXISTS.
INSERT INTO template_deskripsi (id_mata_pelajaran, jenis, frasa_tertinggi, frasa_terendah, pakai_sapaan, sapaan)
SELECT NULL, v.jenis, v.frasa_tertinggi, v.frasa_terendah, false, 'Ananda'
FROM (VALUES
  ('INTRA',       'menunjukkan penguasaan dalam',                   'sudah berkembang dalam'),
  ('KOKURIKULER', 'sudah mahir dalam penerapan subdimensi',         'sudah mulai berkembang dalam penerapan subdimensi')
) AS v(jenis, frasa_tertinggi, frasa_terendah)
WHERE NOT EXISTS (
  SELECT 1 FROM template_deskripsi t WHERE t.id_mata_pelajaran IS NULL AND t.jenis = v.jenis
);

UPDATE template_deskripsi SET pakai_sapaan = false
WHERE id_mata_pelajaran IS NULL AND jenis IN ('INTRA', 'KOKURIKULER') AND pakai_sapaan;
