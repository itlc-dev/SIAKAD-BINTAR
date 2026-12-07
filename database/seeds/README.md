# database/seeds: seed referensi dan data sintetis (F1-08)

> **Status dokumen: AKTIF** · cara menjalankan seed (data dummy) · diperbarui 2026-11-29 · posisi proyek: [`STATUS.md`](../../docs/03_rencana/STATUS.md)

Pemilik: Bayu. Review: Vasha. Berkas di sini dijalankan sebagai `siakad_owner` (bukan `siakad_app`, yang tidak boleh menulis uang dan rapor). Runner: `seed.mjs` (F2-01).

```text
seeds/
├── seed.mjs              runner (pnpm db:seed, pnpm db:seed:sintetis)
├── referensi/            data wajib, bukan dummy (boleh di produksi)
│   ├── yayasan/          pada schema_yayasan:  10_kurikulum  20_dimensi_profil  30_wilayah (dihasilkan tools/)  40_kategori_buku
│   └── jenjang/          pada tiap schema jenjang: 10_template_deskripsi  15_template_kelas  18_template_surat  20_interval_predikat
├── sintetis/             data dummy bervolume, HANYA dev dan uji
│   ├── 05_superadmin     pada schema_yayasan (akun global)
│   ├── 10 … 80           pada tiap schema jenjang
│   └── 85_multi_unit, 86_perpustakaan, 87_ppdb, 90_aktivasi_demo   pada schema_yayasan (multi-unit SSO, perpustakaan, PPDB, aktivasi)
├── tools/buat-wilayah-sql.mjs        membuat referensi/yayasan/30_wilayah.sql dari dump Kemendagri
├── tools/bersihkan-semester-belum-berjalan.sql   membersihkan seed lama (BUG-023)
└── tools/samakan-nama-seed.sql       memperbaiki NAMA data sintetis yang sudah ada tanpa menghapus data (BUG-042)

demo/                              lapisan "bercerita" untuk sekolah fiktif DEMO (demo.<domain>), lihat demo/README.md
```

## Menjalankan (runner)

Sama seperti `pnpm db:deploy`: pakai `DATABASE_URL_DEPLOY` (role `siakad_owner`), jalankan setelah `db:deploy`, dan siapkan `.env` (`node --env-file=.env …`) atau variabelnya.

```bash
pnpm db:seed                                   # referensi saja: kurikulum, dimensi, wilayah, template deskripsi & kelas (aman di mana pun)
pnpm db:seed:sintetis --skala 1                # + data sintetis 6 jenjang + akun multi-unit (hanya dev dan uji)
node database/seeds/seed.mjs --demo --lingkungan uji                    # khusus unit DEMO + demo.yayasan/demo.developer/demo.pustakawan (aman untuk DB produksi)
node database/seeds/seed.mjs --sintetis --skala 10 --jenjang smktr --lingkungan uji
node --env-file=.env database/seeds/seed.mjs --riwayat-rapor                # tambah riwayat rapor 2 TA sebelumnya ke DB dev (tanpa reset)
node --env-file=.env database/seeds/seed.mjs --riwayat-rapor --pdf-sampel 0 # sama, murni data DB tanpa antrean render PDF
node --env-file=.env database/seeds/seed.mjs --sintetis --riwayat-rapor     # seed penuh + riwayat rapor 2 TA sebelumnya
node database/seeds/seed.mjs --sintetis --dry-run     # hanya menampilkan urutan berkas
```

| Opsi | Arti |
|------|------|
| `--sintetis` | Ikut menjalankan `sintetis/` dan `referensi/jenjang/20_interval_predikat` (butuh semester) |
| `--demo` | Pintasan khusus unit `DEMO` (`--sintetis --jenjang demo`) + lapisan cerita `demo/` & akun global `demo.*` tanpa menyentuh 6 jenjang nyata |
| `--riwayat-rapor` | Menjalankan `sintetis/80_riwayat_rapor.sql` (2 TA sebelumnya: `2024/2025` & `2025/2026`, hingga 4 semester lampau). Bila tanpa `--sintetis`, hanya menambal DB dev yang sudah berisi seed utama |
| `--pdf-sampel N` | Jumlah siswa sampel pertama per jenjang yang disiapkan `storage_objects` `PENDING` untuk render PDF ber-QR otomatis oleh backend + `pdf-worker` (0..500, bawaan 15; `0` = murni data rapor DB saja) |
| `--skala N` | 1 sampai 30 (bawaan 1) |
| `--jenjang sd,smktr` | Hanya jenjang tertentu (bawaan: enam jenjang nyata). `demo` = sekolah fiktif untuk demo; hanya terisi bila dipilih eksplisit (`--jenjang demo` atau `--demo`) |
| `--lingkungan dev\|uji` | Wajib eksplisit bila host bukan localhost; bawaan `dev` di laptop. Ditolak bila `NODE_ENV=production` |
| `--dry-run` | Cetak urutan tanpa menyentuh database |

