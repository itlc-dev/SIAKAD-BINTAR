# LOG_PERBAIKAN — Audit Arsitektur Sebelum Pengerjaan Paralel

| | |
|---|---|
| Tanggal audit | 2026-11-03 |
| Auditor | AI assistant (Claude) atas permintaan Yosua |
| Reviewer | **Yosua** (ACC / REJECT) |
| Basis audit | Branch `feat/jadwal-roster` @ `86fc9f1`. Penerapan di branch `fix/audit-lp-fondasi`, graph graphify 1.006 node / 1.702 edge (`graphify-out/`) |
| Cakupan | Seluruh `docs/`, `CLAUDE.md`, `apps/backend`, `packages/shared-types`, `database/`, konfigurasi monorepo, Docker dev |

**Cara pakai file ini**
1. Yosua mengubah kolom **Status** menjadi `[ACC]` atau `[REJECT]`, dan boleh menambah catatan di kolom itu. Semua entri awal sudah `[ACC]`.
2. Entri `[ACC]` dikerjakan PIC dalam PR terpisah (§5). Setelah merge, tulis `[ACC → SELESAI #PR]`.
3. Entri yang mengubah kontrak, ERD, aturan bisnis, library, atau `CLAUDE.md` tetap tunduk pada `CLAUDE.md` §6. Lihat **LP-24** soal hubungan file ini dengan `docs/usulan.md`.
4. Temuan baru dari anggota atau AI mereka ditambahkan di baris paling bawah §2 memakai templat di §2.1, berstatus `[PENDING]`.

Celah logika database yang sudah dicatat di [`docs/lawas/ANALISIS_BLUEPRINT.md`](docs/lawas/ANALISIS_BLUEPRINT.md) (K1-K4, T1-T7, S1-S15) **tidak disalin ulang**. Log ini merujuknya di LP-08 dan LP-13.

---

## 1. Ringkasan

| Aspek | Saat audit | Setelah penerapan (2026-11-03) |
|-------|-----------|-------------------------------|
| Kompilasi di clone bersih | Gagal, `TS2307` di 8 import (LP-02) | **Lulus** typecheck, lint, 11 tes, dan build tanpa bootstrap manual |
| Circular dependency | Tidak ada (kode baru 12 file TS/JS), risiko tinggi ke depan | Ditegakkan `import/no-cycle` dan `no-restricted-paths`. Terbukti menangkap siklus, import antar-fitur, dan kernel→fitur |
| `pnpm lint`, `pnpm test` | Lolos tanpa menjalankan apa pun (LP-04) | Menjalankan ESLint dan 5 suite Jest |
| Kesiapan paralel | `main` hanya dokumen, fondasi di 3 branch (LP-01) | **Belum:** menunggu PR berurutan oleh Yosua |
| Database | `schema.prisma` 0 model, `deploy.mjs` tidak ada (LP-08) | `deploy.mjs` ada dan teruji. Model, migrasi, SQL menunggu Vasha |
| Docker dev | Belum pernah dijalankan (LP-22) | **Teruji:** PostgreSQL 16.15, 2 database, Redis PONG |
| Repo publik, squash merge, branch protection | Terbuka (LP-18, LP-20, LP-03) | **Belum:** hanya bisa oleh Nabil di pengaturan GitHub |

**Seluruh 25 entri di-ACC Yosua pada 2026-11-03** ("kerjakan semua, acc"), dengan default rekomendasi bila ada pilihan (LP-17: tetap Node 20; LP-24: opsi a). Yang masih terbuka ada di §2.2.

---

## 2. Log Temuan

**Prioritas:** `P0` = blocker kerja paralel, selesaikan sebelum H2. `P1` = selesaikan sebelum gate terkait. `P2` = perbaikan mutu.

