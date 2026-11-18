import { ValidateIf } from 'class-validator';

/**
 * Untuk kolom WAJIB (NOT NULL) pada PATCH: boleh tidak dikirim (`undefined` = tidak berubah), tetapi `null` ditolak 400 per field
 * oleh validator lain pada properti yang sama (`@IsString`, `@IsBoolean`, dst.).
 * `@IsOptional()` melewatkan `null` juga, sehingga kolom wajib bisa dikosongkan lewat API (BUG-037).
 * Kolom opsional (nullable) tetap memakai `@IsOptional()` supaya `null` berarti "kosongkan".
 */
export const WajibBilaAda = () => ValidateIf((_obj: unknown, v: unknown) => v !== undefined);
