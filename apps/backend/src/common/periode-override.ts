/**
 * K-13 (BUG-117): meneruskan alasan koreksi admin (3-500 karakter) ke transaksi PostgreSQL (`app.alasan_override_periode`) agar
 * `fn_cek_periode_input` (25_periode_input.sql) mengizinkan penulisan di luar periode input yang ditutup dan mencatat `OVERRIDE_PERIODE`
 * ke `schema_yayasan.audit_log`.
 */
export async function pasangAlasanOverridePeriode(
  tx: { $executeRaw?: (strings: TemplateStringsArray, ...values: unknown[]) => Promise<unknown> },
  alasan?: string | null,
): Promise<void> {
  const bersih = alasan?.trim();
  if (!bersih || !tx.$executeRaw) return;
  await tx.$executeRaw`SELECT set_config('app.alasan_override_periode', ${bersih}, true)`;
}