Runner memakai Prisma CLI (`prisma db execute`), jadi tiap berkas ±3 detik lebih lambat daripada psql: skala 1 untuk 5 jenjang ±3,5 menit. Hasilnya identik dengan jalur psql di bawah (checksum per tabel sama). Tanpa `--sintetis`, interval predikat tidak dibuat karena belum ada semester: jalankan berkasnya saat semester dibuat.

## Urutan

Semua berkas idempoten (aman diulang). Jalankan setelah `pnpm db:deploy` di database yang sudah ter-bootstrap.

| # | Berkas | Schema |
|---|--------|--------|
| 1 | `referensi/yayasan/10_kurikulum`, `20_dimensi_profil`, `30_wilayah`, `40_kategori_buku` | `schema_yayasan` |
| 2 | `sintetis/05_superadmin` | `schema_yayasan` |
| 3 | per jenjang (`schema_sd`, `schema_smp`, `schema_mts`, `schema_sma`, `schema_smktr`, `schema_smkbm`), berurutan: `referensi/jenjang/10_template_deskripsi`, `15_template_kelas`, `18_template_surat`, `sintetis/10_akademik`, `20_guru_staf`, `30_siswa`, `40_lingkup_tp`, `referensi/jenjang/20_interval_predikat`, `sintetis/50_penilaian`, `60_absensi`, `65_jadwal`, `66_absensi_dua_buku`, `67_jadwal_sabtu`, `70_keuangan`, `75_ujian` | tiap jenjang |
| 4 | `sintetis/85_multi_unit`, `sintetis/86_perpustakaan`, `sintetis/87_ppdb`, `sintetis/90_aktivasi_demo` | `schema_yayasan` |
| 5 | `sintetis/80_riwayat_rapor` (opsional, `--riwayat-rapor`) | tiap jenjang |

`referensi/jenjang/20_interval_predikat` butuh semester, jadi dijalankan setelah `sintetis/10_akademik`. Di produksi, jalankan ulang setiap semester baru dibuat.
Berkas `referensi/` memakai nama tabel tanpa prefiks schema: arahkan koneksi ke schema yang dituju (`search_path` atau `?schema=`, sama seperti `deploy.mjs`). Berkas `sintetis/` menulis ke `schema_yayasan.*` dengan nama lengkap.

## Menjalankan dengan psql (alternatif, lebih cepat)

Berkas `sintetis/` menolak jalan tanpa `seed.lingkungan` bernilai `dev` atau `uji` (pengaman agar akun demo tidak masuk produksi). Parameter lewat konfigurasi sesi, jadi tidak butuh variabel psql:

```bash
export PGHOST=localhost PGUSER=siakad_owner PGPASSWORD=siakad_owner_dev PGDATABASE=siakad_dev
for j in sd smp mts sma smktr smkbm; do
  PGOPTIONS="-c search_path=schema_$j -c seed.lingkungan=dev -c seed.skala=1" \
    psql -v ON_ERROR_STOP=1 -q -f database/seeds/sintetis/10_akademik.sql      # dan seterusnya sesuai urutan di atas
done
```

| Parameter | Nilai | Arti |
|-----------|-------|------|
| `seed.lingkungan` | `dev` atau `uji` | Wajib untuk `sintetis/` |
| `seed.skala` | 1 sampai 30 (bawaan 1) | Pengali volume. Skala 1 = 280 siswa per jenjang (1.400 total), skala 10 = 14.000 |

## Memeriksa id sah

Setelah seed, jumlah id yang bukan UUID RFC 4122 harus **0**. Jalankan di tiap schema jenjang, dan satu kali di `schema_yayasan`:

