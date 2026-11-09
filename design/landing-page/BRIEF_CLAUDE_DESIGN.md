# Brief Claude Design: Landing Page Bina Taruna

> **Status dokumen: DI LUAR LINGKUP** · landing page dan CMS (USL-013) adalah proyek terpisah setelah v3.0. **Jangan dikerjakan di repo ini** · diperbarui 2026-11-08 · posisi proyek: [`STATUS.md`](../../docs/03_rencana/STATUS.md)

Berkas ini adalah brief lengkap untuk membuat desain landing page sekolah di Claude Design. Tempel seluruh isinya sebagai instruksi, lalu lampirkan `design/tokens.css` dan (opsional) `design/landing-page/index.html` sebagai acuan gaya.

Semua teks, nama, nomor, tanggal, dan angka di brief ini adalah **contoh**. Foto dan logo belum ada, jadi gunakan penanda gambar.

---

## 1. Ringkasan permintaan

Rancang situs profil sekolah publik untuk **Bina Taruna**, satu yayasan dengan lima jenjang (SD, SMP, MTs, SMA, SMK). Situs terdiri dari **5 halaman utama**, dan halaman Program punya **6 subhalaman** (SD, SMP, MTs, SMA, SMK TR, SMK BM), sehingga total **10 layar** yang masing-masing dibuat dalam versi desktop dan HP.

| # | Halaman | Isi utama |
|---|---------|-----------|
| 1 | Beranda | Deskripsi sekolah, pengumuman, berita, artikel, prestasi |
| 2 | Program (6 subhalaman) | Tiap jenjang: tujuan, foto, brosur, kontak operator |
| 3 | Fasilitas | Gambar dan judul fasilitas |
| 4 | Tentang Kami | Visi, misi, sejarah |
| 5 | Kontak | Email sekolah, nomor admin |

Fitur tambahan di semua halaman: tombol **PPDB** dan tombol **Login SIAKAD**.

## 2. Tujuan dan audiens

- **Pengunjung utama:** orang tua dan calon siswa yang membandingkan jenjang dan ingin mendaftar. Sebagian besar membuka lewat HP.
- **Pengunjung lain:** siswa dan orang tua yang sudah terdaftar dan hanya mencari tombol masuk SIAKAD, serta alumni dan masyarakat yang membaca berita.
- **Tugas utama situs:** (1) membuat orang tua paham jenjang mana yang cocok, (2) membawa mereka ke PPDB atau menghubungi operator, (3) mengantar pengguna lama ke Login SIAKAD tanpa mencari-cari.

## 3. Peta situs

```text
Beranda                         index
Program                         (menu turun dengan 6 pilihan)
  ├─ SD                         program-sd
  ├─ SMP                        program-smp
  ├─ MTs                        program-mts
  ├─ SMA                        program-sma
  ├─ SMK TR                     program-smk-tr
  └─ SMK BM                     program-smk-bm
Fasilitas                       fasilitas
Tentang Kami                    tentang
Kontak                          kontak
[PPDB]   [Login SIAKAD]         tombol di header, bukan halaman
```

PPDB dan SIAKAD adalah aplikasi lain. Dari landing page keduanya hanya **tautan** yang alamatnya bisa diubah dari CMS. Jangan mendesain formulir pendaftaran atau halaman login di sini.

## 4. Sistem desain (wajib diikuti)

Desain harus selaras dengan SIAKAD yang sudah ada (file Figma "SIAKAD Bina Taruna - Design System").

### 4.1 Warna

Warna sementara (menunggu warna resmi sekolah). Pakai sebagai variabel/token, bukan nilai lepas.