| ID | Waktu | Pembuat | PIC usulan | Modul / File | Masalah | Solusi | Prio | Status Review Yosua |
|----|-------|---------|-----------|--------------|---------|--------|------|---------------------|
| LP-01 | 2026-11-03 | AI (Claude) a.p. Yosua | Yosua | Git: `main`, `feat/monorepo-skeleton`, `feat/backend-fondasi`, `feat/jadwal-roster` | `main` hanya berisi dokumen. Kerangka monorepo, fondasi backend, dan roster ada di 3 branch bertumpuk tanpa PR. `PANDUAN_INSTALASI_LOKAL.pdf` langkah 7 menyuruh clone `main`, sehingga anggota tidak mendapat kode. Branch baru dari `main` akan bercabang dari titik yang salah | Merge berurutan lewat PR: `feat/monorepo-skeleton` → `feat/backend-fondasi` → `feat/jadwal-roster` → `docs/audit-arsitektur`. Sudah dicek: `git merge-tree main HEAD` **bersih, tanpa konflik**. Setelah itu semua branch fitur dibuat dari `main` | P0 | `[ACC] Yosua 2026-11-03`. **Belum dikerjakan:** butuh push dan PR. Tindakan Yosua: PR berurutan `feat/monorepo-skeleton` → `feat/backend-fondasi` → `feat/jadwal-roster` → `docs/audit-arsitektur` → `fix/audit-lp-fondasi` |
| LP-02 | 2026-11-03 | AI (Claude) a.p. Yosua | Yosua | `package.json` root, `apps/backend/package.json`, `packages/shared-types/package.json` | **Teruji di clone bersih:** `pnpm -r typecheck` gagal `TS2307` karena `@siakad/shared-types` menunjuk `dist/` yang belum di-build, dan `src/generated/*` belum di-generate. `pnpm -r build` gagal di generated client. AI anggota akan "memperbaiki" error ini dengan cara masing-masing | Tambah script root `"bootstrap": "pnpm --filter @siakad/shared-types build && pnpm --filter @siakad/backend prisma:generate"`, lalu `"pretypecheck"` dan `"prebuild"` di backend memanggil hal yang sama. Urutan manual sudah diuji lulus (§5.1) | P0 | `[ACC] Yosua 2026-11-03` → **SELESAI** `bce4dde`. Diuji di clone bersih: typecheck, lint, test, build lulus tanpa langkah bootstrap manual |
| LP-03 | 2026-11-03 | AI (Claude) a.p. Yosua | Yosua | `.github/` (belum ada), pengaturan repo GitHub | Tidak ada CI, branch protection, maupun `CODEOWNERS` (dijanjikan `SPRINT_PLAN.md` §4). Kode yang tidak lolos kompilasi bisa masuk `main` | (a) `.github/workflows/ci.yml` pada `pull_request` ke `main`: `pnpm install --frozen-lockfile`, `pnpm bootstrap`, `pnpm -r typecheck`, `pnpm -r build`. (b) Branch protection `main`: wajib PR, 1 review, CI hijau, tanpa force push (oleh DemonAITYX sebagai pemilik repo). (c) `.github/CODEOWNERS` sesuai tabel `SPRINT_PLAN.md` §4. **Akun GitHub Barik belum diketahui** | P0 | `[ACC] Yosua 2026-11-03` → **SEBAGIAN** `055593d`: `ci.yml` dan `CODEOWNERS` selesai. **Belum:** branch protection (hanya pemilik repo, Nabil, lewat GitHub) dan akun GitHub Barik |
| LP-04 | 2026-11-03 | AI (Claude) a.p. Yosua | Yosua (+ Nabil untuk test) | Script `lint`, `test` | **Teruji:** `pnpm lint` dan `pnpm test` keluar dengan kode 0 tanpa menjalankan apa pun, karena tidak ada paket yang punya script itu. `CLAUDE.md` §5 mewajibkannya sebelum PR, jadi lolosnya palsu | Usulan library (butuh ACC karena library baru): `eslint` + `typescript-eslint` + `eslint-plugin-import` (aturan `import/no-cycle`), `prettier`, `jest` + `ts-jest` + `supertest` untuk `apps/backend/test`. Aturan `naming-convention` dimatikan untuk properti, karena field DTO wajib `snake_case`. Sebelum di-ACC, **gate sementara = `pnpm -r typecheck && pnpm -r build`** | P0 | `[ACC] Yosua 2026-11-03` → **SELESAI** `bce4dde`: ESLint (`no-cycle`, batas modul, `no-explicit-any`) dan Jest + Supertest, 11 tes. Prettier **tidak** dipasang (belum ada kebutuhan) |
| LP-05 | 2026-11-03 | AI (Claude) a.p. Yosua | Yosua | `CLAUDE.md` §1, `context.md` §11.2, `SPRINT_PLAN.md` H10 | Daftar modul tidak sama di tiga dokumen. `context.md` tidak punya `ppdb`, `jadwal`, `scheduler`. `CLAUDE.md` memakai `user` padahal route `/users`, dan `kartu-ujian` padahal route `/ujian/*`. Endpoint `/ujian/sesi`, `/ujian/jadwal`, `/ujian/ruang`, `/ujian/pengawas`, `/ujian/penempatan` diklaim modul Jadwal (Bayu) sekaligus Kartu Ujian (Yosua) di H10. Dua AI akan membuat controller ganda dengan prefix sama | Tetapkan tabel kanonik **folder → prefix route → pemilik** (§3.3). Inti keputusan: semua `/ujian/*` termasuk kartu masuk `modules/ujian/` (Yosua). `/jadwal/*` masuk `modules/jadwal/` (Bayu). Setelah ACC, `CLAUDE.md` §1 dan `context.md` §11.2 diselaraskan | P0 | `[ACC] Yosua 2026-11-03` → **SELESAI** `d2bc4f6`: peta kanonik di `CLAUDE.md` §7.2. Semua `/ujian/*` modul `ujian` (Yosua), `/jadwal/*` modul `jadwal` (Bayu) |
| LP-06 | 2026-11-03 | AI (Claude) a.p. Yosua | Yosua | Semua `apps/backend/src/modules/*` | Belum ada aturan siapa boleh meng-import siapa. Pasangan rawan circular dependency (`forwardRef`): `rapor`↔`penilaian`, `keuangan`↔`ujian` (kartu), `kelas`↔`inventaris` (ruangan), `ppdb`→`siswa`→`user`, `jadwal`→`ujian` (`info_ujian` di `/jadwal/saya`) | Aturan lapisan (§3.2): modul fitur **tidak boleh inject service modul fitur lain**. Baca tabel milik modul lain langsung lewat `this.tenant.db` (read-only). Tulis ke tabel modul lain hanya lewat fungsi SQL. Yang boleh di-inject hanya shared kernel (`Prisma`, `Audit`, `Storage`, `Queue`, `Config`). `forwardRef` dilarang | P0 | `[ACC] Yosua 2026-11-03` → **SELESAI** `d2bc4f6`, `bce4dde`: `CLAUDE.md` §7.1 dan ditegakkan ESLint (`no-restricted-paths`, terbukti menangkap pelanggaran) |
| LP-07 | 2026-11-03 | AI (Claude) a.p. Yosua | Yosua | `apps/backend/src/common`, `modules/{auth,storage,health}` | Semua modul fitur bergantung pada komponen yang belum ada: `JwtAuthGuard` (guard global belum terpasang di `app.module.ts`), `AuditService.log(tx)` (S5), `StorageService`, producer BullMQ, validasi env, `GET /health`. Jika tiap AI membuat versinya sendiri, hasilnya 5 cara menulis audit dan upload | Fase 1 (§3.1): Yosua membuat shared kernel lebih dulu. Agar modul lain tidak menunggu, H1-H2 cukup **antarmuka + stub** (signature final, isi `TODO`). Modul fitur ditulis terhadap antarmuka itu. Catatan: `JwtAuthGuard` wajib menghormati `@Public()`, kalau tidak `/health`, `/auth/login`, dan `/verifikasi/:token` ikut tertolak | P0 | `[ACC] Yosua 2026-11-03` → **KERANGKA SELESAI** `6cb7d3d`: audit (nyata, belum diuji ke DB), storage/queue (stub 501), health, guard JWT fail-closed. **Isi menyusul:** Auth H3, R2 H5, BullMQ H10 |
| LP-08 | 2026-11-03 | AI (Claude) a.p. Yosua | Vasha | `database/` | `schema.prisma` yayasan dan jenjang berisi **0 model**. `database/scripts/deploy.mjs`, `database/sql/`, dan `migrations/` belum ada, sehingga `pnpm db:deploy` gagal. Sudah tercatat di `docs/lawas/ANALISIS_BLUEPRINT.md` §1 dan §7, tetapi menjadi blocker gate G1 | Ikuti `docs/lawas/ANALISIS_BLUEPRINT.md` §7 no. 4, 5, 7, 8, 11. Urutan: 15 tabel yayasan di-push lebih dulu (backend Auth butuh `users`, `roles`, `refresh_tokens`), lalu 55 tabel jenjang. `deploy.mjs` disalin apa adanya dari `CLAUDE.md` §2.5 | P0 | `[ACC] Yosua 2026-11-03` → **SEBAGIAN** `90d1c24`: `deploy.mjs` selesai dan diuji ke Postgres nyata (6 schema terbentuk). **Belum:** model Prisma, migrasi, `database/sql/` (Vasha) |
| LP-09 | 2026-11-03 | AI (Claude) a.p. Yosua | Bayu (isi), Yosua (struktur) | `packages/shared-types/src/index.ts`, `apps/backend/src/app.module.ts` | Dua file ini akan disentuh semua anggota secara bersamaan, sehingga menjadi sumber konflik merge. `shared-types` juga baru berisi enum dan envelope, belum ada tipe payload per modul yang dibutuhkan Barik untuk mock MSW | Pecah `shared-types` menjadi `src/<modul>.ts` (mis. `siswa.ts`, `keuangan.ts`). `index.ts` hanya berisi `export * from './<modul>'`, satu baris per modul dan urut abjad. Import modul di `app.module.ts` juga satu baris per modul dan urut abjad. Tipe payload modul ditulis **sebelum** controller-nya (kontrak dulu) | P0 | `[ACC] Yosua 2026-11-03` → **SELESAI** `0c73948`: `tenant.ts`, `api.ts`, `jadwal.ts`; `index.ts` satu baris per modul |
| LP-10 | 2026-11-03 | AI (Claude) a.p. Yosua | Yosua | `apps/backend/src/main.ts`, `apps/backend/package.json` | Backend tidak membaca `.env` karena tidak ada `ConfigModule` atau dotenv. `PrismaManager` langsung memanggil `new URL(process.env.DATABASE_URL!)`, sehingga env kosong menghasilkan `TypeError: Invalid URL` tanpa petunjuk. Tidak ada script mode dev, cuma `start` (harus build dulu) | Tanpa library baru: script `"dev": "tsc -w -p tsconfig.json --preserveWatchOutput"` dan `"start:dev": "node --env-file=../../.env --watch dist/main.js"` (Node ≥ 20.6). Ditambah validasi env di awal `bootstrap()` yang menyebut nama variabel yang kosong | P1 | `[ACC] Yosua 2026-11-03` → **SELESAI** `6cb7d3d`, `bce4dde`: script `dev` dan `start:dev`, validasi env dengan pesan yang menyebut variabel |
| LP-11 | 2026-11-03 | AI (Claude) a.p. Yosua | Yosua | `apps/backend/src/app.module.ts`, `CLAUDE.md` §3.1 | **Teruji saat boot:** `forRoutes('*')` memicu `WARN [LegacyRouteConverter] Unsupported route path: "/api/v1/*"` (Nest 12 + path-to-regexp v8). Saat ini masih dikonversi otomatis, tetapi AI yang menyalin pola ini akan menyebarkannya | `consumer.apply(JenjangMiddleware).forRoutes({ path: '{*path}', method: RequestMethod.ALL })`. Contoh di `CLAUDE.md` §3.1 disamakan setelah ACC | P2 | `[ACC] Yosua 2026-11-03` → **SELESAI** `6cb7d3d`: boot tanpa peringatan `LegacyRouteConverter` (diuji), contoh `CLAUDE.md` §3.1 disamakan |
| LP-12 | 2026-11-03 | AI (Claude) a.p. Yosua | Yosua | `apps/backend/scripts/copy-generated.mjs`, `docs/DEPLOYMENT.md` §2 | Ada dua cara menyalin Prisma client ke `dist`. Repo memakai `copy-generated.mjs` setelah `tsc`, sedangkan `DEPLOYMENT.md` §2 no. 3 memakai `nest-cli.json` assets, yang tidak berlaku karena build tidak memakai Nest CLI. `"files": ["dist"]` (no. 2) belum ada, padahal dibutuhkan `pnpm deploy --prod` di Dockerfile. `@prisma/client` root ada di `dependencies`, bukan `devDependencies` seperti no. 1 | Pertahankan `copy-generated.mjs`. Ubah `DEPLOYMENT.md` §2 no. 3 agar merujuk skrip itu. Tambah `"files": ["dist"]` di backend. Samakan letak `@prisma/client` root dengan `DEPLOYMENT.md` | P1 | `[ACC] Yosua 2026-11-03` → **SELESAI** `bce4dde`, `d2bc4f6`: `"files": ["dist"]`, `@prisma/client` root ke devDependencies, `DEPLOYMENT.md` §2 diselaraskan |
| LP-13 | 2026-11-03 | AI (Claude) a.p. Yosua | Yosua (ACC isi), Bayu (tulis) | `docs/erd.md` §7.1-7.3, `docs/context.md` §6.3, `docs/lawas/itlc-squad.md` | Pola yang dilarang (`SET search_path` per request, `@@schema`, `$queryRaw` untuk fungsi `void`, CBT, Google Classroom) masih tertulis di file aslinya. Larangannya hanya ada di `CLAUDE.md`. Graph graphify ikut menyimpannya sebagai node, sehingga AI anggota yang menelusuri graph atau membuka file itu langsung bisa meniru pola tersebut (S10, S12, S13, S15) | Tambah banner `> ⚠️ USANG — jangan diterapkan, lihat CLAUDE.md §2` **di dalam** setiap bagian itu, lalu jalankan `/graphify . --update`. Perubahan ini hanya menambah peringatan, tidak mengubah isi | P1 | `[ACC] Yosua 2026-11-03` → **SELESAI** `d2bc4f6`: banner USANG di `erd.md` §7, `context.md` §6.3, `docs/lawas/itlc-squad.md`. Graph belum di-update (jalankan `/graphify . --update` setelah merge) |
| LP-14 | 2026-11-03 | AI (Claude) a.p. Yosua | Yosua | Root repo (`AGENTS.md`, belum ada) | Aturan AI hanya ada di `CLAUDE.md`, yang otomatis dibaca Claude Code saja. Anggota yang memakai Cursor, Copilot, Codex, atau Gemini tidak membacanya, sehingga output kodenya tidak seragam | Buat `AGENTS.md` pendek: wajib membaca `CLAUDE.md` + §4 file ini, dan memulai pencarian dari `graphify-out/GRAPH_REPORT.md`. Setelah ACC, §4 file ini dipindah ke `CLAUDE.md` | P1 | `[ACC] Yosua 2026-11-03` → **SELESAI** `055593d`, `d2bc4f6`: `AGENTS.md` dan `CLAUDE.md` §7.3 |
| LP-15 | 2026-11-03 | AI (Claude) a.p. Yosua | Bayu | `modules/inventaris` (ruangan), `SPRINT_PLAN.md` H5-H7 | Tabel `ruangan` milik modul Inventaris (Bayu, H7), tetapi sudah dibutuhkan `rombel.id_ruangan` (Delta D6) di modul Kelas/Rombel H5, lalu di jadwal dan ruang ujian. Graph menempatkan `ruangan` satu komunitas dengan tabel inventaris, terpisah dari kelas dan jadwal yang memakainya | Majukan CRUD `/inventaris/ruangan` (+ ADM-33 bagian ruangan) ke H4-H5. Sisa Inventaris tetap H7. Perlu ACC karena mengubah `SPRINT_PLAN.md` | P1 | `[ACC] Yosua 2026-11-03` → **SELESAI** `d2bc4f6`: CRUD Ruangan dimajukan ke H4 (Bayu) di `SPRINT_PLAN.md`. Barik perlu tahu ADM-33 bagian ruangan ikut maju |
| LP-16 | 2026-11-03 | AI (Claude) a.p. Yosua | Barik | `packages/shared-types` × `apps/frontend` (belum ada) | `shared-types` dikompilasi ke CommonJS (`module: commonjs`). Vite tidak melakukan pre-bundle pada paket workspace yang di-link, sehingga import dari frontend berisiko gagal di browser (`exports is not defined`). Belum teruji karena `apps/frontend` belum ada | Saat scaffold frontend, uji `import { JENJANG_LIST } from '@siakad/shared-types'` di `vite dev` **dan** `vite build`. Jika gagal: `optimizeDeps.include: ['@siakad/shared-types']`, atau tambah build ESM kedua di `shared-types` | P1 | `[ACC] Yosua 2026-11-03` → **DITUNDA**: tidak bisa diuji sebelum `apps/frontend` ada. Dikerjakan Barik saat scaffold |
| LP-17 | 2026-11-03 | AI (Claude) a.p. Yosua | Yosua | `CLAUDE.md` §1, `deploy/docker/*` | Node 20 sudah lewat masa dukungan (April 2026, `DEPLOYMENT.md` §3.2), tetapi `CLAUDE.md` mengunci Node 20. Laptop Yosua memakai v20.20.2 | Keputusan Yosua: tetap di 20 sampai H21 (risiko rendah untuk tugas besar), atau pindah ke 22 LTS sekarang, sebelum ada kode modul. Jangan pindah di tengah sprint | P2 | `[ACC] Yosua 2026-11-03` → **KEPUTUSAN:** tetap Node 20 sampai H21, dengan batas bawah 20.19 (lihat LP-25). Tidak ada perubahan Dockerfile |
| LP-18 | 2026-11-03 | AI (Claude) a.p. Yosua | Nabil (pemilik repo) | Visibilitas repo GitHub | **Dicek 2026-11-03:** repo masih `public` (T7). Rencana seed memuat NIK dan penghasilan orang tua. Graph graphify yang di-push hanya berisi turunan dokumen yang sudah publik, jadi tidak menambah kebocoran | Jadikan private sebelum ada file seed, atau tegakkan "seed hanya dummy" lewat review `database/seeds/` | P1 | `[ACC] Yosua 2026-11-03`. **Tindakan Nabil** (pemilik repo): GitHub → Settings → Danger Zone → Change visibility → Private. Tidak bisa dari sini |
| LP-19 | 2026-11-03 | AI (Claude) a.p. Yosua | Yosua | `graphify-out/`, `.gitignore`, `.gitattributes` | `graphify-out/` belum dibagikan, sehingga AI tiap anggota harus membaca ulang seluruh dokumen (±70 ribu kata). File lokalnya memuat path absolut laptop Yosua (`.graphify_python`, `.graphify_root`) dan cache | **Diterapkan atas permintaan langsung Yosua.** Yang di-commit: `graph.json`, `graph.html`, `GRAPH_REPORT.md`, `manifest.json` (berbasis hash, portable), `.graphify_labels.json`. Yang di-ignore: cache, path lokal, `cost.json`. Di `.gitattributes`, `graphify-out/**` ditandai `-diff linguist-generated`. Aturan: hanya Yosua yang meng-commit `graphify-out/`, setelah merge ke `main` (§5.6) | P1 | `[ACC]` Yosua 2026-11-03 → **SELESAI** `97ab6f2` |
| LP-20 | 2026-11-03 | AI (Claude) a.p. Yosua | Nabil | Strategi merge PR | `SPRINT_PLAN.md` §4 menghitung kontribusi dengan `git shortlog -sne --no-merges main`. **Squash merge** meleburkan semua commit sebuah PR menjadi satu, sehingga jumlah commit anggota turun jauh di bawah target minimum | Pakai **"Create a merge commit"** (commit asli dan penulisnya tetap). Matikan opsi squash di pengaturan repo | P1 | `[ACC] Yosua 2026-11-03`. **Tindakan Nabil:** Settings → General → Pull Requests → matikan "Allow squash merging" dan "Allow rebase merging". Tidak bisa dari sini |
| LP-21 | 2026-11-03 | AI (Claude) a.p. Yosua | Yosua | `CLAUDE.md` §2.1 | Masih tertulis "48 model x 5 jenjang = 240", padahal tabel jenjang sekarang 55 (USL-001). Sudah tercatat sebagai butir terbuka di `docs/usulan.md` | Ganti menjadi "55 model x 5 = 275" dalam PR yang sama dengan LP-05 | P2 | `[ACC] Yosua 2026-11-03` → **SELESAI**: "55 model x 5 jenjang, 275 model" di `CLAUDE.md` §2.1 |
| LP-22 | 2026-11-03 | AI (Claude) a.p. Yosua | Anggota pertama yang menjalankan | `docker-compose.dev.yml`, `deploy/dev/init-databases.sql` | Menurut `PANDUAN_INSTALASI_LOKAL.pdf`, compose belum pernah dijalankan. Audit ini hanya memvalidasi sintaks (`docker compose config` lulus), karena daemon Docker di laptop Yosua sedang mati | Anggota pertama yang menjalankan §5.1 langkah 3 melapor hasil `docker compose ps` (keduanya `healthy`) dan `psql -l` (ada `siakad_authoring`) di baris ini | P1 | `[ACC] Yosua 2026-11-03` → **SELESAI, DIUJI 2026-11-03:** PostgreSQL 16.15, `siakad_dev` dan `siakad_authoring` ada, Redis `PONG`, `/health` 200 dengan DB nyata. Ini eksekusi pertama `docker-compose.dev.yml` |
| LP-23 | 2026-11-03 | AI (Claude) a.p. Yosua | Semua | Pola transaksi di service | `TenantPrisma.db` adalah getter. Di dalam `$transaction(async (tx) => …)`, AI sering tetap memanggil `this.tenant.db.x`, sehingga query itu berjalan di luar transaksi dan `FOR UPDATE` tidak melindungi apa pun. Kompilator tidak menangkap kesalahan ini | Aturan AI no. 9 (§4). Reviewer mencari `this.tenant.db` di dalam blok `$transaction` | P1 | `[ACC] Yosua 2026-11-03` → **SELESAI** `d2bc4f6`: aturan no. 9 di `CLAUDE.md` §7.3. Penegakan otomatis belum ada, jadi tetap diperiksa reviewer |
| LP-24 | 2026-11-03 | AI (Claude) a.p. Yosua | Yosua, Nabil | `LOG_PERBAIKAN.md` × `docs/usulan.md` | `CLAUDE.md` §6 menyatakan semua usulan ditulis di `docs/usulan.md`. File ini menjadi register kedua, sehingga ada risiko satu usulan tercatat di dua tempat dengan status berbeda | Pilih salah satu. **(a)** Usulan baru tetap di `usulan.md`, dan file ini hanya untuk temuan audit dan teknis (bug build, konfigurasi, risiko). **(b)** Status `[ACC]` di file ini setara ACC §6. Rekomendasi: **(a)**, karena entri bertanda "butuh ACC kontrak" disalin ke `usulan.md` saat di-ACC | P0 | `[ACC] Yosua 2026-11-03` → **SELESAI** `d2bc4f6`: opsi (a). `CLAUDE.md` §6 menyatakan file ini hanya untuk temuan audit dan teknis |
| LP-25 | 2026-11-03 | AI (Claude) a.p. Yosua | Yosua | `package.json` (engines), `apps/backend/jest.config.js`, `.github/workflows/ci.yml`, `docs/DEPLOYMENT.md` §3.2 | **Ditemukan saat memasang Jest:** `@nestjs/common` 12 dikirim sebagai **ESM** (`"type": "module"`), sedangkan backend dikompilasi ke CommonJS. Aplikasi tetap jalan karena Node memuatnya lewat `require(esm)`, yang baru tanpa flag mulai **Node 20.19**. Node 20.0-20.18 gagal saat start. Jest memuat CommonJS dan menolak paket ESM (`Must use import to load ES Module`), jadi konfigurasi Jest bawaan tidak bisa dipakai. `DEPLOYMENT.md` mengklaim uji pada "NestJS 10", padahal repo memakai 12 | `engines.node` dinaikkan ke `>=20.19`. Jest dijalankan dalam mode ESM (`node --experimental-vm-modules`, `ts-jest useESM`). `CLAUDE.md` §1 mencatat batas bawah. Dockerfile `node:20-bookworm-slim` dan CI `setup-node 20` mengambil rilis 20.x terbaru sehingga sudah memenuhi. Laptop anggota dengan Node 20 lama harus `nvm install 20` ulang | P1 | `[ACC] Yosua 2026-11-03` → **SELESAI** `bce4dde`, `d2bc4f6` |

