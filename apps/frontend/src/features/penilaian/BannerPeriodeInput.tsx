import { CAlert } from '@coreui/react';
import type { JenisPeriodeInput } from '@siakad/shared-types';
import { useQuery } from '@tanstack/react-query';
import { host } from '../../app/host';
import { daftarPeriodeInput } from './api';
import { NAMA_JENIS_PERIODE, statusPeriode, waktuWib } from './periode';

/**
 * Spanduk buka/tutup pengisian nilai di halaman nilai (BUG-116). Hanya jenis yang punya periode untuk semester dan rombel itu yang
 * ditampilkan; tanpa periode sekolah belum mengatur dan pengisian bebas, jadi tidak ada spanduk. Server tetap penentu: di luar periode
 * simpan ditolak 423 kecuali Admin Jenjang. Peran yang tidak boleh membaca periode (403) tidak melihat spanduk, halaman tetap jalan.
 */
export function BannerPeriodeInput(p: { idSemester: string; idRombel: string; jenis: JenisPeriodeInput[]; keteranganTutup?: string }) {
  const q = useQuery({
    queryKey: [host.jenjang ?? 'YAYASAN', 'penilaian', 'periode-input', p.idSemester],
    queryFn: () => daftarPeriodeInput(p.idSemester),
    enabled: p.idSemester !== '',
    retry: false,
  });
  const daftar = q.data?.data ?? [];
  const sekarang = new Date();
  const baris = p.jenis.map((j) => ({ j, s: statusPeriode(daftar, j, p.idSemester, p.idRombel, sekarang) })).filter((x) => x.s.status !== 'TIDAK_DIBATASI');
  if (baris.length === 0) return null;
  const infoTutup = p.keteranganTutup ?? 'Nilai dan hitung rapor tidak bisa diubah guru; Admin Jenjang wajib menyertakan alasan koreksi (tercatat di audit log).';
  return (
    <>
      {baris.map(({ j, s }) => (
        <CAlert key={j} color={s.status === 'DIBUKA' ? 'success' : 'warning'} className="py-2">
          <strong>{NAMA_JENIS_PERIODE[j]}: </strong>
          {s.status === 'DIBUKA' && <>pengisian dibuka sampai {waktuWib(s.sampai)}.</>}
          {s.status === 'BELUM_DIBUKA' && <>belum dibuka, mulai {waktuWib(s.mulai)}. {infoTutup}</>}
          {s.status === 'DITUTUP' && <>pengisian ditutup sejak {waktuWib(s.sejak)}. {infoTutup}</>}
        </CAlert>
      ))}
    </>
  );
}
