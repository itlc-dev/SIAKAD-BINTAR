-- database/seeds/demo/40_layanan.sql: layanan sekolah yang belum punya data di seed biasa: dispensasi kartu ujian, pengaduan, surat,
-- mutasi, prestasi, dan inventaris. Dijalankan pada schema jenjang yang sama, SESUDAH 20_cerita_kelas.sql. IDEMPOTEN.
--
--   PGOPTIONS="-c search_path=schema_demo -c seed.lingkungan=uji" psql -v ON_ERROR_STOP=1 -f database/seeds/demo/40_layanan.sql
--
-- Tokoh dikenali dari nama yang ditetapkan 20_cerita_kelas.sql (Aisyah, Rizky, Dimas, Nabila, Kevin).
-- Tidak dibuat di sini (dilakukan langsung saat demo): arsip dokumen (butuh berkas PDF asli), impor Dapodik (unggah .xlsx),
-- mutasi siswa KELUAR (mengubah status dan jumlah siswa), surat bertanda tangan (kepala sekolah menandatangani di layar).

DO $$ BEGIN
  IF coalesce(current_setting('seed.lingkungan', true), '') NOT IN ('dev', 'uji') THEN
    RAISE EXCEPTION 'Skenario demo hanya boleh dijalankan dengan seed.lingkungan = dev atau uji';
  END IF;
  IF current_schema() !~ '^schema_' OR current_schema() = 'schema_yayasan' THEN
    RAISE EXCEPTION 'search_path harus schema jenjang (mis. schema_demo), bukan %', current_schema();
  END IF;
END $$;

CREATE FUNCTION pg_temp.uid(kunci text) RETURNS uuid LANGUAGE sql IMMUTABLE AS
$$ SELECT overlay(overlay(md5(kunci) placing '4' from 13) placing '8' from 17)::uuid $$;

CREATE FUNCTION pg_temp.render(tpl text, data jsonb) RETURNS text LANGUAGE plpgsql IMMUTABLE AS $$
DECLARE r record; t text := tpl;
BEGIN
  FOR r IN SELECT key, value FROM jsonb_each_text(data) LOOP
    t := replace(t, '{{' || r.key || '}}', r.value);
  END LOOP;
  RETURN t;
END $$;

CREATE TEMP TABLE _p AS
SELECT lower(replace(current_schema(), 'schema_', '')) AS kode, upper(replace(current_schema(), 'schema_', '')) AS jenjang;

CREATE TEMP TABLE _c AS
SELECT v.peran, sw.id AS id_siswa, sw.id_user, sw.nama_lengkap, sw.nis, sw.nisn, sw.tempat_lahir, sw.tanggal_lahir, sw.alamat
FROM (VALUES ('BINTANG', 'Aisyah Putri Lubis'), ('PERHATIAN', 'Rizky Fajar Nasution'), ('BARU', 'Dimas Aditya Pratama'),
             ('TUNGGAKAN', 'Nabila Citra Hasibuan'), ('DISPENSASI', 'Kevin Galih Siregar')) AS v(peran, nama)
JOIN siswa sw ON sw.nama_lengkap = v.nama AND sw.deleted_at IS NULL;

DO $$ BEGIN
  IF (SELECT count(*) FROM _c) < 5 THEN
    RAISE EXCEPTION 'Tokoh siswa belum lengkap (% dari 5): jalankan 20_cerita_kelas.sql dulu', (SELECT count(*) FROM _c);
  END IF;
END $$;