### 2.1. Templat entri baru

```markdown
| LP-NN | YYYY-MM-DD | Nama (atau "AI <tool> a.p. <nama>") | PIC | path/berkas | Masalah + bukti (perintah/error) | Solusi konkret | P0/P1/P2 | `[PENDING]` |
```

### 2.2. Yang masih terbuka setelah penerapan

| Tindakan | Pelaku | Alasan tidak bisa dikerjakan di sini |
|----------|--------|--------------------------------------|
| PR berurutan ke `main` (LP-01) | Yosua | Butuh `git push`, yang tidak dilakukan tanpa permintaan eksplisit. Merge ke `main` sudah dicek bersih |
| Branch protection `main` dengan check `verify` (LP-03) | Nabil (pemilik repo) | Pengaturan GitHub, butuh hak pemilik |
| Repo jadi private (LP-18) | Nabil | Pengaturan GitHub |
| Matikan squash merge (LP-20) | Nabil | Pengaturan GitHub |
| Akun GitHub Barik di `CODEOWNERS` (LP-03) | Barik | Akunnya belum diberikan |
| Uji `shared-types` (CommonJS) dari Vite (LP-16) | Barik | `apps/frontend` belum ada |
| 15 + 55 model Prisma, migrasi, `database/sql/` (LP-08) | Vasha | Pekerjaan H2-H3 |
| `AuthModule`, R2 `StorageService`, producer BullMQ (LP-07) | Yosua | H3, H5, H10. Antarmukanya sudah ada |
| `/graphify . --update` dan commit `graphify-out/` | Yosua | Setelah semua PR di atas masuk `main` (LP-19) |

