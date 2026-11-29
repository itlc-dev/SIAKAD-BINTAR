import { host } from '../../../app/host';

/** Awalan query key semua data surat pada jenjang aktif (satu invalidasi menyegarkan daftar, detail, dan template). */
export const kunciSurat = () => [host.jenjang ?? 'YAYASAN', 'surat'] as const;
