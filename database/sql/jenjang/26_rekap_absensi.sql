-- database/sql/jenjang/26_rekap_absensi.sql (F3-03 sisa, Vasha; sprint MVP). Rancangan: API_AND_DB_LOGIC.md §1.2 baris Absensi,
-- §4.4 (job malam `rekap-absensi`). Dijalankan `pnpm db:deploy` untuk tiap schema jenjang. IDEMPOTEN.
--
-- Satu-satunya tempat rumus rekap kehadiran bulanan. Dipakai tiga jalur, hasilnya identik:
--   1. PUT /absensi/harian      : hitung ulang siswa yang baru ditulis (p_id_siswa terisi), supaya layar rekap langsung benar.
--   2. Job malam / skrip         : database/scripts/rekap-absensi.mjs, tanpa filter siswa, memperbaiki selisih (mis. absensi diubah
--                                  lewat jalur lain, siswa pindah rombel).
--   3. POST /absensi/rekap/hitung: koreksi manual oleh ADMIN_JENJANG untuk satu bulan.
-- Rumus (SEMENTARA: KEP-11, sumber total_hari_efektif belum diputuskan): hari efektif = jumlah hari yang tercatat.
-- Rombel rekap = rombel pada catatan terakhir bulan itu (siswa pindah rombel di tengah bulan).
-- Baris rekap yang tidak lagi punya catatan harian (catatan dihapus) ikut dihapus pada hitung ulang tanpa filter siswa.
-- SECURITY INVOKER: rekap_absensi_bulanan dan absensi_harian tidak termasuk tabel terlindungi (CLAUDE.md §7.3 no. 8).
-- EXECUTE untuk siakad_app di 95_grants.sql. Uji: database/tests/26_rekap_absensi.sql.

CREATE OR REPLACE FUNCTION sp_hitung_rekap_absensi(
  p_id_semester uuid, p_bulan integer, p_tahun integer, p_id_siswa uuid[] DEFAULT NULL
) RETURNS integer
LANGUAGE plpgsql SET search_path FROM CURRENT AS $$
DECLARE
  v_awal date;
  v_akhir date;
  v_n integer;
