-- database/sql/jenjang/05_constraints.sql (F1-03 jenjang, Vasha). Sumber: API_AND_DB_LOGIC.md §2.2, erd.md §6.1 dan §8.4.
-- Dijalankan `pnpm db:deploy` SETELAH migrasi Prisma dan 02_types.sql, untuk tiap schema jenjang (nama tabel tanpa prefiks).
-- IDEMPOTEN. Isi: hal yang tidak bisa ditulis Prisma. DB authoring tidak menjalankan berkas ini, jadi `migrate dev` tidak
-- melihat drift. Tidak termasuk (berkas lain): unik/CHECK jadwal dan slot_jam (15_jadwal.sql), range + EXCLUDE dan trigger
-- (06_kurikulum.sql), FK lintas schema (90_fk_yayasan.sql), hak akses (95_grants.sql).
-- Pola CHECK: DROP IF EXISTS lalu ADD, karena ADD CONSTRAINT tidak punya IF NOT EXISTS.

CREATE SEQUENCE IF NOT EXISTS seq_no_kwitansi;

-- ─── KEP-04: UNIQUE parsial pada tabel ber-deleted_at ─────────────────────────────────────────────────────────────
-- Data yang di-soft-delete tidak boleh memblokir NISN/NIS/kode aset yang sama untuk data baru. Kode memakai
-- findFirst({ where: { nisn, deleted_at: null } }), bukan findUnique/upsert, pada kolom-kolom ini.
CREATE UNIQUE INDEX IF NOT EXISTS ux_siswa_nisn ON siswa (nisn) WHERE deleted_at IS NULL AND nisn IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS ux_siswa_nis ON siswa (nis) WHERE deleted_at IS NULL;
CREATE UNIQUE INDEX IF NOT EXISTS ux_inventaris_aset_kode_aset ON inventaris_aset (kode_aset) WHERE deleted_at IS NULL;
-- Satu akun, satu guru (helper RLS SK6).
CREATE UNIQUE INDEX IF NOT EXISTS ux_guru_user ON guru (id_user) WHERE deleted_at IS NULL;
-- NIP unik per jenjang di antara baris yang belum dihapus (USL-009 butir c, di-ACC Yosua 2026-11-07). NIP boleh kosong
-- (honorer, GTY tanpa NIP), dan banyak baris kosong tidak saling bentrok. Sebelumnya hanya dicek di service (409), yang
-- tidak aman terhadap dua permintaan bersamaan. Kode memakai findFirst({ where: { nip, deleted_at: null } }).
-- Bila database yang sudah berisi data memuat NIP ganda, indeks ini gagal dibuat dan db:deploy berhenti: bereskan dulu
-- dengan SELECT nip, count(*) FROM guru WHERE deleted_at IS NULL AND nip IS NOT NULL GROUP BY nip HAVING count(*) > 1.
CREATE UNIQUE INDEX IF NOT EXISTS ux_guru_nip ON guru (nip) WHERE deleted_at IS NULL AND nip IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS ux_staf_nip ON staf (nip) WHERE deleted_at IS NULL AND nip IS NOT NULL;

-- USL-014 (di-ACC Yosua 2026-11-08): paling banyak SATU tahun ajaran dan SATU semester aktif per jenjang (per schema).
-- Indeks parsial hanya memuat baris is_active = true dan nilainya sama, jadi baris aktif kedua bentrok (23505 -> 409).
-- Nol baris aktif tetap boleh (libur antartahun ajaran). Advisory lock di service kelas (#123) tetap dipakai supaya dua
-- aktivasi bersamaan antre, bukan salah satu gagal. Urutan di service: nonaktifkan yang lain dulu, baru aktifkan satu.
CREATE UNIQUE INDEX IF NOT EXISTS ux_tahun_ajaran_aktif ON tahun_ajaran (is_active) WHERE is_active;
CREATE UNIQUE INDEX IF NOT EXISTS ux_semester_aktif ON semester (is_active) WHERE is_active;

-- ACC-3 (BUG-080, di-ACC Yosua 2026-11-24): satu mapel hanya boleh punya SATU pengampu aktif per rombel dan semester.
-- Rapor menyimpan satu nilai akhir per (siswa, mapel, semester), jadi pengampu aktif kedua menimpa nilai pengampu pertama
-- saat dihitung. Baris nonaktif (is_active = false) tidak menghalangi pengampu baru. Bila database lama memuat pengampu
-- aktif kembar, deploy berhenti dengan pesan agar admin memilih pengampu yang dipertahankan (tidak dihapus diam-diam).
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM pengampu_mapel WHERE is_active
    GROUP BY id_mata_pelajaran, id_rombel, id_semester HAVING count(*) > 1
  ) THEN
    RAISE EXCEPTION 'pengampu_mapel memuat lebih dari satu pengampu aktif untuk (mapel, rombel, semester) yang sama. Nonaktifkan atau hapus pengampu ganda dulu, lalu jalankan ulang deploy';
  END IF;
END $$;
CREATE UNIQUE INDEX IF NOT EXISTS ux_pengampu_mapel_aktif
  ON pengampu_mapel (id_mata_pelajaran, id_rombel, id_semester) WHERE is_active;

