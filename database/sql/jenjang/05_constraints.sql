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

-- ─── Indeks audit performa & penghapusan indeks redundan (opt-audit-2026) ────────────────────────────────────────
-- 6 FK lintas-schema ke schema_yayasan.storage_objects (cegah Seq Scan saat Storage GC ON DELETE RESTRICT).
CREATE INDEX IF NOT EXISTS ix_rapor_intra_storage_pdf ON rapor_intrakurikuler (id_storage_object_pdf) WHERE id_storage_object_pdf IS NOT NULL;
CREATE INDEX IF NOT EXISTS ix_surat_digital_storage_pdf ON surat_digital (id_storage_object_pdf) WHERE id_storage_object_pdf IS NOT NULL;
CREATE INDEX IF NOT EXISTS ix_pembayaran_storage_bukti ON pembayaran (id_storage_object_bukti) WHERE id_storage_object_bukti IS NOT NULL;
CREATE INDEX IF NOT EXISTS ix_absensi_harian_storage_bukti ON absensi_harian (id_storage_object_bukti) WHERE id_storage_object_bukti IS NOT NULL;
CREATE INDEX IF NOT EXISTS ix_arsip_dokumen_storage ON arsip_dokumen (id_storage_object);
CREATE INDEX IF NOT EXISTS ix_inventaris_aset_storage_foto ON inventaris_aset (id_storage_object_foto) WHERE id_storage_object_foto IS NOT NULL;

-- Siswa, orang tua, guru, staf
CREATE UNIQUE INDEX IF NOT EXISTS ux_siswa_ppdb_pendaftar ON siswa (id_ppdb_pendaftar) WHERE id_ppdb_pendaftar IS NOT NULL;
CREATE INDEX IF NOT EXISTS ix_siswa_aktif_nama ON siswa (nama_lengkap, id) WHERE deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS ix_siswa_nis_trgm ON siswa USING gin (nis ext.gin_trgm_ops) WHERE deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS ix_siswa_nisn_trgm ON siswa USING gin (nisn ext.gin_trgm_ops) WHERE deleted_at IS NULL AND nisn IS NOT NULL;
CREATE INDEX IF NOT EXISTS ix_siswa_filter_aktif ON siswa (status_siswa, tahun_masuk, jenis_kelamin) WHERE deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS ix_siswa_wilayah ON siswa (kode_wilayah) WHERE kode_wilayah IS NOT NULL AND deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS ix_ortu_nama_trgm ON orang_tua USING gin (nama_lengkap ext.gin_trgm_ops);
CREATE INDEX IF NOT EXISTS ix_ortu_nama_id ON orang_tua (nama_lengkap, id);
CREATE INDEX IF NOT EXISTS ix_siswa_ortu_wali_utama ON siswa_ortu (id_siswa, is_wali_utama, created_at);
CREATE INDEX IF NOT EXISTS ix_guru_nama_trgm ON guru USING gin (nama_lengkap ext.gin_trgm_ops) WHERE deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS ix_guru_nip_trgm ON guru USING gin (nip ext.gin_trgm_ops) WHERE deleted_at IS NULL AND nip IS NOT NULL;
CREATE INDEX IF NOT EXISTS ix_guru_nuptk_trgm ON guru USING gin (nuptk ext.gin_trgm_ops) WHERE deleted_at IS NULL AND nuptk IS NOT NULL;
CREATE INDEX IF NOT EXISTS ix_guru_aktif_nama ON guru (is_active, nama_lengkap, id) WHERE deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS ix_staf_nama_trgm ON staf USING gin (nama_lengkap ext.gin_trgm_ops) WHERE deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS ix_staf_nip_trgm ON staf USING gin (nip ext.gin_trgm_ops) WHERE deleted_at IS NULL AND nip IS NOT NULL;
CREATE INDEX IF NOT EXISTS ix_staf_aktif_nama ON staf (is_active, nama_lengkap, id) WHERE deleted_at IS NULL;

