// Cukup agar PrismaManager bisa dibuat. Client Prisma tidak terhubung ke DB sampai ada query.
process.env.DATABASE_URL ??= 'postgresql://siakad:siakad_dev@localhost:5432/siakad_dev';
// Rahasia khusus test (>= 32 karakter). Bukan rahasia sungguhan.
process.env.JWT_ACCESS_SECRET ??= 'test-access-secret-test-access-secret-0123';
process.env.JWT_REFRESH_SECRET ??= 'test-refresh-secret-test-refresh-secret-0123';
