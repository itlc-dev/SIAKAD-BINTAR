# Landing Page & CMS Profil Yayasan Pendidikan Bina Taruna

Repositori mandiri untuk situs profil publik statis dan Content Management System (CMS) Yayasan Pendidikan Bina Taruna (SD, SMP, MTs, SMA, SMK-TR, SMK-BM), terisolasi penuh dari SIAKAD-BINTAR sesuai keputusan arsitektur USL-013.

## Arsitektur Singkat

- `packages/cms-types`: Kontrak TypeScript bersama (enum, envelope API, payload).
- `database/`: Skema Prisma 6 PostgreSQL 16 (`bintar_cms`), migrasi, dan seed data contoh.
- `apps/api`: NestJS 12 REST API + Static Site Generator yang merender HTML statis ke `storage/site-dist/`.
- `apps/admin`: Admin Panel SPA (React 19 + Vite 8 + CoreUI React v5) mengikuti bahasa desain Bina Taruna (`tokens.css` tema Hijau Kalem + aksen per jenjang).
- `nginx/` & `docker-compose.yml`: Konfigurasi kontainer ringan (total anggaran <= 512 MB RAM).

Rincian isolasi dan anggaran sumber daya: [`docs/ARSITEKTUR_ISOLASI.md`](docs/ARSITEKTUR_ISOLASI.md).

## Menjalankan Secara Lokal

```bash
cp .env.example .env
docker compose up -d db
pnpm install
pnpm bootstrap
pnpm db:migrate
pnpm db:seed
pnpm site:build
```

Jalankan API & Admin SPA pada dua terminal:

```bash
pnpm --filter @bintar-cms/api start:dev
pnpm --filter @bintar-cms/admin dev
```

- Admin Panel CMS: `http://localhost:5175/admin/`
- Pratinjau Situs Statis: `http://localhost:3100/site/index.html`
- Swagger API (dev): `http://localhost:3100/api/docs`

### Akun Contoh Hasil Seed

| Username | Password | Peran |
|---|---|---|
| `superadmin` | `AdminCms123!` | Super Admin |
| `editor` | `EditorCms123!` | Editor Konten |
| `operator.sd` | `OperatorSd123!` | Operator Jenjang SD |