-- Kelas, rombel, penempatan, kurikulum
CREATE INDEX IF NOT EXISTS ix_rombel_sekretaris_user ON rombel (id_user_sekretaris) WHERE id_user_sekretaris IS NOT NULL;
CREATE INDEX IF NOT EXISTS ix_penempatan_rombel_urut ON penempatan_siswa (id_rombel, status, nomor_urut, id_siswa);
CREATE INDEX IF NOT EXISTS ix_penempatan_siswa_aktif ON penempatan_siswa (id_siswa, id_rombel) WHERE status = 'AKTIF';
CREATE INDEX IF NOT EXISTS ix_pengampu_sem_rombel ON pengampu_mapel (id_semester, id_rombel) WHERE is_active = true;
CREATE INDEX IF NOT EXISTS ix_pengampu_sem_guru ON pengampu_mapel (id_semester, id_guru) WHERE is_active = true;
CREATE INDEX IF NOT EXISTS ix_pengampu_mapel_aktif ON pengampu_mapel (id_mata_pelajaran, id_semester) WHERE is_active = true;
CREATE INDEX IF NOT EXISTS ix_tp_mapel_lm_tingkat ON tujuan_pembelajaran (id_mata_pelajaran, id_lingkup_materi, tingkat, urutan);
CREATE INDEX IF NOT EXISTS ix_lm_mapel_tingkat ON lingkup_materi (id_mata_pelajaran, tingkat, urutan);

-- Penilaian, absensi, rapor
CREATE INDEX IF NOT EXISTS ix_sumatif_pengampu_sem ON penilaian_sumatif (id_pengampu, id_semester, id_siswa);
CREATE INDEX IF NOT EXISTS ix_formatif_tp ON penilaian_formatif (id_tujuan_pembelajaran);
CREATE INDEX IF NOT EXISTS ix_formatif_pengampu_sem ON penilaian_formatif (id_pengampu, id_semester, id_tujuan_pembelajaran, id_siswa);
CREATE INDEX IF NOT EXISTS ix_absensi_harian_rombel_tgl_st ON absensi_harian (id_rombel, tanggal, status_kehadiran);
CREATE INDEX IF NOT EXISTS ix_absensi_mapel_tgl_konflik ON absensi_mapel (id_rombel, tanggal, id_siswa, id_slot_jam)
  INCLUDE (id_pengampu, status_kehadiran, alasan) WHERE status_kehadiran <> 'HADIR';
CREATE INDEX IF NOT EXISTS ix_absensi_mapel_tgl_sesi ON absensi_mapel (tanggal, id_pengampu, id_slot_jam);
CREATE INDEX IF NOT EXISTS ix_absensi_mapel_pm_tgl_slot ON absensi_mapel (id_pengampu, tanggal, id_slot_jam);
CREATE INDEX IF NOT EXISTS ix_rapor_intra_sem_rombel_lock ON rapor_intrakurikuler (id_semester, id_rombel, id_mata_pelajaran) WHERE is_locked = true;
CREATE INDEX IF NOT EXISTS ix_rapor_catatan_sem_status ON rapor_catatan (id_semester, status_rapor, id_rombel);
CREATE INDEX IF NOT EXISTS ix_rapor_catatan_rombel_status ON rapor_catatan (id_rombel, status_rapor);

-- Keuangan, kasir, ujian, import, arsip, aset
CREATE INDEX IF NOT EXISTS ix_tagihan_status_tempo ON tagihan_spp (status_tagihan, tgl_jatuh_tempo, id);
CREATE INDEX IF NOT EXISTS ix_tagihan_sem_jenis_bulan ON tagihan_spp (id_semester, id_jenis_tagihan, bulan) WHERE status_tagihan <> 'BATAL';
CREATE INDEX IF NOT EXISTS ix_pembayaran_shift_created ON pembayaran (id_shift_kasir, created_at DESC);
CREATE INDEX IF NOT EXISTS ix_kartu_override_aktif ON hak_akses_kartu_ujian (batas_waktu_sementara) WHERE status_akses = 'TEMPORARY_OVERRIDE';
CREATE INDEX IF NOT EXISTS ix_kartu_periode_status ON hak_akses_kartu_ujian (id_periode_ujian, status_akses);
CREATE INDEX IF NOT EXISTS ix_riwayat_override_hak_waktu ON riwayat_override_kasir (id_hak_akses, created_at DESC);
CREATE INDEX IF NOT EXISTS ix_jadwal_ujian_kohort ON jadwal_ujian (id_periode_ujian, tingkat, (COALESCE(program_keahlian, '')), tanggal);
CREATE INDEX IF NOT EXISTS ix_peserta_ujian_no_trgm ON peserta_ujian USING gin (no_peserta ext.gin_trgm_ops);
CREATE INDEX IF NOT EXISTS ix_pengawas_periode_guru ON pengawas_ujian (id_periode_ujian, id_guru, tanggal);
CREATE INDEX IF NOT EXISTS ix_import_baris_gagal ON import_baris (id_batch, no_baris) WHERE cardinality(galat) > 0;
CREATE INDEX IF NOT EXISTS ix_arsip_kategori_created ON arsip_dokumen (kategori, created_at DESC) WHERE deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS ix_arsip_judul_trgm ON arsip_dokumen USING gin (judul ext.gin_trgm_ops) WHERE deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS ix_aset_nama_trgm ON inventaris_aset USING gin (nama_aset ext.gin_trgm_ops) WHERE deleted_at IS NULL;