-- ═══ BLOK 1: dispensasi kartu ujian (KASIR) ═════════════════════════════════════════════════════════════════════
-- Kevin (DISPENSASI) sudah mendapat dispensasi 6 hari dari kasir1 kemarin: halaman "Riwayat Dispensasi" tidak kosong.
-- Dispensasi LANGSUNG didemokan pada siswa lain yang kartunya BLOCKED (lihat 90_cek_demo.sql). Nabila (TUNGGAKAN) dipakai untuk
-- alur "bayar di kasir, kartu terbuka otomatis".
DO $$
DECLARE v_ha uuid; v_shift uuid; v_petugas uuid; v_periode uuid; v_kevin uuid;
BEGIN
  SELECT id_siswa INTO v_kevin FROM _c WHERE peran = 'DISPENSASI';
  SELECT id INTO v_periode FROM periode_ujian WHERE is_active LIMIT 1;
  SELECT id INTO v_ha FROM hak_akses_kartu_ujian WHERE id_siswa = v_kevin AND id_periode_ujian = v_periode;
  SELECT st.id INTO v_petugas FROM staf st JOIN schema_yayasan.users u ON u.id = st.id_user
   WHERE u.username = (SELECT kode FROM _p) || '.kasir1';
  SELECT sk.id INTO v_shift FROM shift_kasir sk WHERE sk.id_petugas = v_petugas ORDER BY sk.waktu_buka DESC LIMIT 1;
  IF v_ha IS NULL OR v_shift IS NULL OR v_petugas IS NULL THEN
    RAISE EXCEPTION 'hak akses kartu, shift, atau petugas kasir tidak ditemukan';
  END IF;

  UPDATE hak_akses_kartu_ujian
  SET status_akses = 'TEMPORARY_OVERRIDE', jenis_desain_kartu = 'KARTU_SEMENTARA',
      batas_waktu_sementara = now() + interval '6 days', kali_pengajuan_override = 1
  WHERE id = v_ha;

  DELETE FROM riwayat_override_kasir WHERE id_hak_akses = v_ha;
  INSERT INTO riwayat_override_kasir (id, id_hak_akses, id_shift_kasir, id_petugas_kasir, alasan_dispensasi,
                                      nominal_tunggakan_saat_itu, berlaku_mulai, berlaku_sampai)
  VALUES (pg_temp.uid('demo:dispensasi:' || v_ha), v_ha, v_shift, v_petugas,
          'Orang tua menunggu gaji akhir bulan; berjanji melunasi SPP sebelum 10 Desember.',
          fn_tunggakan_spp(v_kevin, v_periode), now() - interval '1 day', now() + interval '6 days');
EXCEPTION WHEN OTHERS THEN
  RAISE WARNING 'BLOK 1 (dispensasi) gagal: % [%]', SQLERRM, SQLSTATE;
END $$;

-- ═══ BLOK 2: pengaduan (R12) ════════════════════════════════════════════════════════════════════════════════════
-- Empat pengaduan di empat status: BARU (admin), DIPROSES (BK, anonim, ada balasan), SELESAI (admin, ada balasan), DITUTUP (yayasan).
DO $$
DECLARE v_bk uuid; v_admin uuid;
BEGIN
  SELECT u.id INTO v_bk    FROM schema_yayasan.users u WHERE u.username = (SELECT kode FROM _p) || '.bk';
  SELECT u.id INTO v_admin FROM schema_yayasan.users u WHERE u.username = (SELECT kode FROM _p) || '.admin';

  INSERT INTO pengaduan (id, id_pelapor, jenis_pengaduan, tujuan_pengaduan, subjek, isi_pengaduan, prioritas, status, is_anonim, created_at, updated_at)
  SELECT pg_temp.uid('demo:pengaduan:' || v.no), c.id_user, v.jenis, v.tujuan, v.subjek, v.isi, v.prioritas, v.status, v.anonim,
         now() - (v.hari || ' days')::interval, now() - (v.hari || ' days')::interval + interval '6 hours'
  FROM (VALUES
    (1, 'BINTANG',    'FASILITAS',   'ADMIN',   'Pendingin ruangan laboratorium IPA rusak',
     'Pendingin ruangan di laboratorium IPA sudah dua minggu tidak dingin. Siswa kepanasan saat praktikum siang. Mohon dicek.',
     'NORMAL', 'BARU', false, 1),
    (2, 'BARU',       'PERUNDUNGAN', 'BK',      'Diejek teman sekelas',
     'Saya sering diejek karena logat daerah asal saya. Saya takut melapor langsung ke wali kelas.',
     'TINGGI', 'DIPROSES', true, 4),
    (3, 'TUNGGAKAN',  'KEUANGAN',    'ADMIN',   'Mohon keringanan pembayaran SPP',
     'Ayah saya sedang tidak bekerja. Kami mohon keringanan atau cicilan SPP bulan Agustus sampai Oktober.',
     'NORMAL', 'SELESAI', false, 9),
    (4, 'PERHATIAN',  'AKADEMIK',    'YAYASAN', 'Usulan tambahan jam praktikum',
     'Mohon jam praktikum IPA ditambah karena teori terasa lebih banyak daripada praktik.',
     'RENDAH', 'DITUTUP', false, 14)
  ) AS v(no, peran, jenis, tujuan, subjek, isi, prioritas, status, anonim, hari)
  JOIN _c c ON c.peran = v.peran
  ON CONFLICT (id) DO NOTHING;

  INSERT INTO pengaduan_respon (id, id_pengaduan, id_responder, isi_respon, tipe_respon, created_at)
  VALUES
    (pg_temp.uid('demo:respon:2a'), pg_temp.uid('demo:pengaduan:2'), v_bk,
     'Terima kasih sudah berani melapor. Guru BK akan berbicara dengan wali kelas tanpa menyebut identitas pelapor.',
     'BALASAN', now() - interval '3 days'),
    (pg_temp.uid('demo:respon:2b'), pg_temp.uid('demo:pengaduan:2'), v_bk,
     'Catatan internal: jadwalkan mediasi dengan dua siswa terkait minggu ini; pantau selama satu bulan.',
     'INTERNAL', now() - interval '3 days' + interval '1 hour'),
    (pg_temp.uid('demo:respon:3a'), pg_temp.uid('demo:pengaduan:3'), v_admin,
     'Permohonan disetujui: SPP dapat dicicil dua kali. Silakan datang ke kasir membawa surat keterangan.',
     'BALASAN', now() - interval '7 days'),
    (pg_temp.uid('demo:respon:4a'), pg_temp.uid('demo:pengaduan:4'), v_admin,
     'Usulan diteruskan ke bagian kurikulum untuk dipertimbangkan pada penyusunan jadwal semester genap.',
     'ESKALASI', now() - interval '12 days')
  ON CONFLICT (id) DO NOTHING;
