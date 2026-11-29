import type {
  CreateSuratRequest,
  ListSuratQuery,
  ListSuratSayaQuery,
  ListTemplateSuratQuery,
  SuratDigitalDetail,
  SuratDigitalItem,
  TemplateSuratItem,
  UpdateSuratRequest,
} from '@siakad/shared-types';
import { ambil, http, kirim, ubah } from '../../lib/api-client';

/**
 * Endpoint modul `surat` (R6 / N7), route jenjang.
 * Staf (ADMIN_JENJANG, STAF_TU): susun, ubah (DRAFT), ajukan. KEPALA_SEKOLAH: tanda tangan. SISWA/ORANG_TUA: `/saya`.
 */
export const daftarTemplateSurat = (q: ListTemplateSuratQuery) => ambil<TemplateSuratItem[]>('/surat/template', { params: q });
export const daftarSurat = (q: ListSuratQuery) => ambil<SuratDigitalItem[]>('/surat', { params: q });
export const daftarSuratSaya = (q: ListSuratSayaQuery) => ambil<SuratDigitalItem[]>('/surat/saya', { params: q });
export const detailSurat = (id: string) => ambil<SuratDigitalDetail>(`/surat/${id}`);
export const buatSurat = (body: CreateSuratRequest) => kirim<SuratDigitalDetail>('/surat', body);
export const ubahSurat = (id: string, body: UpdateSuratRequest) => ubah<SuratDigitalDetail>(`/surat/${id}`, body);
export const ajukanSurat = (id: string) => kirim<SuratDigitalDetail>(`/surat/${id}/ajukan`);
export const tandatanganiSurat = (id: string) => kirim<SuratDigitalDetail>(`/surat/${id}/tanda-tangan`);

/** Membuka PDF bertanda tangan QR di tab baru. 409 "sedang diproses" muncul sebagai `ApiError` dengan pesan server. */
export async function bukaPdfSurat(id: string): Promise<void> {
  const res = await http.get<Blob>(`/surat/${id}/pdf`, { responseType: 'blob' });
  const url = URL.createObjectURL(res.data);
  window.open(url, '_blank', 'noopener');
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}
