# SIAKAD-BINTAR

## About / Tentang

SIAKAD-BINTAR is the school information system of Yayasan Pendidikan Bina Taruna, a foundation that runs five school levels: SD, SMP, MTs, SMA, and SMK. Each level keeps its operational data in its own PostgreSQL schema. Accounts, file storage, and records that span levels live in one shared schema, so one account can hold roles at more than one level.

The system covers admissions (PPDB), student and staff records, classes, curriculum, grades and report cards, fees and cashier operations, exam cards, attendance, digital letters, the archive, the library, inventory, and complaints. Separate portals serve administrators and teachers, the cashier, students and parents, and the foundation office.

SIAKAD-BINTAR adalah sistem informasi sekolah milik Yayasan Pendidikan Bina Taruna, yayasan yang menaungi lima jenjang: SD, SMP, MTs, SMA, dan SMK. Setiap jenjang menyimpan data operasionalnya di skema PostgreSQL sendiri. Akun, penyimpanan berkas, dan data lintas jenjang berada di satu skema bersama, sehingga satu akun bisa memegang peran di lebih dari satu jenjang.

Cakupannya meliputi PPDB, data siswa dan pegawai, kelas dan rombongan belajar, kurikulum, penilaian dan rapor, keuangan dan kasir, kartu ujian, absensi, surat digital, arsip, perpustakaan, inventaris, dan pengaduan. Portal terpisah melayani admin dan guru, kasir, siswa dan orang tua, serta yayasan.

## Status / Status

The `main` branch holds the design documents and the local development setup: the data model, the API contract, the sprint plan, and the deployment plan. The code, which covers the monorepo setup, the shared types, and the backend foundation (multi-schema Prisma, guards, and error handling), is on `feat/backend-fondasi` and has not been merged yet. The feature modules are not built.

Branch `main` saat ini berisi dokumen rancangan dan pengaturan lingkungan pengembangan lokal: model data, kontrak API, rencana sprint, dan rencana deployment. Kode sumbernya, yang mencakup kerangka monorepo, tipe bersama, dan fondasi backend, ada di branch `feat/backend-fondasi` dan belum digabung. Modul fitur belum dibangun.

## Tech stack / Teknologi

| Part | Choice |
|---|---|
| API | NestJS on Node.js 20, TypeScript in strict mode |
| Frontend | React with Vite |
| Database | PostgreSQL 16, one schema per level plus a shared schema |
| ORM | Prisma 6, with two schemas and two generated clients |
| Background jobs | BullMQ on Redis 7 |
| PDF | Puppeteer in a separate worker with no database access |
| File storage | Cloudflare R2 |
| Package manager | pnpm 10 workspaces |

Each schema gets its own connection pool, so a request for one level cannot read another level's tables by accident. Setiap skema memakai connection pool sendiri, sehingga permintaan untuk satu jenjang tidak bisa membaca tabel jenjang lain secara tidak sengaja.

## Repository layout / Struktur repositori

```text
apps/
  backend/        NestJS API, deployed to VPS 2
  frontend/       React app for every portal (planned)
  pdf-worker/     BullMQ consumer that renders PDFs
packages/
  shared-types/   Enums, API envelope, and payload types
database/
  prisma/         Prisma schemas for the foundation and for each level
  sql/            Functions, triggers, and constraints (planned)
  seeds/          Dummy data only (planned)
deploy/           Docker and deployment files
design/           Figma exports, color tokens, and logos (planned)
docs/             Architecture, contracts, plans, and guides
```

Folder bertanda (planned) belum ada di branch mana pun.

## Getting started / Memulai

You need Git, Node.js 20 LTS, pnpm 10.23.0, and Docker with Compose v2. Panduan lengkap untuk Windows 11 (WSL 2, Docker Desktop, Node.js, dan pnpm) ada di `docs/PANDUAN_INSTALASI_LOKAL.pdf`.

1. Clone the repository and copy the environment template. In Windows Command Prompt, use `copy` instead of `cp`.

   ```bash
   git clone https://github.com/DemonAITYX/ypbinataruna.git
   cd ypbinataruna
   cp .env.example .env
   ```

2. Set `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET`, and `HMAC_SIGNATURE_SECRET` in `.env`. Generate a separate value for each one:

   ```bash
   node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
   ```

   These secrets are for your own machine. Do not copy them to a server, and never commit `.env`.

