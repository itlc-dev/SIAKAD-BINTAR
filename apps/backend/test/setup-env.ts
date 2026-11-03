// Cukup agar PrismaManager bisa dibuat. Client Prisma tidak terhubung ke DB sampai ada query.
process.env.DATABASE_URL ??= 'postgresql://siakad:siakad_dev@localhost:5432/siakad_dev';
