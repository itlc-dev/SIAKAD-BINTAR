import { host } from '../../../app/host';

/** Awalan query key data PPDB sisi admin pada jenjang aktif (satu invalidasi menyegarkan periode, daftar, dan detail). */
export const kunciPpdb = () => [host.jenjang ?? 'YAYASAN', 'ppdb'] as const;