3. Start PostgreSQL 16 and Redis 7:

   ```bash
   docker compose up -d
   docker compose ps
   ```

   The `COMPOSE_FILE` variable in `.env` points Compose at `docker-compose.dev.yml`, so you don't need `-f`. Both services should show `healthy` within about 30 seconds. The first start creates `siakad_dev`, which the app uses, and `siakad_authoring`, which only `prisma migrate dev` uses. The init script runs once, when the volume is created. To start over, run `docker compose down -v`. That deletes all local data.

   If port 5432 is already taken, change `POSTGRES_PORT` in `.env` and update the port in the database URLs.

4. Install dependencies and generate the Prisma clients. Run these after `feat/backend-fondasi` is merged into `main`:

   ```bash
   pnpm install
   pnpm --filter @siakad/backend prisma:generate
   pnpm typecheck
   ```

## Scripts / Perintah

Run these from the repository root. Jalankan dari root repositori.

| Command | What it does |
|---|---|
| `pnpm install` | Installs all workspace dependencies from `pnpm-lock.yaml` |
| `pnpm typecheck` | Runs the TypeScript check in every package that defines it |
| `pnpm build` | Builds every package that has a build script |
| `pnpm lint`, `pnpm test` | Run package scripts. No package defines them yet |
| `pnpm db:deploy` | Planned. Applies migrations and SQL to all six schemas. Not runnable yet |

## Documentation / Dokumentasi

The design documents are written in Indonesian. When two of them disagree, the one listed higher wins: `CLAUDE.md`, then `docs/API_AND_DB_LOGIC.md`, `docs/erd.md`, `docs/context.md`, and `docs/data_inventory.md`.

Dokumen rancangan ditulis dalam bahasa Indonesia. Jika dua dokumen berbeda, yang berlaku adalah yang lebih tinggi dalam urutan tersebut.

| File | Contents |
|---|---|
| `CLAUDE.md` | Coding rules, Git workflow, and the multi-schema Prisma design |
| `docs/context.md` | Scope, school levels, roles, and the 13 modules |
| `docs/erd.md` | Table design for each schema |
| `docs/API_AND_DB_LOGIC.md` | API contract, PostgreSQL functions, and locking rules |
| `docs/data_inventory.md` | Data each role sees and where it comes from |
| `docs/SPRINT_PLAN.md` | Three-week plan, quality gates, and folder ownership |
| `docs/PREREQUISITES_AND_ASSETS.md` | Data, assets, and credentials needed from the school |
| `docs/DEPLOYMENT.md` | Deployment across two VPS with Docker |
| `docs/PANDUAN_INSTALASI_LOKAL.pdf` | Local setup for Windows (Indonesian) |

## Contributing / Berkontribusi

- Name branches `feat/<module>-<short-name>`, `fix/<...>`, or `docs/<...>`.
- Write commits in Conventional Commits style, for example `feat(kasir): tambah endpoint pembayaran`.
- Commit with your own Git identity.
- Merge into `main` only through a pull request with at least one review.
- Before you open a pull request, run `pnpm lint && pnpm test && pnpm -r build`. If your change touches `database/`, also run `pnpm db:deploy` against an empty database.
- When an API field changes, update `docs/API_AND_DB_LOGIC.md` and `packages/shared-types` in the same pull request, and tell the frontend team.
- Never commit `.env`, `apps/backend/src/generated/`, or real student data. Seed data must be dummy data.

Buat branch dengan awalan `feat/`, `fix/`, atau `docs/`, lalu tulis commit dengan Conventional Commits. Gabungkan ke `main` hanya lewat pull request yang sudah di-review minimal satu orang. Jangan pernah commit `.env` atau data siswa asli.

## Team / Tim

Roles follow `docs/SPRINT_PLAN.md`. Peran mengikuti `docs/SPRINT_PLAN.md`.

| Name | Role |
|---|---|
| Nabil | Project manager, QA, and documentation |
| Vasha | Database design and migrations |
| Barik | UI/UX and frontend |
| Yosua | Lead backend and core database logic |
| Bayu | Backend and technical writing |

## License / Lisensi

This project is released under the MIT License. See [LICENSE](LICENSE) for the full text. The name and logo of Yayasan Pendidikan Bina Taruna are not covered by this license.

Proyek ini dirilis di bawah Lisensi MIT. Teks lengkapnya ada di [LICENSE](LICENSE). Nama dan logo Yayasan Pendidikan Bina Taruna tidak termasuk dalam lisensi ini.
