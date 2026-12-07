# database/seeds/demo: seed "bercerita" untuk sekolah fiktif DEMO

> **Status: AKTIF** · khusus server demo (mitra, guru, yayasan, dosen), **jangan dijalankan di produksi** (semua berkas menolak jalan tanpa `seed.lingkungan = dev|uji`) · diuji 2026-11-30 pada PostgreSQL 18 sementara: `db:deploy` 7 schema → seed `--jenjang smktr,demo` → lapisan demo dua kali (25/25 pemeriksaan OK, idempoten) → **data SMKTR identik sebelum dan sesudah (324 sidik jari)**.

## Apa ini

**DEMO adalah unit ketujuh**: sekolah fiktif "Sekolah Demo SIAKAD" dengan schema sendiri (`schema_demo`), subdomain sendiri (`demo.<domain>`), dan akun sendiri (`demo.guru001`, `demo.kepsek`, ...). Strukturnya seperti SMA (tingkat 10-12, tanpa peminatan). Tidak ada satu pun baris sekolah nyata yang disentuh.

Lapisan ini bekerja di atas seed sintetis biasa: ia mengubah nama tokoh menjadi enak dibaca di proyektor, menyiapkan satu kelas yang "panggungnya" sengaja kosong untuk diisi langsung, dan mengisi fitur yang belum punya seed (kalender, pengumuman, pengaduan, surat, rapor, inventaris, PPDB unit demo, dst.).

## Menjalankan

```bash
# 0. Database baru: bootstrap role, lalu db:deploy (membuat schema_yayasan + 7 schema jenjang, termasuk schema_demo)
# 1. Satu perintah penuh untuk unit DEMO + akun global demo.* (aman jika 6 jenjang nyata diisi data asli!):
node --env-file=.env database/seeds/seed.mjs --demo --lingkungan uji --riwayat-rapor --pdf-sampel 0

# 2. Reset panggung kapan saja via psql (±3 detik, mencetak kartu contekan & 33 pemeriksaan OK):
export PGHOST=... PGPORT=5432 PGUSER=siakad_owner PGPASSWORD=... PGDATABASE=...
bash database/seeds/demo/jalankan.sh demo      # reset panggung + pemeriksaan
bash database/seeds/demo/jalankan.sh demo cek  # hanya pemeriksaan
```

`--demo` (atau `--sintetis --jenjang demo`) menjalankan data dasar `schema_demo` lalu lapisan cerita di bawah tanpa menyentuh `SD`, `SMP`, `MTS`, `SMA`, `SMKTR`, `SMKBM`, maupun akun non-`demo.*`. Menjalankan `jalankan.sh` lagi = **reset panggung** (absen hari ini kosong lagi, SAS Matematika kosong lagi, pembayaran Nabila hilang, rapor DIAJUKAN dihitung ulang, dispensasi Kevin dibuat ulang). Untuk kembali ke keadaan semula sepenuhnya (mutasi keluar, rapor yang sudah disetujui, dsb.) pakai `pg_restore` dari snapshot.

| Berkas | Schema | Isi |
|--------|--------|-----|
| `05_akun_global.sql` | `schema_yayasan` | akun global demo: `demo.yayasan` (`SUPER_ADMIN`), `demo.developer` (`DEVELOPER`), `demo.pustakawan` (`PUSTAKAWAN`) |
| `10_yayasan.sql` | `schema_yayasan` | mengaktifkan unit DEMO + profil fiktif, 14 agenda kalender, 9 pengumuman, PPDB (1 periode, 4 pendaftar), koleksi perpustakaan demo (`DEMO-0001-01`..`DEMO-0012-03` + 4 peminjaman) |
| `20_cerita_kelas.sql` | `schema_demo` | tokoh & nama unik 100% untuk seluruh guru, staf, siswa, dan orang tua demo; tingkat 10 → Kurikulum Merdeka 2025; nilai, absensi + konflik dua buku, SPP dirapikan, kartu ujian, periode input nilai, ekskul |
| `30_rapor.sql` | `schema_demo` | kokurikuler, rapor mapel dihitung, catatan wali, rapor DIAJUKAN (kelas B 18/24, kelas K 16/23) |
| `40_layanan.sql` | `schema_demo` | riwayat dispensasi, 4 pengaduan, 2 surat, mutasi masuk, 4 prestasi, 8 aset + pemeliharaan |
| `90_cek_demo.sql` | `schema_demo` | baca saja: kartu contekan akun (termasuk global, guru, ortu) dan 33 pemeriksaan OK/PERIKSA |
| `jalankan.sh` | | pembungkus berurutan |

## Menjaga sekolah nyata tetap utuh