### 2.3. Bukti penerapan (2026-11-03)

| Uji | Hasil |
|-----|-------|
| Clone bersih `fix/audit-lp-fondasi`, `pnpm install --frozen-lockfile`, lalu `pnpm -r typecheck`, `pnpm lint`, `pnpm test`, `pnpm -r build` tanpa bootstrap | Semua lulus. Sebelumnya `TS2307` |
| 5 suite, 11 tes | Lulus |
| Pelanggaran sengaja: siklus `a`↔`b`, `penilaian`→`rapor`, `audit`→`rapor`, tipe `any` | Keempatnya ditolak ESLint. File uji dihapus |
| Boot `node dist/main.js` tanpa `DATABASE_URL` | Pesan menyebut `DATABASE_URL` |
| Boot dengan env, `curl -H "X-Jenjang: XX"`, `curl /health` dengan `Origin` | 400 envelope, CORS `Access-Control-Allow-Origin` terisi, 0 peringatan route |
| `docker compose up -d`, `/health` dengan PostgreSQL nyata | `healthy`, `200 {"status":"up"}` |
| `database/scripts/deploy.mjs` | 6 schema terbentuk. Password berisi `"` dan `$()` gagal bersih dengan `P1000`, tidak merusak perintah |

---

## 3. Execution Roadmap

