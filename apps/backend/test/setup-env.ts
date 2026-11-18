// Cukup agar PrismaManager bisa dibuat. Client Prisma tidak terhubung ke DB sampai ada query.
process.env.DATABASE_URL ??= 'postgresql://siakad:siakad_dev@localhost:5432/siakad_dev';
// Rahasia khusus test (>= 32 karakter). Bukan rahasia sungguhan.
process.env.JWT_ACCESS_SECRET ??= 'test-access-secret-test-access-secret-0123';
process.env.JWT_REFRESH_SECRET ??= 'test-refresh-secret-test-refresh-secret-0123';
// Uji e2e memakai token palsu tanpa baris `users` dan tanpa database, jadi pemeriksaan status akun di JwtAuthGuard (BUG-043) dimatikan
// di sini. Saklar ini hanya dihormati saat NODE_ENV=test (Jest), jadi tidak bisa mematikan pemeriksaan di produksi.
process.env.STATUS_AKUN_CEK ??= 'off';