EXCEPTION WHEN OTHERS THEN
  RAISE WARNING 'BLOK 2 (pengaduan) gagal: % [%]', SQLERRM, SQLSTATE;
END $$;

-- ═══ BLOK 3: surat (R6) ═════════════════════════════════════════════════════════════════════════════════════════
-- Satu DRAFT (Aisyah) dan satu DIAJUKAN (Kevin) menunggu tanda tangan kepala sekolah. Penandatanganan dilakukan di layar.
DO $$
DECLARE
  v_tpl uuid; v_html text; v_sekolah text; v_ta text; v_sem text; r record; v_data jsonb; v_konten text;
BEGIN
  SELECT id, template_html INTO v_tpl, v_html FROM template_surat WHERE kode_template = 'SK_AKTIF_BELAJAR';
  IF v_tpl IS NULL THEN RAISE EXCEPTION 'template SK_AKTIF_BELAJAR tidak ada (jalankan referensi/jenjang/18_template_surat)'; END IF;
  SELECT nama_jenjang INTO v_sekolah FROM schema_yayasan.unit_jenjang WHERE kode_jenjang = (SELECT jenjang FROM _p);
  SELECT kode INTO v_ta FROM tahun_ajaran WHERE is_active LIMIT 1;
  SELECT nama INTO v_sem FROM semester WHERE is_active LIMIT 1;

  FOR r IN
    SELECT v.no, c.*, v.status, v.keperluan, v.no_surat,
           (SELECT k.nama_kelas FROM penempatan_siswa ps JOIN rombel ro ON ro.id = ps.id_rombel JOIN kelas k ON k.id = ro.id_kelas
             JOIN semester s ON s.id = ro.id_semester AND s.is_active WHERE ps.id_siswa = c.id_siswa AND ps.status = 'AKTIF' LIMIT 1) AS kelas,
           (SELECT ro.nama_rombel FROM penempatan_siswa ps JOIN rombel ro ON ro.id = ps.id_rombel
             JOIN semester s ON s.id = ro.id_semester AND s.is_active WHERE ps.id_siswa = c.id_siswa AND ps.status = 'AKTIF' LIMIT 1) AS rombel
    FROM (VALUES (1, 'BINTANG',    'DRAFT',    'Persyaratan beasiswa prestasi',      NULL::text),
                 (2, 'DISPENSASI', 'DIAJUKAN', 'Pembuatan kartu pelajar pengganti', '001/SKA-' || (SELECT jenjang FROM _p) || '/XI/2026')
         ) AS v(no, peran, status, keperluan, no_surat)
    JOIN _c c ON c.peran = v.peran
  LOOP
    v_data := jsonb_build_object(
      'nama_sekolah', coalesce(v_sekolah, ''), 'nama_siswa', r.nama_lengkap, 'nis', r.nis, 'nisn', r.nisn,
      'tempat_lahir', coalesce(r.tempat_lahir, ''), 'tanggal_lahir', to_char(r.tanggal_lahir, 'DD-MM-YYYY'),
      'kelas', coalesce(r.kelas, ''), 'rombel', coalesce(r.rombel, ''), 'alamat_siswa', coalesce(r.alamat, ''),
      'tahun_ajaran', coalesce(v_ta, ''), 'semester', coalesce(v_sem, ''), 'keperluan', r.keperluan);
    v_konten := pg_temp.render(v_html, v_data || CASE WHEN r.no_surat IS NULL THEN '{}'::jsonb ELSE jsonb_build_object('no_surat', r.no_surat) END);

    INSERT INTO surat_digital (id, id_template, no_surat, id_siswa, jenis_surat, data_isian, konten_final, status_surat, is_locked)
    VALUES (pg_temp.uid('demo:surat:' || r.no), v_tpl, r.no_surat, r.id_siswa, 'KETERANGAN_AKTIF', v_data, v_konten, r.status, false)
    ON CONFLICT (id) DO NOTHING;
  END LOOP;
