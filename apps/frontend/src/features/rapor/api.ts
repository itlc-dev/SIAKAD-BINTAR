import type {
  AjukanRaporRequest, BukaPersetujuanRaporRequest, EksporRaporQuery, HasilAksiRapor, HitungRaporRombelHasil, HitungRaporRombelRequest, JenisRapor,
  KembalikanRaporRequest, LegerRombel, RaporBarisIntrakurikuler, RaporCatatanSiswa, RaporSayaItem, RaporSikapK13Siswa, RingkasanAntreanRombel,
  RingkasanEksporRapor, SegarkanAbsensiRaporHasil, SegarkanAbsensiRaporRequest, SimpanCatatanRaporRequest, SimpanSikapK13Request, TranskripNilaiSiswa,
  UbahDeskripsiRaporRequest,
} from '@siakad/shared-types';
import { ambil, http, kirim, taruh, ubah } from '../../lib/api-client';
import { unduhBlob } from '../../lib/download';
import { ekstrakNamaBerkasDisposition } from './ekspor-zip';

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
export async function unduhPdfTranskrip(opsi: { idSemester?: string; idSiswa?: string; namaBerkas?: string } = {}): Promise<void> {
  const res = await http.get<Blob>('/rapor/transkrip-saya/pdf', {
    params: {
      ...(opsi.idSemester ? { id_semester: opsi.idSemester } : {}),
      ...(opsi.idSiswa ? { id_siswa: opsi.idSiswa } : {}),
    },
    responseType: 'blob',
  });
  unduhBlob(new Blob([res.data], { type: 'application/pdf' }), opsi.namaBerkas ?? 'transkrip-nilai.pdf');
}

/** Isi rapor satu rombel (SAS/STS) untuk ADM-20 tab Nilai & Deskripsi, ADM-22 pratinjau, dan Guru Mapel (FITUR-04). */
export const isiRaporRombel = (id_rombel: string, id_semester: string, jenis_rapor: JenisRapor = 'SAS', id_mata_pelajaran?: string) =>
  ambil<RaporBarisIntrakurikuler[]>('/rapor/intrakurikuler', {
    params: { id_rombel, id_semester, jenis_rapor, ...(id_mata_pelajaran ? { id_mata_pelajaran } : {}), limit: 1000 },
  });

/** Ringkasan antrean persetujuan rapor lintas rombel untuk Kepala Sekolah (UX-WF-A12). */
export const antreanRingkasanRapor = (id_semester: string) =>
  ambil<RingkasanAntreanRombel[]>('/rapor/antrean-ringkasan', { params: { id_semester } });

/** Ubah deskripsi custom rapor (Merdeka: capaian umum; K13: Pengetahuan & Keterampilan terpisah). */
export const ubahDeskripsiRapor = (id: string, body: UbahDeskripsiRaporRequest) =>
  ubah<unknown>(`/rapor/intrakurikuler/${id}/deskripsi`, body);

/** Nilai sikap spiritual & sosial K13 satu rombel (ADM-20 tab Sikap K13, ADM-22 pratinjau). */
export const daftarSikapK13 = (id_rombel: string, id_semester: string) =>
  ambil<RaporSikapK13Siswa[]>('/rapor/sikap-k13', { params: { id_rombel, id_semester } });
export const simpanSikapK13 = (body: SimpanSikapK13Request) => taruh<unknown>('/rapor/sikap-k13', body);

/** Leger nilai satu rombel (Merdeka & K13, ADM-20 tab Leger). */
export const legerRapor = (id_rombel: string, id_semester: string, jenis_rapor: JenisRapor = 'SAS') =>
  ambil<LegerRombel>('/rapor/leger', { params: { id_rombel, id_semester, jenis_rapor } });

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


/** Pratinjau kesiapan ekspor rapor ZIP per jenjang/rombel (`GET /rapor/ekspor-zip/ringkasan`, F5-17 / ADM-53). */
export const ringkasanEksporRapor = (q: EksporRaporQuery) =>
  ambil<RingkasanEksporRapor>('/rapor/ekspor-zip/ringkasan', {
    params: { id_semester: q.id_semester, ...(q.id_rombel ? { id_rombel: q.id_rombel } : {}) },
  });

/**
 * Mengunduh ZIP rapor PDF final (`GET /rapor/ekspor-zip`, F5-16 / F5-17 / USL-020).
 * Galat 409 (ekspor lain sedang berjalan) atau 422 (belum ada rapor siap) terbaca otomatis dari body Blob oleh interceptor.
 */
export async function unduhEksporRaporZip(q: EksporRaporQuery, namaFallback: string): Promise<string> {
  const res = await http.get<Blob>('/rapor/ekspor-zip', {
    params: { id_semester: q.id_semester, ...(q.id_rombel ? { id_rombel: q.id_rombel } : {}) },
    responseType: 'blob',
  });
  const disposition = typeof res.headers['content-disposition'] === 'string' ? res.headers['content-disposition'] : undefined;
  const namaBerkas = ekstrakNamaBerkasDisposition(disposition, namaFallback);
  unduhBlob(new Blob([res.data], { type: 'application/zip' }), namaBerkas);
  return namaBerkas;
}
