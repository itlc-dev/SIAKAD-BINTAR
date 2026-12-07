-- database/sql/yayasan/35_audit.sql (BUG-075). Trigger audit untuk tabel penting di schema_yayasan.
-- Dijalankan `pnpm db:deploy` setelah 30_partisi_audit.sql dan sebelum 95_grants.sql. IDEMPOTEN.
--
-- Sama seperti jenjang/35_audit.sql: kolom rahasia (password_hash, nik_enc, nik_hash, token_hash) dibuang sebelum disimpan.
-- Kolom `last_login_at`, `updated_at`, dan `versi` diabaikan pada diff UPDATE supaya login reguler tidak menggandakan entri
-- `LOGIN_BERHASIL` yang dicatat AuthService. Tabel `audit_log`, `refresh_tokens`, dan `riwayat_reset_sandi` sengaja tidak
-- dipasangi trigger untuk mencegah rekursi, kebisingan rotasi token, atau duplikasi log append-only.
CREATE OR REPLACE FUNCTION schema_yayasan.fn_audit_baris() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = schema_yayasan, pg_catalog, pg_temp AS $$
DECLARE
  v_rahasia text[] := ARRAY['nik_enc', 'nik_hash', 'password_hash', 'token_hash', 'penghasilan_bulanan'];
  v_lama jsonb; v_baru jsonb; v_sebelum jsonb; v_sesudah jsonb;
BEGIN
  IF TG_OP IN ('UPDATE', 'DELETE') THEN v_lama := to_jsonb(OLD) - v_rahasia; END IF;
  IF TG_OP IN ('INSERT', 'UPDATE') THEN v_baru := to_jsonb(NEW) - v_rahasia; END IF;

  IF TG_OP = 'UPDATE' THEN
    IF (v_baru - ARRAY['updated_at', 'versi', 'last_login_at'])
       IS NOT DISTINCT FROM (v_lama - ARRAY['updated_at', 'versi', 'last_login_at']) THEN
      RETURN NULL;
    END IF;
    SELECT jsonb_object_agg(b.key, l.value), jsonb_object_agg(b.key, b.value)
    INTO v_sebelum, v_sesudah
    FROM jsonb_each(v_baru) b JOIN jsonb_each(v_lama) l USING (key)
    WHERE b.value IS DISTINCT FROM l.value AND b.key NOT IN ('updated_at', 'versi', 'last_login_at');
    IF v_sesudah IS NULL THEN RETURN NULL; END IF;
  ELSE
    v_sebelum := v_lama;
    v_sesudah := v_baru;
  END IF;

  INSERT INTO schema_yayasan.audit_log (id_user, aksi, modul, tabel_target, id_record_target,
                                        data_sebelum, data_sesudah, ip_address)
  VALUES (schema_yayasan.fn_actor_id(), TG_OP, TG_TABLE_SCHEMA, TG_TABLE_NAME,
          (COALESCE(v_baru, v_lama) ->> 'id')::uuid,
          v_sebelum, v_sesudah, NULLIF(current_setting('app.actor_ip', true), ''));
  RETURN NULL;
END $$;

REVOKE ALL ON FUNCTION schema_yayasan.fn_audit_baris() FROM PUBLIC;

DO $$
DECLARE
  t text;
  per_baris text[] := ARRAY[
    'users', 'user_roles', 'user_jenjang_access', 'unit_jenjang', 'master_yayasan',
    'ppdb_periode', 'ppdb_pendaftar', 'ppdb_berkas', 'ppdb_seleksi',
    'agenda_kalender', 'pengumuman',
    'kategori_buku', 'buku', 'eksemplar_buku', 'peminjaman'
  ];
BEGIN
  FOREACH t IN ARRAY per_baris LOOP
    CONTINUE WHEN to_regclass(format('schema_yayasan.%I', t)) IS NULL;
    EXECUTE format(
      'CREATE OR REPLACE TRIGGER trg_z_audit AFTER INSERT OR UPDATE OR DELETE ON schema_yayasan.%I FOR EACH ROW EXECUTE FUNCTION schema_yayasan.fn_audit_baris()',
      t
    );
  END LOOP;
END $$;
