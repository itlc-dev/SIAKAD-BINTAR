-- siakad_dev (dibuat oleh POSTGRES_DB) dipakai aplikasi, dengan FK lintas schema.
-- siakad_authoring khusus `prisma migrate dev`: Prisma menolak FK lintas schema (P4002). Lihat CLAUDE.md §2.5.
CREATE DATABASE siakad_authoring OWNER siakad;
