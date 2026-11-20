import { CAlert, CBadge, CCard, CCardBody, CSpinner, CTable } from '@coreui/react';
import { useQuery } from '@tanstack/react-query';
import { host } from '../../../app/host';
import { ApiError } from '../../../lib/api-client';
import { tanggalIndonesia } from '../../../lib/format';
import { rupiah } from '../../keuangan/keuangan';
import { riwayatDispensasi } from '../api';
import { hariTerakhirBerlaku, tanggalWib } from '../dispensasi';

const pesanGalat = (e: unknown) => (e instanceof ApiError ? e.message : 'Terjadi kesalahan pada server');

/**
 * KSR-09 Riwayat dispensasi (baca saja): jejak semua dispensasi kartu ujian pada periode aktif, terbaru dulu, dengan jumlah per petugas.
 * Dipasang di portal kasir (bendahara) dan admin (bendahara, admin jenjang, kepala sekolah).
 */
export function RiwayatDispensasiPage() {
  const q = useQuery({ queryKey: [host.jenjang ?? 'YAYASAN', 'ujian', 'riwayat-dispensasi'], queryFn: () => riwayatDispensasi() });
  const d = q.data?.data;
  return (
    <>
      <h4 className="mb-3">Riwayat Dispensasi Kartu Ujian</h4>
      {q.isLoading && <CSpinner size="sm" />}
      {q.isError && <CAlert color="danger">{pesanGalat(q.error)}</CAlert>}
      {d && (
        <>
          <div className="d-flex flex-wrap gap-2 mb-3">
            {d.per_petugas.length === 0 ? <span className="text-body-secondary">Belum ada dispensasi pada periode ini.</span>
              : d.per_petugas.map((p) => <CBadge key={p.nama_petugas} color="info">{p.nama_petugas}: {p.jumlah} dispensasi</CBadge>)}
          </div>
          <CCard>
            <CCardBody>
              <CTable small responsive hover className="mb-0">
                <thead><tr><th>Waktu</th><th>Siswa</th><th>Petugas</th><th>Alasan</th><th className="text-end">Tunggakan</th><th>Berlaku</th><th>Status</th></tr></thead>
                <tbody>
                  {d.baris.map((r) => (
                    <tr key={r.id}>
                      <td>{tanggalIndonesia(tanggalWib(new Date(r.created_at)))}</td>
                      <td>{r.nama_siswa}<div className="small text-body-secondary">{r.nis ?? '-'}</div></td>
                      <td>{r.nama_petugas ?? '-'}</td>
                      <td>{r.alasan_dispensasi}</td>
                      <td className="text-end">{rupiah(r.nominal_tunggakan_saat_itu)}</td>
                      <td>{tanggalIndonesia(tanggalWib(new Date(r.berlaku_mulai)))} - {hariTerakhirBerlaku(r.berlaku_sampai)}</td>
                      <td><CBadge color={r.aktif ? 'warning' : 'secondary'}>{r.aktif ? 'Aktif' : 'Selesai'}</CBadge></td>
                    </tr>
                  ))}
                </tbody>
              </CTable>
            </CCardBody>
          </CCard>
        </>
      )}
    </>
  );
}
