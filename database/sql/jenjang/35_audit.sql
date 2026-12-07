-- database/sql/jenjang/35_audit.sql (F3-07, Vasha; sprint MVP Putaran 3). Rancangan: spesifikasi-msbd/08-KEAMANAN-AKSES.md §6
-- (audit trigger generik), disalin apa adanya beserta daftar tabelnya. Dijalankan `pnpm db:deploy` untuk tiap schema jenjang. IDEMPOTEN.
--
-- Perubahan tabel dicatat trigger ini, bukan service (CLAUDE.md §7.3 no. 12). Identitas aktor dibaca dari app.actor_* yang dipasang
-- TenantPrisma.transaksi(aktor, ...) dengan set_config(..., true). Tanpa aktor (seed, deploy) id_user = NULL.
-- Tabel nilai bervolume tinggi: INSERT diringkas satu baris per pernyataan (transition table), UPDATE/DELETE per baris.
-- Tabel yang belum ada di schema dilewati to_regclass (tabel yang dipotong D23-D28).
-- Nama trg_z_* membuat trigger audit berjalan terakhir di antara trigger AFTER (urut abjad), jadi yang dicatat nilai final.
-- SECURITY DEFINER: siakad_app hanya boleh INSERT ke audit_log lewat fungsi ini (append-only, yayasan/95_grants.sql).
-- Belum: job partisi/arsip audit (F3-07 sisa); partisi bulanan disiapkan schema_yayasan.fn_siapkan_partisi_audit.
CREATE OR REPLACE FUNCTION fn_audit_baris() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path FROM CURRENT AS $$
DECLARE
  v_rahasia text[] := ARRAY['nik_enc', 'nik_hash', 'password_hash', 'token_hash', 'penghasilan_bulanan'];
  v_lama jsonb; v_baru jsonb; v_sebelum jsonb; v_sesudah jsonb;
  v_aksi text := TG_OP;
  v_alasan text := NULLIF(btrim(current_setting('app.alasan_aksi', true)), '');
BEGIN
  IF TG_OP IN ('UPDATE', 'DELETE') THEN v_lama := to_jsonb(OLD) - v_rahasia; END IF;
  IF TG_OP IN ('INSERT', 'UPDATE') THEN v_baru := to_jsonb(NEW) - v_rahasia; END IF;

  IF TG_OP = 'UPDATE' THEN
    IF (v_baru - ARRAY['updated_at', 'versi'])
       IS NOT DISTINCT FROM (v_lama - ARRAY['updated_at', 'versi']) THEN
      RETURN NULL;
    END IF;
    -- Simpan hanya kolom yang berubah (diff), supaya audit_log tidak membengkak
    SELECT jsonb_object_agg(b.key, l.value), jsonb_object_agg(b.key, b.value)
    INTO v_sebelum, v_sesudah
    FROM jsonb_each(v_baru) b JOIN jsonb_each(v_lama) l USING (key)
    WHERE b.value IS DISTINCT FROM l.value AND b.key NOT IN ('updated_at', 'versi');
    IF v_sesudah IS NULL THEN RETURN NULL; END IF;   -- hanya updated_at/versi yang berubah

    IF TG_TABLE_NAME = 'siswa' THEN
      IF v_lama ->> 'deleted_at' IS NULL AND v_baru ->> 'deleted_at' IS NOT NULL THEN
        v_aksi := 'HAPUS_SISWA';
        v_sebelum := v_sebelum || jsonb_build_object('nisn', v_lama -> 'nisn', 'nis', v_lama -> 'nis', 'nama_lengkap', v_lama -> 'nama_lengkap');
      ELSIF (v_lama ->> 'status_siswa') IS DISTINCT FROM (v_baru ->> 'status_siswa') THEN
        v_aksi := 'UBAH_STATUS_SISWA';
        v_sesudah := v_sesudah || jsonb_build_object('nisn', v_baru -> 'nisn', 'nama_lengkap', v_baru -> 'nama_lengkap');
      END IF;
    END IF;
  ELSE
    v_sebelum := v_lama;   -- DELETE: baris lengkap, dipakai sp_pulihkan_dari_audit (07 §3)
    v_sesudah := v_baru;
  END IF;

  IF v_alasan IS NOT NULL THEN
    v_sesudah := COALESCE(v_sesudah, '{}'::jsonb) || jsonb_build_object('alasan', v_alasan);
  END IF;

  INSERT INTO schema_yayasan.audit_log (id_user, aksi, modul, tabel_target, id_record_target,
                                        data_sebelum, data_sesudah, ip_address)
  VALUES (schema_yayasan.fn_actor_id(), v_aksi, TG_TABLE_SCHEMA, TG_TABLE_NAME,
          COALESCE(COALESCE(v_baru, v_lama) ->> 'id', COALESCE(v_baru, v_lama) ->> 'id_rapor')::uuid,
          v_sebelum, v_sesudah, NULLIF(current_setting('app.actor_ip', true), ''));
  RETURN NULL;