### 3.1. Fase dan urutan dependensi

Hari mengikuti `SPRINT_PLAN.md` (H1-H21). Tabel ini **tidak mengubah** pembagian tugas di sana. Isinya adalah urutan yang harus dipatuhi agar pekerjaan paralel tidak saling merusak. Perubahan jadwal yang diusulkan hanya LP-15.

| Fase | Hari | Pekerjaan (PIC) | Syarat masuk | Yang dibekukan di akhir fase (kontrak) |
|------|------|-----------------|--------------|----------------------------------------|
| **0. Rumah bersih** | H1 | Merge stack branch ke `main` (Yosua, LP-01). Script `bootstrap` (LP-02), CI + branch protection + CODEOWNERS (LP-03). Semua anggota menjalankan §5.1 sampai lulus | — | `main` bisa di-clone dan di-build dari nol |
| **1. Fondasi** | H1-H3 | **Vasha:** 15 model yayasan dulu, lalu 55 jenjang, `deploy.mjs`, migrasi awal, `05_constraints`, `90_fk_yayasan`. **Yosua:** antarmuka shared kernel (H1-H2), lalu Auth/Users/RBAC dengan guard global aktif (H3). **Bayu:** struktur `shared-types` per modul (LP-09), Swagger, data dummy. **Barik:** scaffold `apps/frontend`, api-client, MSW, uji LP-16. **Nabil:** kerangka `apps/backend/test` | Fase 0 | Nama tabel dan kolom (Prisma), `AuthUser`, signature `AuditService`, `StorageService`, dan producer queue. **G1** |
| **2. Master** | H4-H5 | Siswa, Orang Tua (Yosua). Guru, Staf, **Ruangan** (Bayu, LP-15). Tahun Ajaran/Semester, Kelas/Rombel, Storage R2 (Yosua). Layar master (Barik) | G1 + tipe `shared-types` modulnya sudah ada | Tipe payload master di `shared-types`. **G2** |
| **3. Operasional** | H6-H7 | Kurikulum/TP + pengampu (Yosua), Absensi, PPDB (Yosua). Perpustakaan, Inventaris aset, Arsip (Bayu). `15_jadwal.sql` (Vasha) | Tabel modul lolos `pnpm db:deploy` | **G3** |
| **4. Keuangan & Ujian** | H8-H10 | Keuangan, Kasir, `modules/ujian` (kartu, sesi, jadwal ujian, ruang, penempatan) (Yosua). `modules/jadwal` (slot jam, jadwal pelajaran, `/jadwal/saya`), Pengaduan (Bayu). `10_kasir_kartu.sql` (Vasha) | Pengampu (F3) dan Ruangan (F2) sudah ada | **G4** |
| **5. Nilai, Rapor, Surat, PDF** | H11-H14 | Penilaian, Rapor, alur PDF, `pdf-worker` (Yosua). Surat, verifikasi QR (Bayu). `20_rapor`, `30_lock_guard`, `40_ttd_pdf` (Vasha) | Kurikulum + bobot (F3), Storage + Queue (F1-F2) | **G5**, feature freeze |
| **6. Uji & Deploy** | H15-H21 | Sesuai `SPRINT_PLAN.md` Minggu 3 dan `DEPLOYMENT.md` | G5 | G6-G8 |

