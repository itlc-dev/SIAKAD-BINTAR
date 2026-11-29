-- database/seeds/tools/bersihkan-semester-belum-berjalan.sql (sprint MVP, BUG-023). SEKALI JALAN untuk database dev/uji yang
-- diisi seed sintetis LAMA (sebelum 2026-11-13), saat siswa ditempatkan AKTIF di rombel ganjil DAN genap sekaligus.
-- Menghapus data semester yang belum berjalan (tgl_mulai > semester aktif): nilai, absensi, rapor, dan penempatan; lalu
-- memberi nomor_urut pada penempatan semester aktif. Rombel, pengampu, dan tagihan semester itu dibiarkan (persiapan).
-- Dijalankan untuk SEMUA schema jenjang sekaligus. Tidak menyentuh produksi: menolak jalan tanpa seed.lingkungan dev/uji.
--
--   docker exec -i -e PGOPTIONS="-c seed.lingkungan=dev" siakad-dev-postgres-1 psql -U siakad -d siakad_dev -v ON_ERROR_STOP=1 \
--     -f - < database/seeds/tools/bersihkan-semester-belum-berjalan.sql
DO $$
DECLARE j text; v_aktif date; n_ps bigint; n_nilai bigint; n_abs bigint;
BEGIN
  IF coalesce(current_setting('seed.lingkungan', true), '') NOT IN ('dev', 'uji') THEN
    RAISE EXCEPTION 'Hanya untuk database dev/uji: jalankan dengan PGOPTIONS="-c seed.lingkungan=dev"';
  END IF;
  FOREACH j IN ARRAY ARRAY['sd', 'smp', 'mts', 'sma', 'smktr', 'smkbm', 'demo'] LOOP
    EXECUTE format('SET LOCAL search_path = %I', 'schema_' || j);
    SELECT tgl_mulai INTO v_aktif FROM semester WHERE is_active;
    IF v_aktif IS NULL THEN CONTINUE; END IF;

    CREATE TEMP TABLE IF NOT EXISTS _rombel_mendatang (id uuid) ON COMMIT DROP;
    TRUNCATE _rombel_mendatang;
    INSERT INTO _rombel_mendatang SELECT r.id FROM rombel r JOIN semester s ON s.id = r.id_semester WHERE s.tgl_mulai > v_aktif;

    DELETE FROM penilaian_formatif WHERE id_pengampu IN (SELECT pm.id FROM pengampu_mapel pm WHERE pm.id_rombel IN (SELECT id FROM _rombel_mendatang));
    DELETE FROM penilaian_sumatif  WHERE id_pengampu IN (SELECT pm.id FROM pengampu_mapel pm WHERE pm.id_rombel IN (SELECT id FROM _rombel_mendatang));
    GET DIAGNOSTICS n_nilai = ROW_COUNT;
    DELETE FROM absensi_harian WHERE id_rombel IN (SELECT id FROM _rombel_mendatang);
    GET DIAGNOSTICS n_abs = ROW_COUNT;
    DELETE FROM rekap_absensi_bulanan WHERE id_rombel IN (SELECT id FROM _rombel_mendatang);
    DELETE FROM penempatan_siswa WHERE id_rombel IN (SELECT id FROM _rombel_mendatang);
    GET DIAGNOSTICS n_ps = ROW_COUNT;

    -- nomor_urut penempatan semester aktif yang masih kosong: urut nama dalam rombel.
    UPDATE penempatan_siswa p SET nomor_urut = x.urut
    FROM (SELECT p2.id, row_number() OVER (PARTITION BY p2.id_rombel ORDER BY s.nama_lengkap, s.id) AS urut
          FROM penempatan_siswa p2 JOIN siswa s ON s.id = p2.id_siswa WHERE p2.nomor_urut IS NULL) x
    WHERE p.id = x.id AND NOT EXISTS (SELECT 1 FROM penempatan_siswa q WHERE q.id_rombel = p.id_rombel AND q.nomor_urut IS NOT NULL);

    UPDATE rombel r SET jumlah_siswa = (SELECT count(*) FROM penempatan_siswa p WHERE p.id_rombel = r.id AND p.status = 'AKTIF');
    RAISE NOTICE '%: dihapus % penempatan, % nilai sumatif, % absensi dari semester yang belum berjalan', j, n_ps, n_nilai, n_abs;
  END LOOP;
END $$;
