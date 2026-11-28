import type {
  AjukanRaporRequest, BukaPersetujuanRaporRequest, HasilAksiRapor, HitungRaporRombelHasil, HitungRaporRombelRequest, KembalikanRaporRequest,
  RaporBarisIntrakurikuler, RaporCatatanSiswa, RaporSayaItem, SegarkanAbsensiRaporHasil, SegarkanAbsensiRaporRequest, SimpanCatatanRaporRequest,
  TranskripNilaiSiswa,
} from '@siakad/shared-types';
import { ambil, http, kirim, taruh } from '../../lib/api-client';
import { unduhBlob } from '../../lib/download';

/** Endpoint modul `rapor` (F5-05, F5-06). Semua route jenjang: X-Jenjang dipasang interceptor dari subdomain. */
export const catatanRapor = (id_rombel: string, id_semester: string) => ambil<RaporCatatanSiswa[]>('/rapor/catatan', { params: { id_rombel, id_semester } });
export const simpanCatatanRapor = (body: SimpanCatatanRaporRequest) => taruh<unknown>('/rapor/catatan', body);
export const segarkanAbsensiRapor = (body: SegarkanAbsensiRaporRequest) => kirim<SegarkanAbsensiRaporHasil>('/rapor/catatan/segarkan-absensi', body);
export const hitungRombelRapor = (body: HitungRaporRombelRequest) => kirim<HitungRaporRombelHasil>('/rapor/intrakurikuler/hitung-rombel', body);
export const ajukanRapor = (body: AjukanRaporRequest) => kirim<HasilAksiRapor>('/rapor/ajukan', body);
export const kembalikanRapor = (body: KembalikanRaporRequest) => kirim<HasilAksiRapor>('/rapor/kembalikan', body);
export const setujuiRapor = (body: AjukanRaporRequest) => kirim<HasilAksiRapor>('/rapor/setujui', body);
export const bukaPersetujuanRapor = (body: BukaPersetujuanRaporRequest) => kirim<HasilAksiRapor>('/rapor/buka-persetujuan', body);
export const raporSaya = (id_siswa?: string) => ambil<RaporSayaItem[]>('/rapor/saya', { params: id_siswa ? { id_siswa } : {} });
export const transkripSaya = (id_siswa?: string) => ambil<TranskripNilaiSiswa>('/rapor/transkrip-saya', { params: id_siswa ? { id_siswa } : {} });

/** Mengunduh PDF Transkrip Nilai Akademik (bukan Rapor resmi) untuk satu semester disetujui atau seluruh semester disetujui. */
export async function unduhPdfTranskrip(opsi: { idSemester?: string; namaBerkas?: string } = {}): Promise<void> {
  const res = await http.get<Blob>('/rapor/transkrip-saya/pdf', {
    params: opsi.idSemester ? { id_semester: opsi.idSemester } : {},
    responseType: 'blob',
  });
  unduhBlob(new Blob([res.data], { type: 'application/pdf' }), opsi.namaBerkas ?? 'transkrip-nilai.pdf');
}

/** Isi rapor satu rombel (SAS) untuk pratinjau kepala sekolah (ADM-22). */
export const isiRaporRombel = (id_rombel: string, id_semester: string) =>
  ambil<RaporBarisIntrakurikuler[]>('/rapor/intrakurikuler', { params: { id_rombel, id_semester, jenis_rapor: 'SAS', limit: 1000 } });

/**
 * Mengunduh PDF rapor dan membukanya di tab baru. Backend mengalirkan berkas dari disk setelah cek hak (USL-018), jadi tidak ada URL
 * langsung yang bisa dibagikan: tiap klik meminta ulang dengan token. Galat (403, 409 "sedang diproses", 404) ditampilkan oleh pemanggil
 * (interceptor sudah membaca pesan dari body Blob).
 */
export async function bukaPdfRapor(idSiswa: string, idSemester: string): Promise<void> {
  const res = await http.get<Blob>(`/rapor/${idSiswa}/pdf`, { params: { id_semester: idSemester }, responseType: 'blob' });
  const url = URL.createObjectURL(new Blob([res.data], { type: 'application/pdf' }));
  window.open(url, '_blank', 'noopener');
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}
