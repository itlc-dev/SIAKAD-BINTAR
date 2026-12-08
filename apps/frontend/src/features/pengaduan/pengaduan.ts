import type {
  ApiFieldError,
  CreatePengaduanRequest,
  JenisPengaduan,
  PengaduanItem,
  PengaduanResponItem,
  PrioritasPengaduan,
  Role,
  StatusPengaduan,
  TipeResponPengaduan,
  TujuanPengaduan,
} from '@siakad/shared-types';
import {
  JENIS_PENGADUAN_LIST,
  PRIORITAS_PENGADUAN_LIST,
  STATUS_PENGADUAN_LIST,
  TUJUAN_PENGADUAN_LIST,
} from '@siakad/shared-types';

/** Batas sama dengan DTO modul `pengaduan` di backend (F4-03 / N8 / R12). */
export const MIN_SUBJEK = 3;
export const MAKS_SUBJEK = 200;
export const MIN_ISI = 5;
export const MAKS_ISI = 5000;
export const MAKS_RESPON = 3000;
export const MIN_ALASAN = 3;
export const MAKS_ALASAN = 1000;

export const LABEL_JENIS: Record<JenisPengaduan, string> = {
  AKADEMIK: 'Akademik',
  FASILITAS: 'Fasilitas',
  PERUNDUNGAN: 'Perundungan',
  KEUANGAN: 'Keuangan',
  DISIPLIN: 'Disiplin',
  LAINNYA: 'Lainnya',
};

export const LABEL_TUJUAN: Record<TujuanPengaduan, string> = {
  BK: 'Guru BK',
  ADMIN: 'Admin sekolah',
  YAYASAN: 'Yayasan',
};

export const LABEL_PRIORITAS: Record<PrioritasPengaduan, string> = {
  RENDAH: 'Rendah',
  NORMAL: 'Normal',
  TINGGI: 'Tinggi',
  DARURAT: 'Darurat',
};

export const WARNA_PRIORITAS: Record<PrioritasPengaduan, string> = {
  RENDAH: 'secondary',
  NORMAL: 'info',
  TINGGI: 'warning',
  DARURAT: 'danger',
};

export const LABEL_STATUS: Record<StatusPengaduan, string> = {
  BARU: 'Baru',
  DIPROSES: 'Diproses',
  SELESAI: 'Selesai',
  DITUTUP: 'Ditutup',
};

export const WARNA_STATUS: Record<StatusPengaduan, string> = {
  BARU: 'primary',
  DIPROSES: 'warning',
  SELESAI: 'success',
  DITUTUP: 'dark',
};

export const LABEL_TIPE_RESPON: Record<TipeResponPengaduan, string> = {
  BALASAN: 'Balasan',
  INTERNAL: 'Catatan internal',
  ESKALASI: 'Eskalasi ke Yayasan',
};

export const WARNA_TIPE_RESPON: Record<TipeResponPengaduan, string> = {
  BALASAN: 'primary',
  INTERNAL: 'secondary',
  ESKALASI: 'danger',
};

const opsi = <K extends string>(daftar: readonly K[], label: Record<K, string>) => daftar.map((v) => ({ value: v, label: label[v] }));
export const PILIHAN_JENIS = opsi(JENIS_PENGADUAN_LIST, LABEL_JENIS);
export const PILIHAN_TUJUAN = opsi(TUJUAN_PENGADUAN_LIST, LABEL_TUJUAN);
export const PILIHAN_PRIORITAS = opsi(PRIORITAS_PENGADUAN_LIST, LABEL_PRIORITAS);
export const PILIHAN_STATUS = opsi(STATUS_PENGADUAN_LIST, LABEL_STATUS);

/** `jenis_pengaduan` di server berupa teks bebas (≤ 30); nilai di luar saran ditampilkan apa adanya. */
export const labelJenis = (jenis: string): string => LABEL_JENIS[jenis as JenisPengaduan] ?? jenis;

/** Nama pelapor untuk penangan; pengaduan anonim tidak pernah membawa identitas dari server. */
export const namaPelapor = (p: Pick<PengaduanItem, 'is_anonim' | 'nama_pelapor'>): string =>
  p.is_anonim ? 'Anonim' : (p.nama_pelapor ?? '-');

/** Pengaduan yang tidak lagi perlu ditangani. Penangan masih boleh membalas, tetapi UI memberi petunjuk. */
export const sudahTuntas = (p: Pick<PengaduanItem, 'status'>): boolean => p.status === 'SELESAI' || p.status === 'DITUTUP';

