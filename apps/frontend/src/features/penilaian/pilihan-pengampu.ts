import { useQuery } from '@tanstack/react-query';
import { useMemo } from 'react';
import { host } from '../../app/host';
import { daftarSemester } from '../kelas/api';
import { daftarPengampu } from './api';
import { tebakTingkatDariNamaRombel, type PilihanPengampuItem } from './nilai';

export { kelompokRombel, tebakTingkatDariNamaRombel, type PilihanPengampuItem } from './nilai';

/**
 * Pengampu semester aktif untuk dropdown bertingkat ADM-18/ADM-19 (Tingkat → Rombel/Mapel).
 * Guru hanya menerima pengampu miliknya (`GET /pengampu`, GAP-05); admin jenjang menerima semua.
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

  const daftar = useMemo<PilihanPengampuItem[]>(() => (pmQ.data?.data ?? [])
    .filter((p) => p.is_active)
    .map((p) => ({
      id: p.id,
      id_rombel: p.id_rombel,
      nama_rombel: p.nama_rombel,
      nama_mapel: p.nama_mapel,
      tingkat: p.tingkat?.trim() || tebakTingkatDariNamaRombel(p.nama_rombel),
      label: `${p.nama_rombel} · ${p.nama_mapel}`,
    })), [pmQ.data]);

  const tingkatList = useMemo(() => [...new Set(daftar.map((d) => d.tingkat).filter(Boolean))]
    .sort((a, b) => Number(a) - Number(b) || a.localeCompare(b)), [daftar]);

  return { daftar, tingkatList, memuat: semQ.isLoading || pmQ.isLoading, galat: semQ.error ?? pmQ.error ?? null };
}
