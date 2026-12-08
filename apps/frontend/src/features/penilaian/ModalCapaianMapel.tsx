import { cilPencil } from '@coreui/icons';
import CIcon from '@coreui/icons-react';
import {
  CAlert, CBadge, CButton, CFormTextarea, CModal, CModalBody, CModalFooter, CModalHeader, CModalTitle, CSpinner,
  CTable, CTableBody, CTableDataCell, CTableHead, CTableHeaderCell, CTableRow,
} from '@coreui/react';
import type { JenisRapor, RaporBarisIntrakurikuler } from '@siakad/shared-types';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { host } from '../../app/host';
import { useDialog } from '../../components/ui/Dialogs';
import { ApiError } from '../../lib/api-client';
import { isiRaporRombel, ubahDeskripsiRapor } from '../rapor/api';

const pesanGalat = (e: unknown) => (e instanceof ApiError ? e.message : 'Terjadi kesalahan pada server');

/**
 * Modal Edit Capaian Kompetensi Rapor langsung dari halaman Input Nilai Sumatif / K13 (FITUR-04 / UX-WF-A8).
 * Memungkinkan Guru Mapel & Admin menyunting deskripsi capaian per siswa untuk mapel yang sedang dibuka tanpa berpindah halaman.
 */
export function ModalCapaianMapel(p: {
  visible: boolean;
  onClose: () => void;
  idRombel: string;
  idSemester: string;
  idMataPelajaran: string;
  namaMapel: string;
  namaRombel: string;
  jenisRapor: JenisRapor;
  bolehTulis: boolean;
  adalahAdmin: boolean;
  periodeTutup: boolean;
}) {
  const jenjang = host.jenjang ?? 'YAYASAN';
  const dialog = useDialog();
  const qc = useQueryClient();
  const [editBaris, setEditBaris] = useState<RaporBarisIntrakurikuler | null>(null);
  const [deskUmum, setDeskUmum] = useState('');
  const [deskP, setDeskP] = useState('');
  const [deskK, setDeskK] = useState('');
  const [alasan, setAlasan] = useState('');

  const q = useQuery({
    queryKey: [jenjang, 'rapor', 'isi', p.idRombel, p.idSemester, p.jenisRapor, p.idMataPelajaran],
    queryFn: () => isiRaporRombel(p.idRombel, p.idSemester, p.jenisRapor, p.idMataPelajaran),
    enabled: p.visible && p.idRombel !== '' && p.idSemester !== '' && p.idMataPelajaran !== '',
    retry: false,
  });

  const baris = q.data?.data ?? [];
  const diblokirPeriode = p.periodeTutup && !p.adalahAdmin;

  const simpan = useMutation({
    mutationFn: (opsi: { baris: RaporBarisIntrakurikuler; reset?: boolean }) => {
      const r = opsi.baris;
      const body = r.jenis_kurikulum === 'K13'
        ? {
            deskripsi_pengetahuan_custom: opsi.reset ? null : (deskP.trim() === '' ? null : deskP.trim()),
            deskripsi_keterampilan_custom: opsi.reset ? null : (deskK.trim() === '' ? null : deskK.trim()),
          }
        : {
            deskripsi_capaian_custom: opsi.reset ? null : (deskUmum.trim() === '' ? null : deskUmum.trim()),
          };
      return ubahDeskripsiRapor(r.id, {
        ...body,
        ...(p.periodeTutup && p.adalahAdmin ? { alasan_override: alasan.trim() } : {}),
      });
    },
    onSuccess: async (res) => {
      setEditBaris(null);
      setAlasan('');
      await qc.invalidateQueries({ queryKey: [jenjang, 'rapor'] });
      dialog.sukses(res.message);
    },
    onError: (e) => dialog.gagal(pesanGalat(e)),
  });

  const bukaSunting = (r: RaporBarisIntrakurikuler) => {
    setDeskUmum(r.deskripsi_capaian_custom ?? r.deskripsi_capaian ?? '');
    setDeskP(r.deskripsi_pengetahuan_custom ?? r.deskripsi_pengetahuan ?? '');
    setDeskK(r.deskripsi_keterampilan_custom ?? r.deskripsi_keterampilan ?? '');
    setAlasan('');
    setEditBaris(r);
  };

  return (
    <CModal visible={p.visible} onClose={() => { setEditBaris(null); p.onClose(); }} size="xl" scrollable>
      <CModalHeader>
        <CModalTitle>
          Capaian Kompetensi Rapor ({p.jenisRapor}) · {p.namaMapel} · {p.namaRombel}
        </CModalTitle>
      </CModalHeader>
      <CModalBody>
        {editBaris ? (
          <div>
            <div className="d-flex justify-content-between align-items-center mb-2">
              <h6 className="mb-0">Edit Capaian · {editBaris.nama_siswa ?? 'Siswa'}</h6>
              <CButton size="sm" color="secondary" variant="outline" onClick={() => setEditBaris(null)}>
                ← Kembali ke Daftar Siswa
              </CButton>
            </div>
            {editBaris.jenis_kurikulum === 'K13' ? (
              <>
                <div className="mb-3">
                  <div className="d-flex justify-content-between align-items-center mb-1">
                    <label className="form-label mb-0 fw-semibold" htmlFor="modal-k13-p">
                      Deskripsi Pengetahuan ({editBaris.nilai_pengetahuan?.toFixed(1) ?? '-'} / {editBaris.predikat_pengetahuan ?? '-'})
                    </label>
                    <CButton size="sm" color="link" className="p-0" onClick={() => setDeskP('')}>Kosongkan (otomatis)</CButton>
                  </div>
                  {editBaris.deskripsi_pengetahuan_otomatis && (
                    <div className="small text-body-secondary border rounded p-2 mb-2 bg-body-tertiary">
                      <strong>Teks otomatis:</strong> {editBaris.deskripsi_pengetahuan_otomatis}
                    </div>
                  )}
                  <CFormTextarea id="modal-k13-p" rows={3} maxLength={2000} value={deskP} onChange={(e) => setDeskP(e.target.value)} />
                </div>
                <div className="mb-2">
                  <div className="d-flex justify-content-between align-items-center mb-1">
                    <label className="form-label mb-0 fw-semibold" htmlFor="modal-k13-k">
                      Deskripsi Keterampilan ({editBaris.nilai_keterampilan?.toFixed(1) ?? '-'} / {editBaris.predikat_keterampilan ?? '-'})
                    </label>
                    <CButton size="sm" color="link" className="p-0" onClick={() => setDeskK('')}>Kosongkan (otomatis)</CButton>
                  </div>
                  {editBaris.deskripsi_keterampilan_otomatis && (
                    <div className="small text-body-secondary border rounded p-2 mb-2 bg-body-tertiary">
                      <strong>Teks otomatis:</strong> {editBaris.deskripsi_keterampilan_otomatis}
                    </div>
                  )}
                  <CFormTextarea id="modal-k13-k" rows={3} maxLength={2000} value={deskK} onChange={(e) => setDeskK(e.target.value)} />
                </div>
              </>
            ) : (
              <>
                {editBaris.deskripsi_capaian_otomatis && (
                  <div className="small text-body-secondary border rounded p-2 mb-2 bg-body-tertiary" style={{ whiteSpace: 'pre-line' }}>
                    <strong>Teks otomatis sistem:</strong>{'\n'}{editBaris.deskripsi_capaian_otomatis}
                  </div>
                )}
                <label className="form-label fw-semibold mb-1" htmlFor="modal-merdeka-desk">Deskripsi Capaian Kompetensi</label>
                <CFormTextarea id="modal-merdeka-desk" rows={4} maxLength={2000} value={deskUmum} onChange={(e) => setDeskUmum(e.target.value)} />
                <p className="small text-body-secondary mt-1 mb-0">
                  Panduan cetak PDF Merdeka: gunakan 2 baris dipisah Enter — baris 1 capaian tertinggi, baris 2 capaian yang perlu pendampingan.
                </p>
              </>
            )}
            {p.periodeTutup && p.adalahAdmin && (
              <div className="mt-3">
                <label className="form-label" htmlFor="modal-alasan-override">
                  Alasan koreksi di luar periode {p.jenisRapor} (wajib, 3–500 karakter)
                </label>
                <CFormTextarea id="modal-alasan-override" rows={2} maxLength={500} value={alasan} onChange={(e) => setAlasan(e.target.value)} />
              </div>
            )}
            <div className="d-flex justify-content-between align-items-center gap-2 mt-3">
              <CButton
                size="sm"
                color="warning"
                variant="outline"
                disabled={simpan.isPending || diblokirPeriode || (p.periodeTutup && p.adalahAdmin && alasan.trim().length < 3)}
                onClick={() => simpan.mutate({ baris: editBaris, reset: true })}
              >
                Reset ke Otomatis
              </CButton>
              <div className="d-flex gap-2">
                <CButton size="sm" color="secondary" variant="outline" onClick={() => setEditBaris(null)}>Batal</CButton>
                <CButton
                  size="sm"
                  color="primary"
                  disabled={simpan.isPending || diblokirPeriode || (p.periodeTutup && p.adalahAdmin && alasan.trim().length < 3)}
                  onClick={() => simpan.mutate({ baris: editBaris })}
                >
                  {simpan.isPending ? <CSpinner size="sm" /> : 'Simpan Capaian'}
                </CButton>
              </div>
            </div>
          </div>
        ) : q.isLoading ? (
          <CSpinner size="sm" />
        ) : q.isError ? (
          <CAlert color="danger" className="mb-0">{pesanGalat(q.error)}</CAlert>
        ) : baris.length === 0 ? (
          <CAlert color="info" className="mb-0">
            Belum ada baris nilai rapor <strong>{p.jenisRapor}</strong> yang dihitung untuk mapel ini. Jalankan <strong>Hitung nilai rapor</strong> terlebih dulu.
          </CAlert>
        ) : (
          <CTable small bordered hover responsive className="align-middle mb-0">
            <CTableHead>
              <CTableRow>
                <CTableHeaderCell>Siswa</CTableHeaderCell>
                <CTableHeaderCell className="text-center" style={{ width: 92 }}>Nilai Akhir</CTableHeaderCell>
                <CTableHeaderCell className="text-center" style={{ width: 88 }}>Sumber</CTableHeaderCell>
                <CTableHeaderCell>Capaian Kompetensi</CTableHeaderCell>
                {p.bolehTulis && <CTableHeaderCell className="text-end" style={{ width: 130 }}>Aksi</CTableHeaderCell>}
              </CTableRow>
            </CTableHead>
            <CTableBody>
              {baris.map((r) => (
                <CTableRow key={r.id}>
                  <CTableDataCell className="fw-medium">{r.nama_siswa ?? r.id_siswa}</CTableDataCell>
                  <CTableDataCell className="text-center fw-bold">
                    {r.nilai_akhir_angka === null ? <span className="text-danger fw-normal">kosong</span> : r.nilai_akhir_angka.toFixed(1)}
                    {r.predikat && <CBadge color="secondary" className="ms-1">{r.predikat}</CBadge>}
                  </CTableDataCell>
                  <CTableDataCell className="text-center">
                    <CBadge color={r.is_deskripsi_custom ? 'info' : 'secondary'}>
                      {r.is_deskripsi_custom ? 'Manual' : 'Otomatis'}
                    </CBadge>
                  </CTableDataCell>
                  <CTableDataCell className="small" style={{ whiteSpace: 'pre-line' }}>
                    {r.jenis_kurikulum === 'K13' ? (
                      <>
                        <div><strong>P:</strong> {r.deskripsi_pengetahuan ?? '-'}</div>
                        <div className="mt-1"><strong>K:</strong> {r.deskripsi_keterampilan ?? '-'}</div>
                      </>
                    ) : (r.deskripsi_capaian ?? '-')}
                  </CTableDataCell>
                  {p.bolehTulis && (
                    <CTableDataCell className="text-end">
                      <CButton
                        size="sm"
                        color="primary"
                        variant="outline"
                        disabled={r.is_locked || diblokirPeriode}
                        title={r.is_locked ? 'Rapor siswa ini sudah terkunci' : diblokirPeriode ? `Periode ${p.jenisRapor} ditutup` : 'Ubah capaian kompetensi'}
                        onClick={() => bukaSunting(r)}
                      >
                        <CIcon icon={cilPencil} size="sm" className="me-1" />
                        Edit Capaian
                      </CButton>
                    </CTableDataCell>
                  )}
                </CTableRow>
              ))}
            </CTableBody>
          </CTable>
        )}
      </CModalBody>
      {!editBaris && (
        <CModalFooter>
          <CButton color="secondary" variant="outline" onClick={p.onClose}>Tutup</CButton>
        </CModalFooter>
      )}
    </CModal>
  );
}