**Aturan antar-fase:** pekerjaan fase berikutnya boleh dimulai dengan stub/mock, tetapi **tidak boleh di-merge** sebelum yang dibekukan di fase sebelumnya sudah ada di `main`.

### 3.2. Lapisan modul backend (anti circular dependency)

```text
L0  common/  prisma/  @siakad/shared-types        ← tidak meng-import apa pun dari modules/
L1  modules/{auth, user, storage, audit, queue, config, health}   ← shared kernel, boleh @Global
L2  modules/<fitur>                                ← boleh inject L0 + L1 saja
```

| Boleh | Tidak boleh |
|-------|-------------|
| `this.tenant.db.<tabel modul lain>.findMany()` untuk membaca | Inject `SiswaService` ke `RaporService` (fitur → fitur) |
| Menulis ke tabel modul lain lewat fungsi SQL (`sp_*`), mis. PPDB finalisasi → `users` + `siswa` | `forwardRef(() => XModule)` dalam bentuk apa pun |
| Helper murni tanpa state di `common/` jika dipakai ≥ 2 modul | `imports: [XModule]` dari modul fitur lain |
| Event satu arah lewat queue (L1) jika benar-benar perlu | Modul L1 meng-import modul L2 |

Pengecekan: `GRAPH_REPORT.md` bagian "Import Cycles" setelah `/graphify . --update`, dan `import/no-cycle` setelah LP-04 di-ACC.

### 3.3. Peta kanonik modul

> **Versi yang berlaku: `CLAUDE.md` §7.2.** Tabel di bawah salinan saat audit. Jika berbeda, `CLAUDE.md` menang.

| Folder `src/modules/` | Prefix route | Pemilik | Membaca tabel milik (read-only) |
|-----------------------|--------------|---------|---------------------------------|
| `auth` | `/auth` | Yosua | `users`, `refresh_tokens` |
| `user` | `/users`, `/audit-log`, `/yayasan`, `/unit-jenjang` | Yosua | — |
| `storage`, `audit`, `queue`, `health` | `/health` | Yosua | — |
| `ppdb` | `/ppdb` | Yosua | `users` (finalisasi lewat SQL) |
| `siswa` | `/siswa`, `/orang-tua`, `/ortu`, `/dashboard` | Yosua | `rombel`, `penempatan_siswa` |
| `guru` | `/guru`, `/staf`, `/pegawai` | Bayu | `user_jenjang_access` |
| `kelas` | `/tahun-ajaran`, `/semester`, `/kelas`, `/rombel` | Yosua | `ruangan` |
| `kurikulum` | `/mapel`, `/pengampu`, `/lingkup-materi`, `/tp`, `/bobot-nilai` | Yosua | `guru`, `rombel` |
| `penilaian` | `/penilaian` | Yosua | `pengampu_mapel`, `tujuan_pembelajaran` |
| `rapor` | `/rapor`, `/pkl`, `/ukk` | Yosua | tabel penilaian, `rekap_absensi_bulanan` |
| `keuangan` | `/keuangan`, `/kasir` | Yosua | `siswa`, `semester` |
| `ujian` | `/ujian` (kartu, periode, sesi, jadwal, ruang, penempatan, pengawas) | Yosua | `tagihan_spp` (lewat `fn_evaluasi_kartu`), `ruangan` |
| `jadwal` | `/jadwal` | Bayu | `pengampu_mapel`, `ruangan`, `periode_ujian` (untuk `info_ujian`) |
| `absensi` | `/absensi` | Yosua | `rombel`, `pengampu_mapel` |
| `surat` | `/surat`, `/verifikasi` | Bayu | `siswa` |
| `arsip` | `/arsip` | Bayu | — |
| `perpustakaan` | `/perpustakaan` | Bayu | `siswa` |
| `inventaris` | `/inventaris` (termasuk `ruangan`) | Bayu | — |
| `pengaduan` | `/pengaduan` | Bayu | `siswa`, `orang_tua` |
| `scheduler` | — (job BullMQ) | Yosua | semua, lewat `manager.jenjang(j)` |

