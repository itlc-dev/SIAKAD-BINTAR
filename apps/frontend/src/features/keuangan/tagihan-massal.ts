import {
  FREKUENSI_TAGIHAN_LIST, KATEGORI_TAGIHAN_LIST, POLA_BULAN_TAGIHAN, type ApiFieldError, type CreateJenisTagihanRequest, type FrekuensiTagihan,
  type GenerateTagihanRequest, type JenisTagihan, type KategoriTagihan, type UpdateJenisTagihanRequest,
} from '@siakad/shared-types';
import type { NilaiForm } from '../../components/ui/FormBuilder';
import { teks } from '../master/util';

// Pembentuk payload dan validasi klien untuk KSR-04 (jenis tagihan) dan KSR-05 (generate tagihan), F4-02. Server tetap penentu.

export const LABEL_KATEGORI: Record<KategoriTagihan, string> = { SPP: 'SPP', KEGIATAN: 'Kegiatan', LAINNYA: 'Lainnya' };
export const LABEL_FREKUENSI: Record<FrekuensiTagihan, string> = { BULANAN: 'Bulanan', SEMESTERAN: 'Semesteran', TAHUNAN: 'Tahunan' };
export const OPSI_KATEGORI = KATEGORI_TAGIHAN_LIST.map((k) => ({ nilai: k, label: LABEL_KATEGORI[k] }));
export const OPSI_FREKUENSI = FREKUENSI_TAGIHAN_LIST.map((f) => ({ nilai: f, label: LABEL_FREKUENSI[f] }));

const POLA_KODE = /^[A-Z0-9_-]{2,30}$/;

/** Body POST/PATCH `/keuangan/jenis-tagihan`. Tidak berulang = frekuensi `null`. Kode dikirim huruf besar. */
export function bodyJenis(n: NilaiForm): CreateJenisTagihanRequest & UpdateJenisTagihanRequest {
  const berulang = n.is_recurring === true;
  return {
    kode: teks(n.kode).toUpperCase(),
    nama: teks(n.nama),
    kategori: teks(n.kategori) as KategoriTagihan,
    nominal_default: Number(teks(n.nominal_default)),
    is_recurring: berulang,
    frekuensi: berulang ? (teks(n.frekuensi) as FrekuensiTagihan) : null,
    is_active: n.is_active === true,
  };
}

export const dariJenis = (j: JenisTagihan): NilaiForm => ({
  kode: j.kode,
  nama: j.nama,
  kategori: j.kategori,
  nominal_default: String(j.nominal_default),
  is_recurring: j.is_recurring,
  frekuensi: j.frekuensi ?? '',
  is_active: j.is_active,
});

export function periksaJenis(n: NilaiForm): ApiFieldError[] {
  const galat: ApiFieldError[] = [];
  if (!POLA_KODE.test(teks(n.kode).toUpperCase())) galat.push({ field: 'kode', message: 'Kode 2-30 karakter: huruf, angka, garis bawah, atau strip' });
  const nominal = Number(teks(n.nominal_default));
  if (!(nominal > 0)) galat.push({ field: 'nominal_default', message: 'Nominal harus lebih dari 0' });
  if (n.is_recurring === true && !teks(n.frekuensi)) galat.push({ field: 'frekuensi', message: 'Frekuensi wajib untuk tagihan berulang' });
  return galat;
}

/** Jenis yang wajib diberi bulan saat generate (sama dengan aturan server). */
export const jenisBulanan = (j: Pick<JenisTagihan, 'is_recurring' | 'frekuensi'> | undefined): boolean =>
  !!j && j.is_recurring && j.frekuensi === 'BULANAN';

export interface FormGenerate {
  id_jenis_tagihan: string;
  id_semester: string;
  bulan: string;
  tgl_jatuh_tempo: string;
  id_rombel: string;
}

/** Body `POST /keuangan/tagihan/generate` (juga query pratinjau). Bulan hanya untuk jenis bulanan; rombel kosong = semua. */
export function bodyGenerate(f: FormGenerate, jenis: JenisTagihan | undefined): GenerateTagihanRequest {
  return {
    id_jenis_tagihan: f.id_jenis_tagihan,
    id_semester: f.id_semester,
    bulan: jenisBulanan(jenis) ? f.bulan : null,
    tgl_jatuh_tempo: f.tgl_jatuh_tempo,
    ...(f.id_rombel ? { id_rombel: f.id_rombel } : {}),
  };
}

/** Validasi klien KSR-05. `semester` untuk memeriksa bulan berada di rentang semester. */
export function periksaGenerate(f: FormGenerate, jenis: JenisTagihan | undefined, semester?: { tgl_mulai: string; tgl_selesai: string }): ApiFieldError[] {
  const galat: ApiFieldError[] = [];
  if (!f.id_jenis_tagihan) galat.push({ field: 'id_jenis_tagihan', message: 'Pilih jenis tagihan' });
  if (!f.id_semester) galat.push({ field: 'id_semester', message: 'Pilih semester' });
  if (!/^\d{4}-\d{2}-\d{2}$/.test(f.tgl_jatuh_tempo)) galat.push({ field: 'tgl_jatuh_tempo', message: 'Isi tanggal jatuh tempo' });
  if (jenisBulanan(jenis)) {
    if (!POLA_BULAN_TAGIHAN.test(f.bulan)) galat.push({ field: 'bulan', message: 'Pilih bulan tagihan' });
    else if (semester && (`${f.bulan}-31` < semester.tgl_mulai || `${f.bulan}-01` > semester.tgl_selesai)) {
      galat.push({ field: 'bulan', message: 'Bulan berada di luar rentang semester yang dipilih' });
    }
  }
  return galat;
}

/** Bulan pertama semester yang belum lewat (bawaan pilihan bulan), atau bulan pertama semester. */
export function bulanAwal(semester: { tgl_mulai: string; tgl_selesai: string } | undefined, hariIni: string): string {
  if (!semester) return hariIni.slice(0, 7);
  const kini = hariIni.slice(0, 7);
  if (kini >= semester.tgl_mulai.slice(0, 7) && kini <= semester.tgl_selesai.slice(0, 7)) return kini;
  return semester.tgl_mulai.slice(0, 7);
}