| Token | Nilai sementara | Dipakai untuk |
|-------|-----------------|---------------|
| `warna/aksen` | `#1f4e79` (biru Yayasan) | Tombol utama, tautan, latar pita jenjang, header program |
| `warna/aksen-gelap` | aksen dicampur hitam 18% | Hover tombol, bilah PPDB |
| `warna/aksen-muda` | aksen 12% di atas putih | Latar badge, penanda foto, kartu sorot |
| `warna/sidebar` | `#24303f` | Teks utama, footer, panel foto gelap |
| `warna/kanvas` | `#ebedef` | Latar seksi selang-seling |
| `warna/garis` | `#d8dbe0` | Garis dan border |
| `warna/teks-sekunder` | `#6b7280` | Teks pendukung (pastikan kontras minimal 4,5:1) |

**Aksen per jenjang**, dipakai hanya di halaman Program (header halaman, tombol, penanda daftar):

| Jenjang | Aksen |
|---------|-------|
| SD | `#c0392b` |
| SMP | `#1f6fb2` |
| MTs | `#1e8449` |
| SMA | `#7d3c98` |
| SMK TR dan SMK BM | `#d68910` (sama, dibedakan lewat label dan teks) |

Aksen SMK terlalu terang untuk teks putih, jadi teks di atas aksen SMK memakai warna gelap (`warna/sidebar`). Di Beranda, kartu jenjang memakai aksen Yayasan agar halaman tetap tenang.

### 4.2 Tipografi

- Keluarga: **Inter** (sama dengan Figma SIAKAD).
- Dasar isi 16 px/1,65, panjang baris maksimal sekitar 65 karakter.
- Judul hero 40 sampai 56 px, bobot 700, jarak huruf rapat (-0,02em). Judul seksi 28 px/700. Judul kartu 17 sampai 18 px/600.
- Satu-satunya elemen yang boleh "berani" adalah **pita pilih jenjang** di Beranda: tipografi besar (kode jenjang 40 px) di atas latar aksen penuh. Sisanya tenang dan datar.

### 4.3 Aturan gaya (dari PLAN frontend §9.5, R16 sampai R18)

- **Dilarang:** gradien, glassmorphism, neon, bayangan blur besar, kartu sangat membulat, latar berpola, teks berwarna-warni, emoji, ilustrasi besar.
- Sudut 4 px, garis 1 px, bidang warna rata. Kedalaman cukup dengan border dan perbedaan latar.
- Ikon hanya gaya garis (outline), setara `@coreui/icons`.
- **Bahasa antarmuka:** Indonesia baku, pendek. Tombol dan menu pakai Title Case ("Daftar Sekarang", "Unduh Brosur"). Judul seksi sentence case. Header tabel huruf kapital. Tanpa tanda seru. Tautan "lihat semua" memakai kalimat baku **"Lihat Semua Data"**.
- Jangan menambah label huruf kapital kecil di atas judul, dan jangan memakai penomoran 01/02/03 kecuali isinya memang urutan (misalnya garis waktu sejarah).

### 4.4 Komponen yang perlu ada di lembar komponen

Tombol (utama, garis, putih di atas warna aksen; ukuran sentuh minimal 44 px), badge, kartu, penanda foto, baris pengumuman (biasa dan disematkan), baris prestasi, kartu berita, item artikel, kartu fasilitas, kartu brosur, kartu kontak operator, tabel, menu turun Program, bilah PPDB, header, footer, pita jenjang.

## 5. Elemen global (muncul di semua halaman)

### 5.1 Bilah PPDB (opsional, bisa disembunyikan dari CMS)
Garis tipis paling atas, latar `aksen-gelap`: "Pendaftaran peserta didik baru tahun ajaran 2027/2028 dibuka." + tautan **Daftar Sekarang**.

### 5.2 Header (menempel di atas saat gulir)
- Kiri: logo bulat (sementara lingkaran berisi "BT") + nama "Bina Taruna" + sublabel "Dari SD sampai SMK".
- Tengah: **Beranda, Program (menu turun 6 item), Fasilitas, Tentang Kami, Kontak.** Menu Program menampilkan kode jenjang + nama lengkap per item. Halaman aktif diberi garis bawah aksen.
- Kanan: tombol **PPDB** (utama, paling menonjol) dan tombol **Login SIAKAD** (garis, dengan ikon pengguna).
- HP: logo + tombol menu. Panel menu penuh memuat semua tautan, Program terbuka sebagai daftar, lalu dua tombol PPDB dan Login SIAKAD memenuhi lebar layar.

