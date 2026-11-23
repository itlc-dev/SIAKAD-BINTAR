import type { TujuanPembelajaran } from '@siakad/shared-types';

/** Kalimat deskripsi rapor yang dibentuk dari TP (ADM-16, "pratinjau saat mengetik"). Kosong = tidak ada pratinjau. */
export function pratinjauKalimat(deskripsiTp: string): string {
  const d = deskripsiTp.trim();
  return d ? `Menunjukkan penguasaan yang baik dalam ${d}.` : '';
}

/** Peringatan bagi TP yang sudah dinilai: mengubah atau menghapusnya mengubah arti nilai lama. Kosong bila belum dipakai. */
export function peringatanTp(tp: Pick<TujuanPembelajaran, 'jumlah_nilai'>, aksi: 'ubah' | 'hapus'): string {
  if (tp.jumlah_nilai <= 0) return '';
  return aksi === 'ubah'
    ? `TP ini sudah dipakai ${tp.jumlah_nilai} nilai. Mengubah deskripsinya mengubah arti nilai yang sudah ada dan kalimat deskripsi rapor berikutnya. Lanjutkan?`
    : `TP ini sudah dipakai ${tp.jumlah_nilai} nilai dan tidak bisa dihapus.`;
}

/** Label sebaran TP: terpusat (semua rombel) atau khusus satu rombel. */
export const labelSebaranTp = (tp: Pick<TujuanPembelajaran, 'id_rombel' | 'nama_rombel'>): string =>
  tp.id_rombel ? `Khusus ${tp.nama_rombel ?? 'rombel'}` : 'Terpusat';
