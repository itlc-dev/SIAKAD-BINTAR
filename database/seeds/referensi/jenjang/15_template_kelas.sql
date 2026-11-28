-- database/seeds/referensi/jenjang/15_template_kelas.sql (Bayu). Dijalankan pada tiap schema_{sd|smp|mts|sma|smktr|smkbm}.
-- IDEMPOTEN. Template akhiran/paralel nama kelas bawaan untuk dropdown Tambah/Ubah Kelas (ADM-11).
-- Unit SMK (smktr, smkbm) memakai pola angka + huruf; jenjang lain (sd, smp, mts, sma) memakai pola huruf + unggulan.
-- Admin dapat menambah, mengubah, menonaktifkan, atau menghapus template lewat modal Template Kelas di halaman Kelas.
INSERT INTO template_kelas (nama_template, urutan, is_active)
SELECT v.nama_template, v.urutan, true
FROM (
  VALUES
    ('non-smk', 'A',        1),
    ('non-smk', 'B',        2),
    ('non-smk', 'C',        3),
    ('non-smk', 'D',        4),
    ('non-smk', 'Unggulan', 5),
    ('smk',     '1',        1),
    ('smk',     '2',        2),
    ('smk',     '3',        3),
    ('smk',     'A',        4),
    ('smk',     'B',        5)
) AS v(kelompok, nama_template, urutan)
WHERE v.kelompok = CASE WHEN current_schema() IN ('schema_smktr', 'schema_smkbm') THEN 'smk' ELSE 'non-smk' END
ON CONFLICT (nama_template) DO NOTHING;
