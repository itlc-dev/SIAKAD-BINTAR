-- database/seeds/referensi/yayasan/10_kurikulum.sql (F1-08, Bayu). Dijalankan pada schema_yayasan. IDEMPOTEN.
-- Data referensi wajib, bukan data dummy: rombel.id_kurikulum (trigger trg_rombel_kurikulum_default) dan
-- kurikulum_berlaku merujuk ke tabel ini. Rancangan: erd.md §8.4 D9.
--
-- kode            : K13 | KM_P5 | KM_2025 (varchar(10))
-- jenis_penilaian : K13 | MERDEKA  -> menjadi nilai rapor_intrakurikuler.jenis_kurikulum
-- komponen_karakter: SIKAP | P5 | KOKURIKULER
INSERT INTO kurikulum (kode, nama, jenis_penilaian, komponen_karakter) VALUES
  ('K13',     'Kurikulum 2013',                       'K13',     'SIKAP'),
  ('KM_P5',   'Kurikulum Merdeka (Projek P5)',        'MERDEKA', 'P5'),
  ('KM_2025', 'Kurikulum Merdeka 2025 (Kokurikuler)', 'MERDEKA', 'KOKURIKULER')
ON CONFLICT (kode) DO NOTHING;
