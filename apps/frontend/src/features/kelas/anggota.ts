import type { AnggotaRombel, PenempatanInput, Siswa } from '@siakad/shared-types';

// Pembentuk daftar anggota rombel (ADM-13). Modul murni agar mudah diuji (BUG-004).
// `PUT /rombel/:id/siswa` MENGGANTIKAN seluruh daftar siswa AKTIF: siswa yang tidak ikut terkirim dikeluarkan dari rombel.
// Karena itu isi awal mode ubah harus daftar anggota yang sebenarnya, tidak boleh kosong karena salah baca respons.

export interface Entri {
  /** `id_siswa`. */
  id: string;
  nis: string;
  nisn: string;
  nama_lengkap: string;
  jenis_kelamin: 'L' | 'P';
  /** Teks isian. Kosong = tidak dikirim: server mempertahankan nomor lama atau menetapkannya sendiri. */
  nomor_urut: string;
}

/** Isi awal mode ubah, dari `GET /rombel/:id/siswa` (hanya penempatan AKTIF). */
export const keEntri = (a: AnggotaRombel): Entri => ({
  id: a.id_siswa,
  nis: a.nis,
  nisn: a.nisn ?? '',
  nama_lengkap: a.nama_lengkap,
  jenis_kelamin: a.jenis_kelamin,
  nomor_urut: a.nomor_urut === null ? '' : String(a.nomor_urut),
});

export const entriDariSiswa = (s: Siswa, nomorUrut: number): Entri => ({
  id: s.id,
  nis: s.nis,
  nisn: s.nisn ?? '',
  nama_lengkap: s.nama_lengkap,
  jenis_kelamin: s.jenis_kelamin,
  nomor_urut: String(nomorUrut),
});

/** Nomor urut berikutnya setelah nomor terbesar di daftar. */
export const nomorBerikut = (daftar: Entri[]): number => daftar.reduce((m, e) => Math.max(m, Number(e.nomor_urut) || 0), 0) + 1;

/** Body `PUT /rombel/:id/siswa`. `nomor_urut` kosong tidak dikirim (backend mempertahankan nomor lama, `SetPenempatanDto`). */
export function bodyPenempatan(daftar: Entri[]): { siswa: PenempatanInput[] } {
  return {
    siswa: daftar.map((e) => {
      const t = e.nomor_urut.trim();
      return t === '' ? { id_siswa: e.id } : { id_siswa: e.id, nomor_urut: Number(t) };
    }),
  };
}

/** Validasi klien yang meniru `SetPenempatanDto` dan aturan service. Null = lolos. */
export function periksaAnggota(daftar: Entri[], kapasitas: number | null): string | null {
  if (daftar.length > 200) return 'Satu permintaan maksimal 200 siswa';
  if (kapasitas !== null && daftar.length > kapasitas) return `Jumlah siswa (${daftar.length}) melebihi kapasitas kelas (${kapasitas})`;
  const nomor = daftar.map((e) => e.nomor_urut.trim()).filter((n) => n !== '');
  if (nomor.some((n) => !/^\d+$/.test(n) || Number(n) < 1 || Number(n) > 1000)) return 'Nomor urut harus bilangan bulat 1 sampai 1000';
  if (new Set(nomor).size !== nomor.length) return 'Nomor urut tidak boleh sama';
  return null;
}

/** Berapa siswa yang akan keluar dan masuk bila daftar ini disimpan, dibanding anggota yang ada sekarang. */
export function ringkasPerubahan(awal: AnggotaRombel[], daftar: Entri[]): { dikeluarkan: number; ditambah: number } {
  const lama = new Set(awal.map((a) => a.id_siswa));
  const baru = new Set(daftar.map((e) => e.id));
  return { dikeluarkan: [...lama].filter((id) => !baru.has(id)).length, ditambah: [...baru].filter((id) => !lama.has(id)).length };
}

/**
 * Alasan "Ubah anggota" tidak boleh dibuka (null = boleh). Menjaga agar daftar yang gagal dimuat, atau yang kosong padahal
 * rombel berisi siswa, tidak pernah menjadi isi awal: Simpan akan mengeluarkan seluruh siswa (BUG-004).
 */
export function alasanTidakBolehUbah(p: { memuat: boolean; galat: boolean; jumlahAnggota: number; jumlahRombel: number }): string | null {
  if (p.memuat) return 'Daftar anggota masih dimuat';
  if (p.galat) return 'Daftar anggota gagal dimuat, muat ulang halaman ini sebelum mengubah anggota';
  if (p.jumlahAnggota === 0 && p.jumlahRombel > 0) {
    return `Rombel tercatat berisi ${p.jumlahRombel} siswa tetapi daftar anggota kosong. Muat ulang halaman ini; mengubah anggota ditahan agar tidak mengeluarkan semua siswa`;
  }
  return null;
}
