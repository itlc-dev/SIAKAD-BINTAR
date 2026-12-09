# SIAKAD-BINTAR

**Sistem Informasi Akademik Terpadu & CMS Landing Page Yayasan Pendidikan Bina Taruna**

SIAKAD-BINTAR adalah sistem informasi akademik terpadu berbasis web yang melayani enam satuan pendidikan di bawah satu yayasan: **SD, SMP, MTs, SMA, SMK-TR, dan SMK-BM**, dilengkapi situs profil publik dan CMS terisolasi (`landing/`). Sistem ini menyatukan administrasi akademik, keuangan, layanan kesiswaan, dan pelaporan eksekutif yayasan dalam satu platform, tanpa menghilangkan kemandirian pengelolaan setiap jenjang.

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
10. [Academic Context](#academic-context)
11. [Team](#team)
12. [License](#license)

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
4. Memberikan **akses informasi yang sesuai peran** kepada guru, wali kelas, staf TU, pustakawan, BK, siswa, orang tua, dan pengurus yayasan.
5. Menghasilkan **dokumen resmi yang dapat diverifikasi** secara publik, seperti rapor dan surat keterangan ber-QR.

## Features

| Area | Main functions |
|--------|--------------|
| PPDB & Data Master | Pendaftaran siswa baru (PPDB) per gelombang, manajemen siswa, orang tua, mutasi siswa, prestasi siswa, guru, staf, kelas, rombongan belajar, ruangan, dan impor data Excel/Dapodik |
| Presensi Dua Buku | Presensi harian oleh Sekretaris Kelas dan presensi mapel oleh Guru Mapel dengan deteksi serta resolusi konflik oleh Wali Kelas, lengkap dengan rekap untuk rapor |
| Kurikulum & Penilaian | Manajemen tahun ajaran, semester aktif, lingkup TP, pengampu mapel, dan input nilai formatif/sumatif online untuk Kurikulum Merdeka dan Kurikulum 2013 |
| Rapor Digital | Perhitungan otomatis nilai akhir, predikat, deskripsi capaian kompetensi, alur pengajuan/pengembalian/persetujuan Kepala Sekolah, penguncian nilai, PDF ber-watermark & QR verifikasi HMAC, kenaikan kelas, serta ekspor ZIP per jenjang |
| Kasir & Kartu Ujian | Jenis tagihan & generate tagihan massal SPP/non-SPP, pembayaran di kasir dengan manajemen shift, pembukaan blokir kartu ujian otomatis, dispensasi sementara, serta manajemen ujian 4 tahap (periode, ruang, jadwal, penempatan, pengawas, cetak kartu) |
| Layanan & Perpustakaan | Surat keterangan ber-tanda tangan digital & QR verifikasi, arsip dokumen, inventaris aset, pengaduan siswa ke Guru BK atau Yayasan, kalender akademik, papan pengumuman, serta portal Perpustakaan (katalog, eksemplar, sirkulasi pinjam/kembali & denda otomatis) |
| Portal Pengguna | Portal terpisah per peran: Admin Jenjang, Kepala Sekolah, Wakasek, Staf TU, Guru, Wali Kelas, Guru BK, Bendahara, Kasir, Pustakawan, Sekretaris Kelas, Siswa, Orang Tua/Wali, Yayasan, dan Developer |
| Akun & Audit | Satu akun lintas jenjang (SSO), aktivasi akun pada login pertama, enkripsi NIK, serta jejak audit lintas jenjang (`audit_log`) |
| Landing Page & CMS | CMS profil sekolah terisolasi (`landing/`) dengan Static Site Generator (SSG) untuk berita, pengumuman, halaman profil tiap jenjang, dan publikasi statis instan |

## Design Principles

**Isolasi data antarjenjang.** Data operasional setiap jenjang disimpan dalam schema PostgreSQL terpisah. Pengguna hanya dapat mengakses jenjang yang menjadi haknya, dan pembatasan ini ditegakkan pada lapisan aplikasi maupun basis data.

**Satu identitas, banyak peran.** Setiap orang memiliki satu akun meskipun berperan di lebih dari satu jenjang, misalnya guru yang mengajar di dua satuan pendidikan atau siswa yang melanjutkan jenjang.

**Aturan bisnis di tempat yang paling dekat dengan data.** Perhitungan yang menyangkut transaksi keuangan, status kelayakan kartu ujian, penguncian nilai rapor, dan rekap kehadiran dijalankan dalam transaksi atomik basis data beserta *stored procedure*.

**Jejak audit yang lengkap.** Perubahan data penting tercatat beserta pelaku, data sebelum/sesudah, dan waktunya sehingga setiap angka dapat ditelusuri asal-usulnya.

**Dokumen yang dapat diverifikasi.** Rapor dan surat resmi diterbitkan sebagai PDF yang memuat tanda tangan digital QR bertanda HMAC. Pihak ketiga dapat memverifikasi keaslian dokumen melalui halaman publik tanpa harus login.

**Perlindungan data pribadi.** Data sensitif disimpan dalam bentuk terenkripsi, akses ditegakkan berbasis RBAC berjenjang, dan akun baru diwajibkan mengganti sandi awal saat aktivasi pertama.

## Architecture

Sistem SIAKAD utama disusun dengan arsitektur **3-Tier Terpisah** (Edge Proxy, Application & PDF Worker, Dedicated PostgreSQL Multi-Schema), sedangkan modul **Landing Page & CMS (`landing/`)** berjalan terisolasi penuh dengan basis data sendiri (`bintar_cms`) dan output HTML statis:

```text
                       Internet (HTTPS)
                              |
                  Cloudflare (Proxied + SSL)
                              |
        +---------------------+---------------------+
        | Tier 1 - Edge                             |
        |  Nginx Reverse Proxy + SPA SIAKAD         |
        |  + CMS & Landing Page Statis (landing/)   |
        +---------------------+---------------------+
                              | Jaringan Privat
        +---------------------+---------------------+
        | Tier 2 - App                              |
        |  NestJS API + Redis                       |
        |  PDF Worker (BullMQ + Puppeteer)          |
        +---------------------+---------------------+
                              |
        +---------------------+---------------------+
        | Tier 3 - Dedicated DB                     |
        |  PostgreSQL 16 Multi-Schema               |
        |  (schema_yayasan + 6 schema jenjang)      |
        +-------------------------------------------+
```

## Tech Stack

| Layer | Technology |
|---------|-----------|
| Antarmuka web | React 19, Vite, TypeScript, CoreUI |
| API & Backend | NestJS 12, Node.js 20, TypeScript (mode ketat) |
| Basis data | PostgreSQL 16 (multi-schema untuk SIAKAD + database terpisah untuk CMS Landing) |
| Akses data | Prisma 6 & PL/pgSQL (*stored procedures*, *triggers*, *row-level security*) |
| Antrean tugas | BullMQ dan Redis 7 |
| Dokumen PDF | Puppeteer + Chromium (`apps/pdf-worker`) untuk PDF ber-QR & watermark |
| Landing Page & CMS | Monorepo `landing/` (NestJS 12 API + React CoreUI Admin + Static Site Generator) |
| Pengelolaan kode | Monorepo pnpm |
| Integrasi berkelanjutan | GitHub Actions (`verify`) |
| Kontainer & Proxy | Docker, Docker Compose, Nginx |

## Repository Structure

```text
apps/
  backend/          API NestJS (multi-schema Prisma, BullMQ producer)
  frontend/         Aplikasi web React untuk seluruh portal & 6 jenjang
  pdf-worker/       Layanan pembuat dokumen PDF (BullMQ + Puppeteer)
packages/
  shared-types/     Kontrak data TypeScript bersama antara API dan frontend
database/           Skema Prisma, migrasi, SQL PL/pgSQL, seed, dan skrip deploy/uji
deploy/
  dev/              Skrip inisialisasi database pengembangan lokal
  docker/           Dockerfile backend & migrator
design/             Token warna terpusat (tokens.css) dan aset desain UI
landing/            Proyek Landing Page & CMS terisolasi (API, Admin SPA, Prisma DB, Nginx, Docker)
```

## Getting Started

### 1. Menjalankan SIAKAD-BINTAR

Prasyarat: Git, Node.js 20.19 atau lebih baru, pnpm 10, dan Docker dengan Compose v2.

```bash
git clone https://github.com/itlc-dev/SIAKAD-BINTAR.git
cd SIAKAD-BINTAR
cp .env.example .env            # sesuaikan secret acak lokal bila perlu
docker compose up -d
docker compose --profile bootstrap run --rm db-bootstrap
pnpm install --frozen-lockfile
pnpm bootstrap
pnpm db:deploy
pnpm db:seed:sintetis --skala 1
```

Menjalankan server pengembangan:

```bash
pnpm --filter @siakad/backend start:dev     # API pada http://localhost:3000/api/v1
pnpm --filter @siakad/frontend dev          # aplikasi web pada http://localhost:5173
```

Basis data pengembangan hanya berisi **data sintetis/demo** dan tidak memuat data siswa atau pegawai yang sebenarnya.

### 2. Menjalankan Landing Page & CMS (`landing/`)

Proyek CMS Landing Page memiliki konfigurasi dan basis data tersendiri di direktori `landing/`:

```bash
cd landing
cp .env.example .env
docker compose up -d db
pnpm install
pnpm bootstrap
pnpm db:migrate
pnpm db:seed
pnpm site:build
```

Jalankan API & Admin SPA CMS pada dua terminal terpisah:

```bash
pnpm --filter @bintar-cms/api start:dev     # API & pratinjau statis (port 3100)
pnpm --filter @bintar-cms/admin dev         # Admin Panel CMS (port 5175)
```

Lihat detail lengkap perintah pada [`landing/README.md`](landing/README.md).

## Quality Assurance

Setiap perubahan pada monorepo utama diverifikasi melalui gerbang otomatis di `.github/workflows/ci.yml`:

| Check | Command |
|-------------|----------|
| Pemeriksaan tipe | `pnpm -r typecheck` |
| Analisis statis | `pnpm lint` |
| Pengujian unit & integrasi | `pnpm test` |
| Kompilasi seluruh paket | `pnpm -r build` |
| Penerapan skema & fungsi DB | `pnpm db:deploy` |
| Pengujian keamanan DB | `node database/tests/run-keamanan.mjs` |

## Academic Context

SIAKAD-BINTAR dikembangkan sebagai proyek berbasis masalah (*problem-based learning*) pada mata kuliah **Manajemen Sistem Basis Data**. Proyek ini menerapkan perancangan skema multi-tenant PostgreSQL, *stored procedures*, *triggers*, pengendalian konkurensi transaksi keuangan dan penguncian rapor, keamanan berbasis peran dan enkripsi data sensitif, pemulihan, serta optimasi kueri.

## Team

| Name | GitHub | Role |
|------|--------|------|
| Nabil Akbar Soufyan | [@DemonAITYX](https://github.com/DemonAITYX) | Manajer proyek (*Project Manager*) dan penjaminan mutu |
| Yosua Valentino Gulo | [@yopalll](https://github.com/yopalll) | *Lead Full-Stack Engineer* dan *System/Solution Architect* |
| M. Vasha Nadar | [@vshndrr](https://github.com/vshndrr) | Basis data per jenjang, pelaporan, pemulihan, dan optimasi |
| Bayu Pranoto | [@byuubub](https://github.com/byuubub) | Pengembang backend, impor dan data contoh |
| Albariqi Deanda Tarigan | [@albariqitarigan](https://github.com/albariqitarigan) | Antarmuka pengguna, desain, dan CMS Landing Page |

## License

Repositori ini disusun untuk keperluan pengumpulan akademik dan evaluasi publikasi proyek. Nama dan logo Yayasan Pendidikan Bina Taruna merupakan milik yayasan dan tidak termasuk dalam lisensi perangkat lunak apa pun.
