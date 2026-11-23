import { CAlert, CButton, CSpinner } from '@coreui/react';
import { useQuery } from '@tanstack/react-query';
import { host } from '../../../app/host';
import { ApiError } from '../../../lib/api-client';
import { tanggalIndonesia } from '../../../lib/format';
import { cetakKartu, statusKartu } from '../api';
import { KartuUjianCetak } from '../KartuUjianCetak';
import { labelStatusKartu, namaJenisUjian } from '../ujian';

const pesanGalat = (e: unknown) => (e instanceof ApiError ? e.message : 'Terjadi kesalahan pada server');

/**
 * SO-04 Kartu ujian (portal siswa; sprint Putaran 5, BUG-070, BUG-071). Status selalu dievaluasi ulang server (`fn_evaluasi_kartu`).
 * 403 dari cetak ditampilkan sebagai pesan status, bukan halaman 403. Orang tua menyusul pemilih anak (GAP-22).
 */
export function KartuUjianSayaPage() {
  const jenjang = host.jenjang ?? 'YAYASAN';
  const status = useQuery({ queryKey: [jenjang, 'ujian', 'kartu-status'], queryFn: () => statusKartu(), retry: false });
  const s = status.data?.data;
  const label = s ? labelStatusKartu(s.status_akses) : null;
  const kartu = useQuery({
    queryKey: [jenjang, 'ujian', 'kartu-cetak', s?.periode.id],
    queryFn: () => cetakKartu(undefined, s?.periode.id),
    enabled: !!label?.bisaCetak && !!s?.periode.id,
    retry: false,
  });

  return (
    <>
      <h4 className="mb-3 d-print-none">Kartu Ujian</h4>
      {s && (
        <p className="text-body-secondary mb-3 d-print-none">
          Periode: <strong>{namaJenisUjian(s.periode.jenis_ujian)}</strong> ({tanggalIndonesia(s.periode.tgl_mulai)} - {tanggalIndonesia(s.periode.tgl_selesai)})
        </p>
      )}
      {status.isLoading && <CSpinner size="sm" className="d-print-none" />}
      {status.isError && <CAlert color="info" className="d-print-none">{pesanGalat(status.error)}</CAlert>}
      {s && label && (
        <CAlert color={label.warna} className="d-print-none">
          {label.teks}
          {!label.bisaCetak && s.tunggakan > 0 && <> (tunggakan <strong>Rp {s.tunggakan.toLocaleString('id-ID')}</strong>). Pembayaran dilakukan di kasir sekolah.</>}
        </CAlert>
      )}
      {kartu.isLoading && <CSpinner size="sm" className="d-print-none" />}
      {kartu.isError && <CAlert color="warning" className="d-print-none">{pesanGalat(kartu.error)}</CAlert>}
      {kartu.data && (
        <>
          <KartuUjianCetak data={kartu.data.data} />
          <CButton color="primary" className="mt-3 d-print-none" onClick={() => window.print()}>Cetak Kartu</CButton>
        </>
      )}
    </>
  );
}
