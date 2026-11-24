# SIAKAD-BINTAR

**Sistem Informasi Akademik Terpadu Yayasan Pendidikan Bina Taruna**

SIAKAD-BINTAR adalah sistem informasi akademik berbasis web (dan aplikasi mobile Android pendamping) yang melayani enam satuan pendidikan di bawah satu yayasan: **SD, SMP, MTs, SMA, SMK-TR, dan SMK-BM**. Sistem ini menyatukan administrasi akademik, keuangan, dan layanan informasi bagi pengelola sekolah, guru, siswa, orang tua, dan pengurus yayasan dalam satu platform, tanpa menghilangkan kemandirian pengelolaan setiap jenjang.

> Status: versi 3.0 — modul inti MVP (akun & aktivasi, data master 6 jenjang, jadwal, absensi dua buku, penilaian multikurikulum, rapor PDF ber-QR & kenaikan kelas otomatis, kasir/SPP, kartu ujian, audit log) dan kit deploy produksi 3 VPS (Opsi B + CMS Landing Page terisolasi) telah siap dan memasuki tahap uji penerimaan serta persiapan *go-live*.

---

## Table of Contents

1. [Background](#background)
2. [Objectives](#objectives)
3. [Features](#features)
4. [Design Principles](#design-principles)
5. [Architecture](#architecture)
6. [Tech Stack](#tech-stack)
7. [Repository Structure](#repository-structure)
8. [Getting Started](#getting-started)
9. [Quality Assurance](#quality-assurance)
10. [Roadmap](#roadmap)
11. [Academic Context](#academic-context)
12. [Team](#team)
13. [License](#license)

---

## Background

Yayasan Pendidikan Bina Taruna menaungi enam satuan pendidikan (SD, SMP, MTs, SMA, SMK-TR, dan SMK-BM) dengan karakteristik berbeda. Setiap jenjang memiliki kurikulum, format rapor, aturan pembayaran, dan kebutuhan administrasi sendiri, sementara yayasan memerlukan pandangan menyeluruh atas seluruh satuan pendidikannya.

Dalam praktik sebelumnya, data akademik dan keuangan tersebar di berbagai berkas lembar kerja yang dikelola terpisah oleh tiap jenjang. Kondisi ini menimbulkan beberapa masalah:

- data siswa yang sama dicatat berulang ketika siswa berpindah jenjang;
- perhitungan nilai rapor bergantung pada rumus lembar kerja yang mudah berubah tanpa jejak;
- pencatatan pembayaran rentan terhadap pencatatan ganda dan selisih saldo;
- yayasan tidak memiliki sumber data tunggal untuk pelaporan dan pengambilan keputusan.

SIAKAD-BINTAR dirancang untuk menjawab masalah tersebut dengan satu sistem yang konsisten, dapat diaudit, dan tetap menghormati batas pengelolaan setiap jenjang.

## Objectives

1. Menyediakan **satu sumber data** akademik dan keuangan bagi keenam satuan pendidikan dan yayasan.
2. Menjamin **ketepatan perhitungan** nilai rapor untuk lebih dari satu kurikulum yang berlaku bersamaan.
3. Menjamin **integritas transaksi keuangan**, termasuk ketika beberapa kasir melayani pembayaran secara bersamaan.
4. Memberikan **akses informasi yang sesuai peran** kepada guru, siswa, orang tua, dan pengurus yayasan.
5. Menghasilkan **dokumen resmi yang dapat diverifikasi**, seperti rapor dan surat keterangan.

## Features

Daftar fitur resmi ditetapkan di [`docs/03_rencana/SCOPE.md`](docs/03_rencana/SCOPE.md).

| Area | Main functions |
|--------|--------------|
| Presensi | Presensi siswa online dengan rekap bulanan untuk rapor |
| Penilaian | Input nilai online bulanan menggantikan Excel, untuk Kurikulum Merdeka dan Kurikulum 2013 |
| Rapor | Rapor dihitung otomatis: nilai akhir, predikat, deskripsi, kokurikuler, PKL dan UKK SMK, leger, kenaikan kelas, rapor tengah semester, PDF, dan ekspor per jenjang |
| Kasir dan ujian | Tagihan SPP, pembayaran di kasir, kartu ujian yang aktif otomatis sesuai status pembayaran, dispensasi, serta manajemen ujian tanpa kertas (jadwal, ruang, nomor peserta, pengawas) |
| Surat dan dokumen | Surat-menyurat dengan tanda tangan ber-QR dan verifikasi dokumen, arsip dokumen fisik ke digital |
| Kegiatan sekolah | Roster pelajaran tanpa bentrok, kalender akademik, direktori tendik, pengaduan ke guru BK atau yayasan, papan pengumuman |
| Portal siswa | Pusat semua interaksi siswa dengan sekolah: nilai, rapor, jadwal, presensi, tagihan, kartu ujian, kalender, pengaduan |
| Dasbor | Hasil olah data untuk siswa, guru, kepala sekolah, bendahara, dan yayasan lintas jenjang |
| Akun dan akses | Satu akun untuk setiap orang lintas jenjang, aktivasi akun pada login pertama, pengaturan ulang sandi oleh admin dengan alasan dan riwayat |

Dalam pengembangan untuk versi berikutnya: penerimaan siswa baru (PPDB), perpustakaan, inventaris aset, presensi guru.

Sistem menyediakan portal terpisah untuk setiap kelompok pengguna:

| Portal | Users |
|--------|----------|
| Admin dan guru | Admin jenjang, kepala sekolah, guru mata pelajaran, wali kelas, guru BK, staf tata usaha |
| Kasir | Petugas kasir dan bendahara |
| Siswa | Siswa seluruh jenjang |
| Orang tua | Orang tua atau wali, melalui alamat portal tersendiri |
| Yayasan | Pengurus dan admin yayasan, dengan dasbor lintas jenjang |

## Design Principles

**Isolasi data antarjenjang.** Data operasional setiap jenjang disimpan terpisah. Pengguna hanya dapat mengakses jenjang yang menjadi haknya, dan pembatasan ini ditegakkan pada lapisan aplikasi maupun basis data, bukan hanya pada tampilan.

**Satu identitas, banyak peran.** Setiap orang memiliki satu akun meskipun berperan di lebih dari satu jenjang, misalnya guru yang mengajar di dua satuan pendidikan atau siswa yang melanjutkan dari SMP ke SMA. Riwayatnya tidak terputus.

**Aturan bisnis di tempat yang paling dekat dengan data.** Perhitungan yang menyangkut uang, status kartu ujian, dan penguncian nilai rapor dijalankan di dalam basis data dalam satu transaksi. Dengan cara ini, hasilnya tetap benar walaupun permintaan datang bersamaan dari banyak pengguna.

**Jejak audit yang lengkap.** Perubahan data penting tercatat beserta pelaku dan waktunya, sehingga setiap angka dapat ditelusuri asal-usulnya.

**Dokumen yang dapat diverifikasi.** Rapor dan surat resmi diterbitkan sebagai PDF yang memuat kode QR. Pihak ketiga dapat memastikan keaslian dokumen tanpa harus masuk ke sistem.

**Perlindungan data pribadi.** Data sensitif disimpan dalam bentuk terenkripsi, akses diberikan berdasarkan peran, dan akun baru tidak dapat dipakai sebelum pemiliknya mengganti sandi awal.

## Architecture

Sistem disusun dengan arsitektur **3-Tier Terpisah (Opsi B, USL-031)** pada tiga server virtual (VPS) di belakang **Cloudflare (Proxied + SSL Full Strict)** dan jaringan privat **WireGuard (`10.10.0.0/24`)**:

```text
                       Internet (HTTPS)
                              │
                  Cloudflare (Proxied · Full Strict)
                              │
        ┌─────────────────────▼─────────────────────┐
        │ Tier 1 · Edge (VPS 2C/2G)                 │
        │  Nginx Reverse Proxy + SPA + Landing      │
        │  + CMS Landing Page terisolasi (USL-013)  │
        └─────────────────────┬─────────────────────┘
                              │ WireGuard (10.10.0.0/24)
        ┌─────────────────────▼─────────────────────┐
        │ Tier 2 · App (VPS 4C/4G)                  │
        │  NestJS API (PM2 cluster) + Redis lokal   │
        │  PDF Worker (BullMQ + Puppeteer) + Berkas │
        └─────────────────────┬─────────────────────┘
                              │ WireGuard
        ┌─────────────────────▼─────────────────────┐
        │ Tier 3 · Dedicated DB (VPS 4C/4G)         │
        │  PostgreSQL 16 Multi-Schema               │
        │  Backup WAL-G (PITR) + pg_dump -> Wasabi  │
        └───────────────────────────────────────────┘
```

- **Tier 1 (Edge)** menyajikan seluruh portal web SIAKAD (`sd`, `smp`, `mts`, `sma`, `smktr`, `smkbm`, `admin`), memulihkan IP asli pengguna via `CF-Connecting-IP`, serta menjalankan CMS Landing Page publik ([`ypbinataruna-landing`](https://github.com/albariqitarigan/ypbinataruna-landing)) dalam kontainer dan jaringan bridge terisolasi penuh dari WireGuard SIAKAD.
- **Tier 2 (App)** menjalankan NestJS API (autentikasi, RBAC per jenjang, validasi, penyimpanan berkas lokal), Redis lokal, dan layanan `pdf-worker` terpisah melalui antrean BullMQ sehingga cetak rapor massal tidak mengganggu pengguna.
- **Tier 3 (Dedicated DB)** didedikasikan 100% untuk PostgreSQL 16 multi-schema dengan cadangan otomatis *Point-in-Time Recovery* (WAL-G, RPO ≤ 5 menit) dan `pg_dump` harian ke S3 Wasabi.

Panduan penerapan produksi tersedia di [`docs/01_panduan/DEPLOY_PRODUKSI_3_SERVER.md`](docs/01_panduan/DEPLOY_PRODUKSI_3_SERVER.md) dengan kit operasional pada repositori privat [`itlc-dev/siakad-deploy`](https://github.com/itlc-dev/siakad-deploy). Rincian rancangan basis data dan logika internal tidak dipublikasikan di halaman ini.

## Tech Stack

| Layer | Technology |
|---------|-----------|
| Antarmuka web | React, Vite, TypeScript, CoreUI |
| Aplikasi mobile | React Native / Expo (Android) |
| API | NestJS 12, Node.js 20, TypeScript (mode ketat) |
| Basis data | PostgreSQL 16 (multi-schema) |
| Akses data | Prisma 6 |
| Antrean tugas | BullMQ dan Redis 7 |
| Dokumen | Puppeteer + Chromium untuk PDF ber-QR |
| Reverse Proxy & CDN | Nginx + Cloudflare (Proxied, SSL Full Strict, Origin CA) |
| Penyimpanan & backup | Disk lokal (Node App) + S3 Wasabi (`WAL-G` PITR, `pg_dump`, `rclone`) |
| Landing Page & CMS | Repo terpisah [`ypbinataruna-landing`](https://github.com/albariqitarigan/ypbinataruna-landing) (NestJS + PostgreSQL 16 + SSG statis, terisolasi USL-013) |
| Pengelolaan kode | Monorepo pnpm |
| Integrasi berkelanjutan | GitHub Actions |
| Kontainer & jaringan | Docker, Docker Compose, WireGuard |

## Repository Structure

```text
apps/
  backend/          API NestJS (multi-schema Prisma, BullMQ producer)
  frontend/         Aplikasi web React untuk seluruh portal & 6 jenjang
  pdf-worker/       Layanan pembuat dokumen PDF (BullMQ + Puppeteer)
packages/
  shared-types/     Kontrak data bersama antara API dan aplikasi web
database/           Skema Prisma, migrasi, SQL PL/pgSQL, seed, dan uji basis data
deploy/
  dev/              Skrip inisialisasi database pengembangan lokal
  docker/           Dockerfile backend & migrator (kit produksi: repo privat siakad-deploy)
design/             Token warna, desain antarmuka, dan aset visual
docs/               Dokumentasi pengembang, arsitektur, QA, dan laporan MSBD
proyek-terpisah/    Arsip prototipe landing page (repo CMS aktif: ypbinataruna-landing)
scripts/            Utilitas pengembangan dan penjaga tracker/tautan
```

## Getting Started

Prasyarat: Git, Node.js 20.19 atau lebih baru, pnpm 10, dan Docker dengan Compose v2.

```bash
git clone https://github.com/DemonAITYX/ypbinataruna.git
cd ypbinataruna
cp .env.example .env            # lalu isi nilai rahasia yang diminta
docker compose up -d
docker compose --profile bootstrap run --rm db-bootstrap
pnpm install --frozen-lockfile
pnpm bootstrap
pnpm db:deploy
pnpm db:seed:sintetis --skala 1
```

Menjalankan aplikasi:

```bash
pnpm --filter @siakad/backend start:dev     # API pada http://localhost:3000/api/v1
pnpm --filter @siakad/frontend dev          # aplikasi web pada http://localhost:5173
```

Basis data pengembangan hanya berisi **data sintetis**. Repositori ini tidak memuat data siswa atau pegawai yang sebenarnya. Panduan lengkap, termasuk pemecahan masalah, tersedia di [`docs/01_panduan/SETUP_LOKAL.md`](docs/01_panduan/SETUP_LOKAL.md).

## Quality Assurance

Setiap perubahan harus lolos gerbang otomatis sebelum digabungkan:

| Check | Command |
|-------------|----------|
| Pemeriksaan tipe | `pnpm -r typecheck` |
| Analisis statis | `pnpm lint` |
| Pengujian unit dan end-to-end | `pnpm test` |
| Kompilasi | `pnpm -r build` |
| Penerapan basis data berulang pada basis data kosong | `pnpm db:deploy` |
| Pengujian keamanan basis data | `node database/tests/run-keamanan.mjs` |

Seluruh perubahan masuk melalui pull request yang ditinjau anggota tim lain. Riwayat setiap kontribusi dipertahankan dengan merge commit.

## Roadmap

<!-- PROGRESS:start -->
**Progress: 48% / 100%** `▓▓▓▓▓░░░░░` (41 done, 19 in progress, 45 planned, 105 tasks in total)
<!-- PROGRESS:end -->

| Phase | Scope | Status |
|-------|---------|--------|
| Foundation | Struktur basis data, autentikasi, otorisasi per jenjang, kerangka antarmuka | Done |
| Master Data | Siswa, orang tua, guru, staf, kelas, rombongan belajar, ruangan, impor data, penyimpanan berkas, PPDB | Done (API); UI in progress |
| Accounts and Authentication | Aktivasi akun, pengaturan ulang sandi dengan riwayat, portal orang tua | In Progress |
| Operations | Kurikulum, absensi, perpustakaan, inventaris, arsip | Planned |
| Finance and Examinations | Tagihan, kasir, kartu ujian, jadwal | Planned |
| Grading, Report Cards, and Letters | Penilaian, rapor multikurikulum, leger, surat digital, PDF terverifikasi | Planned |
| Testing and Deployment | Uji penerimaan pengguna, penerapan produksi, uji beban, migrasi data | Planned |

## Academic Context

SIAKAD-BINTAR juga dikembangkan sebagai proyek berbasis masalah (*problem-based learning*) pada mata kuliah **Manajemen Sistem Basis Data**. Proyek ini menjadi wadah penerapan topik perancangan dan pengelolaan basis data pada kasus nyata, antara lain siklus hidup basis data, pemodelan data, kueri lanjutan, pengendalian konkurensi, keamanan dan kontrol akses, pemulihan, basis data terdistribusi, serta optimasi kueri. Laporan akademiknya disusun di [`docs/05_laporan/`](docs/05_laporan/README.md).

## Team

| Name | Role |
|------|-------|
| Nabil Akbar Soufyan | Manajer proyek (*Project Manager*) dan penjaminan mutu |
| Yosua Valentino Gulo | *Lead Full-Stack Engineer* dan *System/Solution Architect* |
| M. Vasha Nadar | Basis data per jenjang, pelaporan, pemulihan, dan optimasi |
| Bayu Pranoto | Pengembang backend, impor dan data contoh, dokumentasi laporan |
| Albariqi Deanda Tarigan | Antarmuka pengguna dan desain |

Dokumentasi untuk pengembang dimulai dari [`docs/00_INDEX.md`](docs/00_INDEX.md).

## License

Repositori ini bersifat privat dan lisensinya belum ditetapkan. Nama dan logo Yayasan Pendidikan Bina Taruna merupakan milik yayasan dan tidak termasuk dalam lisensi perangkat lunak apa pun.