-- Hapus indeks prefiks kiri yang sepenuhnya tercakup oleh indeks komposit/unik yang ada.
DROP INDEX IF EXISTS
  ix_pengampu_guru,
  slot_jam_id_semester_idx,
  periode_ujian_id_semester_idx,
  jadwal_ujian_id_periode_ujian_idx,
  kurikulum_berlaku_id_tahun_ajaran_idx,
  kegiatan_kokurikuler_id_semester_idx,
  rombel_id_semester_idx,
  ix_sumatif_siswa,
  penempatan_siswa_id_rombel_idx,
  pembayaran_id_shift_kasir_idx,
  riwayat_override_kasir_id_hak_akses_idx;

-- ─── CHECK (idempoten tanpa DROP/ACCESS EXCLUSIVE LOCK saat sudah ada) ───────────────────────────────────────────
DO $$
DECLARE r text[];
BEGIN
  FOREACH r SLICE 1 IN ARRAY ARRAY[
    ['siswa',                   'ck_siswa_jk',                  $c$jenis_kelamin IN ('L', 'P')$c$],
    ['siswa',                   'ck_siswa_status',              $c$status_siswa IN ('AKTIF', 'LULUS', 'PINDAH', 'KELUAR', 'DIKELUARKAN')$c$],
    ['guru',                    'ck_guru_jk',                   $c$jenis_kelamin IS NULL OR jenis_kelamin IN ('L', 'P')$c$],
    ['orang_tua',               'ck_orang_tua_nik_pasangan',    $c$(nik_enc IS NULL) = (nik_hash IS NULL)$c$],
    ['tahun_ajaran',            'ck_tahun_ajaran_tanggal',      $c$tgl_selesai >= tgl_mulai$c$],
    ['semester',                'ck_semester_ke',               $c$semester_ke IN (1, 2)$c$],
    ['semester',                'ck_semester_tanggal',          $c$tgl_selesai >= tgl_mulai$c$],
    ['kelas',                   'ck_kelas_kapasitas',           $c$kapasitas IS NULL OR kapasitas > 0$c$],
    ['penempatan_siswa',        'ck_penempatan_status',         $c$status IN ('AKTIF', 'SELESAI', 'PINDAH', 'KELUAR')$c$],
    ['mutasi_siswa',            'ck_mutasi_jenis',              $c$jenis IN ('MASUK', 'KELUAR')$c$],
    ['prestasi_siswa',          'ck_prestasi_jenis',            $c$jenis IN ('AKADEMIK', 'NON_AKADEMIK')$c$],
    ['prestasi_siswa',          'ck_prestasi_tingkat',          $c$tingkat IN ('SEKOLAH', 'KECAMATAN', 'KABUPATEN', 'PROVINSI', 'NASIONAL', 'INTERNASIONAL')$c$],
    ['mata_pelajaran',          'ck_mapel_kelompok',            $c$kelompok_mapel IN ('UMUM', 'PILIHAN', 'MULOK', 'KEJURUAN')$c$],
    ['konfigurasi_bobot_nilai', 'ck_bobot_positif',             $c$bobot_sumatif_lm >= 0 AND bobot_sumatif_akhir >= 0 AND bobot_sumatif_lm + bobot_sumatif_akhir > 0$c$],
    ['konfigurasi_bobot_nilai', 'ck_bobot_metode',              $c$metode_nilai_akhir IN ('RATA_LM_SAS', 'BOBOT_LM_SAS')$c$],
    ['konfigurasi_bobot_nilai', 'ck_bobot_sumber_deskripsi',    $c$sumber_deskripsi IN ('SUMATIF_TP', 'FORMATIF_TP')$c$],
    ['konfigurasi_bobot_nilai', 'ck_bobot_pembulatan',          $c$pembulatan BETWEEN 0 AND 2$c$],
    ['konfigurasi_bobot_nilai', 'ck_bobot_tambahan_obj',        $c$jsonb_typeof(bobot_tambahan) = 'object'$c$],
    ['konfigurasi_bobot_nilai', 'ck_bobot_kkm',                 $c$kkm IS NULL OR (kkm >= 0 AND kkm <= 100)$c$],
    ['interval_predikat',       'ck_interval_rentang',          $c$nilai_min >= 0 AND nilai_maks <= 100 AND nilai_min <= nilai_maks$c$],
    ['template_deskripsi',      'ck_template_deskripsi_jenis',  $c$jenis IN ('INTRA', 'KOKURIKULER', 'EKSTRA', 'CATATAN')$c$],
    ['periode_input_nilai',     'ck_periode_input_jenis',       $c$jenis IN ('HARIAN', 'STS', 'SAS', 'KOKURIKULER')$c$],
    ['periode_input_nilai',     'ck_periode_input_waktu',       $c$selesai > mulai$c$],
    ['penilaian_sumatif',       'ck_sumatif_jenis',             $c$jenis_sumatif IN ('SLM', 'SAS', 'STS')$c$],
    ['penilaian_sumatif',       'ck_sumatif_teknik',            $c$teknik IN ('TES', 'NON_TES')$c$],
    ['penilaian_sumatif',       'ck_sumatif_konsistensi',       $c$(jenis_sumatif = 'SLM' AND id_lingkup_materi IS NOT NULL) OR (jenis_sumatif IN ('SAS', 'STS') AND id_lingkup_materi IS NULL AND id_tujuan_pembelajaran IS NULL)$c$],
    ['penilaian_k13',           'ck_k13_aspek',                 $c$aspek IN ('PENGETAHUAN', 'KETERAMPILAN')$c$],
    ['penilaian_k13',           'ck_k13_jenis',                 $c$jenis IN ('HARIAN', 'PTS', 'PAS', 'PRAKTIK', 'PRODUK', 'PROYEK', 'PORTOFOLIO')$c$],
    ['penilaian_k13',           'ck_k13_aspek_jenis',           $c$(aspek = 'PENGETAHUAN' AND jenis IN ('HARIAN', 'PTS', 'PAS')) OR (aspek = 'KETERAMPILAN' AND jenis IN ('PRAKTIK', 'PRODUK', 'PROYEK', 'PORTOFOLIO'))$c$],
    ['penilaian_k13',           'ck_k13_urutan',                $c$urutan >= 1$c$],
    ['rapor_sikap_k13',         'ck_sikap_k13_spiritual',       $c$predikat_spiritual IS NULL OR predikat_spiritual IN ('SB', 'B', 'C', 'K')$c$],
    ['rapor_sikap_k13',         'ck_sikap_k13_sosial',          $c$predikat_sosial IS NULL OR predikat_sosial IN ('SB', 'B', 'C', 'K')$c$],
    ['kegiatan_kokurikuler',    'ck_kegiatan_jenis',            $c$jenis IN ('LINTAS_DISIPLIN', 'KAIH', 'CARA_LAIN')$c$],
    ['kegiatan_kokurikuler',    'ck_kegiatan_urutan',           $c$urutan_sumatif BETWEEN 1 AND 5$c$],
    ['rapor_kokurikuler',       'ck_rapor_kokurikuler_ringkasan',$c$jsonb_typeof(ringkasan) = 'object'$c$],
    ['rapor_intrakurikuler',    'ck_rapor_jenis_kurikulum',     $c$jenis_kurikulum IN ('K13', 'MERDEKA')$c$],
    ['rapor_intrakurikuler',    'ck_rapor_jenis_rapor',         $c$jenis_rapor IN ('STS', 'SAS')$c$],
    ['rapor_intrakurikuler',    'ck_rapor_sumber',              $c$sumber IN ('HITUNG', 'IMPORT')$c$],
    ['rapor_intrakurikuler',    'ck_rapor_import_terkunci',     $c$sumber <> 'IMPORT' OR is_locked$c$],
    ['rapor_catatan',           'ck_rapor_status',              $c$status_rapor IN ('DRAFT', 'DIAJUKAN', 'DISETUJUI')$c$],
    ['rapor_catatan',           'ck_rapor_catatan_keputusan',   $c$keputusan IS NULL OR keputusan IN ('NAIK', 'TINGGAL', 'LULUS')$c$],
    ['rapor_catatan',           'ck_rapor_catatan_kesehatan',   $c$jsonb_typeof(kondisi_kesehatan) = 'object'$c$],
    ['rapor_catatan',           'ck_rapor_catatan_absen',       $c$sakit >= 0 AND izin >= 0 AND alpha >= 0$c$],
    ['rapor_catatan',           'ck_rapor_catatan_badan',       $c$(tinggi_badan IS NULL OR tinggi_badan > 0) AND (berat_badan IS NULL OR berat_badan > 0)$c$],
    ['tagihan_spp',             'ck_tagihan_status',            $c$status_tagihan IN ('BELUM_BAYAR', 'SEBAGIAN', 'LUNAS', 'BATAL')$c$],
    ['tagihan_spp',             'ck_tagihan_saldo',             $c$sisa_tagihan >= 0 AND total_dibayar >= 0 AND sisa_tagihan = total_tagihan - total_dibayar$c$],
    ['pembayaran',              'ck_pembayaran_nominal',        $c$nominal_bayar > 0$c$],
    ['shift_kasir',             'ck_shift_status',              $c$status_shift IN ('BUKA', 'TUTUP')$c$],
    ['periode_ujian',           'ck_periode_ujian_penempatan',  $c$status_penempatan IN ('BELUM', 'DRAFT', 'DIUMUMKAN')$c$],
    ['periode_ujian',           'ck_periode_ujian_tanggal',     $c$tgl_selesai >= tgl_mulai$c$],
    ['absensi_harian',          'ck_absensi_status',            $c$status_kehadiran IN ('HADIR', 'SAKIT', 'IZIN', 'ALPHA')$c$],
    ['rekap_absensi_bulanan',   'ck_rekap_absensi_bulan',       $c$bulan BETWEEN 1 AND 12$c$],
    ['template_surat',          'ck_template_surat_jenis',      $c$jenis_surat IN ('KETERANGAN_AKTIF', 'MUTASI', 'BERKELAKUAN_BAIK', 'UNDANGAN', 'LAINNYA')$c$],
    ['template_surat',          'ck_template_surat_placeholder',$c$jsonb_typeof(placeholder_fields) = 'array'$c$],
    ['surat_digital',           'ck_surat_status',              $c$status_surat IN ('DRAFT', 'DIAJUKAN', 'DITANDATANGANI')$c$],
    ['surat_digital',           'ck_surat_jenis',               $c$jenis_surat IN ('KETERANGAN_AKTIF', 'MUTASI', 'BERKELAKUAN_BAIK', 'UNDANGAN', 'LAINNYA')$c$],
    ['surat_digital',           'ck_surat_data_isian',          $c$jsonb_typeof(data_isian) = 'object'$c$],
    ['surat_digital',           'ck_surat_kunci',               $c$status_surat <> 'DITANDATANGANI' OR is_locked$c$],
    ['pengaduan',               'ck_pengaduan_tujuan',          $c$tujuan_pengaduan IN ('BK', 'ADMIN', 'YAYASAN')$c$],
    ['pengaduan',               'ck_pengaduan_prioritas',       $c$prioritas IN ('RENDAH', 'NORMAL', 'TINGGI', 'DARURAT')$c$],
    ['pengaduan',               'ck_pengaduan_status',          $c$status IN ('BARU', 'DIPROSES', 'SELESAI', 'DITUTUP')$c$],
    ['pengaduan_respon',        'ck_pengaduan_respon_tipe',     $c$tipe_respon IN ('BALASAN', 'INTERNAL', 'ESKALASI')$c$],
    ['import_batch',            'ck_import_status',             $c$status IN ('DIUNGGAH', 'DIVALIDASI', 'DITERAPKAN', 'GAGAL')$c$]
  ] LOOP
    IF NOT EXISTS (
      SELECT 1 FROM pg_constraint c
      JOIN pg_namespace n ON n.oid = c.connamespace
      WHERE n.nspname = current_schema()
        AND c.conrelid = to_regclass(format('%I.%I', current_schema(), r[1]))
        AND c.conname = r[2]
    ) THEN
      EXECUTE format('ALTER TABLE %I ADD CONSTRAINT %I CHECK (%s)', r[1], r[2], r[3]);
    END IF;
  END LOOP;