EXCEPTION WHEN OTHERS THEN
  RAISE WARNING 'BLOK 3 (surat) gagal: % [%]', SQLERRM, SQLSTATE;
END $$;

-- ═══ BLOK 4: mutasi masuk dan prestasi ══════════════════════════════════════════════════════════════════════════
-- Dimas (BARU) tercatat sebagai siswa pindahan (mutasi MASUK). Prestasi untuk Aisyah, Rizky, dan Kevin.
DO $$ BEGIN
  INSERT INTO mutasi_siswa (id, id_siswa, id_semester, jenis, tanggal, sekolah_asal_tujuan, alasan, no_surat)
  SELECT pg_temp.uid('demo:mutasi:masuk'), c.id_siswa, (SELECT id FROM semester WHERE is_active LIMIT 1), 'MASUK',
         DATE '2026-07-20', 'SMK Negeri 2 Contoh (fiktif)', 'Mengikuti orang tua yang pindah tugas ke Medan', '045/PINDAH/VII/2026'
  FROM _c c WHERE c.peran = 'BARU'
  ON CONFLICT (id) DO NOTHING;

  INSERT INTO prestasi_siswa (id, id_siswa, id_semester, jenis, nama, tingkat, keterangan)
  SELECT pg_temp.uid('demo:prestasi:' || v.no), c.id_siswa, (SELECT id FROM semester WHERE is_active LIMIT 1), v.jenis, v.nama, v.tingkat, v.ket
  FROM (VALUES
    (1, 'BINTANG',    'NON_AKADEMIK', 'Juara 1 Lomba Karya Ilmiah Remaja', 'KABUPATEN', 'Diikuti 24 sekolah se-kabupaten.'),
    (2, 'BINTANG',    'AKADEMIK',     'Juara 2 Olimpiade Matematika Tingkat Sekolah',               'SEKOLAH',   NULL),
    (3, 'PERHATIAN',  'NON_AKADEMIK', 'Juara Harapan 1 Futsal Antar Kelas',                         'SEKOLAH',   'Tim kelas 10-A.'),
    (4, 'DISPENSASI', 'NON_AKADEMIK', 'Anggota Pasukan Pengibar Bendera HUT RI',                    'KECAMATAN', NULL)
  ) AS v(no, peran, jenis, nama, tingkat, ket)
  JOIN _c c ON c.peran = v.peran
  ON CONFLICT (id) DO NOTHING;
EXCEPTION WHEN OTHERS THEN
  RAISE WARNING 'BLOK 4 (mutasi dan prestasi) gagal: % [%]', SQLERRM, SQLSTATE;
END $$;

