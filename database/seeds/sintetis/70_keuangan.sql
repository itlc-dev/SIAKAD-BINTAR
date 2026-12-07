-- database/seeds/sintetis/70_keuangan.sql (F1-08, Bayu). Dijalankan pada tiap schema jenjang, SETELAH 10, 20, 30. IDEMPOTEN.
-- Jenis tagihan SPP, tagihan SPP 12 bulan per siswa (Juli 2026 - Juni 2027), shift kasir bulanan, dan pembayaran
-- (docs/02_arsitektur/spesifikasi-msbd/10 §2: 16.800 tagihan pada skala 1). Pembayaran hanya ada untuk bulan yang sudah lewat
-- (±1.000 per jenjang pada skala 1, bukan ±15.000 seperti perkiraan docs yang mengandaikan setahun penuh).
-- Status: bulan yang sudah lewat (Juli-Oktober 2026) 85% LUNAS, 8% SEBAGIAN (separuh), 7% BELUM_BAYAR; bulan berikutnya BELUM_BAYAR.
-- 10% siswa mendapat diskon 50% (contoh keringanan). Saldo konsisten dengan CHECK ck_tagihan_saldo
-- (sisa = total - dibayar) dan setiap rupiah yang dibayar punya baris pembayaran. Tidak ada kartu ujian dibuat di sini:
-- hak_akses_kartu_ujian diisi fn_evaluasi_kartu (F4-03).
-- Ditulis langsung (bukan lewat sp_bayar_tagihan) karena fungsi itu belum ada (F4-02) dan data ini hanya untuk dev dan uji.
-- Jangan dijadikan contoh penulisan uang di kode: aplikasi wajib lewat fungsi SQL (CLAUDE.md §4).

-- ═══ BLOK UMUM (sama di tiap berkas sintetis) ═══════════════════════════════════════════════════════════════════
DO $$ BEGIN
  IF coalesce(current_setting('seed.lingkungan', true), '') NOT IN ('dev', 'uji') THEN
    RAISE EXCEPTION 'Seed sintetis hanya boleh dijalankan dengan seed.lingkungan = dev atau uji';
  END IF;
  -- Lebar nomor pada username dan kode (lpad memotong angka yang lebih panjang) menyisakan skala sampai 30 (8.400 siswa per jenjang, nomor siswa 4 digit).
  IF coalesce(nullif(current_setting('seed.skala', true), ''), '1')::int NOT BETWEEN 1 AND 30 THEN
    RAISE EXCEPTION 'seed.skala harus 1 sampai 30';
  END IF;
END $$;
-- UUID deterministik yang sah menurut RFC 4122 (bit versi 4 dan varian 8): lolos @IsUUID() dan ParseUUIDPipe di API.
CREATE FUNCTION pg_temp.uid(kunci text) RETURNS uuid LANGUAGE sql IMMUTABLE AS
$$ SELECT overlay(overlay(md5(kunci) placing '4' from 13) placing '8' from 17)::uuid $$;
CREATE TEMP TABLE _p AS
SELECT upper(replace(current_schema(), 'schema_', '')) AS jenjang,
       lower(replace(current_schema(), 'schema_', '')) AS kode,
       greatest(1, coalesce(nullif(current_setting('seed.skala', true), ''), '1')::int) AS skala;
CREATE FUNCTION pg_temp.acak(kunci text) RETURNS float8 LANGUAGE sql IMMUTABLE AS
$$ SELECT ('x' || substr(md5('siakad-sintetis:' || kunci), 1, 8))::bit(32)::bigint / 4294967296.0 $$;
-- ═══════════════════════════════════════════════════════════════════════════════════════════════════════════════

-- SEMENTARA: nominal SPP per jenjang belum diterima dari yayasan (PREREQUISITES). Pemilik: Nabil.
INSERT INTO jenis_tagihan (id, kode, nama, kategori, nominal_default, is_recurring, frekuensi, is_active)
SELECT pg_temp.uid('siakad-sintetis:' || p.jenjang || ':jenis_tagihan:SPP'), 'SPP', 'SPP Bulanan', 'SPP',
       CASE p.jenjang WHEN 'SD' THEN 150000 WHEN 'SMP' THEN 200000 WHEN 'MTS' THEN 175000 WHEN 'SMA' THEN 250000 WHEN 'DEMO' THEN 250000 ELSE 275000 END,
       true, 'BULANAN', true
FROM _p p
ON CONFLICT (kode) DO NOTHING;

-- 12 bulan: Juli 2026 (indeks 1) ... Juni 2027 (indeks 12). Semester 1 = indeks 1-6, semester 2 = indeks 7-12.
CREATE TEMP TABLE _bulan AS
SELECT i, (DATE '2026-07-01' + ((i - 1) || ' months')::interval)::date AS awal,
       to_char(DATE '2026-07-01' + ((i - 1) || ' months')::interval, 'YYYY-MM') AS bulan,
       CASE WHEN i <= 6 THEN 1 ELSE 2 END AS ke
FROM generate_series(1, 12) AS i;

-- Nomor urut siswa dari NIS terkecil (stabil antar jalan), dipakai pada kunci acak dan nomor kwitansi.
CREATE TEMP TABLE _siswa AS
SELECT row_number() OVER (ORDER BY nis) AS no, id FROM siswa WHERE deleted_at IS NULL;

