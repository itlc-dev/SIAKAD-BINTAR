import { host } from '../../../app/host';

/** Awalan query key data mutasi siswa pada jenjang aktif (satu invalidasi menyegarkan daftar dan pilihan). */
export const kunciMutasi = () => [host.jenjang ?? 'YAYASAN', 'mutasi-siswa'] as const;