### 5.3 Footer
Latar `sidebar`. Empat kolom di desktop (merek + satu kalimat, Menu, Program dengan 6 tautan, Hubungi kami berisi email, nomor admin, alamat). Baris bawah: hak cipta. Satu kolom bertumpuk di HP.

### 5.4 Tombol hubungi
Setiap nomor WhatsApp membuka `wa.me`. Setiap email membuka `mailto:`. Setiap brosur mengunduh PDF.

## 6. Halaman 1: Beranda

Urutan bagian dari atas ke bawah:

1. **Hero.** Kiri: judul "Sekolah yang menemani anak dari SD hingga SMK." + satu paragraf pendek + tombol **Daftar PPDB** dan **Lihat Program**. Kanan: foto sekolah (penanda gelap "Foto sekolah menyusul"). HP: teks dulu, foto di bawahnya.
2. **Pita pilih jenjang** (elemen utama halaman). Latar aksen penuh, kalimat pengantar "Pilih jenjang untuk melihat tujuan, brosur, dan kontak operator." lalu **6 ubin**: SD, SMP, MTs, SMA, SMK TR, SMK BM. Tiap ubin: kode besar, nama lengkap, tautan "Lihat Program" dengan panah. Desktop 6 kolom atau 3x2, HP 2 kolom.
3. **Mengenal Bina Taruna (deskripsi sekolah, boleh panjang).** Dua kolom: judul di kiri, 3 sampai 4 paragraf di kanan, lalu tautan ke Tentang Kami. Teks contoh:
   - "Bina Taruna adalah lembaga pendidikan yang menaungi lima jenjang dalam satu yayasan: SD, SMP, MTs, SMA, dan SMK. Anak dapat belajar di lingkungan dan dengan nilai yang sama sejak kelas satu sampai lulus."
   - "Di setiap jenjang, guru mendampingi siswa lewat pembelajaran di kelas, kegiatan ekstrakurikuler, serta pembiasaan ibadah dan adab sehari-hari. Orang tua dapat memantau perkembangan anak, mulai dari absensi, nilai, sampai tagihan, lewat SIAKAD."
   - "Kami percaya sekolah yang baik tidak hanya mengejar nilai. Siswa perlu belajar berpikir, bekerja sama, dan bertanggung jawab. Karena itu kami membuka ruang untuk prestasi akademik, olahraga, seni, dan keterampilan kerja."
4. **Pengumuman** (kiri) dan **Prestasi** (kanan), dua lajur sejajar di desktop.
   - Pengumuman: daftar judul + tanggal + keterangan (mis. "Berlaku sampai 30 Januari 2027"). Pengumuman **disematkan** tampil paling atas dengan latar `aksen-muda`, garis kiri aksen, dan badge "Disematkan". 4 item.
   - Prestasi: tahun besar berwarna aksen, judul lomba, nama siswa + jenjang, badge tingkat (Kabupaten, Provinsi, Nasional, Internasional). 4 item.
   - Keduanya punya tautan **Lihat Semua Data**.
5. **Berita terbaru.** 3 kartu: foto sampul 16:9, tanggal, judul (maks. 2 baris), ringkasan 1 sampai 2 kalimat. Seluruh kartu bisa diklik. Latar seksi `kanvas`.
6. **Artikel.** Daftar teks tanpa gambar (agar berbeda dari Berita): penulis dan waktu baca, judul, ringkasan. 3 item, garis kiri abu yang berubah aksen saat disorot.
7. **Ajakan PPDB.** Pita `aksen-muda` dengan judul "Pendaftaran peserta didik baru sudah dibuka", satu kalimat penjelas, tombol **Daftar Sekarang** dan **Lacak Pendaftaran**.
8. Footer.

