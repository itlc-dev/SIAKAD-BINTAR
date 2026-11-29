-- database/seeds/referensi/yayasan/40_kategori_buku.sql (Gelombang 3 S2 / F3-04, Bayu).
-- Dijalankan pada schema_yayasan lewat `pnpm db:seed` (referensi wajib, bukan data dummy — aman di produksi). IDEMPOTEN.
-- Klasifikasi standar DDC (Dewey Decimal Classification) untuk Perpustakaan Yayasan lintas jenjang SD–SMK.
CREATE FUNCTION pg_temp.uid(kunci text) RETURNS uuid LANGUAGE sql IMMUTABLE AS
$$ SELECT overlay(overlay(md5(kunci) placing '4' from 13) placing '8' from 17)::uuid $$;

INSERT INTO schema_yayasan.kategori_buku (id, kode_kategori, nama_kategori) VALUES
  (pg_temp.uid('siakad-ref:kategori_buku:000'), '000', 'Karya Umum & Komputer'),
  (pg_temp.uid('siakad-ref:kategori_buku:100'), '100', 'Filsafat & Psikologi'),
  (pg_temp.uid('siakad-ref:kategori_buku:200'), '200', 'Agama'),
  (pg_temp.uid('siakad-ref:kategori_buku:300'), '300', 'Ilmu Sosial & PPKn'),
  (pg_temp.uid('siakad-ref:kategori_buku:400'), '400', 'Bahasa & Sastra'),
  (pg_temp.uid('siakad-ref:kategori_buku:500'), '500', 'Ilmu Pengetahuan Alam & Matematika'),
  (pg_temp.uid('siakad-ref:kategori_buku:600'), '600', 'Teknologi, Kejuruan & Ilmu Terapan'),
  (pg_temp.uid('siakad-ref:kategori_buku:700'), '700', 'Seni, Budaya & Olahraga'),
  (pg_temp.uid('siakad-ref:kategori_buku:800'), '800', 'Kesusastraan & Fiksi'),
  (pg_temp.uid('siakad-ref:kategori_buku:900'), '900', 'Sejarah & Geografi')
ON CONFLICT (kode_kategori) DO NOTHING;
