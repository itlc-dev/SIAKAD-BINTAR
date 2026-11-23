# Landing Page dan CMS Profil Sekolah (Arsip Desain Awal)

> **Status dokumen: ARSIP DESAIN** · proyek terpisah dari SIAKAD-BINTAR v3.0 (USL-013), dipindahkan ke repositori mandiri `ypbinataruna-landing` · diperbarui 2026-11-24

Situs profil Yayasan Pendidikan Bina Taruna (beranda, program tiap jenjang, fasilitas, tentang kami, kontak, berita, pengumuman, prestasi) beserta CMS untuk mengelolanya. **Bukan bagian SIAKAD.** Satu-satunya hubungan dengan SIAKAD adalah tombol **PPDB** dan **Login SIAKAD** yang berupa tautan biasa yang diatur dari CMS.

## Isi folder arsip ini

| Berkas | Isi |
|--------|-----|
| [`RENCANA.md`](RENCANA.md) | Keputusan awal, model data CMS, aturan isolasi, anggaran sumber daya, dan catatan pemindahan repo |
| [`landing-bina-taruna.html`](landing-bina-taruna.html) | Versi acuan desain final (2026-11-17). Satu berkas HTML mandiri hasil ekspor offline dengan 10 rute (`#/beranda`, `#/fasilitas`, `#/tentang`, `#/kontak`, `#/program/{sd,smp,mts,sma,smk-tr,smk-bm}`) |
| [`prototipe/`](prototipe/README.md) | Prototipe HTML statis awal (9 halaman), generator `build.mjs`, dan brief desain `BRIEF_CLAUDE_DESIGN.md` |
| `tokens.css` | Salinan awal token desain (sebelum tema Hijau Kalem di `landing-bina-taruna.html`) |
| `extracted-styles.css` | Ekstraksi stylesheet dari `landing-bina-taruna.html` sebagai acuan implementasi CMS |

## Catatan penting aset & konten

- **Foto bersama diganti gambar netral:** tidak ada data atau foto siswa asli di repositori ini.
- **Isi awal berupa contoh:** email, nomor telepon, alamat, berita, pengumuman, dan prestasi awal adalah data contoh sampai diubah lewat CMS.
