# Rencana · Landing Page dan CMS Profil Sekolah

> **Status dokumen: AKTIF (Repo Mandiri)** · rencana proyek terpisah dari SIAKAD-BINTAR v3.0 (USL-013, DI-ACC Yosua 2026-11-07) · diperbarui 2026-11-24

Dokumen ini menjadi rencana awal di repositori mandiri `ypbinataruna-landing`.

---

## 1. Keputusan

1. **Bukan bagian monorepo SIAKAD v3.0.** Dikerjakan di repositori terpisah `ypbinataruna-landing`.
2. **Model data CMS** (§2): Pengaturan Sekolah, Pos, Prestasi, Program/Jenjang (6 unit: SD, SMP, MTs, SMA, SMK-TR, SMK-BM), Fasilitas, Media, Riwayat Publikasi, Pengguna (`SUPER_ADMIN`, `EDITOR`, `OPERATOR_JENJANG`).
3. **Stack selaras tim** (NestJS, Prisma, PostgreSQL 16, React/Vite, CoreUI React v5), tetapi sistemnya **100% terisolasi** dari SIAKAD (§3).
4. **Berbagi VPS 1 dengan SIAKAD** (4C/4G), jadi anggaran sumber daya wajib ringan (§4).

## 2. Ruang lingkup

- **Halaman publik statis:** beranda, 6 halaman program jenjang (`sd`, `smp`, `mts`, `sma`, `smk-tr`, `smk-bm`), fasilitas, tentang kami, kontak, daftar & detail pos (berita/pengumuman/artikel), daftar prestasi.
- **Integrasi dengan SIAKAD:** hanya tautan **PPDB** dan **Login SIAKAD**, alamatnya diatur dari CMS. Tanpa pertukaran data.

## 3. Isolasi

- Database PostgreSQL sendiri (`bintar_cms`) dengan role sendiri, tanpa hak apa pun ke schema SIAKAD, tanpa FK atau FDW lintas sistem.
- Secret, JWT, dan akun pengguna terpisah: token CMS tidak berlaku di SIAKAD dan sebaliknya.
- Repo terpisah, tanpa mengimpor `@siakad/shared-types` atau paket SIAKAD lain.
- Jaringan Docker sendiri (`cms_net`), tanpa jalur ke WireGuard VPS 2 dan tanpa membaca `.env` SIAKAD.
- Penyimpanan unggahan dan hasil build HTML statis tersendiri.

## 4. Anggaran sumber daya (maksimal ±512 MB RAM, 0,5-1 vCPU)

1. Halaman publik **statis** (HTML hasil render) disajikan Nginx, sehingga trafik publik tidak menyentuh Node maupun database.
2. API admin CMS satu proses NestJS tanpa PM2 cluster dan tanpa Redis (`mem_limit: 192m`).
3. PostgreSQL kecil di container sendiri (`max_connections=10`, `shared_buffers=32MB`, `mem_limit: 192m`).
4. Admin UI berupa SPA statis disajikan Nginx (`mem_limit: 64m`).
5. Total anggaran container CMS: ±448 MB RAM, 0,75 vCPU.
