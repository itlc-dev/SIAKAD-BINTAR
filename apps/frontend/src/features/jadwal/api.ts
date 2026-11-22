import type {
  CreateJadwalPelajaranRequest, CreateSlotJamRequest, JadwalPelajaran, JadwalSaya, ListJadwalPelajaranQuery, SalinJadwalHasil, SalinJadwalRequest,
  SlotJam, UpdateJadwalPelajaranRequest, UpdateSlotJamRequest,
} from '@siakad/shared-types';
import { ambil, hapus, kirim, ubah } from '../../lib/api-client';

/** Endpoint modul `jadwal` (F4-08). Semua route jenjang: X-Jenjang dari subdomain. */
export const daftarSlot = () => ambil<SlotJam[]>('/jadwal/slot-jam');
export const buatSlot = (b: CreateSlotJamRequest) => kirim<SlotJam>('/jadwal/slot-jam', b);
export const ubahSlot = (id: string, b: UpdateSlotJamRequest) => ubah<SlotJam>(`/jadwal/slot-jam/${id}`, b);
export const hapusSlot = (id: string) => hapus<null>(`/jadwal/slot-jam/${id}`);

export const daftarJadwal = (q: ListJadwalPelajaranQuery) => ambil<JadwalPelajaran[]>('/jadwal/pelajaran', { params: q });
export const buatJadwal = (b: CreateJadwalPelajaranRequest) => kirim<JadwalPelajaran>('/jadwal/pelajaran', b);
export const ubahJadwal = (id: string, b: UpdateJadwalPelajaranRequest) => ubah<JadwalPelajaran>(`/jadwal/pelajaran/${id}`, b);
export const hapusJadwal = (id: string) => hapus<null>(`/jadwal/pelajaran/${id}`);

export const salinJadwal = (b: SalinJadwalRequest) => kirim<SalinJadwalHasil>('/jadwal/salin', b);
export const jadwalSaya = (q: { id_semester?: string; hari?: number; id_siswa?: string } = {}) => ambil<JadwalSaya>('/jadwal/saya', { params: q });
