import type {
  ApiFieldError,
  ArsipDokumen,
  ArsipSortBy,
  ArsipSortOrder,
  UpdateArsipRequest,
} from '@siakad/shared-types';

/**
 * Logika murni ADM-30 Arsip Dokumen (R9, tanpa React dan tanpa `window`).
 * Batas field dan berkas diselaraskan dengan `ArsipService` + `StorageService` di backend.
 */
export const MAKS_BYTE_ARSIP = 10 * 1024 * 1024;
export const MAKS_BYTE_FIELD_ARSIP = 1000;
export const MAKS_DESKRIPSI_UNGGAH = 250;
export const MAKS_DESKRIPSI_UBAH = 2000;
export const TIPE_ARSIP = ['application/pdf', 'image/jpeg', 'image/png'] as const;

/** Saran kategori umum untuk datalist input (kontrak mengizinkan teks bebas, maks 50 karakter). */
export const SARAN_KATEGORI_ARSIP = [
  'SK',
  'Akreditasi',
  'Kepegawaian',
  'Keuangan',
  'Kurikulum',
  'Kesiswaan',
  'Sarana',
  'Surat Masuk',
  'Surat Keluar',
  'Lainnya',
] as const;

export type UrutArsip =
  | 'terbaru'
  | 'terlama'
  | 'judul_asc'
  | 'judul_desc'
  | 'tahun_desc'
  | 'tahun_asc'
  | 'kategori_asc'
  | 'nomor_asc';

export const PILIHAN_URUT_ARSIP: { nilai: UrutArsip; label: string }[] = [
  { nilai: 'terbaru', label: 'Terbaru diunggah' },
  { nilai: 'terlama', label: 'Terlama diunggah' },
  { nilai: 'judul_asc', label: 'Judul (A–Z)' },
  { nilai: 'judul_desc', label: 'Judul (Z–A)' },
  { nilai: 'tahun_desc', label: 'Tahun (Terbaru)' },
  { nilai: 'tahun_asc', label: 'Tahun (Terlama)' },
  { nilai: 'kategori_asc', label: 'Kategori (A–Z)' },
  { nilai: 'nomor_asc', label: 'Nomor Dokumen (A–Z)' },
];

/** Memetakan pilihan urutan UI ke parameter query server (`GET /arsip?sort_by=&sort_order=`). */
export function urutKeQueryServer(urut: UrutArsip): { sort_by: ArsipSortBy; sort_order: ArsipSortOrder } {
  switch (urut) {
    case 'terbaru':
      return { sort_by: 'created_at', sort_order: 'desc' };
    case 'terlama':
      return { sort_by: 'created_at', sort_order: 'asc' };
    case 'judul_asc':
      return { sort_by: 'judul', sort_order: 'asc' };
    case 'judul_desc':
      return { sort_by: 'judul', sort_order: 'desc' };
    case 'tahun_desc':
      return { sort_by: 'tahun', sort_order: 'desc' };
    case 'tahun_asc':
      return { sort_by: 'tahun', sort_order: 'asc' };
    case 'kategori_asc':
      return { sort_by: 'kategori', sort_order: 'asc' };
    case 'nomor_asc':
      return { sort_by: 'nomor_dokumen', sort_order: 'asc' };
  }
}

/** Jenis pratinjau berkas berdasarkan MIME type. */
export function tipePratinjauBerkas(mime: string | null | undefined): 'gambar' | 'pdf' | 'lainnya' {
  if (!mime) return 'lainnya';
  const m = mime.trim().toLowerCase();
  if (m === 'application/pdf') return 'pdf';
  if (m === 'image/jpeg' || m === 'image/png') return 'gambar';
  return 'lainnya';
}