## 7. Halaman 2: Program (6 subhalaman)

Enam halaman memakai **satu templat**, hanya isi dan warna aksen yang berbeda. Setiap halaman memuat:

- **Kepala halaman** berlatar aksen jenjang: jejak halaman (Beranda / Program / nama jenjang), lingkaran besar berisi kode jenjang, judul "Sekolah Dasar Bina Taruna" dan sejenisnya, satu kalimat ringkas, tombol **Daftar PPDB [jenjang]** dan **Unduh Brosur**.
- **Kolom utama:**
  - **Tujuan jenjang:** satu paragraf + 4 butir tujuan (penanda kotak kecil berwarna aksen).
  - **Foto kegiatan:** galeri 3 foto (satu besar, dua kecil di desktop; satu kolom atau 2 kolom di HP).
  - **Peminatan / kompetensi keahlian:** hanya SMA, SMK TR, dan SMK BM. Daftar baris bergaris.
- **Kolom samping** (menempel saat gulir di desktop, di bawah isi di HP):
  - **Kartu Brosur:** ikon berkas, nama berkas PDF, ukuran, tombol **Unduh Brosur** penuh lebar. Bila brosur belum diunggah, tombol diganti teks "Brosur belum tersedia".
  - **Kartu Kontak Operator:** nama operator, satu kalimat peran, nomor telepon, email, tombol **Hubungi Operator** (WhatsApp).
- **HP:** bilah tombol tetap di bawah layar berisi **Daftar PPDB** dan **Hubungi Operator**.
- Di bawah isi: tautan ke jenjang sebelumnya dan berikutnya.

### 7.1 Isi contoh per halaman

| Halaman | Nama lengkap | Tujuan (ringkas) | Butir tujuan contoh | Peminatan |
|---------|--------------|------------------|---------------------|-----------|
| SD | Sekolah Dasar | Membangun dasar membaca, menulis, berhitung, dan kebiasaan baik di usia emas | Lancar membaca, menulis, berhitung. Terbiasa beribadah, jujur, disiplin. Berani bertanya dan senang belajar. Aktif bermain dan bergerak. | - |
| SMP | Sekolah Menengah Pertama | Menguatkan kemampuan akademik dan membantu siswa mengenali minat dan bakat | Menguasai pelajaran inti dengan pemahaman. Terlatih bekerja sama dan berpendapat. Menemukan minat lewat ekstrakurikuler. Siap lanjut ke jenjang atas. | - |
| MTs | Madrasah Tsanawiyah | Memadukan pelajaran umum dan pendidikan agama agar siswa kuat ilmu dan akhlak | Memahami dasar ibadah dan akhlak. Menguasai pelajaran umum. Terbiasa membaca dan memahami Al-Quran. Tumbuh santun dan bertanggung jawab. | - |
| SMA | Sekolah Menengah Atas | Mempersiapkan siswa menuju perguruan tinggi dan dunia kerja | Memilih peminatan sesuai minat. Terbiasa menulis, meneliti, mempresentasikan gagasan. Mendapat bimbingan memilih jurusan kuliah. Aktif berorganisasi. | IPA, IPS, Bahasa (contoh) |
| SMK TR | Sekolah Menengah Kejuruan TR | Membekali siswa dengan keterampilan teknis lewat praktik dan magang | Menguasai keterampilan sesuai kompetensi keahlian. Menjalani praktik kerja lapangan. Mengikuti uji kompetensi keahlian. Siap bekerja, berwirausaha, atau kuliah. | Daftar kompetensi keahlian TR (contoh) |
| SMK BM | Sekolah Menengah Kejuruan BM | Membekali siswa dengan keterampilan usaha dan pengelolaan lewat praktik dan magang | Sama polanya dengan SMK TR, isi disesuaikan program keahlian BM | Daftar kompetensi keahlian BM (contoh) |

