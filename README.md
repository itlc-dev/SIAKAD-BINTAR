# SIAKAD-BINTAR

> **Status dokumen: AKTIF** · halaman depan proyek · diperbarui 2026-11-08 · posisi proyek: [`STATUS.md`](docs/03_rencana/STATUS.md)

Sistem informasi akademik Yayasan Pendidikan Bina Taruna untuk lima jenjang: **SD, SMP, MTs, SMA, SMK**.
*School information system for the five school levels of Yayasan Pendidikan Bina Taruna.*

> **Posisi proyek sekarang:** [`docs/03_rencana/STATUS.md`](docs/03_rencana/STATUS.md) · **Aturan kerja:** [`docs/03_rencana/00_ATURAN.md`](docs/03_rencana/00_ATURAN.md) · **Indeks dokumentasi:** [`docs/00_INDEX.md`](docs/00_INDEX.md)

---

## Tentang

Setiap jenjang menyimpan data operasionalnya di schema PostgreSQL sendiri. Akun, penyimpanan berkas, kurikulum, PPDB, dan data lintas jenjang berada di `schema_yayasan`, sehingga satu akun bisa memegang peran di lebih dari satu jenjang dan setiap jenjang memakai pool koneksi sendiri.

Cakupan: PPDB, data siswa dan pegawai, kelas dan rombongan belajar, kurikulum, penilaian dan rapor multi-kurikulum, keuangan dan kasir, kartu ujian, absensi, surat digital, arsip, perpustakaan, inventaris, dan pengaduan. Portal terpisah melayani admin dan guru, kasir, siswa, orang tua (`parents.ypbinatarunajaya.sch.id`, dibangun di Tahap 2), dan yayasan.

Proyek ini juga tugas besar mata kuliah Manajemen Sistem Basis Data (MSBD); bukti topik MSBD dipetakan di [`docs/02_arsitektur/spesifikasi-msbd/`](docs/02_arsitektur/spesifikasi-msbd/00-README.md).

## Teknologi

| Bagian | Pilihan |
|--------|---------|
| API | NestJS 12, Node.js 20, TypeScript strict |
| Frontend | React + Vite + CoreUI React v5 (SCSS), MSW untuk mock |
| Database | PostgreSQL 16: `schema_yayasan` + satu schema per jenjang, role terpisah (`siakad_owner`, `siakad_app`), fungsi dan trigger SQL |
| ORM | Prisma 6, dua schema dan dua client |
| Job | BullMQ di Redis 7, pola outbox |
| PDF | Puppeteer di worker terpisah tanpa akses database |
| Berkas | Cloudflare R2 (stream) |
| Monorepo | pnpm 10 workspaces |
| CI | GitHub Actions: `verify` (install, bootstrap, typecheck, lint, test, build) dan `tracker` |

## Struktur repositori

```text
apps/
  backend/        API NestJS (modul per domain di src/modules/)
  frontend/       Aplikasi React untuk semua portal
  pdf-worker/     Konsumen BullMQ yang merender PDF
packages/
  shared-types/   Kontrak bersama: enum, envelope API, payload
database/
  bootstrap/      Pembuatan 5 role database
  prisma/         Model dan migrasi: yayasan, jenjang
  sql/            Fungsi, trigger, constraint, grants per schema
  seeds/          Seed referensi dan generator data sintetis (dummy)
  tests/          Uji keamanan database
deploy/           Dockerfile dan berkas deployment
design/           Token warna, Figma, logo
docs/             Dokumentasi bernomor (mulai dari docs/00_INDEX.md)
scripts/          Tracker, progres, bundel dokumen
```

## Memulai

Butuh Git, Node.js ≥ 20.19, pnpm 10.23.0, dan Docker Compose v2. Langkah lengkap: [`docs/01_panduan/SETUP_LOKAL.md`](docs/01_panduan/SETUP_LOKAL.md).

```bash
git clone https://github.com/DemonAITYX/ypbinataruna.git && cd ypbinataruna
cp .env.example .env                                  # isi tiga secret JWT/HMAC
docker compose up -d
docker compose --profile bootstrap run --rm db-bootstrap
pnpm install --frozen-lockfile && pnpm bootstrap
pnpm db:deploy && pnpm db:seed:sintetis --skala 1
pnpm --filter @siakad/backend start:dev                # http://localhost:3000/api/v1
pnpm --filter @siakad/frontend dev                     # http://localhost:5173
```

## Perintah

| Perintah | Fungsi |
|----------|--------|
| `pnpm bootstrap` | Build `shared-types` dan generate Prisma client (wajib setelah clone dan setelah schema berubah) |
| `pnpm -r typecheck`, `pnpm lint`, `pnpm test`, `pnpm -r build` | Gerbang kualitas, sama dengan CI |
| `pnpm db:deploy` | Migrasi Prisma + semua berkas SQL ke 6 schema (idempoten) |
| `pnpm db:seed`, `pnpm db:seed:sintetis --skala N` | Seed referensi; data sintetis 5 jenjang |
| `node database/tests/run-keamanan.mjs` | Uji keamanan database di database sementara |
| `pnpm tracker:check` | Pemeriksaan PR yang sama dengan CI `tracker` |
| `pnpm tracker:progress` | Progres dari `ROADMAP.md` |
| `pnpm docs:cek-tautan` | Memeriksa semua tautan Markdown relatif |
| `pnpm docs:bundle-frontend` | Bundel spesifikasi frontend untuk tool AI (ke `.bundle/`, tidak di-commit) |

## Berkontribusi

Wajib membaca [`docs/03_rencana/00_ATURAN.md`](docs/03_rencana/00_ATURAN.md). Ringkasnya:

- Ambil tugas dari [`STATUS.md`](docs/03_rencana/STATUS.md). Satu tugas = satu branch dari `main` = satu PR.
- Commit Conventional Commits berbahasa Indonesia dengan identitas pemilik tugas, tanpa trailer AI.
- Body PR wajib `Tugas: <ID>` dan `Closes #<issue>`. PR tugas tidak mengubah tracker.
- Setelah branch di-push: tanpa rebase dan tanpa force-push.
- Yosua mereview semua PR; **hanya Nabil yang merge** (merge commit).
- Hanya data dummy. Jangan commit `.env`.

AI agent mulai dari [`AGENTS.md`](AGENTS.md).

## Tim

| Nama | Akun | Peran |
|------|------|-------|
| Yosua Valentino | `yopalll` | Lead backend, database yayasan, keamanan |
| Nabil | `DemonAITYX` | Project manager, QA, merge dan tracker |
| Vasha | `vshndrr` | Database jenjang, laporan, recovery, optimasi |
| Bayu | `byuubub` | Backend pendukung, impor, seed, laporan |
| Barik | `albariqitarigan` | Frontend dan UI/UX |

## Lisensi

Repositori privat. Lisensi belum ditetapkan. Nama dan logo Yayasan Pendidikan Bina Taruna tidak termasuk dalam lisensi apa pun.