```sql
-- schema jenjang (contoh: tabel siswa, rombel, penilaian_sumatif juga boleh)
SELECT count(*) FROM siswa WHERE id::text !~ '^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$';
-- schema_yayasan (kecuali aktor SYSTEM bawaan 10_referensi_dasar)
SELECT count(*) FROM schema_yayasan.users WHERE id::text !~ '^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$'
  AND (username IN ('superadmin', 'pustakawan', 'guru.lintas', 'admin.smk', 'staf.lintas') OR username ~ '^(sd|smp|mts|sma|smktr|smkbm)\.');
```

Seed dari database kosong. Menjalankan versi ini di database yang sudah berisi seed lama tidak mengganti id lama (`ON CONFLICT DO NOTHING`), jadi buat ulang database dev.

## Volume pada skala 1 (diukur di PostgreSQL 16, 5 jenjang)

| Data | Baris | Target docs (`spesifikasi-msbd/10` §2) |
|------|-------|-------------------------------------|
| `siswa` | 1.400 | 1.400 |
| `penilaian_sumatif` | 397.600 | ≈ 392.000 |
| `penilaian_formatif` | 318.080 | ≈ 400.000 |
| `absensi_harian` | 280.000 | 280.000 |
| `tagihan_spp` | 16.800 | 16.800 |
| `pembayaran` | ≈ 5.200 | ±15.000 (docs mengandaikan setahun penuh; seed hanya membayar bulan yang sudah lewat) |
| `wilayah` | 91.599 | ±91.000 |

Waktu: skala 1 untuk 5 jenjang ±1 menit. Skala 10 untuk satu jenjang ±2 menit (840.000 baris sumatif).
`audit_log` tidak diisi (trigger audit `35_audit.sql` belum ada, F4).

## Akun demo (sintetis)

Kata sandi semua akun: **`Siakad#Dev2026`** (bcrypt cost 10, nilai tetap). `<j>` = `sd`, `smp`, `mts`, `sma`, `smktr`, `smkbm`.

### Akun 1 unit (uji auto-redirect `siakad.`)

Seluruh akun di bawah hanya memiliki 1 baris `user_jenjang_access` (`is_primary = true`), sehingga login lewat `sso.` → `siakad.` langsung diarahkan ke subdomain unitnya tanpa membuka `/pilih-unit`:

| Username | Role | Keterangan |
|----------|------|------------|
| `<j>.admin`, `<j>.kepsek`, `<j>.wakasek`, `<j>.bk` | ADMIN_JENJANG, KEPALA_SEKOLAH, WAKIL_KEPALA_SEKOLAH, GURU_BK | 1 unit (`<j>.`) |
| `<j>.tu1`, `<j>.tu2`, `<j>.kasir1`, `<j>.kasir2`, `<j>.bendahara` | STAF_TU, KASIR, BENDAHARA | 1 unit (`<j>.`, punya baris `staf`) |
| `<j>.guru001` … | GURU; guru ke-n juga WALI_KELAS rombel ke-n | 1 unit (`<j>.`, punya baris `guru`) |
| `<j>.sekretaris1` | SEKRETARIS_KELAS (KEP-25) | 1 unit (`<j>.`), ditautkan ke rombel pertama semester aktif untuk absensi harian rombel itu saja |
| `<j>.s0001` … | SISWA | 1 unit (`<j>.`); `s0001`–`s0003` belum aktif (uji wajib ganti sandi), `s0004`+ aktif (auto-redirect) |
| `<j>.ortu001` … `<j>.ortu005` | ORANG_TUA (ibu siswa 1-5) | Dipertahankan di DB/seed; portal `ORANG_TUA` dinonaktifkan sementara (Gelombang 0) |

### Akun multi-unit & global (uji `/pilih-unit` di `siakad.` dan Pindah Unit)

Seluruh akun di bawah memiliki akses > 1 unit sehingga login lewat `sso.` → `siakad.` membuka `/pilih-unit` dan menampilkan menu **Pindah Unit** di `AppShell` (`sintetis/05_superadmin.sql` & `sintetis/85_multi_unit.sql`, Gelombang 0 `USL-033`):