Tiap halaman punya kontak operator sendiri (nama, WhatsApp, email). Contoh: "Nama Operator SD", `0812-0000-0001`, `sd@sekolah.sch.id`.

> Kepanjangan **TR** dan **BM** belum dijelaskan di dokumen proyek (hanya disebut "jurusan TR & BM di SMK"). Jangan menebak. Tulis "SMK TR" dan "SMK BM" apa adanya, dan beri ruang agar nama lengkap program keahlian bisa ditambahkan nanti.

## 8. Halaman 3: Fasilitas

- Kepala halaman: judul "Fasilitas" + satu kalimat.
- **Penyaring jenjang** berupa deretan tombol (Semua, SD, SMP, MTs, SMA, SMK TR, SMK BM). Satu aktif pada satu waktu. Fasilitas bisa dimiliki satu atau beberapa jenjang.
- **Grid kartu**: tiap kartu hanya **gambar + judul** (tanpa deskripsi panjang). Rasio gambar 4:3. Desktop 3 kolom, HP 2 kolom.
- Fasilitas contoh: Ruang Kelas, Perpustakaan, Laboratorium Komputer, Laboratorium IPA, Lapangan Olahraga, Musala, Ruang UKS, Aula Serbaguna, Bengkel Praktik, Taman Bermain.
- Opsional: klik gambar membuka tampilan besar dengan tombol tutup dan panah sebelumnya/berikutnya.

## 9. Halaman 4: Tentang Kami

- Kepala halaman: "Tentang Kami" + satu kalimat.
- **Visi:** satu pernyataan besar di dalam kotak bergaris kiri aksen. Contoh: "Menjadi lembaga pendidikan yang melahirkan lulusan berilmu, berakhlak, dan siap berkontribusi bagi masyarakat."
- **Misi:** daftar 4 butir bergaris pemisah, penanda kotak kecil aksen. Contoh: pembelajaran bermutu dan menyenangkan, pembiasaan ibadah dan adab, pengembangan minat dan keterampilan kerja, kerja sama dengan orang tua dan dunia usaha.
- **Sejarah sekolah:** **garis waktu** vertikal (ini memang urutan, jadi tahun boleh jadi penanda) di kiri dan satu foto sejarah di kanan (menempel saat gulir di desktop). 4 tonggak, tahun contoh "20XX". Isi tonggak: yayasan berdiri, jenjang berikutnya dibuka, jenjang menengah atas dan kejuruan dibuka, sekolah memakai SIAKAD.

## 10. Halaman 5: Kontak

- Kepala halaman: "Kontak" + satu kalimat.
- **Kartu kontak utama (wajib):** **Email sekolah** (`contoh@sekolah.sch.id`) dan **Nomor admin** (`0812-0000-0000`, dengan tombol **Chat WhatsApp**).
- **Tambahan (opsional, tampilkan bila datanya ada):** Alamat, Jam layanan, dan peta (penanda gelap "Peta lokasi sekolah").
- **Tabel "Operator tiap jenjang":** kolom Jenjang, Operator, Nomor, Email, 6 baris. Di HP tabel berubah menjadi kartu per jenjang dengan label di sisi kiri tiap baris.
- Tanpa formulir pesan. Hanya tautan langsung (telepon, WhatsApp, email).

## 11. Responsif dan aksesibilitas

- Titik uji: **360 px** (HP), **768 px**, **1440 px** (wadah isi maksimal 1200 px, gutter 16 px).
- Tidak ada gulir horizontal di 360 px. Tabel berubah jadi kartu, grid turun jadi 1 sampai 2 kolom.
- Target sentuh minimal 44 x 44 px. Fokus keyboard terlihat jelas (kontur 3 px aksen).
- Kontras teks minimal WCAG AA (4,5:1 teks biasa, 3:1 teks besar). Perhatikan aksen SMK.
- Semua gambar punya teks alternatif. Tautan tidak hanya berbeda warna: ada garis bawah atau penanda lain.
- Gerak: minimal. Hanya transisi hover pendek. Hormati `prefers-reduced-motion`.

