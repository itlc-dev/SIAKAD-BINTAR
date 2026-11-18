-- database/seeds/tools/samakan-nama-seed.sql (BUG-042, Bayu).
-- Memperbaiki NAMA data sintetis YANG SUDAH ADA di database dev, tanpa menghapus apa pun. Seed sintetis memakai UUID tetap dan
-- `ON CONFLICT DO NOTHING`, jadi menjalankan ulang seed tidak mengganti nama lama; skrip ini menerapkan aturan nama yang sama dengan seed
-- terbaru (`20_guru_staf.sql`, `30_siswa.sql`) langsung pada baris lama. Nilai, rapor, PDF, absensi, dan tagihan tidak berubah.
--
-- Aturan (sama dengan seed):
--   * nama depan menurut jenis kelamin: siswa dan AYAH dari pool laki-laki, siswa perempuan dan IBU dari pool perempuan;
--   * nama belakang guru (Rahman, Simanjuntak, Pane, Daulay, Batubara) tidak dipakai siswa, jadi tidak ada guru dan siswa kembar nama;
--   * guru: jenis kelamin dan nama tersusun dari nomor akun (genap L, ganjil P), unik sampai 140 guru per jenjang;
--   * nama orang tua = nama depan baru + nama belakang anak; nama akun orang tua demo mengikuti nama orang tua yang ditautkan.
-- Hanya akun sintetis (username `<jenjang>.s0001`, `.guru001`, `.ortu001`) yang disentuh; data lain dibiarkan.
--
-- Jalankan sebagai superuser, per jenjang (ganti schema_smp):
--   docker exec -i -e PGOPTIONS="-c search_path=schema_smp" siakad-dev-postgres-1 \
--     psql -U siakad -d siakad_dev -v ON_ERROR_STOP=1 -f - < database/seeds/tools/samakan-nama-seed.sql
-- Aman diulang (hasilnya selalu sama). Ambil cadangan dulu: `pg_dump -Fc siakad_dev > cadangan.dump`.

BEGIN;

CREATE TEMP TABLE _n AS
SELECT ARRAY['Adit','Bima','Fajar','Irfan','Joko','Oki','Raka','Tono','Ahmad','Budi','Edo','Galih','Hendra','Kevin'] AS depan_l,
       ARRAY['Citra','Dewi','Gita','Hana','Lestari','Mira','Putri','Sari','Wulan','Farah','Indah','Jihan','Rina','Dina'] AS depan_p,
       ARRAY['Pratama','Saputra','Lubis','Nasution','Siregar','Harahap','Sitompul','Ginting','Tarigan','Hasibuan','Wijaya'] AS belakang_siswa,
       ARRAY['Rahman','Simanjuntak','Pane','Daulay','Batubara'] AS belakang_guru,
       lower(replace(current_schema(), 'schema_', '')) AS kode;

-- Bilangan 0..n-1 yang tetap untuk satu kunci (tanpa random(), supaya hasil sama setiap dijalankan).
CREATE FUNCTION pg_temp.pilih(kunci text, n int) RETURNS int LANGUAGE sql IMMUTABLE AS
$$ SELECT ((hashtext(kunci)::bigint & 2147483647) % n)::int $$;

-- ─── Siswa ───────────────────────────────────────────────────────────────────────────────────────────────────
UPDATE siswa s SET nama_lengkap = x.nd || ' ' || x.nb, nama_panggilan = x.nd
FROM (
  SELECT s2.id,
         CASE WHEN s2.jenis_kelamin = 'L' THEN n.depan_l[1 + pg_temp.pilih(s2.id::text || 'd', cardinality(n.depan_l))]
              ELSE n.depan_p[1 + pg_temp.pilih(s2.id::text || 'd', cardinality(n.depan_p))] END AS nd,
         n.belakang_siswa[1 + pg_temp.pilih(s2.id::text || 'b', cardinality(n.belakang_siswa))] AS nb
  FROM siswa s2
  JOIN schema_yayasan.users u ON u.id = s2.id_user
  CROSS JOIN _n n
  WHERE u.username ~ ('^' || n.kode || '\.s[0-9]{4}$')
) x
WHERE s.id = x.id;

UPDATE schema_yayasan.users u SET nama_lengkap = s.nama_lengkap
FROM siswa s, _n n
WHERE s.id_user = u.id AND u.username ~ ('^' || n.kode || '\.s[0-9]{4}$');

-- ─── Orang tua: AYAH dari pool laki-laki, IBU dari pool perempuan, nama belakang = nama belakang anak ─────────────
UPDATE orang_tua o SET nama_lengkap = x.nama
FROM (
  SELECT DISTINCT ON (o2.id) o2.id,
         CASE WHEN o2.hubungan = 'AYAH' THEN n.depan_l[1 + pg_temp.pilih(o2.id::text || 'd', cardinality(n.depan_l))]
              ELSE n.depan_p[1 + pg_temp.pilih(o2.id::text || 'd', cardinality(n.depan_p))] END
         || ' ' || split_part(s.nama_lengkap, ' ', 2) AS nama
  FROM orang_tua o2
  JOIN siswa_ortu so ON so.id_orang_tua = o2.id
  JOIN siswa s ON s.id = so.id_siswa
  JOIN schema_yayasan.users us ON us.id = s.id_user
  CROSS JOIN _n n
  WHERE o2.hubungan IN ('AYAH', 'IBU') AND us.username ~ ('^' || n.kode || '\.s[0-9]{4}$')
  ORDER BY o2.id, s.id
) x
WHERE o.id = x.id;