/**
 * Boleh membalas, mengubah status, dan mengeskalasi? Meniru `cekBolehKelola` di backend:
 * - pengaduan bertujuan YAYASAN (langsung atau hasil eskalasi) ditangani Pengurus Yayasan atau Super Admin, bukan unit;
 * - ADMIN_JENJANG menangani tujuan BK dan ADMIN; GURU_BK hanya tujuan BK;
 * - KEPALA_SEKOLAH hanya membaca.
 * `roles` = peran user di unit ini. UI hanya menyembunyikan tombol; penolakan sebenarnya di server.
 */
export function bolehKelolaPengaduan(p: Pick<PengaduanItem, 'tujuan_pengaduan'>, roles: Role[]): boolean {
  if (roles.includes('SUPER_ADMIN')) return true;
  if (p.tujuan_pengaduan === 'YAYASAN') return roles.includes('YAYASAN');
  if (roles.includes('ADMIN_JENJANG')) return true;
  return roles.includes('GURU_BK') && p.tujuan_pengaduan === 'BK';
}

/** Eskalasi ke Yayasan: hanya jika belum bertujuan YAYASAN, belum dieskalasi, dan masih boleh dikelola. */
export const bolehEskalasi = (p: Pick<PengaduanItem, 'sudah_dieskalasi' | 'tujuan_pengaduan'>, roles: Role[]): boolean =>
  p.tujuan_pengaduan !== 'YAYASAN' && !p.sudah_dieskalasi && bolehKelolaPengaduan(p, roles);

/** Linimasa untuk pembaca: urut waktu naik, catatan internal tetap tampil bagi penangan dan disaring server untuk pelapor. */
export const urutkanRespon = (respon: PengaduanResponItem[]): PengaduanResponItem[] =>
  [...respon].sort((a, b) => a.created_at.localeCompare(b.created_at));

export interface FormPengaduanNilai {
  jenis_pengaduan: JenisPengaduan | string;
  tujuan_pengaduan: TujuanPengaduan;
  subjek: string;
  isi_pengaduan: string;
  prioritas: PrioritasPengaduan;
  is_anonim: boolean;
}

export const FORM_PENGADUAN_AWAL: FormPengaduanNilai = {
  jenis_pengaduan: 'AKADEMIK',
  tujuan_pengaduan: 'BK',
  subjek: '',
  isi_pengaduan: '',
  prioritas: 'NORMAL',
  is_anonim: false,
};

export function validasiFormPengaduan(n: FormPengaduanNilai): ApiFieldError[] {
  const galat: ApiFieldError[] = [];
  const subjek = n.subjek.trim();
  const isi = n.isi_pengaduan.trim();
  if (subjek.length < MIN_SUBJEK) galat.push({ field: 'subjek', message: `Subjek minimal ${MIN_SUBJEK} karakter` });
  else if (subjek.length > MAKS_SUBJEK) galat.push({ field: 'subjek', message: `Subjek maksimal ${MAKS_SUBJEK} karakter` });
  if (isi.length < MIN_ISI) galat.push({ field: 'isi_pengaduan', message: `Isi pengaduan minimal ${MIN_ISI} karakter` });
  else if (isi.length > MAKS_ISI) galat.push({ field: 'isi_pengaduan', message: `Isi pengaduan maksimal ${MAKS_ISI} karakter` });
  return galat;
}

export const keBodyPengaduan = (n: FormPengaduanNilai): CreatePengaduanRequest => ({
  jenis_pengaduan: n.jenis_pengaduan,
  tujuan_pengaduan: n.tujuan_pengaduan,
  subjek: n.subjek.trim(),
  isi_pengaduan: n.isi_pengaduan.trim(),
  prioritas: n.prioritas,
  is_anonim: n.is_anonim,
});

/** Balasan atau catatan internal: wajib terisi, maksimal 3000 karakter. Mengembalikan pesan galat atau `null`. */
export function validasiRespon(isi: string): string | null {
  const t = isi.trim();
  if (t.length === 0) return 'Isi balasan wajib diisi';
  if (t.length > MAKS_RESPON) return `Isi balasan maksimal ${MAKS_RESPON} karakter`;
  return null;
}

/** Alasan eskalasi: 3-1000 karakter. Mengembalikan pesan galat atau `null`. */
export function validasiAlasan(alasan: string): string | null {
  const t = alasan.trim();
  if (t.length < MIN_ALASAN) return `Alasan eskalasi minimal ${MIN_ALASAN} karakter`;
  if (t.length > MAKS_ALASAN) return `Alasan eskalasi maksimal ${MAKS_ALASAN} karakter`;
  return null;
}
