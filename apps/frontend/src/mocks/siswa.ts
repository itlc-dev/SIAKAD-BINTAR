// Data dummy untuk spike F1-16. Bukan data siswa asli. Rombel dan akun tidak ada di sini: `GET /siswa` tidak mengirimnya (BUG-003).
export interface SiswaBaris {
  id: string;
  nis: string;
  nisn: string;
  nama_lengkap: string;
  jenis_kelamin: 'L' | 'P';
  tahun_masuk: number;
  status_siswa: 'AKTIF' | 'LULUS' | 'PINDAH';
}

const NAMA = ['Adit Pratama', 'Bima Lubis', 'Citra Dewi', 'Dian Kusuma', 'Eka Saputra', 'Fajar Nugroho', 'Gita Lestari',
  'Hana Putri', 'Indra Wijaya', 'Jihan Amelia', 'Kevin Santoso', 'Lina Marlina', 'Maya Sari', 'Nanda Rahma'];
const STATUS = ['AKTIF', 'AKTIF', 'AKTIF', 'LULUS', 'PINDAH'] as const;

export const SISWA_DUMMY: SiswaBaris[] = Array.from({ length: 57 }, (_, i) => ({
  id: `00000000-0000-4000-8000-${String(i + 1).padStart(12, '0')}`,
  nis: String(2400 + i),
  nisn: `31${String(10000000 + i * 37)}`,
  nama_lengkap: `${NAMA[i % NAMA.length]} ${i + 1}`,
  jenis_kelamin: i % 2 === 0 ? 'L' : 'P',
  tahun_masuk: 2022 + (i % 4),
  status_siswa: STATUS[i % STATUS.length],
}));
