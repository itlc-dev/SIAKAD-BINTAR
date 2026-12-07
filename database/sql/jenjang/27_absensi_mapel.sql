-- database/sql/jenjang/27_absensi_mapel.sql (absensi dua buku, KEP-25). Rancangan: API_AND_DB_LOGIC.md §1.2 baris Absensi dan §3.9,
-- erd.md `absensi_mapel`, docs/02_arsitektur/ABSENSI_DUA_BUKU.md. Dijalankan `pnpm db:deploy` untuk tiap schema jenjang, SETELAH migrasi
-- Prisma 20261119090000_absensi_dua_buku. IDEMPOTEN.
--
-- Dua buku presensi yang INDEPENDEN:
--   1. absensi_harian (buku kelas)  : satu status per siswa per hari, diisi wali kelas atau sekretaris kelas. Sumber rekap bulanan
--                                     (26_rekap_absensi.sql) dan angka kehadiran rapor. Tidak berubah.
--   2. absensi_mapel  (buku mapel)  : satu status per siswa per jam pelajaran (slot jam) per tanggal, diisi guru pengampu jadwal itu,
--                                     dengan kolom `alasan`. Tidak masuk rekap dan rapor.
-- Kedua buku tidak saling menimpa. Status yang berbeda untuk siswa dan tanggal yang sama ditampilkan ke wali kelas lewat
-- v_konflik_absensi untuk ditinjau (wali kelas yang memutuskan apakah absensi harian perlu diubah).
--
-- SECURITY INVOKER: absensi_mapel bukan tabel terlindungi (CLAUDE.md §7.3 no. 8); hak DML siakad_app datang dari default privilege
-- 95_grants.sql. Kode galat BT422 diterjemahkan AllExceptionsFilter menjadi HTTP 422. Uji: database/tests/27_absensi_mapel.sql.

ALTER TABLE absensi_mapel DROP CONSTRAINT IF EXISTS ck_absensi_mapel_status;
ALTER TABLE absensi_mapel ADD  CONSTRAINT ck_absensi_mapel_status CHECK (status_kehadiran IN ('HADIR', 'SAKIT', 'IZIN', 'ALPHA'));

-- Penjaga keabsahan satu baris presensi mapel. Service memeriksa hal yang sama lebih dulu (pesan ramah); trigger ini menjaga jalur lain
-- (seed, skrip, SQL manual) supaya buku mapel selalu sejalan dengan roster: jam pelajaran itu memang milik pengampu dan rombel tersebut,
-- dan tanggalnya jatuh pada hari slot itu di dalam semester pengampu.
CREATE OR REPLACE FUNCTION trg_absensi_mapel_valid() RETURNS trigger
LANGUAGE plpgsql SET search_path FROM CURRENT AS $$
DECLARE
  v_rec record;
BEGIN
  -- Gabungkan tiga pembacaan referensi (pengampu, slot_jam, semester) dalam satu kueri.
  SELECT pm.id_rombel AS pm_rombel, pm.id_semester AS pm_sem,
         sj.jenis AS slot_jenis, sj.id_semester AS slot_sem, sj.hari AS slot_hari,
         sem.tgl_mulai, sem.tgl_selesai
  INTO v_rec
  FROM (SELECT NEW.id_pengampu AS id_pm, NEW.id_slot_jam AS id_sj) x
  LEFT JOIN pengampu_mapel pm ON pm.id = x.id_pm
  LEFT JOIN slot_jam sj ON sj.id = x.id_sj
  LEFT JOIN semester sem ON sem.id = pm.id_semester;

  IF v_rec.pm_rombel IS DISTINCT FROM NEW.id_rombel THEN
    RAISE EXCEPTION 'Pengampu ini tidak mengajar di rombel tersebut' USING ERRCODE = 'BT422';
  END IF;

  IF v_rec.slot_jenis <> 'PELAJARAN' THEN
    RAISE EXCEPTION 'Slot istirahat tidak punya presensi mapel' USING ERRCODE = 'BT422';
  END IF;
  IF v_rec.slot_sem <> v_rec.pm_sem THEN
    RAISE EXCEPTION 'Slot jam bukan milik semester pengampu ini' USING ERRCODE = 'BT422';
  END IF;
  -- slot_jam.hari: 1 = Senin ... 6 = Sabtu, sama dengan ISODOW.
  IF EXTRACT(ISODOW FROM NEW.tanggal)::int <> v_rec.slot_hari THEN
    RAISE EXCEPTION 'Tanggal % tidak jatuh pada hari jam pelajaran ini', NEW.tanggal USING ERRCODE = 'BT422';
  END IF;

  IF NEW.tanggal < v_rec.tgl_mulai OR NEW.tanggal > v_rec.tgl_selesai THEN
    RAISE EXCEPTION 'Tanggal % di luar semester pengampu (% s.d. %)', NEW.tanggal, v_rec.tgl_mulai, v_rec.tgl_selesai USING ERRCODE = 'BT422';
  END IF;
  RETURN NEW;
END $$;

CREATE OR REPLACE TRIGGER trg_absensi_mapel_valid
BEFORE INSERT OR UPDATE OF id_rombel, id_pengampu, id_slot_jam, tanggal ON absensi_mapel
FOR EACH ROW EXECUTE FUNCTION trg_absensi_mapel_valid();

-- Selisih dua buku: satu baris per catatan mapel yang statusnya berbeda dari status harian siswa itu pada tanggal yang sama.
-- Siswa yang belum punya catatan di salah satu buku TIDAK dianggap konflik (belum diisi berbeda dari bertentangan).
-- Dibaca `GET /absensi/konflik` (wali kelas rombel itu dan AJ), disaring id_rombel buku harian dan rentang tanggal.
CREATE OR REPLACE VIEW v_konflik_absensi AS
SELECT h.id_rombel,
       h.tanggal,
       h.id_siswa,
       h.id               AS id_absensi_harian,
       h.status_kehadiran AS status_harian,
       h.keterangan       AS keterangan_harian,
       m.id               AS id_absensi_mapel,
       m.status_kehadiran AS status_mapel,
       m.alasan,
       m.id_pengampu,
       m.id_slot_jam,
       sj.jam_ke,
       sj.jam_mulai,
       sj.jam_selesai,
       mp.nama_mapel,
       g.nama_lengkap     AS nama_guru
FROM absensi_harian h
JOIN absensi_mapel m   ON m.id_siswa = h.id_siswa AND m.tanggal = h.tanggal
JOIN slot_jam sj       ON sj.id = m.id_slot_jam
JOIN pengampu_mapel pm ON pm.id = m.id_pengampu
JOIN mata_pelajaran mp ON mp.id = pm.id_mata_pelajaran
JOIN guru g            ON g.id = pm.id_guru
WHERE m.status_kehadiran <> h.status_kehadiran;

COMMENT ON TABLE absensi_mapel IS
  'Buku presensi mapel (KEP-25): siswa x tanggal x slot jam, diisi guru pengampu. Independen dari absensi_harian; tidak masuk rekap dan rapor.';
COMMENT ON COLUMN absensi_mapel.alasan IS 'Alasan tidak hadir di jam pelajaran ini (diisi guru). Dibaca wali kelas saat meninjau konflik.';
COMMENT ON VIEW v_konflik_absensi IS
  'Catatan mapel yang statusnya berbeda dari absensi harian siswa yang sama pada tanggal yang sama. Untuk ditinjau wali kelas (KEP-25).';
