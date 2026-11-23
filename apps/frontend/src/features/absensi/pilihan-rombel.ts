import type { PeranAbsensiHarian, Role } from '@siakad/shared-types';
import { useQuery } from '@tanstack/react-query';
import { host } from '../../app/host';
import { hasRole } from '../../lib/access';
import { ambilSemua } from '../master/semua';
import { useSesi } from '../auth/sesi';
import { daftarSemester } from '../kelas/api';
import type { Rombel } from '../master/tipe';
import { rombelAbsensiSaya } from './api';

/**
 * Rombel yang boleh dipilih di ADM-25, ADM-26, ADM-20, dan ADM-22. Bawaan memakai semester aktif; bila `idSemesterDipilih`
 * diberikan (pemilih semester di layar rapor, BUG-054), rombel dimuat untuk semester tersebut.
 */
export function usePilihanRombel(roleBebas: Role[], idSemesterDipilih?: string) {
  const jenjang = host.jenjang ?? 'YAYASAN';
  const me = useSesi((s) => s.me);
  const bebas = me !== null && hasRole(me, ['SUPER_ADMIN', ...roleBebas], host.jenjang);
  const semQ = useQuery({ queryKey: [jenjang, 'semester'], queryFn: daftarSemester, retry: false, enabled: bebas && !idSemesterDipilih });
  const idSemester = idSemesterDipilih || semQ.data?.data.find((s) => s.is_active)?.id || '';
  const rombelQ = useQuery({
    queryKey: [jenjang, 'rombel', 'pilihan', idSemester],
    queryFn: () => ambilSemua<Rombel>('/rombel', { id_semester: idSemester }),
    enabled: bebas && idSemester !== '',
  });
  const waliQ = useQuery({
    queryKey: [jenjang, 'absensi', 'rombel-saya', idSemesterDipilih ?? 'aktif'],
    queryFn: () => rombelAbsensiSaya(idSemesterDipilih || undefined),
    enabled: !bebas,
    retry: false,
  });
  const daftar: { id: string; nama_rombel: string; peran: PeranAbsensiHarian | null }[] = bebas
    ? (rombelQ.data?.data ?? []).map((r) => ({ id: r.id, nama_rombel: r.nama_rombel, peran: null }))
    : waliQ.data?.data ?? [];
  return {
    bebas,
    daftar,
    memuat: bebas ? (!idSemesterDipilih && semQ.isLoading) || rombelQ.isLoading : waliQ.isLoading,
    galat: (bebas ? rombelQ.error : waliQ.error) ?? null,
  };
}
