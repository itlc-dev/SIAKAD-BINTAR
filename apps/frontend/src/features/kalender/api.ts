import type {
  AgendaKalender,
  CreateAgendaKalenderRequest,
  ListKalenderQuery,
  UpdateAgendaKalenderRequest,
} from '@siakad/shared-types';
import { ambil, hapus, kirim, ubah } from '../../lib/api-client';

/**
 * Endpoint modul `kalender` (R10 / N9). Baca: semua user login; kelola: SUPER_ADMIN, ADMIN_JENJANG, WAKIL_KEPALA_SEKOLAH.
 * Route [Y]: di Portal Yayasan `host.jenjang` null, jadi `X-Jenjang` otomatis tidak dikirim.
 */
export const daftarAgenda = (q: ListKalenderQuery) => ambil<AgendaKalender[]>('/kalender', { params: q });
export const buatAgenda = (body: CreateAgendaKalenderRequest) => kirim<AgendaKalender>('/kalender', body);
export const ubahAgenda = (id: string, body: UpdateAgendaKalenderRequest) => ubah<AgendaKalender>(`/kalender/${id}`, body);
export const hapusAgenda = (id: string) => hapus<null>(`/kalender/${id}`);
