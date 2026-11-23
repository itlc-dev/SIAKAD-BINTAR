# proyek-terpisah/landing-page/prototipe/

> **Status dokumen: DI LUAR LINGKUP, DIGANTIKAN** · prototipe ini digantikan oleh [`../landing-bina-taruna.html`](../landing-bina-taruna.html) (2026-11-17) dan hanya disimpan sebagai arsip desain. Landing page dan CMS (USL-013) adalah proyek terpisah setelah v3.0. **Jangan dikerjakan di repo ini** · diperbarui 2026-11-08 · posisi proyek: [`STATUS.md`](../../../docs/03_rencana/STATUS.md)

Prototipe desain landing page Bina Taruna (HTML statis, responsif 360 px sampai desktop). Dibuat 2026-11-05. Usulan scope: `docs/03_rencana/usulan.md` USL-013.

**Semua teks, nama, nomor, dan tahun di halaman ini adalah contoh.** Foto dan logo masih penanda (menunggu aset sekolah, `PREREQUISITES_AND_ASSETS.md` §1 dan `PLAN.md` §9.3).

## Cara melihat

Buka `index.html` di browser. Tidak perlu `pnpm install` dan tidak memakai pustaka. Halaman memuat `../tokens.css`, yaitu salinan `design/tokens.css` SIAKAD di `proyek-terpisah/landing-page/tokens.css`. Pindahkan folder `landing-page/` utuh (beserta `tokens.css`).

Mengubah isi contoh: edit data di bagian atas `build.mjs`, lalu jalankan `node proyek-terpisah/landing-page/prototipe/build.mjs`. Berkas `.html` ikut di-commit agar bisa dilihat tanpa menjalankan apa pun.

Brief untuk Claude Design (5 halaman, Program 6 subhalaman, fitur PPDB dan Login SIAKAD): [`BRIEF_CLAUDE_DESIGN.md`](BRIEF_CLAUDE_DESIGN.md). Prototipe HTML di folder ini baru memuat satu halaman SMK; brief meminta SMK dipecah menjadi SMK TR dan SMK BM.

## Halaman

| Berkas | Isi |
|--------|-----|
| `index.html` | Beranda: hero, pita pilih jenjang, deskripsi sekolah, pengumuman, prestasi, berita, artikel, ajakan PPDB |
| `program-sd.html`, `program-smp.html`, `program-mts.html`, `program-sma.html`, `program-smk.html` | Tujuan jenjang, foto, brosur (unduh), kontak operator. SMA dan SMK menambah daftar peminatan/kompetensi. Warna aksen ikut jenjang lewat `data-jenjang` |
| `fasilitas.html` | Grid foto + judul, dengan penyaring per jenjang |
| `tentang.html` | Visi, misi, sejarah (garis waktu) |
| `kontak.html` | Email sekolah, nomor admin, alamat, jam layanan, peta, tabel operator tiap jenjang |

Header di semua halaman: menu, tombol **PPDB**, tombol **Login SIAKAD**. Bilah PPDB di atas header bisa disembunyikan dari CMS.

## Peta blok ke model CMS

Atribut `data-cms` pada elemen menunjuk sumber datanya, supaya serah-terima ke implementasi tidak perlu menebak.

| `data-cms` | Model CMS | Catatan |
|------------|-----------|---------|
| `pengaturan.*` | Pengaturan Sekolah (satu baris) | nama, hero, deskripsi, visi, misi, sejarah, email, nomor admin, alamat, `url_ppdb`, `url_siakad`, `tampil_ppdb` |
| `pos.tipe=pengumuman` / `berita` / `artikel` | Pos | satu koleksi, field `tipe`. Pengumuman punya `disematkan` dan tanggal kedaluwarsa |
| `prestasi` | Prestasi | judul, nama, jenjang, tingkat, tahun, foto |
| `jenjang.<slug>` | Program/Jenjang | tujuan, galeri, brosur (PDF), operator, daftar peminatan |
| `fasilitas` | Fasilitas | judul, gambar, urutan, relasi jenjang (opsional) |

## Token dan aturan gaya

- Tidak ada hex di berkas desain ini. Warna hanya dari `../tokens.css` (`--warna-aksen`, `-gelap`, `-muda`, `--warna-sidebar`, `--warna-kanvas`, `--warna-garis`). Cek: `grep -nE '#[0-9a-fA-F]{3,8}\b' design/landing-page/landing.css` harus kosong.
- Mengikuti PLAN §9.5: datar, tanpa gradien, tanpa bayangan blur, sudut 4 px, ikon garis, tanpa emoji, tombol dan menu Title Case, header tabel huruf kapital (R16-R18).
- Warna jenjang hanya tampil di halaman program (lewat `data-jenjang` di `<html>`, seperti login). Di beranda, kartu jenjang memakai aksen Yayasan karena `tokens.css` hanya menyediakan warna jenjang pada elemen `:root`.

### Token yang diusulkan (belum ditambahkan)

`tokens.css` milik Barik dan tidak diubah. `landing.css` memakai tiga alias sementara di `:root`: `--lp-teks` (= `--warna-sidebar`), `--lp-teks-2` (campuran 72% teks + putih), dan `--lp-putih` (`white`). Figma sudah punya `warna/teks` dan `warna/teks-sekunder` yang belum ada di `tokens.css`. Jika Barik menambahkannya, ganti alias ini.

## Aksesibilitas yang sudah dicek

- Tautan lewati ke isi, fokus keyboard terlihat, menu dan submenu bisa dipakai keyboard (Escape menutup submenu).
- Target sentuh minimal 44 px, tanpa gulir horizontal di 360 px, `prefers-reduced-motion` dihormati.
- Aksen SMK placeholder (kuning tua) tidak cukup kontras dengan teks putih, jadi teks di atas aksen SMK memakai warna gelap (`--lp-di-aksen`). Kontras warna lain belum diukur satu per satu dan tetap tergantung warna resmi dari sekolah.

## Belum ada

- Halaman daftar dan detail Berita, Pengumuman, Artikel, Prestasi (tombol "Lihat Semua Data" masih menuju `#`).
- Halaman PPDB. Itu milik SIAKAD (PUB-02 sampai PUB-04), landing page hanya menautkannya.
- Logo resmi, foto sekolah, warna resmi, dan teks asli.
- Versi Figma. Prototipe ini bisa jadi acuan; kuota tool Figma Starter sebelumnya habis (`design/README.md`).