| Username | Unit Akses (utama ditandai `*`) | Role per Unit | Tujuan Uji SSO |
|----------|----------------------------------|---------------|----------------|
| `superadmin` | Portal Yayasan (`admin.`) + semua 6 jenjang | `SUPER_ADMIN` (global, `jenjang = NULL`) | 7 kartu di `/pilih-unit` (Portal Yayasan + SD–SMKBM), akses global |
| `pustakawan` | Perpustakaan Yayasan (`perpustakaan.`, global) | `PUSTAKAWAN` (global, `jenjang = NULL`) | Akses katalog, eksemplar, sirkulasi pinjam/kembali, & bebas pustaka lintas SD–SMK (`sintetis/86_perpustakaan.sql`, S2) |
| `guru.lintas` | `SMP*`, `SMA` | `GURU` di SMP & SMA (+ baris `guru` di kedua schema) | 2 kartu di `/pilih-unit`, tanpa `admin.`, `GET /guru/saya` di kedua unit, tampil di `GET /pegawai/lintas-jenjang` |
| `admin.smk` | `SMKTR*`, `SMKBM` | `ADMIN_JENJANG` di SMKTR & SMKBM | 2 kartu SMK di `/pilih-unit`, uji penolakan `salah-jenjang` saat membuka `sd.`/`admin.` |
| `staf.lintas` | `SD*`, `SMP`, `MTS` | `BENDAHARA` (SD), `KASIR` (SMP), `STAF_TU` (MTS) (+ baris `staf` di 3 schema) | 3 kartu dengan peran berbeda per unit di `/pilih-unit` & `AppShell` (Portal Kasir di SD/SMP, Portal Admin/TU di MTs) |

**Aktivasi (T2-04, `sintetis/90_aktivasi_demo.sql`):** semua akun aktif (termasuk akun multi-unit di atas) kecuali `<j>.s0001` s.d. `<j>.s0003`, yang sengaja **belum aktif**: login dengan sandi di atas langsung dipaksa ganti sandi. Seed ulang mengembalikan ketiganya ke belum aktif.

Uji hidup: login semua jenis akun di atas lewat `AuthService` sebagai `siakad_app` berhasil, dengan role dan jenjang yang benar.

## Sifat data

