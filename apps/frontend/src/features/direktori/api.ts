import type { DirektoriTendikItem, DirektoriTendikQuery } from '@siakad/shared-types';
import { ambil } from '../../lib/api-client';

/**
 * `GET /guru/direktori` (R8 / N11): data umum guru dan staf aktif tanpa data pribadi. Route jenjang (`X-Jenjang` otomatis dari
 * subdomain). Dapat dibaca semua peran sekolah, termasuk siswa.
 */
export const daftarDirektoriTendik = (q: DirektoriTendikQuery) => ambil<DirektoriTendikItem[]>('/guru/direktori', { params: q });
