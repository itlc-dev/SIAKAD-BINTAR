import { host } from '../../../app/host';

/** Awalan query key data perpustakaan (satu invalidasi menyegarkan katalog, detail, pinjaman, dan ringkasan). */
export const kunciPustaka = () => [host.jenjang ?? 'YAYASAN', 'perpustakaan'] as const;
