-- database/sql/jenjang/55_nik.sql (F3-10, Yosua). Rancangan: API_AND_DB_LOGIC.md §5.6, spesifikasi-msbd/08 §7. IDEMPOTEN.
-- Enkripsi AES-256 (`ext.pgp_sym_encrypt`) dan HMAC-SHA256 (`ext.hmac`) untuk NIK orang tua (`orang_tua.nik_enc`, `nik_hash`).
-- Dijalankan `pnpm db:deploy` pada tiap schema jenjang; hak EXECUTE untuk `siakad_app` dibuka di `95_grants.sql`.
-- Kunci enkripsi dikirim backend sebagai parameter terikat, tidak pernah disimpan di database atau dicatat di audit_log.

CREATE OR REPLACE FUNCTION sp_simpan_nik_ortu(p_id uuid, p_nik text, p_kunci text, p_kunci_hmac text) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path FROM CURRENT AS $$
BEGIN
  IF NOT schema_yayasan.fn_actor_punya_role('SUPER_ADMIN', 'ADMIN_JENJANG', 'STAF_TU') THEN
    RAISE EXCEPTION 'Anda tidak berhak menyimpan NIK orang tua' USING ERRCODE = 'BT403';
  END IF;
  IF p_nik IS NULL OR p_nik !~ '^[0-9]{16}$' THEN
    RAISE EXCEPTION 'NIK harus 16 digit angka' USING ERRCODE = 'BT422';
  END IF;
  IF COALESCE(btrim(p_kunci), '') = '' OR COALESCE(btrim(p_kunci_hmac), '') = '' THEN
    RAISE EXCEPTION 'Kunci enkripsi NIK wajib diisi' USING ERRCODE = 'BT422';
  END IF;

  UPDATE orang_tua
  SET nik_enc = ext.pgp_sym_encrypt(p_nik, p_kunci, 'cipher-algo=aes256'),
      nik_hash = encode(ext.hmac(p_nik, p_kunci_hmac, 'sha256'), 'hex'),
      updated_at = now()
  WHERE id = p_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Orang tua tidak ditemukan' USING ERRCODE = 'BT404';
  END IF;
END $$;

CREATE OR REPLACE FUNCTION fn_baca_nik_ortu(p_id uuid, p_kunci text) RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path FROM CURRENT AS $$
DECLARE
  v_enc bytea;
  v text;
BEGIN
  IF NOT schema_yayasan.fn_actor_punya_role('SUPER_ADMIN', 'ADMIN_JENJANG', 'STAF_TU') THEN
    RAISE EXCEPTION 'Anda tidak berhak membaca NIK' USING ERRCODE = 'BT403';
  END IF;
  IF COALESCE(btrim(p_kunci), '') = '' THEN
    RAISE EXCEPTION 'Kunci dekripsi NIK wajib diisi' USING ERRCODE = 'BT422';
  END IF;

  SELECT nik_enc INTO v_enc FROM orang_tua WHERE id = p_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Orang tua tidak ditemukan' USING ERRCODE = 'BT404';
  END IF;

  IF v_enc IS NOT NULL THEN
    v := ext.pgp_sym_decrypt(v_enc, p_kunci);
  ELSE
    v := NULL;
  END IF;

  INSERT INTO schema_yayasan.audit_log (id_user, aksi, modul, tabel_target, id_record_target, ip_address)
  VALUES (schema_yayasan.fn_actor_id(), 'BACA_NIK', current_schema(), 'orang_tua', p_id,
          NULLIF(current_setting('app.actor_ip', true), ''));
  RETURN v;
END $$;

REVOKE ALL ON FUNCTION sp_simpan_nik_ortu(uuid, text, text, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION fn_baca_nik_ortu(uuid, text) FROM PUBLIC;
