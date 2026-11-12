import type { AxiosRequestConfig } from 'axios';
import { useEffect, useRef } from 'react';

/** Nama header yang diwajibkan `POST /kasir/pembayaran` (API_AND_DB_LOGIC.md §1.2). Sudah ada di `allowedHeaders` CORS backend. */
export const HEADER_IDEMPOTENCY = 'Idempotency-Key';

/** UUID v4. `crypto.randomUUID` hanya ada di konteks aman (HTTPS atau localhost): komputer kasir di jaringan lokal tanpa HTTPS memakai cadangan. */
export function buatIdempotencyKey(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') return crypto.randomUUID();
  const b = crypto.getRandomValues(new Uint8Array(16));
  b[6] = (b[6] & 0x0f) | 0x40;
  b[8] = (b[8] & 0x3f) | 0x80;
  const h = [...b].map((x) => x.toString(16).padStart(2, '0')).join('');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

/** Opsi axios yang memasang header Idempotency-Key: `kirim('/kasir/pembayaran', body, opsiIdempotency(key))`. */
export const opsiIdempotency = (key: string): AxiosRequestConfig => ({ headers: { [HEADER_IDEMPOTENCY]: key } });

/**
 * Penyimpan satu key per percobaan bayar (PLAN frontend §7.11). Murni, tanpa React, supaya bisa diuji.
 * - `ambil()` mengembalikan key yang sama untuk setiap percobaan ulang (timeout, jaringan putus).
 * - `ganti()` membuat key baru: panggil hanya setelah pembayaran berhasil atau dialog ditutup.
 */
export function buatPenyimpanKey(buat: () => string = buatIdempotencyKey) {
  let key: string | null = null;
  return {
    ambil(): string {
      key ??= buat();
      return key;
    },
    ganti(): void {
      key = null;
    },
  };
}

export type PenyimpanKey = ReturnType<typeof buatPenyimpanKey>;

/**
 * Key untuk satu dialog konfirmasi bayar. Dibuat saat dialog dibuka (`terbuka` menjadi true), dipakai ulang selama dialog
 * terbuka, dan dibuang saat dialog ditutup. Setelah pembayaran berhasil, panggil `ganti()` bila dialog tetap terbuka
 * (mis. "Bayar tagihan lain"): jangan memakai key lama untuk pembayaran yang berbeda.
 * Jangan membuat key baru di setiap klik "Bayar": itu membuat percobaan ulang tampak sebagai pembayaran baru.
 */
export function useIdempotencyKey(terbuka: boolean): PenyimpanKey {
  const penyimpan = useRef<PenyimpanKey>(null);
  penyimpan.current ??= buatPenyimpanKey();

  useEffect(() => {
    if (terbuka) penyimpan.current?.ambil();
    else penyimpan.current?.ganti();
  }, [terbuka]);

  return penyimpan.current;
}
