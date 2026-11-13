import { KOLOM_IMPOR_SISWA, KOLOM_WAJIB_IMPOR_SISWA, type DetailImpor, type ImportBarisGagal, type ImportBatch, type TerapkanImporResult } from '@siakad/shared-types';
import { http } from 'msw';
import { galat, ok, penggunaDari } from './auth';

/**
 * Mock `/import/batch` (BUG-007), mengikuti `import.controller.ts`: badan CSV mentah (`Content-Type: text/csv`, selain itu 415),
 * lalu `GET /import/batch/:id` (baris gagal), lalu `POST /import/batch/:id/terapkan` (hanya AJ). Hanya jenis SISWA.
 * Berkas dengan baris tanpa NISN menghasilkan baris gagal, supaya alur galat per baris bisa dicoba.
 */
const API = import.meta.env.VITE_API_BASE_URL;

interface Tersimpan { batch: ImportBatch; gagal: ImportBarisGagal[] }
const batchDb = new Map<string, Tersimpan>();

/** Pemisah dikenali dari header: `,` `;` atau tab (seperti backend). Parser sederhana, tanpa sel berkutip multibaris. */
function uraikan(teks: string): { header: string[]; baris: string[][] } {
  const garis = teks.replace(/^﻿/, '').split(/\r?\n/);
  const pemisah = [',', ';', '\t'].reduce((a, b) => ((garis[0] ?? '').split(b).length > (garis[0] ?? '').split(a).length ? b : a));
  const potong = (g: string) => g.split(pemisah).map((s) => s.trim().replace(/^"|"$/g, ''));
  const header = potong(garis[0] ?? '').map((h) => h.toLowerCase().replace(/[\s-]+/g, '_'));
  // `no_baris` = nomor baris fisik berkas (header = 1), baris kosong tetap dihitung (BUG-021).
  const baris = garis.slice(1).map((g, i) => ({ g, no: i + 2 })).filter((x) => x.g.trim() !== '').map((x) => [String(x.no), ...potong(x.g)]);
  return { header, baris };
}

export const importHandlers = [
  http.post(`${API}/import/batch`, async ({ request }) => {
    const pengguna = penggunaDari(request);
    if (!pengguna) return galat(401, 'Unauthorized');
    if (!/^(text\/csv|application\/csv|text\/plain)/.test(request.headers.get('content-type') ?? '')) {
      return galat(415, 'Kirim CSV mentah sebagai badan permintaan dengan Content-Type: text/csv');
    }
    const url = new URL(request.url);
    if (url.searchParams.get('jenis') !== 'SISWA') return galat(400, 'Validasi gagal', [{ field: 'jenis', message: 'jenis harus salah satu dari: SISWA' }]);
    const { header, baris } = uraikan(await request.text());
    const kurang = KOLOM_WAJIB_IMPOR_SISWA.filter((k) => !header.includes(k));
    if (kurang.length) return galat(422, `Kolom wajib tidak ada di header: ${kurang.join(', ')}`);

    const gagal: ImportBarisGagal[] = baris.flatMap(([no, ...sel]) => {
      const data = Object.fromEntries(header.map((h, i) => [h, sel[i] ?? '']));
      const galatBaris = KOLOM_WAJIB_IMPOR_SISWA.filter((k) => !data[k]).map((k) => `${k} wajib diisi`);
      return galatBaris.length ? [{ no_baris: Number(no), data, galat: galatBaris }] : [];
    });
    const sekarang = new Date().toISOString();
    const batch: ImportBatch = {
      id: crypto.randomUUID(), jenis: 'SISWA', nama_berkas: url.searchParams.get('nama_berkas') ?? 'tanpa-nama.csv', status: 'DIVALIDASI',
      total_baris: baris.length, baris_gagal: gagal.length, baris_valid: baris.length - gagal.length, id_pengunggah: pengguna.id,
      created_at: sekarang, updated_at: sekarang,
    };
    batchDb.set(batch.id, { batch, gagal });
    return ok({ batch, kolom_diabaikan: header.filter((h) => !(KOLOM_IMPOR_SISWA as readonly string[]).includes(h)) }, 'OK', 201);
  }),

  http.get(`${API}/import/batch/:id`, ({ request, params }) => {
    if (!penggunaDari(request)) return galat(401, 'Unauthorized');
    const t = batchDb.get(String(params.id));
    if (!t) return galat(404, 'Data tidak ditemukan');
    const url = new URL(request.url);
    const page = Number(url.searchParams.get('page') ?? 1);
    const limit = Number(url.searchParams.get('limit') ?? 50);
    const data: DetailImpor = { batch: t.batch, baris_gagal: t.gagal.slice((page - 1) * limit, page * limit) };
    return Response.json({ success: true, message: 'OK', data, meta: { page, limit, total: t.gagal.length, total_pages: Math.ceil(t.gagal.length / limit) }, errors: null });
  }),

  http.post(`${API}/import/batch/:id/terapkan`, ({ request, params }) => {
    const pengguna = penggunaDari(request);
    if (!pengguna) return galat(401, 'Unauthorized');
    if (!pengguna.roles.some((r) => r.role === 'SUPER_ADMIN' || r.role === 'ADMIN_JENJANG')) return galat(403, 'Role Anda tidak diizinkan');
    const t = batchDb.get(String(params.id));
    if (!t) return galat(404, 'Data tidak ditemukan');
    if (t.batch.status === 'DITERAPKAN') return galat(409, 'Batch ini sudah diterapkan');
    t.batch = { ...t.batch, status: 'DITERAPKAN', updated_at: new Date().toISOString() };
    const hasil: TerapkanImporResult = { batch: t.batch, ditambah: t.batch.baris_valid, diperbarui: 0, dilewati: t.batch.baris_gagal };
    return ok(hasil);
  }),
];