-- USL-014 butir (b): semester aktif harus milik tahun ajaran aktif. Diperiksa saat COMMIT (DEFERRABLE INITIALLY DEFERRED),
-- jadi urutan langkah di dalam satu transaksi bebas, asalkan hasil akhirnya konsisten (alur aktifkanTahunAjaran #123 lolos).
-- Tabel ini kecil (beberapa baris per jenjang), jadi pemeriksaan seluruh tabel per baris yang berubah murah.
CREATE OR REPLACE FUNCTION fn_cek_semester_aktif_milik_ta() RETURNS trigger
LANGUAGE plpgsql SET search_path FROM CURRENT AS $$
BEGIN
  IF EXISTS (SELECT 1 FROM semester s JOIN tahun_ajaran t ON t.id = s.id_tahun_ajaran WHERE s.is_active AND NOT t.is_active) THEN
    RAISE EXCEPTION 'Semester aktif harus milik tahun ajaran yang aktif. Aktifkan tahun ajarannya dulu, atau nonaktifkan semesternya'
      USING ERRCODE = 'BT409';
  END IF;
  RETURN NULL;
END $$;

-- CREATE OR REPLACE TRIGGER tidak berlaku untuk constraint trigger, jadi DROP lalu CREATE (idempoten untuk db:deploy).
DROP TRIGGER IF EXISTS ctrg_semester_aktif_milik_ta ON semester;
CREATE CONSTRAINT TRIGGER ctrg_semester_aktif_milik_ta AFTER INSERT OR UPDATE OF is_active, id_tahun_ajaran ON semester
DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION fn_cek_semester_aktif_milik_ta();
DROP TRIGGER IF EXISTS ctrg_ta_nonaktif_tanpa_semester_aktif ON tahun_ajaran;
CREATE CONSTRAINT TRIGGER ctrg_ta_nonaktif_tanpa_semester_aktif AFTER UPDATE OF is_active ON tahun_ajaran
DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION fn_cek_semester_aktif_milik_ta();

-- K-14 (BUG-112, PR #280): perpindahan semester dan tahun ajaran bersifat satu arah ke semester tepat berikutnya setelah semua rapor selesai.
-- Semester berikutnya: Ganjil -> Genap pada tahun ajaran sama; Genap -> Ganjil pada tahun ajaran berikutnya (urutan tgl_mulai).
CREATE OR REPLACE FUNCTION fn_semester_berikutnya(p_id_semester uuid) RETURNS uuid
LANGUAGE plpgsql STABLE SET search_path FROM CURRENT AS $$
DECLARE v_sem semester; v_ta tahun_ajaran; v_next uuid;
BEGIN
  SELECT * INTO v_sem FROM semester WHERE id = p_id_semester;
  IF NOT FOUND THEN RETURN NULL; END IF;
  IF v_sem.semester_ke = 1 THEN
    SELECT id INTO v_next FROM semester WHERE id_tahun_ajaran = v_sem.id_tahun_ajaran AND semester_ke = 2;
  ELSE
    SELECT * INTO v_ta FROM tahun_ajaran WHERE id = v_sem.id_tahun_ajaran;
    SELECT s.id INTO v_next
    FROM semester s JOIN tahun_ajaran ta ON ta.id = s.id_tahun_ajaran
    WHERE s.semester_ke = 1 AND ta.tgl_mulai > v_ta.tgl_mulai
    ORDER BY ta.tgl_mulai LIMIT 1;
  END IF;
  RETURN v_next;
END $$;

-- Penjaga level database untuk BUG-112: menolak mundur semester/tahun ajaran atau melompati semester di luar jalur resmi sp_naik_semester.
CREATE OR REPLACE FUNCTION fn_guard_semester_satu_arah() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path FROM CURRENT AS $$
DECLARE
  v_lama_id uuid; v_lama_mulai date; v_lama_ke smallint; v_belum int;
BEGIN
  IF current_setting('app.naik_semester', true) = 'on' THEN RETURN NEW; END IF;
  IF session_user <> 'siakad_app' AND current_setting('seed.lingkungan', true) IN ('dev', 'uji') THEN RETURN NEW; END IF;

  -- Catat semester yang baru saja dinonaktifkan di transaksi ini agar pola 2 langkah (UPDATE false -> UPDATE true) tetap terjaga.
  IF OLD.is_active AND NOT NEW.is_active THEN
    PERFORM set_config('app.sem_nonaktif_id', OLD.id::text, true);
    PERFORM set_config('app.sem_nonaktif_mulai', OLD.tgl_mulai::text, true);
    PERFORM set_config('app.sem_nonaktif_ke', OLD.semester_ke::text, true);
    RETURN NEW;
  END IF;

  IF NOT OLD.is_active AND NEW.is_active THEN
    SELECT id, tgl_mulai, semester_ke INTO v_lama_id, v_lama_mulai, v_lama_ke
    FROM semester WHERE is_active AND id <> NEW.id LIMIT 1;
    IF v_lama_id IS NULL THEN
      v_lama_id := NULLIF(current_setting('app.sem_nonaktif_id', true), '')::uuid;
      v_lama_mulai := NULLIF(current_setting('app.sem_nonaktif_mulai', true), '')::date;
      v_lama_ke := NULLIF(current_setting('app.sem_nonaktif_ke', true), '')::smallint;
    END IF;
    IF v_lama_id IS NOT NULL AND v_lama_id <> NEW.id THEN
      IF NEW.tgl_mulai < v_lama_mulai THEN
        RAISE EXCEPTION 'Tidak dapat mundur ke semester sebelumnya; perpindahan semester bersifat satu arah' USING ERRCODE = 'BT409';
      END IF;
      IF NEW.id IS DISTINCT FROM fn_semester_berikutnya(v_lama_id) THEN
        RAISE EXCEPTION 'Hanya dapat naik ke semester tepat berikutnya secara berurutan' USING ERRCODE = 'BT409';
      END IF;
      SELECT count(*)::int INTO v_belum
      FROM penempatan_siswa ps
      JOIN rombel r ON r.id = ps.id_rombel AND r.id_semester = v_lama_id
      JOIN siswa s ON s.id = ps.id_siswa AND s.deleted_at IS NULL AND s.status_siswa = 'AKTIF'
      LEFT JOIN rapor_catatan rc ON rc.id_siswa = ps.id_siswa AND rc.id_semester = v_lama_id
      WHERE ps.status = 'AKTIF'
        AND (rc.status_rapor IS DISTINCT FROM 'DISETUJUI' OR (v_lama_ke = 2 AND rc.keputusan IS NULL));
      IF v_belum > 0 THEN
        RAISE EXCEPTION 'Masih ada % siswa yang rapornya belum disetujui pada semester aktif; selesaikan seluruh rapor sebelum naik semester', v_belum
          USING ERRCODE = 'BT422';
      END IF;
    END IF;
  END IF;
  RETURN NEW;
END $$;

REVOKE ALL ON FUNCTION fn_guard_semester_satu_arah() FROM PUBLIC;
CREATE OR REPLACE TRIGGER trg_semester_satu_arah BEFORE UPDATE OF is_active ON semester
FOR EACH ROW EXECUTE FUNCTION fn_guard_semester_satu_arah();

CREATE OR REPLACE FUNCTION fn_guard_ta_satu_arah() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path FROM CURRENT AS $$
DECLARE v_lama_mulai date;
BEGIN
  IF current_setting('app.naik_semester', true) = 'on' THEN RETURN NEW; END IF;
  IF session_user <> 'siakad_app' AND current_setting('seed.lingkungan', true) IN ('dev', 'uji') THEN RETURN NEW; END IF;

  IF OLD.is_active AND NOT NEW.is_active THEN
    PERFORM set_config('app.ta_nonaktif_mulai', OLD.tgl_mulai::text, true);
    RETURN NEW;
  END IF;

  IF NOT OLD.is_active AND NEW.is_active THEN
    SELECT tgl_mulai INTO v_lama_mulai FROM tahun_ajaran WHERE is_active AND id <> NEW.id LIMIT 1;
    IF v_lama_mulai IS NULL THEN
      v_lama_mulai := NULLIF(current_setting('app.ta_nonaktif_mulai', true), '')::date;
    END IF;
    IF v_lama_mulai IS NOT NULL AND NEW.tgl_mulai < v_lama_mulai THEN
      RAISE EXCEPTION 'Tidak dapat mundur ke tahun ajaran sebelumnya; perpindahan tahun ajaran bersifat satu arah' USING ERRCODE = 'BT409';
    END IF;
  END IF;
  RETURN NEW;
END $$;

REVOKE ALL ON FUNCTION fn_guard_ta_satu_arah() FROM PUBLIC;
CREATE OR REPLACE TRIGGER trg_ta_satu_arah BEFORE UPDATE OF is_active ON tahun_ajaran
FOR EACH ROW EXECUTE FUNCTION fn_guard_ta_satu_arah();

-- ─── KEP-03: unik penilaian dengan NULLS NOT DISTINCT (PostgreSQL 15+) ────────────────────────────────────────────
-- UNIQUE biasa menganggap NULL berbeda, sehingga nilai ganda untuk sel yang sama lolos diam-diam dan bulk upsert
-- (ON CONFLICT) tidak mungkin dibuat. Kolom id_lingkup_materi, id_tujuan_pembelajaran, teknik_penilaian boleh NULL.
CREATE UNIQUE INDEX IF NOT EXISTS ux_penilaian_formatif_sel ON penilaian_formatif
  (id_siswa, id_pengampu, id_semester, id_tujuan_pembelajaran, teknik_penilaian) NULLS NOT DISTINCT;
CREATE UNIQUE INDEX IF NOT EXISTS ux_penilaian_sumatif_sel ON penilaian_sumatif
  (id_siswa, id_pengampu, id_semester, jenis_sumatif, id_lingkup_materi, id_tujuan_pembelajaran, teknik) NULLS NOT DISTINCT;

-- ─── Unique expression (COALESCE) ─────────────────────────────────────────────────────────────────────────────────
-- KEP-11 / D18: tidak ada dua konfigurasi bobot yang sama spesifiknya.
CREATE UNIQUE INDEX IF NOT EXISTS ux_konfigurasi_bobot_cakupan ON konfigurasi_bobot_nilai (
  COALESCE(id_mata_pelajaran, '00000000-0000-0000-0000-000000000000'::uuid),
  COALESCE(tingkat, ''), COALESCE(fase, ''), COALESCE(program_keahlian, ''),
  COALESCE(id_semester, '00000000-0000-0000-0000-000000000000'::uuid));
-- D10: satu kurikulum per (tahun ajaran, tingkat, program keahlian). NULL = berlaku untuk semua program.
CREATE UNIQUE INDEX IF NOT EXISTS ux_kurikulum_berlaku_cakupan ON kurikulum_berlaku
  (id_tahun_ajaran, tingkat, COALESCE(program_keahlian, ''));
-- D20: satu template per (mapel atau default jenjang, jenis).
CREATE UNIQUE INDEX IF NOT EXISTS ux_template_deskripsi_cakupan ON template_deskripsi
  (COALESCE(id_mata_pelajaran, '00000000-0000-0000-0000-000000000000'::uuid), jenis);
-- erd.md §8.3: satu kegiatan kokurikuler per (semester, tingkat, rombel atau semua, jenis, urutan sumatif).
CREATE UNIQUE INDEX IF NOT EXISTS ux_kegiatan_kokurikuler_cakupan ON kegiatan_kokurikuler
  (id_semester, tingkat, COALESCE(id_rombel, '00000000-0000-0000-0000-000000000000'::uuid), jenis, urutan_sumatif);

-- ─── Indeks di luar Prisma (erd.md §6.1) ──────────────────────────────────────────────────────────────────────────
CREATE INDEX IF NOT EXISTS ix_siswa_atribut_gin ON siswa USING gin (atribut_spesifik);
CREATE INDEX IF NOT EXISTS ix_mata_pelajaran_atribut_gin ON mata_pelajaran USING gin (atribut_spesifik);
-- SK1: cari siswa dengan ILIKE '%...%'. Opclass dari schema ext (yayasan/00_extensions.sql berjalan lebih dulu).
CREATE INDEX IF NOT EXISTS ix_siswa_nama_trgm ON siswa USING gin (nama_lengkap ext.gin_trgm_ops);
-- F2-09 (tinjauan query API): GET /siswa?q= memakai (nama ILIKE '%q%' OR nisn LIKE 'q%' OR nis LIKE 'q%'). Dalam satu OR, planner hanya
-- boleh BitmapOr bila SEMUA cabang punya indeks yang bisa dipakai. ux_siswa_nis/ux_siswa_nisn ber-opclass bawaan, dan pada collation
-- non-C (en_US.utf8) LIKE 'q%' tidak bisa memakainya, jadi indeks trigram di atas ikut tak terpakai (Seq Scan). Dengan dua indeks
-- pattern_ops ini kueri hitung count(*) pada 201.600 baris turun 245 -> 20 ms (docs/05_laporan/lampiran-explain/SK1-ringkasan.md).
CREATE INDEX IF NOT EXISTS ix_siswa_nisn_pat ON siswa (nisn varchar_pattern_ops) WHERE deleted_at IS NULL AND nisn IS NOT NULL;
CREATE INDEX IF NOT EXISTS ix_siswa_nis_pat ON siswa (nis varchar_pattern_ops) WHERE deleted_at IS NULL;
-- SK2: fn_tunggakan_spp dan KSR-08 hanya membaca tagihan yang belum lunas.
CREATE INDEX IF NOT EXISTS ix_tagihan_tunggak ON tagihan_spp (id_siswa, tgl_jatuh_tempo)
  INCLUDE (sisa_tagihan, id_jenis_tagihan) WHERE status_tagihan IN ('BELUM_BAYAR', 'SEBAGIAN');
-- SK3: fn_leger_rombel (index-only scan).
CREATE INDEX IF NOT EXISTS ix_rapor_leger ON rapor_intrakurikuler (id_semester, jenis_rapor, id_siswa)
  INCLUDE (id_mata_pelajaran, nilai_akhir_angka);
-- Publisher outbox hanya membaca event yang belum terkirim.
CREATE INDEX IF NOT EXISTS ix_outbox_belum ON outbox_event (id) WHERE dikirim_at IS NULL;
-- Gelombang 1 (N3 KSR-07A & N5 YAY-05): laporan keuangan harian/bulanan dan tren yayasan menurut rentang tanggal pembayaran.
CREATE INDEX IF NOT EXISTS ix_pembayaran_created_at ON pembayaran (created_at, metode_pembayaran)
  INCLUDE (nominal_bayar, id_tagihan, id_shift_kasir);
-- Gelombang 1 (N3 KSR-07A): rekap shift kasir menurut rentang waktu buka dan status shift.
CREATE INDEX IF NOT EXISTS ix_shift_kasir_waktu_buka ON shift_kasir (waktu_buka DESC, status_shift)
  INCLUDE (id_petugas, total_penerimaan);
-- Gelombang 1 (N3 KSR-07A): rekap dispensasi kartu ujian menurut periode waktu pencatatan.
CREATE INDEX IF NOT EXISTS ix_override_kasir_created_at ON riwayat_override_kasir (created_at DESC)
  INCLUDE (id_hak_akses, id_petugas_kasir, nominal_tunggakan_saat_itu, berlaku_sampai);
-- Gelombang 1 (N4 ADM-53 & N5 YAY-01): daftar rapor per semester, rombel, dan status (ekspor ZIP dan pantauan persetujuan).
CREATE INDEX IF NOT EXISTS ix_rapor_catatan_sem_rombel_status ON rapor_catatan (id_semester, id_rombel, status_rapor)
  INCLUDE (id_siswa, is_locked);
-- Gelombang 1 (N4 ADM-53 & N5 YAY-01): daftar siswa aktif satu rombel (index-only scan untuk fn_dashboard_pen dan ekspor rombel).
CREATE INDEX IF NOT EXISTS ix_penempatan_rombel_aktif ON penempatan_siswa (id_rombel, id_siswa)
  WHERE status = 'AKTIF';
-- Gelombang 2 (N6 ADM-49 & N7 ADM-28): riwayat mutasi terbaru per siswa (dipakai susunNilaiPlaceholder surat mutasi) dan daftar mutasi.
CREATE INDEX IF NOT EXISTS ix_mutasi_siswa_riwayat ON mutasi_siswa (id_siswa, tanggal DESC, created_at DESC);
CREATE INDEX IF NOT EXISTS ix_mutasi_siswa_daftar ON mutasi_siswa (jenis, tanggal DESC, created_at DESC)
  INCLUDE (id_siswa, id_semester);
CREATE INDEX IF NOT EXISTS ix_mutasi_siswa_semester ON mutasi_siswa (id_semester, tanggal DESC, created_at DESC, id DESC)
  INCLUDE (id_siswa, jenis);
-- Gelombang 2 (N7 ADM-27, ADM-28, SO-08): daftar template aktif, daftar surat menurut status/waktu, dan arsip surat bertanda tangan per siswa.
CREATE INDEX IF NOT EXISTS ix_template_surat_daftar ON template_surat (is_active DESC, jenis_surat, nama_template, id);
CREATE INDEX IF NOT EXISTS ix_surat_digital_status_created ON surat_digital (status_surat, created_at DESC, id DESC)
  INCLUDE (jenis_surat, id_siswa, id_template);
CREATE INDEX IF NOT EXISTS ix_surat_digital_siswa_ttd ON surat_digital (id_siswa, signed_at DESC, id DESC)
  WHERE status_surat = 'DITANDATANGANI';
-- Gelombang 2 (N8 ADM-39, SO-06, YAY-06): pengaduan milik pelapor, daftar masuk/yayasan lintas 6 schema, dan linimasa respon + eskalasi.
CREATE INDEX IF NOT EXISTS ix_pengaduan_pelapor_created ON pengaduan (id_pelapor, created_at DESC, id DESC);
CREATE INDEX IF NOT EXISTS ix_pengaduan_tujuan_status_created ON pengaduan (tujuan_pengaduan, status, created_at DESC, id DESC);
CREATE INDEX IF NOT EXISTS ix_pengaduan_respon_linimasa ON pengaduan_respon (id_pengaduan, created_at ASC, id ASC)
  INCLUDE (tipe_respon, id_responder);
-- Gelombang 2 (N11 Direktori Tendik GET /guru/direktori): daftar guru dan staf aktif terurut nama_lengkap tanpa kolom sensitif.
CREATE INDEX IF NOT EXISTS ix_guru_direktori_aktif ON guru (nama_lengkap, id)
  INCLUDE (jabatan) WHERE deleted_at IS NULL AND is_active;
CREATE INDEX IF NOT EXISTS ix_staf_direktori_aktif ON staf (nama_lengkap, id)
  INCLUDE (jabatan, bagian) WHERE deleted_at IS NULL AND is_active;
-- Gelombang 2 (N12 Prestasi Siswa GET /prestasi & GET /prestasi/saya): daftar prestasi terurut terbaru menurut semester/tingkat/jenis dan portofolio siswa.
CREATE INDEX IF NOT EXISTS ix_prestasi_siswa_daftar ON prestasi_siswa (id_semester, tingkat, jenis, created_at DESC, id DESC);
CREATE INDEX IF NOT EXISTS ix_prestasi_siswa_riwayat ON prestasi_siswa (id_siswa, created_at DESC, id DESC)
  INCLUDE (id_semester, jenis, tingkat);
-- SK9 (F5-08, spesifikasi-msbd/10 §4): id_pengampu menentukan id_semester secara fungsional; tanpa extended statistics
-- planner mengalikan selektivitas kedua kolom (underestimasi ~6x pada 6 semester).
CREATE STATISTICS IF NOT EXISTS st_sumatif_dep (dependencies) ON id_pengampu, id_semester FROM penilaian_sumatif;
-- F5-08 (spesifikasi-msbd/10 §5): tabel penilaian besar dengan update sedang -> autovacuum/analyze lebih responsif.
ALTER TABLE penilaian_sumatif SET (autovacuum_vacuum_scale_factor = 0.05, autovacuum_analyze_scale_factor = 0.02);

-- ─── CHECK: jenis kelamin, tanggal, kapasitas ────────────────────────────────────────────────────────────────────
ALTER TABLE siswa DROP CONSTRAINT IF EXISTS ck_siswa_jk;
ALTER TABLE siswa ADD  CONSTRAINT ck_siswa_jk CHECK (jenis_kelamin IN ('L', 'P'));
ALTER TABLE siswa DROP CONSTRAINT IF EXISTS ck_siswa_status;
ALTER TABLE siswa ADD  CONSTRAINT ck_siswa_status
  CHECK (status_siswa IN ('AKTIF', 'LULUS', 'PINDAH', 'KELUAR', 'DIKELUARKAN'));
ALTER TABLE guru DROP CONSTRAINT IF EXISTS ck_guru_jk;
ALTER TABLE guru ADD  CONSTRAINT ck_guru_jk CHECK (jenis_kelamin IS NULL OR jenis_kelamin IN ('L', 'P'));

-- D29: NIK polos dilarang. nik_enc dan nik_hash datang berpasangan.
ALTER TABLE orang_tua DROP CONSTRAINT IF EXISTS ck_orang_tua_nik_pasangan;
ALTER TABLE orang_tua ADD  CONSTRAINT ck_orang_tua_nik_pasangan CHECK ((nik_enc IS NULL) = (nik_hash IS NULL));

ALTER TABLE tahun_ajaran DROP CONSTRAINT IF EXISTS ck_tahun_ajaran_tanggal;
ALTER TABLE tahun_ajaran ADD  CONSTRAINT ck_tahun_ajaran_tanggal CHECK (tgl_selesai >= tgl_mulai);
ALTER TABLE semester DROP CONSTRAINT IF EXISTS ck_semester_ke;
ALTER TABLE semester ADD  CONSTRAINT ck_semester_ke CHECK (semester_ke IN (1, 2));
ALTER TABLE semester DROP CONSTRAINT IF EXISTS ck_semester_tanggal;
ALTER TABLE semester ADD  CONSTRAINT ck_semester_tanggal CHECK (tgl_selesai >= tgl_mulai);
ALTER TABLE kelas DROP CONSTRAINT IF EXISTS ck_kelas_kapasitas;
ALTER TABLE kelas ADD  CONSTRAINT ck_kelas_kapasitas CHECK (kapasitas IS NULL OR kapasitas > 0);

-- D34
ALTER TABLE penempatan_siswa DROP CONSTRAINT IF EXISTS ck_penempatan_status;
ALTER TABLE penempatan_siswa ADD  CONSTRAINT ck_penempatan_status CHECK (status IN ('AKTIF', 'SELESAI', 'PINDAH', 'KELUAR'));

-- D23, D24 (Potong). SEMENTARA: erd.md hanya menulis "SEKOLAH … INTERNASIONAL" untuk tingkat prestasi; jenjang di
-- tengahnya disusun dari tingkat lomba umum di Indonesia. Pemilik: Vasha. Ganti lewat usulan bila sekolah punya daftar sendiri.
ALTER TABLE mutasi_siswa DROP CONSTRAINT IF EXISTS ck_mutasi_jenis;
ALTER TABLE mutasi_siswa ADD  CONSTRAINT ck_mutasi_jenis CHECK (jenis IN ('MASUK', 'KELUAR'));
ALTER TABLE prestasi_siswa DROP CONSTRAINT IF EXISTS ck_prestasi_jenis;
ALTER TABLE prestasi_siswa ADD  CONSTRAINT ck_prestasi_jenis CHECK (jenis IN ('AKADEMIK', 'NON_AKADEMIK'));
ALTER TABLE prestasi_siswa DROP CONSTRAINT IF EXISTS ck_prestasi_tingkat;
ALTER TABLE prestasi_siswa ADD  CONSTRAINT ck_prestasi_tingkat
  CHECK (tingkat IN ('SEKOLAH', 'KECAMATAN', 'KABUPATEN', 'PROVINSI', 'NASIONAL', 'INTERNASIONAL'));

-- ─── CHECK: kurikulum dan penilaian ──────────────────────────────────────────────────────────────────────────────
-- D16: nilai kelompok_mapel dikunci.
ALTER TABLE mata_pelajaran DROP CONSTRAINT IF EXISTS ck_mapel_kelompok;
ALTER TABLE mata_pelajaran ADD  CONSTRAINT ck_mapel_kelompok CHECK (kelompok_mapel IN ('UMUM', 'PILIHAN', 'MULOK', 'KEJURUAN'));

ALTER TABLE konfigurasi_bobot_nilai DROP CONSTRAINT IF EXISTS ck_bobot_positif;
ALTER TABLE konfigurasi_bobot_nilai ADD  CONSTRAINT ck_bobot_positif
  CHECK (bobot_sumatif_lm >= 0 AND bobot_sumatif_akhir >= 0 AND bobot_sumatif_lm + bobot_sumatif_akhir > 0);
-- D18
ALTER TABLE konfigurasi_bobot_nilai DROP CONSTRAINT IF EXISTS ck_bobot_metode;
ALTER TABLE konfigurasi_bobot_nilai ADD  CONSTRAINT ck_bobot_metode CHECK (metode_nilai_akhir IN ('RATA_LM_SAS', 'BOBOT_LM_SAS'));
ALTER TABLE konfigurasi_bobot_nilai DROP CONSTRAINT IF EXISTS ck_bobot_sumber_deskripsi;
ALTER TABLE konfigurasi_bobot_nilai ADD  CONSTRAINT ck_bobot_sumber_deskripsi CHECK (sumber_deskripsi IN ('SUMATIF_TP', 'FORMATIF_TP'));
-- Nilai disimpan dua desimal, jadi pembulatan cetak tidak melebihi 2.
ALTER TABLE konfigurasi_bobot_nilai DROP CONSTRAINT IF EXISTS ck_bobot_pembulatan;
ALTER TABLE konfigurasi_bobot_nilai ADD  CONSTRAINT ck_bobot_pembulatan CHECK (pembulatan BETWEEN 0 AND 2);
ALTER TABLE konfigurasi_bobot_nilai DROP CONSTRAINT IF EXISTS ck_bobot_tambahan_obj;
ALTER TABLE konfigurasi_bobot_nilai ADD  CONSTRAINT ck_bobot_tambahan_obj CHECK (jsonb_typeof(bobot_tambahan) = 'object');
ALTER TABLE konfigurasi_bobot_nilai DROP CONSTRAINT IF EXISTS ck_bobot_kkm;
ALTER TABLE konfigurasi_bobot_nilai ADD  CONSTRAINT ck_bobot_kkm CHECK (kkm IS NULL OR (kkm >= 0 AND kkm <= 100));

-- D19 (rentang 0-100, min <= maks; tumpang tindih ditolak EXCLUDE di 06_kurikulum.sql)
ALTER TABLE interval_predikat DROP CONSTRAINT IF EXISTS ck_interval_rentang;
ALTER TABLE interval_predikat ADD  CONSTRAINT ck_interval_rentang CHECK (nilai_min >= 0 AND nilai_maks <= 100 AND nilai_min <= nilai_maks);
-- D20
ALTER TABLE template_deskripsi DROP CONSTRAINT IF EXISTS ck_template_deskripsi_jenis;
ALTER TABLE template_deskripsi ADD  CONSTRAINT ck_template_deskripsi_jenis CHECK (jenis IN ('INTRA', 'KOKURIKULER', 'EKSTRA', 'CATATAN'));
-- D21
ALTER TABLE periode_input_nilai DROP CONSTRAINT IF EXISTS ck_periode_input_jenis;
ALTER TABLE periode_input_nilai ADD  CONSTRAINT ck_periode_input_jenis CHECK (jenis IN ('HARIAN', 'STS', 'SAS', 'KOKURIKULER'));
ALTER TABLE periode_input_nilai DROP CONSTRAINT IF EXISTS ck_periode_input_waktu;
ALTER TABLE periode_input_nilai ADD  CONSTRAINT ck_periode_input_waktu CHECK (selesai > mulai);

-- D17: SLM wajib id_lingkup_materi. SAS/STS wajib tanpa LM dan tanpa TP. Trigger trg_sumatif_isi_lm (06_kurikulum.sql)
-- mengisi LM dari TP sebelum CHECK ini dievaluasi.
ALTER TABLE penilaian_sumatif DROP CONSTRAINT IF EXISTS ck_sumatif_jenis;
ALTER TABLE penilaian_sumatif ADD  CONSTRAINT ck_sumatif_jenis CHECK (jenis_sumatif IN ('SLM', 'SAS', 'STS'));
ALTER TABLE penilaian_sumatif DROP CONSTRAINT IF EXISTS ck_sumatif_teknik;
ALTER TABLE penilaian_sumatif ADD  CONSTRAINT ck_sumatif_teknik CHECK (teknik IN ('TES', 'NON_TES'));
ALTER TABLE penilaian_sumatif DROP CONSTRAINT IF EXISTS ck_sumatif_konsistensi;
ALTER TABLE penilaian_sumatif ADD  CONSTRAINT ck_sumatif_konsistensi CHECK (
  (jenis_sumatif = 'SLM' AND id_lingkup_materi IS NOT NULL) OR
  (jenis_sumatif IN ('SAS', 'STS') AND id_lingkup_materi IS NULL AND id_tujuan_pembelajaran IS NULL));
-- D14
ALTER TABLE penilaian_k13 DROP CONSTRAINT IF EXISTS ck_k13_aspek;
ALTER TABLE penilaian_k13 ADD  CONSTRAINT ck_k13_aspek CHECK (aspek IN ('PENGETAHUAN', 'KETERAMPILAN'));
ALTER TABLE penilaian_k13 DROP CONSTRAINT IF EXISTS ck_k13_jenis;
ALTER TABLE penilaian_k13 ADD  CONSTRAINT ck_k13_jenis
  CHECK (jenis IN ('HARIAN', 'PTS', 'PAS', 'PRAKTIK', 'PRODUK', 'PROYEK', 'PORTOFOLIO'));
ALTER TABLE penilaian_k13 DROP CONSTRAINT IF EXISTS ck_k13_aspek_jenis;
ALTER TABLE penilaian_k13 ADD  CONSTRAINT ck_k13_aspek_jenis CHECK (
  (aspek = 'PENGETAHUAN' AND jenis IN ('HARIAN', 'PTS', 'PAS')) OR
  (aspek = 'KETERAMPILAN' AND jenis IN ('PRAKTIK', 'PRODUK', 'PROYEK', 'PORTOFOLIO')));
ALTER TABLE penilaian_k13 DROP CONSTRAINT IF EXISTS ck_k13_urutan;
ALTER TABLE penilaian_k13 ADD  CONSTRAINT ck_k13_urutan CHECK (urutan >= 1);
-- Sikap K13: predikat standar SB (Sangat Baik), B (Baik), C (Cukup), K (Kurang).
ALTER TABLE rapor_sikap_k13 DROP CONSTRAINT IF EXISTS ck_sikap_k13_spiritual;
ALTER TABLE rapor_sikap_k13 ADD  CONSTRAINT ck_sikap_k13_spiritual
  CHECK (predikat_spiritual IS NULL OR predikat_spiritual IN ('SB', 'B', 'C', 'K'));
ALTER TABLE rapor_sikap_k13 DROP CONSTRAINT IF EXISTS ck_sikap_k13_sosial;
ALTER TABLE rapor_sikap_k13 ADD  CONSTRAINT ck_sikap_k13_sosial
  CHECK (predikat_sosial IS NULL OR predikat_sosial IN ('SB', 'B', 'C', 'K'));
-- Kokurikuler (erd.md §8.3)
ALTER TABLE kegiatan_kokurikuler DROP CONSTRAINT IF EXISTS ck_kegiatan_jenis;
ALTER TABLE kegiatan_kokurikuler ADD  CONSTRAINT ck_kegiatan_jenis CHECK (jenis IN ('LINTAS_DISIPLIN', 'KAIH', 'CARA_LAIN'));
ALTER TABLE kegiatan_kokurikuler DROP CONSTRAINT IF EXISTS ck_kegiatan_urutan;
ALTER TABLE kegiatan_kokurikuler ADD  CONSTRAINT ck_kegiatan_urutan CHECK (urutan_sumatif BETWEEN 1 AND 5);
ALTER TABLE rapor_kokurikuler DROP CONSTRAINT IF EXISTS ck_rapor_kokurikuler_ringkasan;
ALTER TABLE rapor_kokurikuler ADD  CONSTRAINT ck_rapor_kokurikuler_ringkasan CHECK (jsonb_typeof(ringkasan) = 'object');

-- ─── CHECK: rapor ────────────────────────────────────────────────────────────────────────────────────────────────
-- D11
ALTER TABLE rapor_intrakurikuler DROP CONSTRAINT IF EXISTS ck_rapor_jenis_kurikulum;
ALTER TABLE rapor_intrakurikuler ADD  CONSTRAINT ck_rapor_jenis_kurikulum CHECK (jenis_kurikulum IN ('K13', 'MERDEKA'));
ALTER TABLE rapor_intrakurikuler DROP CONSTRAINT IF EXISTS ck_rapor_jenis_rapor;
ALTER TABLE rapor_intrakurikuler ADD  CONSTRAINT ck_rapor_jenis_rapor CHECK (jenis_rapor IN ('STS', 'SAS'));
ALTER TABLE rapor_intrakurikuler DROP CONSTRAINT IF EXISTS ck_rapor_sumber;
ALTER TABLE rapor_intrakurikuler ADD  CONSTRAINT ck_rapor_sumber CHECK (sumber IN ('HITUNG', 'IMPORT'));
-- Rapor historis hasil impor selalu terkunci.
ALTER TABLE rapor_intrakurikuler DROP CONSTRAINT IF EXISTS ck_rapor_import_terkunci;
ALTER TABLE rapor_intrakurikuler ADD  CONSTRAINT ck_rapor_import_terkunci CHECK (sumber <> 'IMPORT' OR is_locked);

-- D2, D34
ALTER TABLE rapor_catatan DROP CONSTRAINT IF EXISTS ck_rapor_status;
ALTER TABLE rapor_catatan ADD  CONSTRAINT ck_rapor_status CHECK (status_rapor IN ('DRAFT', 'DIAJUKAN', 'DISETUJUI'));
ALTER TABLE rapor_catatan DROP CONSTRAINT IF EXISTS ck_rapor_catatan_keputusan;
ALTER TABLE rapor_catatan ADD  CONSTRAINT ck_rapor_catatan_keputusan CHECK (keputusan IS NULL OR keputusan IN ('NAIK', 'TINGGAL', 'LULUS'));
ALTER TABLE rapor_catatan DROP CONSTRAINT IF EXISTS ck_rapor_catatan_kesehatan;
ALTER TABLE rapor_catatan ADD  CONSTRAINT ck_rapor_catatan_kesehatan CHECK (jsonb_typeof(kondisi_kesehatan) = 'object');
ALTER TABLE rapor_catatan DROP CONSTRAINT IF EXISTS ck_rapor_catatan_absen;
ALTER TABLE rapor_catatan ADD  CONSTRAINT ck_rapor_catatan_absen CHECK (sakit >= 0 AND izin >= 0 AND alpha >= 0);
ALTER TABLE rapor_catatan DROP CONSTRAINT IF EXISTS ck_rapor_catatan_badan;
ALTER TABLE rapor_catatan ADD  CONSTRAINT ck_rapor_catatan_badan
  CHECK ((tinggi_badan IS NULL OR tinggi_badan > 0) AND (berat_badan IS NULL OR berat_badan > 0));

-- D27, D26 dan D12-D13 (CHECK diskriminator) ada di 06_kurikulum.sql.

-- ─── CHECK: keuangan dan kartu ujian ────────────────────────────────────────────────────────────────────────────
ALTER TABLE tagihan_spp DROP CONSTRAINT IF EXISTS ck_tagihan_status;
ALTER TABLE tagihan_spp ADD  CONSTRAINT ck_tagihan_status CHECK (status_tagihan IN ('BELUM_BAYAR', 'SEBAGIAN', 'LUNAS', 'BATAL'));
ALTER TABLE tagihan_spp DROP CONSTRAINT IF EXISTS ck_tagihan_saldo;
ALTER TABLE tagihan_spp ADD  CONSTRAINT ck_tagihan_saldo
  CHECK (sisa_tagihan >= 0 AND total_dibayar >= 0 AND sisa_tagihan = total_tagihan - total_dibayar);
ALTER TABLE pembayaran DROP CONSTRAINT IF EXISTS ck_pembayaran_nominal;
ALTER TABLE pembayaran ADD  CONSTRAINT ck_pembayaran_nominal CHECK (nominal_bayar > 0);
ALTER TABLE shift_kasir DROP CONSTRAINT IF EXISTS ck_shift_status;
ALTER TABLE shift_kasir ADD  CONSTRAINT ck_shift_status CHECK (status_shift IN ('BUKA', 'TUTUP'));

-- D7
ALTER TABLE periode_ujian DROP CONSTRAINT IF EXISTS ck_periode_ujian_penempatan;
ALTER TABLE periode_ujian ADD  CONSTRAINT ck_periode_ujian_penempatan CHECK (status_penempatan IN ('BELUM', 'DRAFT', 'DIUMUMKAN'));
ALTER TABLE periode_ujian DROP CONSTRAINT IF EXISTS ck_periode_ujian_tanggal;
ALTER TABLE periode_ujian ADD  CONSTRAINT ck_periode_ujian_tanggal CHECK (tgl_selesai >= tgl_mulai);

-- ACC-3 (BUG-089): kondisi ruangan hanya BAIK atau TIDAK BAIK, rincian di keterangan_kondisi. Isi lama yang bukan keduanya dipindahkan
-- ke keterangan_kondisi dan kondisinya menjadi TIDAK BAIK (isian bebas seperti "lumayan" tidak bisa dianggap BAIK).
UPDATE ruangan SET kondisi = 'BAIK' WHERE kondisi IS NOT NULL AND upper(btrim(kondisi)) = 'BAIK' AND kondisi <> 'BAIK';
UPDATE ruangan SET kondisi = 'TIDAK BAIK' WHERE kondisi IS NOT NULL AND upper(btrim(kondisi)) = 'TIDAK BAIK' AND kondisi <> 'TIDAK BAIK';
UPDATE ruangan SET keterangan_kondisi = coalesce(keterangan_kondisi, left(kondisi, 200)), kondisi = 'TIDAK BAIK'
WHERE kondisi IS NOT NULL AND kondisi NOT IN ('BAIK', 'TIDAK BAIK');
ALTER TABLE ruangan DROP CONSTRAINT IF EXISTS ck_ruangan_kondisi;
ALTER TABLE ruangan ADD  CONSTRAINT ck_ruangan_kondisi CHECK (kondisi IS NULL OR kondisi IN ('BAIK', 'TIDAK BAIK'));

-- ACC-1 (BUG-059, BUG-061, BUG-063): jenis ujian hanya PTS/PAS, satu periode per (semester, jenis), dan paling banyak SATU periode aktif.
-- Data lama dibereskan dulu supaya constraint bisa dibuat: UTS menjadi PTS dan UAS menjadi PAS; periode aktif di luar semester aktif
-- dinonaktifkan, dan bila masih ada beberapa yang aktif hanya periode dengan tanggal mulai terbaru yang dipertahankan. Kembar dalam
-- satu semester TIDAK dibuang otomatis (bisa membawa kartu dan nomor peserta): deploy berhenti dengan pesan supaya admin yang memilih.
UPDATE periode_ujian SET jenis_ujian = 'PTS' WHERE jenis_ujian = 'UTS';
UPDATE periode_ujian SET jenis_ujian = 'PAS' WHERE jenis_ujian = 'UAS';
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM periode_ujian WHERE jenis_ujian NOT IN ('PTS', 'PAS')) THEN
    RAISE EXCEPTION 'periode_ujian memuat jenis_ujian selain PTS/PAS. Ubah dulu datanya (UTS menjadi PTS, UAS menjadi PAS), lalu jalankan ulang deploy';
  END IF;
  IF EXISTS (SELECT 1 FROM periode_ujian GROUP BY id_semester, jenis_ujian HAVING count(*) > 1) THEN
    RAISE EXCEPTION 'periode_ujian memuat periode kembar (semester dan jenis sama). Gabungkan atau hapus yang kembar dulu, lalu jalankan ulang deploy';
  END IF;
END $$;
UPDATE periode_ujian p SET is_active = false
WHERE p.is_active AND NOT EXISTS (SELECT 1 FROM semester s WHERE s.id = p.id_semester AND s.is_active);
UPDATE periode_ujian p SET is_active = false
WHERE p.is_active AND p.id <> (SELECT x.id FROM periode_ujian x WHERE x.is_active ORDER BY x.tgl_mulai DESC, x.id LIMIT 1);
ALTER TABLE periode_ujian DROP CONSTRAINT IF EXISTS ck_periode_ujian_jenis;
ALTER TABLE periode_ujian ADD  CONSTRAINT ck_periode_ujian_jenis CHECK (jenis_ujian IN ('PTS', 'PAS'));
CREATE UNIQUE INDEX IF NOT EXISTS ux_periode_ujian_semester_jenis ON periode_ujian (id_semester, jenis_ujian);
CREATE UNIQUE INDEX IF NOT EXISTS ux_periode_ujian_aktif ON periode_ujian (is_active) WHERE is_active;
ALTER TABLE hak_akses_kartu_ujian DROP CONSTRAINT IF EXISTS ck_kartu_status;
ALTER TABLE hak_akses_kartu_ujian ADD  CONSTRAINT ck_kartu_status CHECK (
  (status_akses = 'BLOCKED'            AND jenis_desain_kartu = 'NONE') OR
  (status_akses = 'REGULAR_UNLOCKED'   AND jenis_desain_kartu = 'KARTU_REGULER') OR
  (status_akses = 'TEMPORARY_OVERRIDE' AND jenis_desain_kartu = 'KARTU_SEMENTARA' AND batas_waktu_sementara IS NOT NULL) OR
  (status_akses = 'EXPIRED_OVERRIDE'   AND jenis_desain_kartu = 'NONE'));
ALTER TABLE ruang_ujian DROP CONSTRAINT IF EXISTS ck_ruang_ujian_kapasitas;
ALTER TABLE ruang_ujian ADD  CONSTRAINT ck_ruang_ujian_kapasitas CHECK (kapasitas_ujian > 0);
ALTER TABLE peserta_ujian DROP CONSTRAINT IF EXISTS ck_peserta_ujian_kursi;
ALTER TABLE peserta_ujian ADD  CONSTRAINT ck_peserta_ujian_kursi CHECK (no_kursi > 0);

-- ─── CHECK: absensi, surat, pengaduan, impor ─────────────────────────────────────────────────────────────────────
ALTER TABLE absensi_harian DROP CONSTRAINT IF EXISTS ck_absensi_status;
ALTER TABLE absensi_harian ADD  CONSTRAINT ck_absensi_status CHECK (status_kehadiran IN ('HADIR', 'SAKIT', 'IZIN', 'ALPHA'));
ALTER TABLE rekap_absensi_bulanan DROP CONSTRAINT IF EXISTS ck_rekap_absensi_bulan;
ALTER TABLE rekap_absensi_bulanan ADD  CONSTRAINT ck_rekap_absensi_bulan CHECK (bulan BETWEEN 1 AND 12);
ALTER TABLE template_surat DROP CONSTRAINT IF EXISTS ck_template_surat_jenis;
ALTER TABLE template_surat ADD  CONSTRAINT ck_template_surat_jenis
  CHECK (jenis_surat IN ('KETERANGAN_AKTIF', 'MUTASI', 'BERKELAKUAN_BAIK', 'UNDANGAN', 'LAINNYA'));
ALTER TABLE template_surat DROP CONSTRAINT IF EXISTS ck_template_surat_placeholder;
ALTER TABLE template_surat ADD  CONSTRAINT ck_template_surat_placeholder
  CHECK (jsonb_typeof(placeholder_fields) = 'array');
ALTER TABLE surat_digital DROP CONSTRAINT IF EXISTS ck_surat_status;
ALTER TABLE surat_digital ADD  CONSTRAINT ck_surat_status CHECK (status_surat IN ('DRAFT', 'DIAJUKAN', 'DITANDATANGANI'));
ALTER TABLE surat_digital DROP CONSTRAINT IF EXISTS ck_surat_jenis;
ALTER TABLE surat_digital ADD  CONSTRAINT ck_surat_jenis
  CHECK (jenis_surat IN ('KETERANGAN_AKTIF', 'MUTASI', 'BERKELAKUAN_BAIK', 'UNDANGAN', 'LAINNYA'));
ALTER TABLE surat_digital DROP CONSTRAINT IF EXISTS ck_surat_data_isian;
ALTER TABLE surat_digital ADD  CONSTRAINT ck_surat_data_isian CHECK (jsonb_typeof(data_isian) = 'object');
ALTER TABLE surat_digital DROP CONSTRAINT IF EXISTS ck_surat_kunci;
ALTER TABLE surat_digital ADD  CONSTRAINT ck_surat_kunci CHECK (status_surat <> 'DITANDATANGANI' OR is_locked);
ALTER TABLE pengaduan DROP CONSTRAINT IF EXISTS ck_pengaduan_tujuan;
ALTER TABLE pengaduan ADD  CONSTRAINT ck_pengaduan_tujuan CHECK (tujuan_pengaduan IN ('BK', 'ADMIN', 'YAYASAN'));
ALTER TABLE pengaduan DROP CONSTRAINT IF EXISTS ck_pengaduan_prioritas;
ALTER TABLE pengaduan ADD  CONSTRAINT ck_pengaduan_prioritas CHECK (prioritas IN ('RENDAH', 'NORMAL', 'TINGGI', 'DARURAT'));
ALTER TABLE pengaduan DROP CONSTRAINT IF EXISTS ck_pengaduan_status;
ALTER TABLE pengaduan ADD  CONSTRAINT ck_pengaduan_status CHECK (status IN ('BARU', 'DIPROSES', 'SELESAI', 'DITUTUP'));
ALTER TABLE pengaduan_respon DROP CONSTRAINT IF EXISTS ck_pengaduan_respon_tipe;
ALTER TABLE pengaduan_respon ADD  CONSTRAINT ck_pengaduan_respon_tipe CHECK (tipe_respon IN ('BALASAN', 'INTERNAL', 'ESKALASI'));
ALTER TABLE import_batch DROP CONSTRAINT IF EXISTS ck_import_status;
ALTER TABLE import_batch ADD  CONSTRAINT ck_import_status CHECK (status IN ('DIUNGGAH', 'DIVALIDASI', 'DITERAPKAN', 'GAGAL'));