BEGIN
  IF p_bulan IS NULL OR p_bulan NOT BETWEEN 1 AND 12 OR p_tahun IS NULL OR p_tahun NOT BETWEEN 2000 AND 2100 THEN
    RAISE EXCEPTION 'Bulan atau tahun tidak valid' USING ERRCODE = 'BT422';
  END IF;
  v_awal := make_date(p_tahun, p_bulan, 1);
  v_akhir := (v_awal + interval '1 month')::date;

  IF p_id_siswa IS NULL THEN
    -- Tanpa filter siswa (jalur job malam / hitung massal): hapus rekap yatim, lalu upsert perubahan saja.
    DELETE FROM rekap_absensi_bulanan rb
    WHERE rb.id_semester = p_id_semester AND rb.bulan = p_bulan AND rb.tahun = p_tahun
      AND NOT EXISTS (
        SELECT 1 FROM absensi_harian a JOIN rombel r ON r.id = a.id_rombel AND r.id_semester = p_id_semester
        WHERE a.id_siswa = rb.id_siswa AND a.tanggal >= v_awal AND a.tanggal < v_akhir);

    WITH agregat AS (
      SELECT a.id_siswa, (array_agg(a.id_rombel ORDER BY a.tanggal DESC))[1] AS id_rombel,
             p_id_semester AS id_semester, p_bulan AS bulan, p_tahun AS tahun,
             count(*) FILTER (WHERE a.status_kehadiran = 'HADIR') AS total_hadir,
             count(*) FILTER (WHERE a.status_kehadiran = 'SAKIT') AS total_sakit,
             count(*) FILTER (WHERE a.status_kehadiran = 'IZIN')  AS total_izin,
             count(*) FILTER (WHERE a.status_kehadiran = 'ALPHA') AS total_alpha,
             count(*) AS total_hari_efektif,
             round(100.0 * count(*) FILTER (WHERE a.status_kehadiran = 'HADIR') / count(*), 2) AS persentase_kehadiran
      FROM absensi_harian a
      JOIN rombel r ON r.id = a.id_rombel AND r.id_semester = p_id_semester
      WHERE a.tanggal >= v_awal AND a.tanggal < v_akhir
      GROUP BY a.id_siswa
    ), tulis AS (
      INSERT INTO rekap_absensi_bulanan (id_siswa, id_rombel, id_semester, bulan, tahun, total_hadir, total_sakit, total_izin,
                                         total_alpha, total_hari_efektif, persentase_kehadiran)
      SELECT id_siswa, id_rombel, id_semester, bulan, tahun, total_hadir, total_sakit, total_izin,
             total_alpha, total_hari_efektif, persentase_kehadiran
      FROM agregat
      ON CONFLICT (id_siswa, id_semester, bulan, tahun) DO UPDATE
        SET id_rombel = EXCLUDED.id_rombel, total_hadir = EXCLUDED.total_hadir, total_sakit = EXCLUDED.total_sakit,
            total_izin = EXCLUDED.total_izin, total_alpha = EXCLUDED.total_alpha, total_hari_efektif = EXCLUDED.total_hari_efektif,
            persentase_kehadiran = EXCLUDED.persentase_kehadiran, updated_at = now()
        WHERE (rekap_absensi_bulanan.id_rombel, rekap_absensi_bulanan.total_hadir, rekap_absensi_bulanan.total_sakit,
               rekap_absensi_bulanan.total_izin, rekap_absensi_bulanan.total_alpha, rekap_absensi_bulanan.total_hari_efektif,
               rekap_absensi_bulanan.persentase_kehadiran)
              IS DISTINCT FROM
              (EXCLUDED.id_rombel, EXCLUDED.total_hadir, EXCLUDED.total_sakit,
               EXCLUDED.total_izin, EXCLUDED.total_alpha, EXCLUDED.total_hari_efektif,
               EXCLUDED.persentase_kehadiran)
    )
    SELECT count(*)::int INTO v_n FROM agregat;
  ELSE
    -- Jalur filter siswa (PUT /absensi/harian): manfaatkan indeks langsung pada (id_siswa, tanggal) tanpa cabang OR.
    WITH agregat AS (
      SELECT a.id_siswa, (array_agg(a.id_rombel ORDER BY a.tanggal DESC))[1] AS id_rombel,
             p_id_semester AS id_semester, p_bulan AS bulan, p_tahun AS tahun,
             count(*) FILTER (WHERE a.status_kehadiran = 'HADIR') AS total_hadir,
             count(*) FILTER (WHERE a.status_kehadiran = 'SAKIT') AS total_sakit,
             count(*) FILTER (WHERE a.status_kehadiran = 'IZIN')  AS total_izin,
             count(*) FILTER (WHERE a.status_kehadiran = 'ALPHA') AS total_alpha,
             count(*) AS total_hari_efektif,
             round(100.0 * count(*) FILTER (WHERE a.status_kehadiran = 'HADIR') / count(*), 2) AS persentase_kehadiran
      FROM absensi_harian a
      JOIN rombel r ON r.id = a.id_rombel AND r.id_semester = p_id_semester
      WHERE a.tanggal >= v_awal AND a.tanggal < v_akhir
        AND a.id_siswa = ANY(p_id_siswa)
      GROUP BY a.id_siswa
    ), tulis AS (
      INSERT INTO rekap_absensi_bulanan (id_siswa, id_rombel, id_semester, bulan, tahun, total_hadir, total_sakit, total_izin,
                                         total_alpha, total_hari_efektif, persentase_kehadiran)
      SELECT id_siswa, id_rombel, id_semester, bulan, tahun, total_hadir, total_sakit, total_izin,
             total_alpha, total_hari_efektif, persentase_kehadiran
      FROM agregat
      ON CONFLICT (id_siswa, id_semester, bulan, tahun) DO UPDATE
        SET id_rombel = EXCLUDED.id_rombel, total_hadir = EXCLUDED.total_hadir, total_sakit = EXCLUDED.total_sakit,
            total_izin = EXCLUDED.total_izin, total_alpha = EXCLUDED.total_alpha, total_hari_efektif = EXCLUDED.total_hari_efektif,
            persentase_kehadiran = EXCLUDED.persentase_kehadiran, updated_at = now()
        WHERE (rekap_absensi_bulanan.id_rombel, rekap_absensi_bulanan.total_hadir, rekap_absensi_bulanan.total_sakit,
               rekap_absensi_bulanan.total_izin, rekap_absensi_bulanan.total_alpha, rekap_absensi_bulanan.total_hari_efektif,
               rekap_absensi_bulanan.persentase_kehadiran)
              IS DISTINCT FROM
              (EXCLUDED.id_rombel, EXCLUDED.total_hadir, EXCLUDED.total_sakit,
               EXCLUDED.total_izin, EXCLUDED.total_alpha, EXCLUDED.total_hari_efektif,
               EXCLUDED.persentase_kehadiran)
    )
    SELECT count(*)::int INTO v_n FROM agregat;
  END IF;
  RETURN v_n;
END $$;

COMMENT ON FUNCTION sp_hitung_rekap_absensi(uuid, integer, integer, uuid[]) IS
  'Hitung ulang rekap_absensi_bulanan satu semester + bulan. p_id_siswa NULL = semua siswa (job malam). Mengembalikan jumlah baris rekap.';
