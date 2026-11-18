import type { PeranAbsensiHarian, Role } from '@siakad/shared-types';
import { useQuery } from '@tanstack/react-query';
import { host } from '../../app/host';
import { hasRole } from '../../lib/access';
import { ambil } from '../../lib/api-client';
import { useSesi } from '../auth/sesi';
import { daftarSemester } from '../kelas/api';
import type { Rombel } from '../master/tipe';
import { rombelAbsensiSaya } from './api';

/**
 * Rombel yang boleh dipilih di ADM-25 dan ADM-26, semester aktif. User dengan salah satu `roleBebas` (sama dengan
 * pemeriksaan service absensi) memilih dari semua rombel. Selain itu: rombel yang diwalikan user atau yang ditautkan ke akun
 * sekretaris kelas user (`GET /absensi/rombel-saya`, KEP-25), beserta `peran` user di rombel itu.
 */
export function usePilihanRombel(roleBebas: Role[]) {
  const jenjang = host.jenjang ?? 'YAYASAN';
  const me = useSesi((s) => s.me);
  const bebas = me !== null && hasRole(me, ['SUPER_ADMIN', ...roleBebas], host.jenjang);
  const semQ = useQuery({ queryKey: [jenjang, 'semester'], queryFn: daftarSemester, retry: false, enabled: bebas });
  const idSemester = semQ.data?.data.find((s) => s.is_active)?.id ?? '';
  const rombelQ = useQuery({
    queryKey: [jenjang, 'rombel', 'pilihan', idSemester],
    queryFn: () => ambil<Rombel[]>('/rombel', { params: { limit: 100, id_semester: idSemester } }),
    enabled: bebas && idSemester !== '',
  });
  const waliQ = useQuery({ queryKey: [jenjang, 'absensi', 'rombel-saya'], queryFn: rombelAbsensiSaya, enabled: !bebas, retry: false });
  const daftar: { id: string; nama_rombel: string; peran: PeranAbsensiHarian | null }[] = bebas
    ? (rombelQ.data?.data ?? []).map((r) => ({ id: r.id, nama_rombel: r.nama_rombel, peran: null }))
    : waliQ.data?.data ?? [];
  return {
    bebas,
    daftar,
    memuat: bebas ? semQ.isLoading || rombelQ.isLoading : waliQ.isLoading,
    galat: (bebas ? rombelQ.error : waliQ.error) ?? null,
  };
}
