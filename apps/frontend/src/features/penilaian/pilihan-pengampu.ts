import { useQuery } from '@tanstack/react-query';
import { host } from '../../app/host';
import { daftarSemester } from '../kelas/api';
import { daftarPengampu } from './api';

/**
 * Pengampu semester aktif untuk dropdown ADM-18/ADM-19 ("Matematika · VII-A"). Guru hanya menerima pengampu miliknya
 * (`GET /pengampu`, GAP-05); admin jenjang menerima semua.
 */
export function usePilihanPengampu() {
  const jenjang = host.jenjang ?? 'YAYASAN';
  const semQ = useQuery({ queryKey: [jenjang, 'semester'], queryFn: daftarSemester, retry: false });
  const idSemester = semQ.data?.data.find((s) => s.is_active)?.id ?? '';
  const pmQ = useQuery({
    queryKey: [jenjang, 'pengampu', 'pilihan', idSemester],
    queryFn: () => daftarPengampu(idSemester),
    enabled: idSemester !== '',
    retry: false,
  });
  const daftar = (pmQ.data?.data ?? []).filter((p) => p.is_active).map((p) => ({ id: p.id, label: `${p.nama_mapel} · ${p.nama_rombel}` }));
  return { daftar, memuat: semQ.isLoading || pmQ.isLoading, galat: semQ.error ?? pmQ.error ?? null };
}
