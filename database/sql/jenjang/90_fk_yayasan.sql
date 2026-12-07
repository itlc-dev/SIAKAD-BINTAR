-- database/sql/jenjang/90_fk_yayasan.sql (F1-03 jenjang, Vasha). Sumber: API_AND_DB_LOGIC.md §2.2 (daftar FK lintas schema)
-- ditambah FK ke kurikulum, subdimensi_profil, dan wilayah (erd.md §8.4 D10, D15, D22).
-- Dijalankan `pnpm db:deploy` untuk tiap schema jenjang, setelah migrasi Prisma dan sql/yayasan/* (tabel yayasan sudah ada).
-- IDEMPOTEN. FK lintas schema HANYA ada di berkas ini, tidak di schema.prisma atau migrations/, karena `migrate dev` dan
-- `db pull` gagal dengan P4002 jika melihatnya (CLAUDE.md §2.5). Karena itu juga DB authoring (siakad_authoring) tidak
-- menjalankannya. Tabel jenjang ditulis tanpa prefiks, tabel yayasan selalu schema_yayasan.<tabel>.
-- ON DELETE RESTRICT: data yayasan yang masih dirujuk jenjang tidak boleh terhapus.
-- Tidak ada FK untuk ppdb_pendaftar.id_alumni_internal (targetnya siswa di schema jenjang mana pun).
DO $$
DECLARE
  r text[];
  nama text;
BEGIN
  -- {tabel jenjang, kolom, tabel yayasan, kolom yang dirujuk}
  FOREACH r SLICE 1 IN ARRAY ARRAY[
    ['siswa',                  'id_user',                 'users',             'id'],
    ['siswa',                  'id_ppdb_pendaftar',       'ppdb_pendaftar',    'id'],
    ['siswa',                  'kode_wilayah',            'wilayah',           'kode'],
    ['guru',                   'id_user',                 'users',             'id'],
    ['staf',                   'id_user',                 'users',             'id'],
    ['orang_tua',              'id_user',                 'users',             'id'],
    ['pengaduan',              'id_pelapor',              'users',             'id'],
    ['arsip_dokumen',          'id_uploader',             'users',             'id'],
    ['rapor_intrakurikuler',   'locked_by',               'users',             'id'],
    ['rapor_intrakurikuler',   'id_storage_object_pdf',   'storage_objects',   'id'],
    ['surat_digital',          'id_storage_object_pdf',   'storage_objects',   'id'],
    ['pembayaran',             'id_storage_object_bukti', 'storage_objects',   'id'],
    ['absensi_harian',         'id_storage_object_bukti', 'storage_objects',   'id'],
    -- KEP-25: absensi dua buku (akun sekretaris kelas, pencatat absensi harian dan mapel)
    ['rombel',                 'id_user_sekretaris',      'users',             'id'],
    ['absensi_harian',         'id_user_pencatat',        'users',             'id'],
    ['absensi_mapel',          'id_user_pencatat',        'users',             'id'],
    ['arsip_dokumen',          'id_storage_object',       'storage_objects',   'id'],
    ['inventaris_aset',        'id_storage_object_foto',  'storage_objects',   'id'],
    -- D10: kurikulum per angkatan
    ['rombel',                 'id_kurikulum',            'kurikulum',         'id'],
    ['kurikulum_berlaku',      'id_kurikulum',            'kurikulum',         'id'],
    -- D22: kokurikuler 2025
    ['kegiatan_kokurikuler_subdimensi', 'id_subdimensi',  'subdimensi_profil', 'id'],
    ['penilaian_kokurikuler',  'id_subdimensi',           'subdimensi_profil', 'id'],
    ['rapor_kokurikuler',      'id_subdimensi_tertinggi', 'subdimensi_profil', 'id'],
    ['rapor_kokurikuler',      'id_subdimensi_terendah',  'subdimensi_profil', 'id']
  ] LOOP
    nama := 'fk_y_' || r[1] || '_' || r[2];
    IF NOT EXISTS (
      SELECT 1 FROM pg_constraint c
      JOIN pg_namespace n ON n.oid = c.connamespace
      WHERE n.nspname = current_schema()
        AND c.conrelid = to_regclass(format('%I.%I', current_schema(), r[1]))
        AND c.conname = nama
    ) THEN
      EXECUTE format(
        'ALTER TABLE %I ADD CONSTRAINT %I FOREIGN KEY (%I) REFERENCES schema_yayasan.%I(%I) ON DELETE RESTRICT',
        r[1], nama, r[2], r[3], r[4]);
    END IF;
  END LOOP;
END $$;
