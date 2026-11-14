import type { ConnectionOptions } from 'bullmq';

export const ANTREAN_PDF_RENDER = 'pdf-render';

/** Isi job `pdf-render` (sama dengan `PdfRenderJob` di backend, modules/queue). Worker tidak punya akses DB dan tidak punya rahasia HMAC. */
export interface PdfRenderJob {
  id_storage: string;
  jenjang: string;
  nama_berkas: string;
  html: string;
}

/** `redis://[:sandi@]host[:port][/db]` menjadi opsi koneksi BullMQ. Null bila URL kosong atau tidak sah. */
export function opsiRedis(url: string | undefined): ConnectionOptions | null {
  if (!url?.trim()) return null;
  let u: URL;
  try {
    u = new URL(url);
  } catch {
    return null;
  }
  if (u.protocol !== 'redis:' && u.protocol !== 'rediss:') return null;
  const db = u.pathname.length > 1 ? Number(u.pathname.slice(1)) : 0;
  return {
    host: u.hostname,
    port: u.port ? Number(u.port) : 6379,
    ...(u.password ? { password: decodeURIComponent(u.password) } : {}),
    ...(u.username ? { username: decodeURIComponent(u.username) } : {}),
    ...(Number.isInteger(db) ? { db } : {}),
    ...(u.protocol === 'rediss:' ? { tls: {} } : {}),
    // Worker BullMQ menunggu job tanpa batas: batas percobaan per perintah harus dimatikan.
    maxRetriesPerRequest: null,
  };
}

/** Memeriksa bentuk job sebelum dirender: job rusak tidak boleh membuat Chromium membuka halaman acak. */
export function jobSah(data: unknown): data is PdfRenderJob {
  if (!data || typeof data !== 'object') return false;
  const d = data as Record<string, unknown>;
  return (
    typeof d.id_storage === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(d.id_storage) &&
    typeof d.html === 'string' && d.html.length > 0 && d.html.length <= 5_000_000 &&
    typeof d.jenjang === 'string' && typeof d.nama_berkas === 'string'
  );
}