END $$;

-- Insert massal (grid nilai, import) dicatat SATU baris per pernyataan memakai transition table
CREATE OR REPLACE FUNCTION fn_audit_insert_massal() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path FROM CURRENT AS $$
BEGIN
  INSERT INTO schema_yayasan.audit_log (id_user, aksi, modul, tabel_target, data_sesudah, ip_address)
  SELECT schema_yayasan.fn_actor_id(), 'INSERT_MASSAL', TG_TABLE_SCHEMA, TG_TABLE_NAME,
         jsonb_build_object('jumlah', COUNT(*)), NULLIF(current_setting('app.actor_ip', true), '')
  FROM baru
  HAVING COUNT(*) > 0;
  RETURN NULL;
END $$;

REVOKE ALL ON FUNCTION fn_audit_baris() FROM PUBLIC;
REVOKE ALL ON FUNCTION fn_audit_insert_massal() FROM PUBLIC;

DO $$
DECLARE
  t text;
  -- Tabel bervolume tinggi: INSERT diringkas, UPDATE/DELETE per baris
  massal text[] := ARRAY['penilaian_formatif', 'penilaian_sumatif', 'penilaian_k13', 'penilaian_kokurikuler'];
  -- Tabel lain: semua operasi per baris
  per_baris text[] := ARRAY[
    'rapor_intrakurikuler', 'rapor_detail_merdeka', 'rapor_detail_k13', 'rapor_catatan',
    'rapor_kokurikuler', 'rapor_p5', 'rapor_sikap_k13', 'tagihan_spp', 'pembayaran', 'hak_akses_kartu_ujian', 'riwayat_override_kasir',
    'siswa', 'orang_tua', 'penempatan_siswa', 'konfigurasi_bobot_nilai', 'interval_predikat', 'periode_input_nilai',
    'mutasi_siswa',
    -- BUG-075: pegawai, kasir, sarana, tahun ajaran/semester, kurikulum, jadwal, dan ujian
    'guru', 'staf', 'shift_kasir', 'ruangan', 'kategori_aset', 'inventaris_aset',
    'tahun_ajaran', 'semester', 'kelas', 'template_kelas', 'rombel', 'kurikulum_berlaku',
    'mata_pelajaran', 'lingkup_materi', 'tujuan_pembelajaran', 'pengampu_mapel',
    'slot_jam', 'jadwal_pelajaran',
    'periode_ujian', 'sesi_ujian', 'ruang_ujian', 'jadwal_ujian', 'peserta_ujian', 'pengawas_ujian',
    -- Gelombang 2 (N7, N8, N12): jejak audit surat digital, pengaduan beserta responnya, dan prestasi siswa
    'template_surat', 'surat_digital', 'pengaduan', 'pengaduan_respon', 'prestasi_siswa'
  ];
BEGIN
  FOREACH t IN ARRAY massal LOOP
    CONTINUE WHEN to_regclass(t) IS NULL;
    EXECUTE format('CREATE OR REPLACE TRIGGER trg_z_audit AFTER UPDATE OR DELETE ON %I FOR EACH ROW EXECUTE FUNCTION fn_audit_baris()', t);
    EXECUTE format('CREATE OR REPLACE TRIGGER trg_z_audit_massal AFTER INSERT ON %I REFERENCING NEW TABLE AS baru FOR EACH STATEMENT EXECUTE FUNCTION fn_audit_insert_massal()', t);
  END LOOP;
  FOREACH t IN ARRAY per_baris LOOP
    CONTINUE WHEN to_regclass(t) IS NULL;   -- tabel yang dipotong (D23-D28) dilewati
    EXECUTE format('CREATE OR REPLACE TRIGGER trg_z_audit AFTER INSERT OR UPDATE OR DELETE ON %I FOR EACH ROW EXECUTE FUNCTION fn_audit_baris()', t);
  END LOOP;
END $$;
