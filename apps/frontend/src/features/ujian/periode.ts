import { POLA_JENIS_UJIAN, type ApiFieldError, type PeriodeUjianBaris, type PeriodeUjianPatch, type PeriodeUjianRequest } from '@siakad/shared-types';

// Logika murni ADM-37 (periode ujian). Server tetap penentu: aturan yang sama diperiksa ulang di `PeriodeUjianService`.

export interface FormPeriode {
  id_semester: string;
  jenis_ujian: string;
  tgl_mulai: string;
  tgl_selesai: string;
}

export const formKosong = (): FormPeriode => ({ id_semester: '', jenis_ujian: '', tgl_mulai: '', tgl_selesai: '' });

export const formDari = (p: PeriodeUjianBaris): FormPeriode => ({ id_semester: p.id_semester, jenis_ujian: p.jenis_ujian, tgl_mulai: p.tgl_mulai, tgl_selesai: p.tgl_selesai });

const POLA_TANGGAL = /^\d{4}-\d{2}-\d{2}$/;
export const jenisBesar = (s: string): string => s.trim().toUpperCase();

/** Galat per field; kosong bila form boleh dikirim. `baru` = form tambah (semester wajib dipilih). */
export function periksaFormPeriode(f: FormPeriode, baru: boolean): ApiFieldError[] {
  const g: ApiFieldError[] = [];
  if (baru && !f.id_semester) g.push({ field: 'id_semester', message: 'Semester wajib dipilih' });
  if (!POLA_JENIS_UJIAN.test(jenisBesar(f.jenis_ujian))) g.push({ field: 'jenis_ujian', message: 'Jenis ujian 2-15 karakter tanpa spasi: huruf, angka, garis bawah, atau strip (mis. PTS, PAS)' });
  if (!POLA_TANGGAL.test(f.tgl_mulai)) g.push({ field: 'tgl_mulai', message: 'Tanggal mulai wajib diisi' });
  if (!POLA_TANGGAL.test(f.tgl_selesai)) g.push({ field: 'tgl_selesai', message: 'Tanggal selesai wajib diisi' });
  else if (POLA_TANGGAL.test(f.tgl_mulai) && f.tgl_selesai < f.tgl_mulai) g.push({ field: 'tgl_selesai', message: 'Tanggal selesai tidak boleh sebelum tanggal mulai' });
  return g;
}

export const bodyBuat = (f: FormPeriode): PeriodeUjianRequest => ({
  id_semester: f.id_semester,
  jenis_ujian: jenisBesar(f.jenis_ujian),
  tgl_mulai: f.tgl_mulai,
  tgl_selesai: f.tgl_selesai,
});

/** Hanya kolom yang benar-benar berubah; kosong berarti tidak ada perubahan (server menolak body kosong). */
export function bodyUbah(f: FormPeriode, asli: PeriodeUjianBaris): PeriodeUjianPatch {
  const b: PeriodeUjianPatch = {};
  if (jenisBesar(f.jenis_ujian) !== asli.jenis_ujian) b.jenis_ujian = jenisBesar(f.jenis_ujian);
  if (f.tgl_mulai !== asli.tgl_mulai) b.tgl_mulai = f.tgl_mulai;
  if (f.tgl_selesai !== asli.tgl_selesai) b.tgl_selesai = f.tgl_selesai;
  return b;
}

/** "Lunas 149 · Terblokir 129 · Dispensasi 2 · Berakhir 1"; null bila periode belum pernah dievaluasi (semua nol). */
export function ringkasKartu(k: PeriodeUjianBaris['kartu']): string | null {
  const jumlah = k.REGULAR_UNLOCKED + k.BLOCKED + k.TEMPORARY_OVERRIDE + k.EXPIRED_OVERRIDE;
  if (jumlah === 0) return null;
  return `Lunas ${k.REGULAR_UNLOCKED} · Terblokir ${k.BLOCKED} · Dispensasi ${k.TEMPORARY_OVERRIDE} · Berakhir ${k.EXPIRED_OVERRIDE}`;
}

/** Peringatan bila lebih dari satu periode aktif: status kartu bawaan mengikuti periode dengan tanggal mulai terbaru. */
export function peringatanAktifBersamaan(daftar: Pick<PeriodeUjianBaris, 'is_active' | 'jenis_ujian'>[]): string | null {
  const aktif = daftar.filter((p) => p.is_active);
  if (aktif.length < 2) return null;
  return `${aktif.length} periode aktif bersamaan (${aktif.map((p) => p.jenis_ujian).join(', ')}). Kartu ujian dan dispensasi bawaan mengikuti periode dengan tanggal mulai terbaru; nonaktifkan yang sudah selesai.`;
}

export const TEKS_KONFIRMASI_AKTIVASI = 'Status kartu ujian seluruh siswa aktif akan dihitung dari tunggakan SPP sampai tanggal mulai ujian.';
