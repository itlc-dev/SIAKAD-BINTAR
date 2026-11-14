import { CAlert, CButton, CCard, CCardBody, CSpinner } from '@coreui/react';
import { useQuery } from '@tanstack/react-query';
import { host } from '../../../app/host';
import { useDialog } from '../../../components/ui/Dialogs';
import { ApiError } from '../../../lib/api-client';
import { bukaPdfRapor, raporSaya } from '../api';
import { labelRaporSiswa } from '../rapor';

const pesanGalat = (e: unknown) => (e instanceof ApiError ? e.message : 'Terjadi kesalahan pada server');

/**
 * SO-02 Rapor (portal siswa, mobile-first). PDF adalah satu-satunya bentuk rapor untuk siswa: nilai tidak ditampilkan di layar (GAP-20)
 * dan isi rapor tidak terlihat sebelum disahkan kepala sekolah. Backend memakai siswa dari token; id dari klien diabaikan untuk SISWA.
 * Orang tua menyusul pemilih anak (GAP-22); endpoint sudah menerima ORANG_TUA dengan id_siswa.
 */
export function RaporSiswaPage() {
  const jenjang = host.jenjang ?? 'YAYASAN';
  const dialog = useDialog();
  const q = useQuery({ queryKey: [jenjang, 'rapor', 'saya'], queryFn: () => raporSaya(), retry: false });
  const daftar = q.data?.data ?? [];

  const unduh = async (idSiswa: string, idSemester: string) => {
    try {
      await bukaPdfRapor(idSiswa, idSemester);
    } catch (e) {
      dialog.gagal(pesanGalat(e));
    }
  };

  return (
    <>
      <h4 className="mb-3">Rapor</h4>
      {q.isLoading && <CSpinner size="sm" />}
      {q.isError && <CAlert color="danger">{pesanGalat(q.error)}</CAlert>}
      {q.isSuccess && daftar.length === 0 && <CAlert color="info">Belum ada data semester untuk Anda.</CAlert>}
      {daftar.map((r) => {
        const label = labelRaporSiswa(r.status_rapor, r.pdf);
        return (
          <CCard key={r.id_semester} className="mb-3">
            <CCardBody className="d-flex justify-content-between align-items-center gap-3 flex-wrap">
              <div>
                <div className="fw-semibold">{r.nama_semester}</div>
                <div className="small text-body-secondary">{r.nama_tahun_ajaran}</div>
                <div className={`small text-${label.warna === 'secondary' ? 'body-secondary' : label.warna}`}>{label.teks}</div>
              </div>
              {r.pdf === 'SIAP' && <CButton color="primary" onClick={() => void unduh(r.id_siswa, r.id_semester)}>Unduh Rapor</CButton>}
            </CCardBody>
          </CCard>
        );
      })}
      <p className="small text-body-secondary">Keaslian rapor bisa dicek dengan memindai QR di halaman rapor.</p>
    </>
  );
}