### 3.4. File hotspot (sering bentrok) dan pemiliknya

| File | Pemilik tunggal | Anggota lain |
|------|-----------------|--------------|
| `database/prisma/*/schema.prisma`, `database/sql/**`, `migrations/` | Vasha | Minta lewat issue atau usulan, jangan edit sendiri |
| `apps/backend/src/{common,prisma}/**`, `app.module.ts` | Yosua | Tambah 1 baris import modul (urut abjad), tidak boleh mengubah bagian lain |
| `packages/shared-types/src/index.ts` | Yosua | Hanya menambah `export * from './<modul>'`. Isi tipe di `src/<modul>.ts` milik pemilik modul |
| `pnpm-lock.yaml` | — | Jangan diselesaikan manual saat konflik (§5.5) |
| `graphify-out/**` | Yosua | Jangan di-commit (§5.6) |
| `CLAUDE.md`, `docs/*.md` sumber kebenaran, `SPRINT_PLAN.md` | Yosua/Nabil (ACC) | Lewat `docs/usulan.md` |

---

## 4. AI System Rules (wajib untuk AI semua anggota)

> **Versi yang berlaku: `CLAUDE.md` §7.3** (juga ditunjuk `AGENTS.md`). Salinan di bawah dibekukan pada 2026-11-03. Jika berbeda, `CLAUDE.md` menang.

Tempel blok ini di awal sesi AI apa pun (Claude Code membaca `CLAUDE.md` otomatis, tetapi blok ini tetap berlaku).

```text
Kamu bekerja di monorepo SIAKAD-BINTAR v3.0 (NestJS 12 + Prisma 6 + TypeScript strict + pnpm).
Sebelum menulis kode: baca CLAUDE.md, lalu LOG_PERBAIKAN.md §3-§4. Cari konteks lewat
graphify-out/GRAPH_REPORT.md atau `/graphify query "<pertanyaan>"` sebelum membuka banyak file.
Bagian dokumen yang bertanda USANG tidak boleh diterapkan. Saya mengerjakan modul: <nama modul>.
```

1. **Hanya sentuh folder modul milikmu** (§3.3, §3.4). Jika harus mengubah file milik orang lain, berhenti dan tulis permintaannya, jangan diedit.
2. **Tiru pola `CLAUDE.md` §3 persis:** `<modul>.module.ts`, `<modul>.controller.ts`, `<modul>.service.ts`, `<modul>.dto.ts`, nama file `kebab-case`, class `PascalCase`, field DTO/JSON `snake_case`.
3. **Setiap route punya `@Roles(...)` atau `@Public()`.** Route data jenjang wajib `@JenjangScope()` di level class.
4. **Akses DB hanya lewat `TenantPrisma`** (`this.tenant.db`, `this.tenant.yayasan`). Dilarang `new PrismaClient()`, `SET search_path`, `$executeRawUnsafe`, dan `@@schema`.
5. **Dilarang inject service modul fitur lain dan dilarang `forwardRef`** (§3.2). Baca tabel modul lain lewat Prisma.
6. **Response:** kembalikan data, `ok(data, pesan)`, atau `paged(...)`. Jangan membuat envelope sendiri. Error: lempar `HttpException` bawaan Nest, atau biarkan kode `BT4xx` dari SQL lewat ke filter.
7. **Tipe kontrak** (enum, payload request/response) ditulis di `packages/shared-types/src/<modul>.ts`, diimpor dari `@siakad/shared-types`. Jangan mendefinisikan ulang `Jenjang`, `Role`, atau `ApiResponse`.
8. **Uang, status kartu, `is_locked`, `sisa_tagihan`, dan `status_akses` hanya diubah lewat fungsi SQL di `database/sql`.** Jangan `update` langsung.
9. **Di dalam `$transaction(async (tx) => …)` gunakan `tx` saja,** jangan `this.tenant.db`. Cek `is_locked` dengan `SELECT … FOR UPDATE` di dalam transaksi. Tidak ada `await` HTTP, R2, atau queue di dalam transaksi.
10. **Raw SQL:** pakai tagged template `$queryRaw\`…\``, cast parameter (`${id}::uuid`), dan pakai `$executeRaw` untuk fungsi `RETURNS void`.
11. **Kepemilikan data diperiksa di service** (guru = pengampu, siswa/ortu = datanya sendiri). Jangan percaya `id_siswa` dari payload SIS/ORT.
12. **Tulis `audit_log` lewat `AuditService.log(tx, …)`** untuk nilai, keuangan, dispensasi, dan lock. Jangan mencatat password, token, atau NIK.
13. **Dilarang:** `any` (kecuali dengan komentar alasan), `// @ts-ignore`, `@ts-expect-error` tanpa alasan, menonaktifkan `strict`, `@Cron`, Multer memory storage, dan library baru tanpa ACC.
14. **Kompilasi adalah gerbang.** Sebelum menyatakan selesai, jalankan `pnpm -r typecheck` dan `pnpm -r build`. Perbaiki error dari akarnya, jangan dibungkam.
15. **Jangan mengubah** `CLAUDE.md`, `docs/*.md` sumber kebenaran, `SPRINT_PLAN.md`, atau kontrak API. Tulis usulannya di `docs/usulan.md`.
16. **Jangan commit:** `.env`, `apps/backend/src/generated/`, `dist/`, data siswa asli, `graphify-out/`.
17. **Commit** Conventional Commits berbahasa Indonesia (`feat(siswa): …`), dibuat dari identitas Git anggota sendiri. Tanpa trailer `Co-Authored-By` AI.
18. **Jika ragu** soal kontrak, nama kolom, atau aturan bisnis: tanyakan, jangan menebak. Catat sebagai `GAP-xx` atau entri baru di §2.

