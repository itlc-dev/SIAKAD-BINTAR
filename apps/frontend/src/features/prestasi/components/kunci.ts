import { host } from '../../../app/host';

/** Awalan query key data prestasi pada jenjang aktif (satu invalidasi menyegarkan daftar admin dan portal siswa). */
export const kunciPrestasi = () => [host.jenjang ?? 'YAYASAN', 'prestasi'] as const;