END $$;

-- ACC-3 (BUG-089): kondisi ruangan hanya BAIK atau TIDAK BAIK, rincian di keterangan_kondisi. Isi lama yang bukan keduanya dipindahkan
-- ke keterangan_kondisi dan kondisinya menjadi TIDAK BAIK (isian bebas seperti "lumayan" tidak bisa dianggap BAIK).
UPDATE ruangan SET kondisi = 'BAIK' WHERE kondisi IS NOT NULL AND upper(btrim(kondisi)) = 'BAIK' AND kondisi <> 'BAIK';
UPDATE ruangan SET kondisi = 'TIDAK BAIK' WHERE kondisi IS NOT NULL AND upper(btrim(kondisi)) = 'TIDAK BAIK' AND kondisi <> 'TIDAK BAIK';
UPDATE ruangan SET keterangan_kondisi = coalesce(keterangan_kondisi, left(kondisi, 200)), kondisi = 'TIDAK BAIK'
WHERE kondisi IS NOT NULL AND kondisi NOT IN ('BAIK', 'TIDAK BAIK');

-- ACC-1 (BUG-059, BUG-061, BUG-063): jenis ujian hanya PTS/PAS, satu periode per (semester, jenis), dan paling banyak SATU periode aktif.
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

CREATE UNIQUE INDEX IF NOT EXISTS ux_periode_ujian_semester_jenis ON periode_ujian (id_semester, jenis_ujian);
CREATE UNIQUE INDEX IF NOT EXISTS ux_periode_ujian_aktif ON periode_ujian (is_active) WHERE is_active;