---

## 5. SOP Git + Docker Anti-Error

Perintah di bawah ditulis untuk PowerShell di Windows 11 dan berlaku sama di Git Bash. Satu baris = satu perintah (Windows PowerShell 5.1 tidak mendukung `&&`).

### 5.1. Sekali di awal (setelah `PANDUAN_INSTALASI_LOKAL.pdf` langkah 1-9)

```powershell
git switch main
git pull --ff-only
pnpm install --frozen-lockfile
pnpm bootstrap                   # build shared-types + generate Prisma client. Wajib setelah clone dan setelah pull yang mengubah schema.prisma/shared-types
pnpm -r typecheck
pnpm lint
pnpm test
pnpm -r build
```

Urutan ini **teruji lulus di clone bersih** pada 2026-11-03. `typecheck`, `test`, dan `build` backend juga menyiapkan dependensinya sendiri, jadi lolos walau `pnpm bootstrap` terlewat. Butuh **Node ≥ 20.19** (LP-25): cek `node -v`.

Docker (PostgreSQL 16 + Redis 7):

```powershell
docker compose up -d
docker compose ps                                   # keduanya harus "healthy"
docker compose exec postgres psql -U siakad -l      # harus ada siakad_dev DAN siakad_authoring
```

### 5.2. Setiap mulai tugas baru

```powershell
git switch main
git restore graphify-out                 # buang perubahan graph lokal agar pull tidak bentrok
git pull --ff-only
pnpm install --frozen-lockfile
pnpm bootstrap
docker compose up -d
git switch -c feat/<modul>-<ringkas>     # mis. feat/perpustakaan-sirkulasi
```

- **Satu branch = satu modul atau satu perubahan.** Jangan menumpuk branch di atas branch teman.
- Jika `git pull --ff-only` menolak, berarti ada commit lokal di `main`. Pindahkan ke branch: `git switch -c feat/<x>`, lalu `git switch main` dan `git reset --hard origin/main`. Lakukan ini **hanya** jika yakin commit-nya sudah ada di branch baru.

### 5.3. Selama mengerjakan

- Commit kecil dan bermakna: `git add <file>` per file, **jangan `git add .`** tanpa membaca `git status`.
- Minta AI mencari lewat graph dulu: `/graphify query "<pertanyaan>"` (hemat token dibanding membuka belasan dokumen).
- Sinkron dengan `main` minimal sekali sehari, terutama saat orang lain baru merge fondasi:

```powershell
git fetch origin
git rebase origin/main          # branch pribadi yang belum di-review boleh di-rebase
pnpm install --frozen-lockfile
```

### 5.4. Sebelum push (wajib, berurutan)

```powershell
git fetch origin
git rebase origin/main
pnpm install --frozen-lockfile
pnpm bootstrap
pnpm -r typecheck                # HARUS lulus
pnpm -r build                    # HARUS lulus
pnpm lint                        # HARUS lulus (ESLint: siklus, batas modul, any)
pnpm test                        # HARUS lulus
```

Jika menyentuh `database/` (Vasha), uji di database kosong:

```powershell
docker compose down -v           # HAPUS seluruh data lokal. Hanya di laptop sendiri
docker compose up -d
node --env-file=.env database/scripts/deploy.mjs   # atau pnpm db:deploy dengan DATABASE_URL terisi
```

Uji asap backend:

```powershell
pnpm --filter @siakad/backend build
pnpm --filter @siakad/backend start:dev        # membaca ../../.env
curl http://localhost:3000/api/v1/health          # {"success":true,...,"status":"up"}
```

Periksa sebelum push: `git status` tidak memuat `.env`, `src/generated/`, `dist/`, atau `graphify-out/`.

### 5.5. Push dan Pull Request

```powershell
git push -u origin feat/<modul>-<ringkas>
```

1. Buka PR ke `main` di GitHub. Judul memakai format Conventional Commit.
2. Isi deskripsi: apa yang berubah, cara mengujinya, entri LP/USL/GAP terkait, dan tangkapan hasil `pnpm -r build`.
3. Reviewer sesuai `SPRINT_PLAN.md` §4 (Vasha ↔ Yosua, Yosua ↔ Bayu, Barik ↔ Nabil). Perubahan kontrak: mention Barik.
4. Merge dengan **"Create a merge commit"** (LP-20), setelah CI hijau dan 1 approve.
5. Setelah merge: hapus branch, lalu `git switch main` dan `git pull --ff-only`.

**Menyelesaikan konflik:**

| File | Cara |
|------|------|
| `pnpm-lock.yaml` | `git checkout origin/main -- pnpm-lock.yaml`, lalu `pnpm install` (menambahkan dependensi branch-mu kembali), lalu `git add pnpm-lock.yaml`. Jangan diedit manual |
| `shared-types/src/index.ts`, `app.module.ts` | Pertahankan **kedua** baris import, urutkan abjad |
| `schema.prisma`, `migrations/` | `git rebase --abort`, hubungi Vasha |
| `graphify-out/**` | `git checkout origin/main -- graphify-out`. Jangan di-regenerate di branch fitur |

Saat `git rebase`, arti `--ours` dan `--theirs` terbalik dibanding `git merge`. Karena itu tabel di atas memakai `origin/main` secara eksplisit.
| Lainnya | Selesaikan, lalu ulangi seluruh §5.4 sebelum `git rebase --continue` |

**Dilarang:** `git push --force` ke `main` atau ke branch orang lain (untuk branch sendiri pakai `--force-with-lease`), `--no-verify`, commit langsung ke `main`, dan `docker compose down -v` di server.

### 5.6. Graph graphify bersama

- `graphify-out/graph.json`, `graph.html`, dan `GRAPH_REPORT.md` ada di repo. Buka `graph.html` di browser untuk melihat relasi file secara visual.
- AI anggota membaca `GRAPH_REPORT.md` atau menjalankan `/graphify query "…"` (butuh graphify terpasang: `uv tool install graphifyy` atau `pip install graphifyy`).
- **Hanya Yosua** yang menjalankan `/graphify . --update` dan meng-commit `graphify-out/`, setelah merge besar ke `main` (`SPRINT_PLAN.md` §4). Anggota lain boleh update di laptopnya sendiri, tetapi tidak di-commit, dan dibuang dengan `git restore graphify-out` sebelum pull.