-- ═══ BLOK 5: inventaris aset dan pemeliharaan ═══════════════════════════════════════════════════════════════════
DO $$ BEGIN
  INSERT INTO ruangan (id, kode_ruangan, nama_ruangan, jenis_ruangan, kapasitas, lantai, kondisi)
  VALUES (pg_temp.uid('demo:ruangan:ipa'), 'LAB-IPA', 'Laboratorium IPA', 'LAB', 36, '1', 'BAIK')
  ON CONFLICT DO NOTHING;

  INSERT INTO kategori_aset (id, nama_kategori, kode_kategori)
  VALUES (pg_temp.uid('demo:kat:LAB'), 'Peralatan Laboratorium', 'LAB'),
         (pg_temp.uid('demo:kat:ELK'), 'Peralatan Elektronik', 'ELK'),
         (pg_temp.uid('demo:kat:MBL'), 'Mebel dan Perabot', 'MBL'),
         (pg_temp.uid('demo:kat:OLG'), 'Peralatan Olahraga', 'OLG')
  ON CONFLICT DO NOTHING;

  INSERT INTO inventaris_aset (id, id_kategori, id_ruangan, kode_aset, nama_aset, merk, tahun_perolehan, harga_perolehan,
                               sumber_dana, kondisi, status, catatan)
  SELECT pg_temp.uid('demo:aset:' || v.kode), (SELECT id FROM kategori_aset WHERE kode_kategori = v.kat),
         (SELECT id FROM ruangan WHERE kode_ruangan = v.ruang), v.kode, v.nama, v.merk, v.tahun, v.harga, v.dana, v.kondisi, v.status, v.catatan
  FROM (VALUES
    ('LAB-001', 'LAB', 'LAB-IPA',  'Mikroskop Binokuler (set 12)',        'Olympus',  2022, 36000000, 'BOS',     'BAIK',        'AKTIF',      NULL),
    ('LAB-002', 'LAB', 'LAB-IPA',  'Neraca Digital Presisi',              'Ohaus',    2023,  4900000, 'Yayasan', 'BAIK',        'AKTIF',      NULL),
    ('LAB-003', 'LAB', 'LAB-IPA',  'Lemari Asam (Fume Hood)',             'Labconco', 2021, 18500000, 'BOS',     'RUSAK RINGAN', 'DIPERBAIKI', 'Kipas penyedot mati, menunggu suku cadang.'),
    ('OLG-001', 'OLG', 'AULA',     'Set Peralatan Futsal dan Voli',       'Mikasa',   2024,  6500000, 'Yayasan', 'BAIK',        'AKTIF',      NULL),
    ('ELK-001', 'ELK', 'LAB-KOM',  'Komputer Praktik Core i5 (set 36)',   'Lenovo',   2024, 216000000, 'Yayasan', 'BAIK',       'AKTIF',      'Satu lab, 36 unit.'),
    ('ELK-002', 'ELK', 'AULA',     'Proyektor Aula Full HD',              'Epson',    2023,  9800000, 'BOS',     'BAIK',        'AKTIF',      NULL),
    ('MBL-001', 'MBL', 'PERPUS',   'Rak Buku Besi 5 Susun',               'Brother',  2019,  1850000, 'BOS',     'BAIK',        'AKTIF',      NULL),
    ('MBL-002', 'MBL', 'R-001',    'Meja Kursi Siswa (set 36)',           'Chitose',  2021, 27000000, 'Yayasan', 'RUSAK RINGAN', 'AKTIF',      '4 kursi perlu perbaikan.')
  ) AS v(kode, kat, ruang, nama, merk, tahun, harga, dana, kondisi, status, catatan)
  ON CONFLICT DO NOTHING;

  INSERT INTO pemeliharaan_aset (id, id_aset, tanggal, jenis_pemeliharaan, deskripsi, biaya)
  SELECT pg_temp.uid('demo:pelihara:' || v.kode || ':' || v.tgl), a.id, v.tgl, v.jenis, v.ket, v.biaya
  FROM (VALUES ('LAB-003', DATE '2026-11-10', 'PERBAIKAN',      'Penggantian kipas penyedot lemari asam.',       850000),
               ('LAB-001', DATE '2026-09-15', 'SERVIS BERKALA', 'Pembersihan lensa dan kalibrasi rutin.',         250000),
               ('ELK-002', DATE '2026-10-05', 'SERVIS BERKALA', 'Pembersihan filter dan penggantian lampu.',      450000)
       ) AS v(kode, tgl, jenis, ket, biaya)
  JOIN inventaris_aset a ON a.kode_aset = v.kode
  ON CONFLICT DO NOTHING;
EXCEPTION WHEN OTHERS THEN
  RAISE WARNING 'BLOK 5 (inventaris) gagal: % [%]', SQLERRM, SQLSTATE;
END $$;

-- ═══ RINGKASAN ══════════════════════════════════════════════════════════════════════════════════════════════════
DO $$ BEGIN
  RAISE NOTICE 'Layanan: % pengaduan, % surat, % mutasi, % prestasi, % aset, % riwayat dispensasi',
    (SELECT count(*) FROM pengaduan), (SELECT count(*) FROM surat_digital), (SELECT count(*) FROM mutasi_siswa),
    (SELECT count(*) FROM prestasi_siswa), (SELECT count(*) FROM inventaris_aset), (SELECT count(*) FROM riwayat_override_kasir);
END $$;
