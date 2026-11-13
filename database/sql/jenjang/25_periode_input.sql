-- database/sql/jenjang/25_periode_input.sql (F5-01 bagian periode input, Vasha; sprint MVP Putaran 3). Rancangan:
-- spesifikasi-msbd/04-SQL-RAPOR-KURIKULUM.md §5 (SQL-25, pola e_kelaslock RDM), disalin apa adanya. Dijalankan `pnpm db:deploy`
-- untuk tiap schema jenjang. IDEMPOTEN.
--
-- Aturan: jika ada periode untuk semester + jenis + (rombel atau semua rombel), perubahan nilai hanya boleh di dalam rentang itu.
-- Tanpa periode = bebas (sekolah belum mengatur). Admin jenjang (dan SYSTEM) boleh menembus. Galat: BT423 -> HTTP 423.
-- Kolom `berlaku` (tstzrange) dan EXCLUDE tumpang tindih sudah dipasang 06_kurikulum.sql (D21).
-- SECURITY DEFINER: penjaga tidak boleh tersaring hak/RLS aktor (spesifikasi-msbd/08 §5). Fungsi trigger, jadi tidak di-GRANT.
-- Uji: database/tests/20_rapor.sql kasus 9.
CREATE OR REPLACE FUNCTION fn_guard_periode_input() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path FROM CURRENT AS $$
DECLARE
  v_baris jsonb; v_semester uuid; v_rombel uuid; v_jenis varchar;
BEGIN
  -- Dibaca lewat jsonb: satu fungsi untuk tiga tabel yang kolomnya berbeda.
  -- Menulis NEW.jenis_sumatif langsung akan gagal saat dijalankan di tabel yang tidak punya kolom itu.
  v_baris := CASE WHEN TG_OP = 'DELETE' THEN to_jsonb(OLD) ELSE to_jsonb(NEW) END;
  v_semester := (v_baris ->> 'id_semester')::uuid;
  v_jenis := CASE
    WHEN v_baris ->> 'jenis_sumatif' IN ('STS', 'SAS') THEN v_baris ->> 'jenis_sumatif'   -- penilaian_sumatif
    WHEN v_baris ->> 'jenis' = 'PTS' THEN 'STS'                                            -- penilaian_k13
    WHEN v_baris ->> 'jenis' = 'PAS' THEN 'SAS'
    ELSE 'HARIAN' END;
  SELECT pm.id_rombel INTO v_rombel FROM pengampu_mapel pm WHERE pm.id = (v_baris ->> 'id_pengampu')::uuid;

  IF EXISTS (SELECT 1 FROM periode_input_nilai p
             WHERE p.id_semester = v_semester AND p.jenis = v_jenis AND (p.id_rombel IS NULL OR p.id_rombel = v_rombel))
     AND NOT EXISTS (SELECT 1 FROM periode_input_nilai p
             WHERE p.id_semester = v_semester AND p.jenis = v_jenis AND (p.id_rombel IS NULL OR p.id_rombel = v_rombel)
               AND p.berlaku @> now())
     AND NOT schema_yayasan.fn_actor_punya_role('SUPER_ADMIN', 'ADMIN_JENJANG', 'SYSTEM') THEN
    RAISE EXCEPTION 'Periode input nilai % sudah ditutup atau belum dibuka', v_jenis USING ERRCODE = 'BT423';
  END IF;
  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END $$;

REVOKE ALL ON FUNCTION fn_guard_periode_input() FROM PUBLIC;

-- Nama trigger diawali "trg_a_" supaya berjalan sebelum trg_guard_penilaian (trigger BEFORE berjalan urut abjad).
CREATE OR REPLACE TRIGGER trg_a_periode_input BEFORE INSERT OR UPDATE OR DELETE ON penilaian_formatif
FOR EACH ROW EXECUTE FUNCTION fn_guard_periode_input();
CREATE OR REPLACE TRIGGER trg_a_periode_input BEFORE INSERT OR UPDATE OR DELETE ON penilaian_sumatif
FOR EACH ROW EXECUTE FUNCTION fn_guard_periode_input();
CREATE OR REPLACE TRIGGER trg_a_periode_input BEFORE INSERT OR UPDATE OR DELETE ON penilaian_k13
FOR EACH ROW EXECUTE FUNCTION fn_guard_periode_input();

-- Optimistic lock grid nilai (API_AND_DB_LOGIC.md §6.3): setiap UPDATE menaikkan `versi`, apa pun jalurnya (grid, skrip, impor),
-- sehingga klien yang memegang versi lama ditolak 409 oleh service. Juga mengisi updated_at (Prisma @updatedAt hanya berlaku di
-- klien Prisma, bukan untuk UPDATE mentah). Rancangan rinci belum ada di spesifikasi; ditulis Putaran 3 sesuai §6.3.
CREATE OR REPLACE FUNCTION trg_naikkan_versi() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  NEW.versi := OLD.versi + 1;
  NEW.updated_at := now();
  RETURN NEW;
END $$;

DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['penilaian_formatif', 'penilaian_sumatif', 'penilaian_k13', 'penilaian_kokurikuler'] LOOP
    CONTINUE WHEN to_regclass(t) IS NULL;
    EXECUTE format('CREATE OR REPLACE TRIGGER trg_naikkan_versi BEFORE UPDATE ON %I FOR EACH ROW EXECUTE FUNCTION trg_naikkan_versi()', t);
  END LOOP;
END $$;