Lapisan demo **hanya menulis** ke `schema_demo`, ke akun berawalan `demo.`, ke baris yayasan berkode jenjang `DEMO` (plus koleksi buku `DEMO-*` untuk perpustakaan), dan ke unit `DEMO` sendiri. Saat dijalankan dengan `--demo` / `--jenjang demo`, `seed.mjs` **tidak** menyentuh `SD..SMKBM`, tidak membuat `superadmin`/`guru.lintas`/`admin.smk`/`staf.lintas`/`pustakawan`, dan tidak mengubah status aktivasi akun sekolah nyata (`admin.*`, `superadmin.yayasan`, NISN asli).

## Tokoh (kata sandi semua akun: `Siakad#Dev2026`)

Mencakup **seluruh 15 role sistem (`ROLE_LIST`)** dengan nama unik yang tidak kembar satu sama lain maupun dengan jenjang lain:

| Peran | Akun | Nama |
|-------|------|------|
| Yayasan (`SUPER_ADMIN`) | `demo.yayasan` | Darman Hutagalung, M.M. |
| Developer (`DEVELOPER`) | `demo.developer` | Bintang Panggabean, S.T. |
| Pustakawan (`PUSTAKAWAN`) | `demo.pustakawan` | Melati Sihombing, S.IP. |
| Admin (`ADMIN_JENJANG`) | `demo.admin` | Dina Pane, S.Kom. |
| Kepala sekolah / wakasek / BK | `demo.kepsek` / `.wakasek` / `.bk` | Hendra Simanjuntak, M.Pd. / Mira Daulay, S.Pd. / Gita Batubara, S.Psi. |
| TU | `demo.tu1`, `demo.tu2` | Sari Rahman, Joko Pane |
| Kasir / bendahara | `demo.kasir1`, `demo.kasir2` / `demo.bendahara` | Citra Daulay, Raka Batubara / Wulan Simanjuntak, S.E. |
| Wali kelas A (10-A) | `demo.guru001` | Ani Lestari, S.Pd. |
| Wali kelas B (10-B) | `demo.guru002` | Siti Aminah, S.Pd. |
| Guru Matematika di kelas A | `demo.guru004` | Budi Santoso, S.Pd. |
| Wali kelas K13 (11-A) | `demo.guru005` | Rudi Hartono, S.Pd. |
| Guru lain (`GURU` / `WALI_KELAS`) | `demo.guru003`, `demo.guru006`..`demo.guru014` | Nama unik per guru (pool terpisah dari siswa dan jenjang lain) |
| Sekretaris kelas A | `demo.sekretaris1` | Putri Wulandari |
| Siswa (`SISWA`) | `demo.s0001` BARU, `s0013` PERHATIAN, `s0025` BINTANG, `s0037` TUNGGAKAN, `s0049` DISPENSASI (`s0002`..`s0280` unik) | Dimas Aditya Pratama, Rizky Fajar Nasution, Aisyah Putri Lubis, Nabila Citra Hasibuan, Kevin Galih Siregar |
| Orang tua (`ORANG_TUA`) | `demo.ortu001`..`demo.ortu005` | Nama ibu unik sesuai marga siswa 1–5 (`90_cek_demo.sql` bagian 1b) |

Nama dapat diganti di blok CAST pada `20_cerita_kelas.sql` (dan nama kepala sekolah di `10_yayasan.sql`, supaya sama). Nama siswa dikenali berdasarkan teksnya oleh `30_rapor.sql` dan `40_layanan.sql`; ubah di ketiga berkas bila diganti. Daftar akun dan keadaan terkini selalu tercetak oleh `jalankan.sh ... cek`.

## Peta skenario

| Skenario | Siapa | Di mana | Keadaan awal |
|----------|-------|---------|--------------|
| Aktivasi akun | Dimas (`s0001`) | login | belum aktif, wajib ganti sandi |
| Absensi harian hari ini | Ani / sekretaris kelas A | Absensi | **kosong** (seed berakhir 27-11) |
| Konflik dua buku | Ani | Absensi → Perlu Ditinjau | 2 konflik (IZIN dan ALPHA di buku mapel, HADIR di buku harian) |
| Input nilai SAS Matematika | Budi (`guru004`) | Penilaian → Sumatif, 10-A | **kosong**; periode SAS terbuka (23 Nov - 20 Des) |
| Hitung dan ajukan rapor kelas A | Ani | Rapor | baru bisa setelah SAS Matematika diinput |
| Rapor Merdeka 2025 + kokurikuler | Siti, kepsek | Rapor, Persetujuan | kelas B: 18 DIAJUKAN, 6 DRAFT |
| Rapor K13 + sikap | Rudi, kepsek | Rapor, Persetujuan | kelas K: 16 DIAJUKAN, 7 DRAFT |
| Persetujuan rapor → PDF ber-QR → kenaikan | Kepsek | Persetujuan | dilakukan **langsung** (memicu `pdf-worker` dan kenaikan semester) |
| Bayar SPP, kartu ujian terbuka otomatis | Kasir1 | Kasir | Nabila: Agu-Okt belum dibayar, kartu BLOCKED |
| Dispensasi kartu ujian | Kasir1 | Dispensasi | Kevin sudah didispensasi (riwayat tampil); ±9 siswa lain BLOCKED (lihat bagian 4 pemeriksaan) |
| Periode input nilai | Admin | Periode Input | HARIAN, STS (tutup), SAS, KOKURIKULER |
| Kurikulum berlaku | Admin | Kurikulum | tingkat 10 = Merdeka 2025, tingkat 11-12 = K13 |
| Portal siswa "lengkap" | Aisyah (`s0025`) | nilai, jadwal, tagihan lunas, kartu terbuka, prestasi | |
| Pengaduan | BK, Admin | Pengaduan | 4 pengaduan, 4 status |
| Surat | TU, kepsek | Surat | 1 DRAFT, 1 DIAJUKAN (kepsek menandatangani di layar) |
| Kalender, pengumuman | Admin, yayasan | Kalender, Pengumuman | 14 agenda, 9 pengumuman |
| Inventaris | TU | Inventaris | 8 aset, 3 pemeliharaan |
| Prestasi, mutasi masuk | TU, wali kelas | Prestasi, Mutasi | 4 prestasi; Dimas tercatat pindahan |
| PPDB | Admin, yayasan | PPDB | 1 periode DIBUKA, 4 pendaftar |
| Dashboard jenjang, audit log, perpustakaan | Kepsek, yayasan, pustakawan | | dari seed bawaan |