- **Deterministik.** Nama, tanggal, nilai, status, dan nominal diturunkan dari `setseed(0.42)` atau md5 kunci baris. Dua database kosong yang diseed menghasilkan isi yang identik (checksum per tabel sama), dan menjalankan ulang tidak mengubah apa pun. Id baris juga deterministik: `pg_temp.uid(kunci)` = md5 kunci dengan bit versi 4 dan varian RFC 4122 dipasang, sehingga lolos `@IsUUID()` dan `ParseUUIDPipe` di API (md5 mentah hanya sah ±7%, temuan review #115).
- **Tidak ada data asli.** Nama fiktif, NISN/NIS berawalan `99`, NIP/NUPTK berawalan `9999`, alamat jalan umum, nomor telepon acak. Desa/kelurahan memakai data wilayah publik Kota Medan (`12.71`). NIK tidak diisi.
- **Satu tahun ajaran** `2026/2027`, 2 semester. Siswa hanya ditempatkan di rombel semester berjalan (ganjil); rombel genap disiapkan kosong dan terisi lewat kenaikan otomatis (KEP-21). Nilai dan absensi mengikuti penempatan, jadi hanya ada untuk semester ganjil (BUG-023). Absensi mengisi 100 hari sekolah pertama (13-07 s.d. 27-11-2026).
- Tingkat ditulis angka (`'1'` … `'12'`), fase `A`-`F`. SMKTR dan SMKBM punya peminatan (`program_keahlian`: SMKTR = TKR, TSM; SMKBM = AKL, PM, kode SEMENTARA); mapel kejuruan hanya diajar di peminatan yang sama.
- **Jadwal pelajaran** (`sintetis/65_jadwal.sql`, sprint Putaran 2): `slot_jam` Senin-Jumat (Senin-Kamis jam ke-1..4 dan 6..9 pelajaran 40 menit 07.00-12.40, jam ke-5 istirahat 09.40-10.00; Jumat sampai jam ke-7, 11.20; 38 slot pelajaran per minggu) dan `jadwal_pelajaran` semester aktif untuk semua rombel, disusun lewat `sp_simpan_jadwal` (aturan bentrok ikut teruji). Skala 1: 336 jadwal per jenjang (SMK 360), tiap pengampu 2 jam di 2 hari berbeda, beban guru maks 24 jam, 0 pengampu tanpa slot. Idempoten per semester: semester aktif yang sudah punya jadwal dilewati. Id jadwal dibuat `sp_simpan_jadwal` (acak), id slot deterministik.
- **Absensi dua buku** (`sintetis/66_absensi_dua_buku.sql`, KEP-25): akun `<j>.sekretaris1` (role `SEKRETARIS_KELAS`) ditautkan ke rombel pertama (urut nama) semester aktif yang belum punya sekretaris, dan contoh presensi mapel pada hari sekolah terakhir sampai hari ini (jam pelajaran pertama rombel itu, 6 siswa yang absensi hariannya `HADIR`): 1 `IZIN` ("Dipanggil guru BK") dan 1 `ALPHA` ("Tidak ada kabar") sengaja bertentangan dengan buku harian, jadi panel "Perlu Ditinjau" ADM-25 wali kelas punya 2 contoh konflik; 4 lainnya `HADIR`. Idempoten (diuji dua kali berturut-turut); langkah dilewati bila rombel, jadwal, atau absensi harian yang cocok tidak ada.
- **Jadwal Sabtu** (`sintetis/67_jadwal_sabtu.sql`, revisi sekolah): `slot_jam` hari ke-6 jam ke-1..4 (07.00-09.40, semua pelajaran) dan sampai 4 jam pelajaran tiap rombel semester aktif **dipindahkan** dari Senin-Jumat ke Sabtu lewat `sp_simpan_jadwal` (mode ubah), jadi jumlah jam tiap pengampu dan beban guru tidak berubah. Skala 1: 48 jadwal Sabtu per jenjang (12 rombel × 4). Jam yang bentrok (guru mengajar di rombel lain pada slot itu) dan jam yang sudah punya catatan absensi mapel dilewati. Idempoten: rombel yang sudah punya jadwal Sabtu dilewati. `SEMENTARA:` pola jam Sabtu menunggu bel resmi sekolah.
- **Ujian dan kartu** (`sintetis/75_ujian.sql`, sprint Putaran 5): satu `periode_ujian` PTS aktif 9-20 November 2026 di semester aktif (`SEMENTARA`: tanggal dipilih agar tunggakan dihitung dari tagihan Juli-Oktober, sehingga sebagian siswa terblokir), 2 sesi (07.30-09.30, 10.00-12.00), ruang ujian = semua `ruangan` berkapasitas, jadwal ujian per tingkat/program keahlian, lalu `sp_generate_penempatan` (CAMPUR) + `sp_umumkan_penempatan` dan `sp_generate_hak_akses` (status kartu dari `fn_evaluasi_kartu`). Skala 1: 280 kartu per jenjang, penempatan `DIUMUMKAN`; contoh SD: `sd.s0004` kartu terbuka, `sd.s0007` terblokir. Idempoten: periode yang sudah ada dilewati.
- **Riwayat rapor semester lampau (opsional, `--riwayat-rapor`)** (`sintetis/80_riwayat_rapor.sql`): menambah 2 tahun ajaran sebelumnya (`2024/2025` & `2025/2026`, total hingga 4 semester lampau, semua `is_active = false`), `kurikulum_berlaku`, `interval_predikat`, `rombel` (wali kelas mengikuti rombel TA referensi), `pengampu_mapel`, `penempatan_siswa` berstatus `SELESAI` untuk siswa tingkat lanjutan (tingkat sekarang dikurangi 1 atau 2, tidak melampaui tingkat awal jenjang), `rapor_intrakurikuler` + subtype (`rapor_detail_merdeka` / `rapor_detail_k13`), `rapor_ekstra` (Pramuka), dan `rapor_catatan` berstatus `DISETUJUI` terkunci (`keputusan = 'NAIK'` di semester genap). Dijalankan SETELAH seed utama agar tidak mengubah perilaku `30_siswa.sql` dan `70_keuangan.sql`. Parameter `--pdf-sampel N` (bawaan 15, `0` untuk data DB saja) menyiapkan `storage_objects` `PENDING` bagi N siswa sampel pertama per jenjang (memprioritaskan anak akun `ortu001`..`ortu005` dan akun siswa aktif) supaya otomatis dirender menjadi PDF ber-QR asli oleh job `kirimUlangPending` di backend + `pdf-worker`. Idempoten dan deterministik.
- **Perpustakaan Yayasan (S2 / F3-04)** (`referensi/yayasan/40_kategori_buku.sql` & `sintetis/86_perpustakaan.sql`): 10 kategori referensi DDC (`000`–`900`, aman di produksi) ditambah data sintetis akun demo global `pustakawan` (role `PUSTAKAWAN`), 12 judul buku lintas jenjang SD–SMK, 36 eksemplar fisik (`PERPUS-0001-01` s.d. `PERPUS-0012-03`, stok disinkronkan otomatis oleh `trg_sinkron_jumlah_buku`), dan 6 transaksi peminjaman lintas unit (2 aktif, 1 aktif terlambat `sma.s0004` untuk uji denda otomatis & blokir bebas pustaka, 2 dikembalikan tepat waktu, 1 dikembalikan terlambat dengan denda Rp3.000). Idempoten dan deterministik.
- **PPDB Online (S1 / F3-05)** (`sintetis/87_ppdb.sql`): 8 periode PPDB (`6 DIBUKA` TA `2027/2028` untuk `SD`, `SMP`, `MTS`, `SMA`, `SMKTR`, `SMKBM` + 1 `DRAFT` SMKBM Gelombang 2 + 1 `SELESAI` SMP TA `2026/2027`), 24 pendaftar sintetis (`PPDB-2728-<JENJANG>-00001`..`00004`, NISN sintetis awalan `998`, tanpa NIK asli) yang mencakup seluruh status (`DAFTAR`, `VERIFIKASI`, `DITERIMA`, `DITOLAK`, `MUNDUR`), serta 12 hasil seleksi (`DITERIMA`, `DITOLAK`, `CADANGAN`). Pendaftar berstatus `DITERIMA` di keenam unit (termasuk `SMKTR` & `SMKBM`) langsung siap diuji finalisasi lewat `sp_finalisasi_ppdb`; `seq_ppdb_pendaftaran` diamankan minimal ke 100 agar pendaftaran baru mulai dari `00101`. Idempoten dan deterministik.
- **Tidak dibuat:** rapor (`sp_hitung_rapor_rombel`), periode input nilai, surat, inventaris aset, PKL/UKK. Riwayat pembayaran di `70_keuangan.sql` ditulis langsung ke tabel sebagai data historis (dijalankan sebagai pemilik schema); sejak Putaran 5 pembayaran baru lewat `sp_bayar_tagihan` (`10_kasir_kartu.sql`). Seed bukan contoh cara menulis uang di kode.

## Data SEMENTARA (menunggu sekolah atau regulasi)

Nilai di bawah masih tebakan dan ditandai `SEMENTARA:` di berkasnya. Kolom **Penanggung jawab nilai final** menunjuk orang yang memastikan nilai resminya: Nabil menagihnya ke sekolah (F0-08), Vasha memutuskan dari regulasi (KEP-20). Berkas seed tetap milik Bayu; penggantian nilainya lewat PR Bayu.

| Hal | Berkas | Penanggung jawab nilai final |
|-----|--------|---------|
| Nama unit jenjang | `sql/yayasan/10_referensi_dasar.sql` | Nabil |
| Nama dan subdimensi 8 dimensi profil (belum dicocokkan regulasi; "membaca" di KOMUNIKASI?) | `referensi/yayasan/20_dimensi_profil.sql` | Vasha |
| Frasa template deskripsi (INTRA, KOKURIKULER); EKSTRA dan CATATAN belum diisi | `referensi/jenjang/10_template_deskripsi.sql` | Nabil |
| Rentang predikat A-D | `referensi/jenjang/20_interval_predikat.sql` | Nabil |
| Pemetaan kurikulum per tingkat, daftar 14 mapel generik | `sintetis/10_akademik.sql` | Nabil |
| Bobot nilai 60/40, KKM 75 | `sintetis/10_akademik.sql` | Nabil |
| Nominal SPP per jenjang, format `tagihan_spp.bulan` (`YYYY-MM`) | `sintetis/70_keuangan.sql` | Nabil, Yosua (F4) |
| Bel sekolah (jam mulai, 40 menit per jam, istirahat), jam per minggu tiap mapel (`mata_pelajaran.jam_per_minggu` kosong, seed memakai 2) | `sintetis/65_jadwal.sql` | Nabil |

## Wilayah

`referensi/yayasan/30_wilayah.sql` dihasilkan dari <https://github.com/cahyadsn/wilayah> (lisensi MIT; kode dan data wilayah administrasi menurut Kepmendagri No 300.2.2-2138 Tahun 2025): 38 provinsi, 514 kabupaten/kota, 7.285 kecamatan, 83.762 desa/kelurahan. Ini data publik, bukan data siswa. Perbarui dengan `node database/seeds/tools/buat-wilayah-sql.mjs <wilayah.sql>` (petunjuk di kepala skrip) dan commit hasilnya.
