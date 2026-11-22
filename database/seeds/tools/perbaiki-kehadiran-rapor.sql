-- database/seeds/tools/perbaiki-kehadiran-rapor.sql (BUG-051, Nabil).
-- Memperbaiki kehadiran (sakit/izin/alpha) rapor YANG SUDAH ADA di database dev: baris `rapor_catatan` yang dibuat saat rapor diajukan
-- sebelum perbaikan BUG-051 terisi 0/0/0 (bawaan kolom), padahal Rekap Absensi punya angkanya, sehingga PDF rapor menulis "0 hari".
-- Skrip ini mengisi ulang HANYA baris yang masih boleh diubah: status DRAFT atau DIAJUKAN, tidak terkunci, dan ketiganya 0 sementara
-- jumlah `rekap_absensi_bulanan` semester itu > 0. Angka yang sudah diisi wali kelas (bukan 0/0/0) tidak disentuh.
--
-- TIDAK bisa memperbaiki rapor berstatus DISETUJUI: barisnya terkunci (`fn_guard_locked`, BT423) dan PDF-nya sudah bertanda tangan.
-- Untuk itu, seed ulang database, atau kembalikan data uji ke keadaan awal. Setelah deploy SQL baru, rapor yang diajukan berikutnya
-- otomatis benar.
--
-- Jalankan sebagai superuser, per jenjang (ganti schema_smp):
--   docker exec -i -e PGOPTIONS="-c search_path=schema_smp" siakad-dev-postgres-1 \
--     psql -U siakad -d siakad_dev -v ON_ERROR_STOP=1 -f - < database/seeds/tools/perbaiki-kehadiran-rapor.sql
-- Aman diulang (baris yang sudah benar tidak cocok lagi dengan syaratnya).

BEGIN;

WITH jumlah AS (
  SELECT id_siswa, id_semester,
         sum(total_sakit)::int AS sakit, sum(total_izin)::int AS izin, sum(total_alpha)::int AS alpha
  FROM rekap_absensi_bulanan
  GROUP BY id_siswa, id_semester
  HAVING sum(total_sakit + total_izin + total_alpha) > 0
)
UPDATE rapor_catatan c
SET sakit = j.sakit, izin = j.izin, alpha = j.alpha, updated_at = now()
FROM jumlah j
WHERE j.id_siswa = c.id_siswa AND j.id_semester = c.id_semester
  AND c.status_rapor <> 'DISETUJUI' AND NOT c.is_locked
  AND c.sakit = 0 AND c.izin = 0 AND c.alpha = 0;

-- Sisa yang tidak bisa diperbaiki: sudah disetujui, tetapi 0/0/0 sementara rekapnya berisi.
SELECT current_schema() AS schema, count(*) AS disetujui_masih_nol
FROM rapor_catatan c
WHERE c.status_rapor = 'DISETUJUI' AND c.sakit = 0 AND c.izin = 0 AND c.alpha = 0
  AND EXISTS (SELECT 1 FROM rekap_absensi_bulanan r
              WHERE r.id_siswa = c.id_siswa AND r.id_semester = c.id_semester
                AND r.total_sakit + r.total_izin + r.total_alpha > 0);

COMMIT;
