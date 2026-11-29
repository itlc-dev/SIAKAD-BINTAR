import type {
  ApiFieldError,
  CreateMutasiSiswaRequest,
  JenisMutasi,
  MutasiSiswa,
  Role,
  StatusMutasiKeluar,
  UpdateMutasiSiswaRequest,
} from '@siakad/shared-types';
import { JENIS_MUTASI_LIST, STATUS_MUTASI_KELUAR_LIST } from '@siakad/shared-types';
import type { NilaiForm } from '../../components/ui/FormBuilder';
import { bodyBuatSiswa } from '../siswa/payload';

/** Batas sama dengan `CreateMutasiSiswaDto` di backend (modul `siswa`, F3-16 / N6 / R6). */
export const MAKS_SEKOLAH = 200;
export const MAKS_ALASAN = 1000;
export const MAKS_NO_SURAT = 100;
const POLA_TANGGAL = /^\d{4}-\d{2}-\d{2}$/;

export const LABEL_JENIS: Record<JenisMutasi, string> = { MASUK: 'Masuk', KELUAR: 'Keluar' };
export const WARNA_JENIS: Record<JenisMutasi, string> = { MASUK: 'success', KELUAR: 'warning' };

export const LABEL_STATUS_KELUAR: Record<StatusMutasiKeluar, string> = {
  PINDAH: 'Pindah ke sekolah lain',
  KELUAR: 'Berhenti / mengundurkan diri / DO',
};

export const PILIHAN_JENIS = JENIS_MUTASI_LIST.map((v) => ({ value: v, label: LABEL_JENIS[v] }));
export const PILIHAN_STATUS_KELUAR = STATUS_MUTASI_KELUAR_LIST.map((v) => ({ value: v, label: LABEL_STATUS_KELUAR[v] }));

/** Hanya admin unit dan TU yang mencatat, mengubah, dan menghapus (`@Roles` POST/PATCH/DELETE di backend). */
export const bolehKelolaMutasi = (roles: Role[]): boolean => roles.some((r) => r === 'ADMIN_JENJANG' || r === 'STAF_TU');

/** Asal siswa (masuk) atau tujuan (keluar) dengan label yang sesuai; "-" bila tidak diisi. */
export function labelAsalTujuan(m: Pick<MutasiSiswa, 'jenis' | 'sekolah_asal_tujuan'>): string {
  if (!m.sekolah_asal_tujuan) return '-';
  return `${m.jenis === 'MASUK' ? 'Dari' : 'Ke'} ${m.sekolah_asal_tujuan}`;
}

/** Cara menentukan siswa pada mutasi MASUK: siswa yang sudah terdaftar, atau biodata siswa baru. */
export type SumberSiswa = 'LAMA' | 'BARU';

export interface FormMutasiNilai {
  jenis: JenisMutasi;
  sumber: SumberSiswa;
  id_siswa: string;
  /** Biodata siswa baru (`FormBuilder`), dipakai hanya bila `jenis === 'MASUK'` dan `sumber === 'BARU'`. */
  siswa_baru: NilaiForm;
  /** Kosong = semester aktif (ditentukan server). */
  id_semester: string;
  tanggal: string;
  sekolah_asal_tujuan: string;
  alasan: string;
  no_surat: string;
  status_keluar: StatusMutasiKeluar;
}

export const SISWA_BARU_AWAL: NilaiForm = {
  nisn: '', nis: '', nama_lengkap: '', tempat_lahir: '', tanggal_lahir: '', jenis_kelamin: '', agama: '', alamat: '', no_hp: '', email: '', tahun_masuk: '',
};

export const formAwal = (tanggal: string): FormMutasiNilai => ({
  jenis: 'KELUAR',
  sumber: 'LAMA',
  id_siswa: '',
  siswa_baru: SISWA_BARU_AWAL,
  id_semester: '',
  tanggal,
  sekolah_asal_tujuan: '',
  alasan: '',
  no_surat: '',
  status_keluar: 'PINDAH',
});