/** Nama berkas aman untuk unduhan (prioritaskan `nama_berkas` dari server, jatuh ke judul + ekstensi MIME). */
export function namaUnduhArsip(a: Pick<ArsipDokumen, 'nama_berkas' | 'judul' | 'mime_type'>): string {
  const asli = a.nama_berkas?.trim();
  if (asli) return asli;
  const ekstensi =
    a.mime_type === 'image/jpeg' ? '.jpg' : a.mime_type === 'image/png' ? '.png' : '.pdf';
  const dasar = a.judul.trim().replace(/[/\\:*?"<>|]+/g, '-').slice(0, 80) || 'arsip';
  return `${dasar}${ekstensi}`;
}

export interface FormArsipNilai {
  judul: string;
  kategori: string;
  nomor_dokumen: string;
  tahun: string;
  deskripsi: string;
}

export const FORM_ARSIP_AWAL: FormArsipNilai = {
  judul: '',
  kategori: '',
  nomor_dokumen: '',
  tahun: '',
  deskripsi: '',
};

const POLA_TAHUN = /^\d{4}$/;
const encoder = new TextEncoder();

export const panjangByteUtf8 = (teks: string): number => encoder.encode(teks).length;

export function dariArsipKeForm(a: ArsipDokumen): FormArsipNilai {
  return {
    judul: a.judul,
    kategori: a.kategori,
    nomor_dokumen: a.nomor_dokumen ?? '',
    tahun: a.tahun ?? '',
    deskripsi: a.deskripsi ?? '',
  };
}

/** Validasi berkas klien sebelum unggah multipart. Server tetap memeriksa magic bytes. */
export function periksaBerkasArsip(berkas: { type: string; size: number }): string | null {
  if (!(TIPE_ARSIP as readonly string[]).includes(berkas.type)) return 'Berkas harus PDF, JPEG, atau PNG';
  if (berkas.size <= 0) return 'Berkas kosong';
  if (berkas.size > MAKS_BYTE_ARSIP) return 'Ukuran berkas melebihi 10 MB';
  return null;
}

/** Filter tahun sah bila kosong (tidak disaring) atau persis 4 digit. */
export function tahunFilterValid(tahun: string): boolean {
  const t = tahun.trim();
  return t === '' || POLA_TAHUN.test(t);
}

/** Validasi form unggah (mode `tambah`) maupun ubah metadata (mode `ubah`). */
export function validasiFormArsip(
  nilai: FormArsipNilai,
  mode: 'tambah' | 'ubah',
  berkas: { type: string; size: number } | null,
): ApiFieldError[] {
  const galat: ApiFieldError[] = [];
  const judul = nilai.judul.trim();
  const kategori = nilai.kategori.trim();
  const nomor = nilai.nomor_dokumen.trim();
  const tahun = nilai.tahun.trim();
  const deskripsi = nilai.deskripsi.trim();

  if (!judul) galat.push({ field: 'judul', message: 'Judul wajib diisi' });
  else if (judul.length > 255) galat.push({ field: 'judul', message: 'Judul maksimal 255 karakter' });
  else if (mode === 'tambah' && panjangByteUtf8(judul) > MAKS_BYTE_FIELD_ARSIP) {
    galat.push({ field: 'judul', message: `Judul melebihi ${MAKS_BYTE_FIELD_ARSIP} byte` });
  }

  if (!kategori) galat.push({ field: 'kategori', message: 'Kategori wajib diisi' });
  else if (kategori.length > 50) galat.push({ field: 'kategori', message: 'Kategori maksimal 50 karakter' });
  else if (mode === 'tambah' && panjangByteUtf8(kategori) > MAKS_BYTE_FIELD_ARSIP) {
    galat.push({ field: 'kategori', message: `Kategori melebihi ${MAKS_BYTE_FIELD_ARSIP} byte` });
  }

  if (nomor) {
    if (nomor.length > 100) galat.push({ field: 'nomor_dokumen', message: 'Nomor dokumen maksimal 100 karakter' });
    else if (mode === 'tambah' && panjangByteUtf8(nomor) > MAKS_BYTE_FIELD_ARSIP) {
      galat.push({ field: 'nomor_dokumen', message: `Nomor dokumen melebihi ${MAKS_BYTE_FIELD_ARSIP} byte` });
    }
  }

  if (tahun && !POLA_TAHUN.test(tahun)) {
    galat.push({ field: 'tahun', message: 'Tahun harus 4 digit, mis. 2026' });
  }

  const maksDeskripsi = mode === 'tambah' ? MAKS_DESKRIPSI_UNGGAH : MAKS_DESKRIPSI_UBAH;
  if (deskripsi) {
    if (deskripsi.length > maksDeskripsi) {
      galat.push({ field: 'deskripsi', message: `Deskripsi maksimal ${maksDeskripsi} karakter` });
    } else if (mode === 'tambah' && panjangByteUtf8(deskripsi) > MAKS_BYTE_FIELD_ARSIP) {
      galat.push({ field: 'deskripsi', message: `Deskripsi melebihi ${MAKS_BYTE_FIELD_ARSIP} byte` });
    }
  }

  if (mode === 'tambah') {
    if (!berkas) galat.push({ field: 'file', message: 'Berkas wajib dipilih' });
    else {
      const pesanBerkas = periksaBerkasArsip(berkas);
      if (pesanBerkas) galat.push({ field: 'file', message: pesanBerkas });
    }
  }

  return galat;
}

/**
 * Menyusun `FormData` untuk `POST /arsip`.
 * PENTING (kontrak `ArsipService` + `StorageService`): seluruh field teks WAJIB dikirim SEBELUM `file`
 * karena busboy memvalidasi `bidang` pada event `file` sebelum byte pertama berkas disimpan.
 */
export function buatFormDataArsip(nilai: FormArsipNilai, berkas: File): FormData {
  const form = new FormData();
  form.append('judul', nilai.judul.trim());
  form.append('kategori', nilai.kategori.trim());
  const nomor = nilai.nomor_dokumen.trim();
  const tahun = nilai.tahun.trim();
  const deskripsi = nilai.deskripsi.trim();
  if (nomor) form.append('nomor_dokumen', nomor);
  if (tahun) form.append('tahun', tahun);
  if (deskripsi) form.append('deskripsi', deskripsi);
  form.append('file', berkas);
  return form;
}

/** Payload JSON untuk `PATCH /arsip/:id`. Kolom opsional yang kosong dikirim `null` agar dikosongkan di DB. */
export function keBodyUpdateArsip(nilai: FormArsipNilai): UpdateArsipRequest {
  return {
    judul: nilai.judul.trim(),
    kategori: nilai.kategori.trim(),
    nomor_dokumen: nilai.nomor_dokumen.trim() || null,
    tahun: nilai.tahun.trim() || null,
    deskripsi: nilai.deskripsi.trim() || null,
  };
}

/** Mengurutkan daftar arsip secara deterministik tanpa mengubah array asal. */
export function urutkanArsip(daftar: readonly ArsipDokumen[], urut: UrutArsip): ArsipDokumen[] {
  const salinan = [...daftar];
  const bandingTanggal = (a: ArsipDokumen, b: ArsipDokumen) => a.created_at.localeCompare(b.created_at);
  const bandingId = (a: ArsipDokumen, b: ArsipDokumen) => a.id.localeCompare(b.id);
  const bandingJudul = (a: ArsipDokumen, b: ArsipDokumen) =>
    a.judul.localeCompare(b.judul, 'id', { sensitivity: 'base' });
  const bandingKategori = (a: ArsipDokumen, b: ArsipDokumen) =>
    a.kategori.localeCompare(b.kategori, 'id', { sensitivity: 'base' });
  const tahunAngka = (t: string | null) => (t && POLA_TAHUN.test(t) ? Number(t) : null);

  salinan.sort((a, b) => {
    switch (urut) {
      case 'terbaru':
        return bandingTanggal(b, a) || bandingId(a, b);
      case 'terlama':
        return bandingTanggal(a, b) || bandingId(a, b);
      case 'judul_asc':
        return bandingJudul(a, b) || bandingTanggal(b, a) || bandingId(a, b);
      case 'judul_desc':
        return bandingJudul(b, a) || bandingTanggal(b, a) || bandingId(a, b);
      case 'tahun_desc': {
        const ta = tahunAngka(a.tahun);
        const tb = tahunAngka(b.tahun);
        if (ta === null && tb !== null) return 1;
        if (ta !== null && tb === null) return -1;
        if (ta !== null && tb !== null && ta !== tb) return tb - ta;
        return bandingTanggal(b, a) || bandingId(a, b);
      }
      case 'tahun_asc': {
        const ta = tahunAngka(a.tahun);
        const tb = tahunAngka(b.tahun);
        if (ta === null && tb !== null) return 1;
        if (ta !== null && tb === null) return -1;
        if (ta !== null && tb !== null && ta !== tb) return ta - tb;
        return bandingTanggal(a, b) || bandingId(a, b);
      }
      case 'kategori_asc':
        return bandingKategori(a, b) || bandingJudul(a, b) || bandingId(a, b);
      case 'nomor_asc':
        return (a.nomor_dokumen ?? '\uffff').localeCompare(b.nomor_dokumen ?? '\uffff', 'id', { sensitivity: 'base' }) || bandingId(a, b);
    }
  });
  return salinan;
}

/** Format ukuran berkas agar mudah dibaca pengguna (B, KB, MB). */
export function formatUkuranBerkas(byte: number): string {
  if (byte < 1024) return `${byte} B`;
  if (byte < 1024 * 1024) return `${(byte / 1024).toFixed(1).replace('.', ',')} KB`;
  return `${(byte / (1024 * 1024)).toFixed(2).replace('.', ',')} MB`;
}