**Sengaja tidak di-seed (dilakukan langsung atau tidak tersedia):** arsip dokumen (siapkan satu PDF untuk diunggah), impor Dapodik (unggah `Template_Import_Data_Siswa_SIAKAD_BINTAR.xlsx` yang sudah diisi; fitur impor khusus unit SMK), mutasi siswa KELUAR (mengubah status dan jumlah siswa), PKL dan UKK (khusus SMK, belum ada layar), P5 (tingkat 10 memakai Merdeka 2025), dan fitur lain yang masih "dalam pengembangan".

## Mengaktifkan demo.ypbinatarunajaya.sch.id

Kode (`JENJANG_LIST`, subdomain, login, `schema_demo`) sudah mengenali `demo`. Yang tersisa ada di infrastruktur:

1. **DNS:** record A `demo.ypbinatarunajaya.sch.id` ke IP server (atau sudah tercakup bila memakai wildcard).
2. **TLS:** tambahkan `demo.` ke sertifikat (`certbot -d demo.ypbinatarunajaya.sch.id`) atau pakai sertifikat wildcard.
3. **nginx:** tambahkan `demo.${DOMAIN}` pada kedua `server_name` di `siakad.conf.template` (kit produksi di branch `chore/deploy-3-server` menuliskan daftar host satu per satu).
4. **`CORS_ORIGINS`** (backend): tambahkan `https://demo.ypbinatarunajaya.sch.id`. `COOKIE_DOMAIN=.ypbinatarunajaya.sch.id` sudah mencakup subdomain baru.
5. **Database baru untuk demo:** bootstrap + `db:deploy` + seed seperti di atas. Server demo sebaiknya terpisah dari produksi.

## Catatan penting

- **Tanggal.** Absensi seed berakhir 27-11-2026, jadi absensi hari demo otomatis kosong. Seed absensi dua buku (`66_`) memakai "hari ini" sebagai batas sehingga bila dijalankan setelah 27-11 ia tidak membuat konflik; `20_cerita_kelas.sql` membuatnya sendiri.
- **Periode ujian.** PTS dari seed (9-20 Nov) sudah lewat. Tanggal selesai diperpanjang sampai 19-12 supaya kartu ujian dan dispensasi bisa didemokan; tanggal mulai tidak diubah (tunggakan dihitung dari tagihan Jul-Okt). Jadwal ujian tetap bertanggal 9-20 Nov.
- **SPP dirapikan.** Seed bawaan membuat ±48% siswa menunggak. Di sini hampir semua dilunasi dan ±5% (di luar kelas demo) sengaja menunggak Oktober. Pembayaran susulan memakai kwitansi `KW/DEMO/2026/D<hash>`.
- **Dispensasi Kevin** berlaku 6 hari dari saat skrip dijalankan.
- **Dashboard yayasan** menampilkan satu baris per unit di `JENJANG_LIST`; di server demo enam unit nyata tampil kosong (nol). Unit DEMO terdaftar **nonaktif** di semua lingkungan sampai `10_yayasan.sql` mengaktifkannya, tetapi daftar jenjang di backend belum menyaring unit nonaktif, jadi di produksi baris DEMO tampil kosong.
- **QR rapor.** Pastikan host pada QR menunjuk domain demo (lihat BUG-050 di `docs/03_rencana/BUGS.md`) dan uji pindai dengan ponsel.
- Berkas di `database/seeds/**` milik Bayu dan perubahan `database/sql`, `packages/shared-types`, serta frontend/backend milik anggota lain: masuk repo lewat PR sesuai `00_ATURAN.md` (fitur di luar `SCOPE.md` hanya dari Yosua).