-- Orang tua yang tidak tertaut ke siswa sintetis (atau tertaut ke beberapa siswa) tetap dikoreksi: hanya nama DEPAN yang disesuaikan dengan
-- hubungannya, nama belakang dipertahankan.
UPDATE orang_tua o SET nama_lengkap =
  CASE WHEN o.hubungan = 'AYAH' THEN n.depan_l[1 + pg_temp.pilih(o.id::text || 'd', cardinality(n.depan_l))]
       ELSE n.depan_p[1 + pg_temp.pilih(o.id::text || 'd', cardinality(n.depan_p))] END
  || ' ' || NULLIF(split_part(o.nama_lengkap, ' ', 2), '')
FROM _n n
WHERE (o.hubungan = 'AYAH' AND split_part(o.nama_lengkap, ' ', 1) = ANY (n.depan_p))
   OR (o.hubungan = 'IBU'  AND split_part(o.nama_lengkap, ' ', 1) = ANY (n.depan_l));

-- Akun orang tua demo (<jenjang>.ortu001 dst.) memakai nama orang tua yang ditautkan.
UPDATE schema_yayasan.users u SET nama_lengkap = o.nama_lengkap
FROM orang_tua o, _n n
WHERE o.id_user = u.id AND u.username ~ ('^' || n.kode || '\.ortu[0-9]{3}$');

-- ─── Guru: jenis kelamin dan nama dari nomor akun ───────────────────────────────────────────────────────────────
UPDATE guru g SET nama_lengkap = x.nama, jenis_kelamin = x.jk
FROM (
  SELECT g2.id,
         CASE WHEN no % 2 = 0 THEN 'L' ELSE 'P' END AS jk,
         (CASE WHEN no % 2 = 0 THEN n.depan_l[1 + ((no / 2) % cardinality(n.depan_l))] ELSE n.depan_p[1 + ((no / 2) % cardinality(n.depan_p))] END
           || ' ' || n.belakang_guru[1 + ((no / 28) % cardinality(n.belakang_guru))]) AS nama
  FROM guru g2
  JOIN schema_yayasan.users u ON u.id = g2.id_user
  CROSS JOIN _n n
  CROSS JOIN LATERAL (SELECT substring(u.username FROM '[0-9]{3}$')::int AS no) k
  WHERE u.username ~ ('^' || n.kode || '\.guru[0-9]{3}$')
) x
WHERE g.id = x.id;

UPDATE schema_yayasan.users u SET nama_lengkap = g.nama_lengkap
FROM guru g, _n n
WHERE g.id_user = u.id AND u.username ~ ('^' || n.kode || '\.guru[0-9]{3}$');

-- ─── Pemeriksaan: batalkan semuanya bila hasilnya tidak sesuai aturan ───────────────────────────────────────────
DO $$
DECLARE kembar int; ganda int; ayah_p int; ibu_l int;
BEGIN
  SELECT count(*) INTO kembar FROM guru g JOIN siswa s ON lower(s.nama_lengkap) = lower(g.nama_lengkap);
  SELECT count(*) INTO ganda FROM (SELECT nama_lengkap FROM guru GROUP BY 1 HAVING count(*) > 1) t;
  SELECT count(*) INTO ayah_p FROM orang_tua WHERE hubungan = 'AYAH'
    AND split_part(nama_lengkap, ' ', 1) = ANY (ARRAY['Citra','Dewi','Gita','Hana','Lestari','Mira','Putri','Sari','Wulan','Farah','Indah','Jihan','Rina','Dina']);
  SELECT count(*) INTO ibu_l FROM orang_tua WHERE hubungan = 'IBU'
    AND split_part(nama_lengkap, ' ', 1) = ANY (ARRAY['Adit','Bima','Fajar','Irfan','Joko','Oki','Raka','Tono','Ahmad','Budi','Edo','Galih','Hendra','Kevin']);
  IF kembar > 0 OR ganda > 0 OR ayah_p > 0 OR ibu_l > 0 THEN
    RAISE EXCEPTION 'Pemeriksaan gagal (%): guru kembar siswa=%, guru ganda=%, AYAH bernama perempuan=%, IBU bernama laki-laki=%',
      current_schema(), kembar, ganda, ayah_p, ibu_l;
  END IF;
  RAISE NOTICE 'OK % : guru kembar siswa 0, guru ganda 0, AYAH laki-laki, IBU perempuan', current_schema();
END $$;

COMMIT;