## 12. Keadaan khusus yang perlu digambar

| Keadaan | Tampilan |
|---------|----------|
| Tidak ada pengumuman aktif | Ikon abu kecil + "Tidak ada data yang ditampilkan" |
| Brosur belum diunggah | Kartu Brosur menampilkan "Brosur belum tersedia", tombol nonaktif |
| Judul sangat panjang | Dipotong di 2 baris pada kartu berita, penuh pada halaman detail |
| Gambar belum ada | Penanda foto (latar `aksen-muda`, ikon gambar, label) |
| Tombol PPDB disembunyikan CMS | Bilah PPDB dan tombol PPDB di header hilang, tata letak tidak bergeser aneh |
| Fasilitas tanpa hasil pada penyaring | "Tidak ada fasilitas untuk jenjang ini" |

## 13. Peta ke CMS (untuk serah-terima)

| Bagian di desain | Sumber data CMS |
|------------------|-----------------|
| Nama, logo, tagline, deskripsi Beranda, visi, misi, sejarah, email, nomor admin, alamat, jam, URL PPDB, URL SIAKAD, tampil/sembunyi PPDB | Pengaturan Sekolah (satu data) |
| Pengumuman, Berita, Artikel | Pos (`tipe`). Pengumuman punya opsi disematkan dan tanggal kedaluwarsa |
| Prestasi | Prestasi: judul, nama siswa/tim, jenjang, tingkat, tahun, foto |
| 6 halaman Program | Program: tujuan, galeri foto, brosur PDF, operator (nama, WhatsApp, email), daftar peminatan |
| Fasilitas | Fasilitas: judul, gambar, urutan, relasi jenjang |

Peran pengelola konten: Super Admin (semua), Editor (pos dan prestasi), Operator jenjang (hanya halaman jenjangnya).

## 14. Yang harus dihasilkan

1. 10 layar (Beranda, 6 Program, Fasilitas, Tentang Kami, Kontak) masing-masing dalam **desktop 1440 px** dan **HP 360 px**.
2. Satu lembar komponen dan token (bagian 4.4), termasuk menu Program terbuka dan menu HP terbuka.
3. Keadaan khusus pada bagian 12 minimal untuk Beranda, Program, dan Fasilitas.
4. Gunakan token pada bagian 4.1 sebagai gaya/variabel yang bisa diganti, sehingga warna resmi cukup mengubah satu tempat.

## 15. Di luar cakupan

- Halaman PPDB, formulir pendaftaran, lacak status, dan halaman login (milik SIAKAD).
- Panel admin CMS.
- Halaman daftar dan detail Berita, Pengumuman, Artikel, dan Prestasi (tautan "Lihat Semua Data" cukup menandai tempatnya).
- Logo resmi, foto asli, dan teks asli sekolah.

## 16. Hal yang masih terbuka

| Hal | Perlu dari |
|-----|------------|
| Kepanjangan dan tujuan resmi program keahlian **TR** dan **BM** | Sekolah |
| Logo yayasan dan logo tiap jenjang | Sekolah (`PREREQUISITES_AND_ASSETS.md` butir 1) |
| Warna resmi yayasan dan jenjang | Sekolah (butir 3). Sampai itu, warna di bagian 4.1 bersifat sementara |
| Foto sekolah, kegiatan, dan fasilitas | Sekolah |
| URL PPDB dan URL Login SIAKAD | Tim SIAKAD (landing page hanya menautkan) |
| Domain utama landing page | Sekolah dan tim |
| Apakah SMK TR dan SMK BM perlu aksen warna berbeda | Tim desain. `tokens.css` saat ini hanya punya satu aksen SMK |