CREATE TEMP TABLE _t AS
SELECT pg_temp.uid('siakad-sintetis:tagihan:' || sw.id || ':' || b.bulan) AS id,
       sw.no, b.i, b.awal, b.bulan, sem.id AS id_semester, jt.id AS id_jenis, jt.nominal_default AS nominal,
       CASE WHEN pg_temp.acak('diskon:' || sw.id) < 0.10 THEN round(jt.nominal_default * 0.5) ELSE 0 END AS diskon,
       CASE WHEN b.awal >= DATE '2026-11-01' THEN 'BELUM_BAYAR'
            WHEN pg_temp.acak('st:' || sw.id || b.bulan) < 0.85 THEN 'LUNAS'
            WHEN pg_temp.acak('st:' || sw.id || b.bulan) < 0.93 THEN 'SEBAGIAN'
            ELSE 'BELUM_BAYAR' END AS status
FROM _siswa sw
CROSS JOIN _bulan b
JOIN jenis_tagihan jt ON jt.kode = 'SPP'
JOIN semester sem ON sem.semester_ke = b.ke;

INSERT INTO tagihan_spp (id, id_siswa, id_semester, id_jenis_tagihan, bulan, nominal_tagihan, nominal_diskon, total_tagihan,
                         total_dibayar, sisa_tagihan, tgl_jatuh_tempo, status_tagihan)
SELECT t.id, sw.id, t.id_semester, t.id_jenis, t.bulan, t.nominal, t.diskon, t.nominal - t.diskon,
       dibayar.nilai, (t.nominal - t.diskon) - dibayar.nilai, t.awal + 9, t.status
FROM _t t
JOIN _siswa sw ON sw.no = t.no
CROSS JOIN LATERAL (SELECT CASE t.status WHEN 'LUNAS' THEN t.nominal - t.diskon
                                         WHEN 'SEBAGIAN' THEN round((t.nominal - t.diskon) / 2) ELSE 0 END AS nilai) dibayar
ON CONFLICT (id) DO NOTHING;

-- Shift kasir: satu shift tutup per bulan yang sudah lewat, dipegang kasir1. total_penerimaan diisi setelah pembayaran.
INSERT INTO shift_kasir (id, id_petugas, waktu_buka, waktu_tutup, saldo_awal, saldo_akhir, total_penerimaan, status_shift)
SELECT pg_temp.uid('siakad-sintetis:' || p.jenjang || ':shift:' || b.bulan), st.id,
       (b.awal + 1)::timestamp AT TIME ZONE 'Asia/Jakarta' + interval '7 hours',
       (b.awal + interval '1 month' - interval '1 day')::timestamp AT TIME ZONE 'Asia/Jakarta' + interval '16 hours',
       0, 0, 0, 'TUTUP'
FROM _p p, _bulan b
JOIN staf st ON st.jabatan = 'Kasir 1'
WHERE b.awal < DATE '2026-11-01'
ON CONFLICT (id) DO NOTHING;

-- Satu pembayaran per tagihan LUNAS/SEBAGIAN, dibayar antara tanggal 2 dan 12 bulan tagihan.
-- no_kwitansi 'KW/<J>/2026/<nomor>' mengikuti format sp_bayar_tagihan (API_AND_DB_LOGIC.md §3.4); nomor = siswa×100 + bulan (stabil).
INSERT INTO pembayaran (id, id_tagihan, id_shift_kasir, no_kwitansi, nominal_bayar, metode_pembayaran, no_referensi, created_at)
SELECT pg_temp.uid('siakad-sintetis:pembayaran:' || t.id), t.id,
       pg_temp.uid('siakad-sintetis:' || p.jenjang || ':shift:' || t.bulan),
       format('KW/%s/2026/%s', p.jenjang, lpad((t.no * 100 + t.i)::text, 6, '0')),
       CASE t.status WHEN 'LUNAS' THEN t.nominal - t.diskon ELSE round((t.nominal - t.diskon) / 2) END,
       m.metode, m.referensi,
       ((t.awal + 1 + floor(pg_temp.acak('tb:' || t.id) * 10)::int)::timestamp AT TIME ZONE 'Asia/Jakarta') + interval '9 hours'
FROM _t t
CROSS JOIN _p p
CROSS JOIN LATERAL (SELECT CASE WHEN pg_temp.acak('mp:' || t.id) < 0.7 THEN 'TUNAI' ELSE 'TRANSFER' END AS metode,
                           CASE WHEN pg_temp.acak('mp:' || t.id) < 0.7 THEN NULL
                                ELSE 'TRF' || lpad(floor(pg_temp.acak('rf:' || t.id) * 99999999)::int::text, 8, '0') END AS referensi) m
WHERE t.status IN ('LUNAS', 'SEBAGIAN')
ON CONFLICT (id) DO NOTHING;

UPDATE shift_kasir sk SET total_penerimaan = x.total, saldo_akhir = x.total
FROM (SELECT id_shift_kasir, sum(nominal_bayar) AS total FROM pembayaran GROUP BY id_shift_kasir) x
WHERE x.id_shift_kasir = sk.id AND sk.total_penerimaan <> x.total;

-- Urutan kwitansi aplikasi (nextval di sp_bayar_tagihan) harus melewati nomor yang sudah dipakai di atas.
SELECT setval('seq_no_kwitansi', greatest((SELECT last_value FROM seq_no_kwitansi), (SELECT max(no) * 100 + 12 FROM _siswa)))
FROM (SELECT 1) AS x
WHERE EXISTS (SELECT 1 FROM pembayaran);