DO $$
DECLARE r text[];
BEGIN
  FOREACH r SLICE 1 IN ARRAY ARRAY[
    ['ruangan',               'ck_ruangan_kondisi',           $c$kondisi IS NULL OR kondisi IN ('BAIK', 'TIDAK BAIK')$c$],
    ['periode_ujian',         'ck_periode_ujian_jenis',       $c$jenis_ujian IN ('PTS', 'PAS')$c$],
    ['hak_akses_kartu_ujian', 'ck_kartu_status',              $c$(status_akses = 'BLOCKED' AND jenis_desain_kartu = 'NONE') OR (status_akses = 'REGULAR_UNLOCKED' AND jenis_desain_kartu = 'KARTU_REGULER') OR (status_akses = 'TEMPORARY_OVERRIDE' AND jenis_desain_kartu = 'KARTU_SEMENTARA' AND batas_waktu_sementara IS NOT NULL) OR (status_akses = 'EXPIRED_OVERRIDE' AND jenis_desain_kartu = 'NONE')$c$],
    ['ruang_ujian',           'ck_ruang_ujian_kapasitas',     $c$kapasitas_ujian > 0$c$],
    ['peserta_ujian',         'ck_peserta_ujian_kursi',       $c$no_kursi > 0$c$]
  ] LOOP
    IF NOT EXISTS (
      SELECT 1 FROM pg_constraint c
      JOIN pg_namespace n ON n.oid = c.connamespace
      WHERE n.nspname = current_schema()
        AND c.conrelid = to_regclass(format('%I.%I', current_schema(), r[1]))
        AND c.conname = r[2]
    ) THEN
      EXECUTE format('ALTER TABLE %I ADD CONSTRAINT %I CHECK (%s)', r[1], r[2], r[3]);
    END IF;
  END LOOP;
END $$;
