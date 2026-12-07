import type { AnakOrangTua } from '@siakad/shared-types';
import { ambil } from '../../lib/api-client';

/** Daftar anak terhubung untuk akun `ORANG_TUA` yang sedang login (`GET /orang-tua/anak`, ROLE-02). */
export const daftarAnakSaya = () => ambil<AnakOrangTua[]>('/orang-tua/anak');