/** Isi awal form ubah: hanya metadata yang bisa diubah (`jenis` dan siswa tetap). */
export const dariMutasiKeForm = (m: MutasiSiswa): FormMutasiNilai => ({
  ...formAwal(m.tanggal),
  jenis: m.jenis,
  id_siswa: m.id_siswa,
  id_semester: m.id_semester ?? '',
  sekolah_asal_tujuan: m.sekolah_asal_tujuan ?? '',
  alasan: m.alasan ?? '',
  no_surat: m.no_surat ?? '',
});

/** Pemeriksaan bagian mutasi (bukan biodata siswa baru, yang diperiksa `periksaSiswa`). Server tetap penentu. */
export function validasiMutasi(n: FormMutasiNilai, mode: 'tambah' | 'ubah'): ApiFieldError[] {
  const galat: ApiFieldError[] = [];
  if (mode === 'tambah') {
    const perluSiswaLama = n.jenis === 'KELUAR' || n.sumber === 'LAMA';
    if (perluSiswaLama && !n.id_siswa) galat.push({ field: 'id_siswa', message: 'Pilih siswa' });
  }
  if (!POLA_TANGGAL.test(n.tanggal)) galat.push({ field: 'tanggal', message: 'Tanggal mutasi wajib diisi' });
  if (n.sekolah_asal_tujuan.trim().length > MAKS_SEKOLAH) galat.push({ field: 'sekolah_asal_tujuan', message: `Maksimal ${MAKS_SEKOLAH} karakter` });
  if (n.alasan.trim().length > MAKS_ALASAN) galat.push({ field: 'alasan', message: `Alasan maksimal ${MAKS_ALASAN} karakter` });
  if (n.no_surat.trim().length > MAKS_NO_SURAT) galat.push({ field: 'no_surat', message: `Nomor surat maksimal ${MAKS_NO_SURAT} karakter` });
  return galat;
}

/** Teks opsional: kosong dibuang dari body supaya DTO (`MinLength(1)`) tidak menolaknya. */
const opsional = (v: string) => (v.trim() ? v.trim() : undefined);

/**
 * Body `POST /siswa/mutasi`. KELUAR membawa `id_siswa` dan `status_keluar`; MASUK membawa `id_siswa` (siswa lama) atau
 * `siswa_baru`, tidak keduanya. `id_semester` kosong tidak dikirim sehingga server memakai semester aktif.
 */
export function keBodyMutasi(n: FormMutasiNilai): CreateMutasiSiswaRequest {
  const umum = {
    jenis: n.jenis,
    tanggal: n.tanggal,
    ...(n.id_semester ? { id_semester: n.id_semester } : {}),
    ...(opsional(n.sekolah_asal_tujuan) ? { sekolah_asal_tujuan: n.sekolah_asal_tujuan.trim() } : {}),
    ...(opsional(n.alasan) ? { alasan: n.alasan.trim() } : {}),
    ...(opsional(n.no_surat) ? { no_surat: n.no_surat.trim() } : {}),
  };
  if (n.jenis === 'KELUAR') return { ...umum, id_siswa: n.id_siswa, status_keluar: n.status_keluar };
  if (n.sumber === 'BARU') return { ...umum, siswa_baru: bodyBuatSiswa(n.siswa_baru) };
  return { ...umum, id_siswa: n.id_siswa };
}

/** Body `PATCH /siswa/mutasi/:id`: kolom opsional yang dikosongkan dikirim `null` agar benar-benar terhapus. */
export const keBodyUbahMutasi = (n: FormMutasiNilai): UpdateMutasiSiswaRequest => ({
  id_semester: n.id_semester || null,
  tanggal: n.tanggal,
  sekolah_asal_tujuan: opsional(n.sekolah_asal_tujuan) ?? null,
  alasan: opsional(n.alasan) ?? null,
  no_surat: opsional(n.no_surat) ?? null,
});

/** Pesan sukses hapus: pembatalan mutasi KELUAR dapat mengaktifkan kembali siswa. */
export const pesanHapusMutasi = (pulih: boolean): string =>
  pulih ? 'Catatan mutasi dihapus dan siswa diaktifkan kembali' : 'Catatan mutasi dihapus';
