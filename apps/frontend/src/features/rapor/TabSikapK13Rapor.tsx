import {
  CAlert, CBadge, CButton, CFormSelect, CFormTextarea, CModal, CModalBody, CModalFooter, CModalHeader, CModalTitle, CSpinner,
  CTable, CTableBody, CTableDataCell, CTableHead, CTableHeaderCell, CTableRow,
} from '@coreui/react';
import {
  LABEL_PREDIKAT_SIKAP_K13, PREDIKAT_SIKAP_K13_LIST,
  type PredikatSikapK13, type RaporSikapK13Siswa,
} from '@siakad/shared-types';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { host } from '../../app/host';
import { useDialog } from '../../components/ui/Dialogs';
import { PanelCard } from '../../components/ui/PanelCard';
import { ApiError } from '../../lib/api-client';
import { daftarSikapK13, simpanSikapK13 } from './api';
import { bisaDiubah, LABEL_STATUS, WARNA_STATUS } from './rapor';

const pesanGalat = (e: unknown) => (e instanceof ApiError ? e.message : 'Terjadi kesalahan pada server');

const WARNA_SIKAP: Record<PredikatSikapK13, string> = { SB: 'success', B: 'primary', C: 'warning', K: 'danger' };

const TEMPLAT_SPIRITUAL: Record<PredikatSikapK13, string> = {
  SB: 'Sangat baik dalam menjalankan ibadah, berdoa sebelum dan sesudah belajar, serta menunjukkan sikap syukur dan toleransi beragama.',
  B: 'Baik dalam menjalankan ibadah, berdoa dengan khusyuk, dan menghormati teman yang berbeda keyakinan.',
  C: 'Cukup baik dalam menjalankan ibadah dan berdoa, perlu terus dibimbing untuk konsisten dalam kebiasaan beribadah.',
  K: 'Perlu bimbingan khusus dalam membiasakan perilaku berdoa, ketaatan beribadah, dan sikap saling menghormati.',
};

const TEMPLAT_SOSIAL: Record<PredikatSikapK13, string> = {
  SB: 'Sangat baik dalam menunjukkan sikap jujur, disiplin, tanggung jawab, santun, peduli, dan percaya diri dalam berinteraksi di sekolah.',
  B: 'Baik dalam bersikap jujur, disiplin, bertanggung jawab, santun, dan mampu bekerja sama dengan teman maupun guru.',
  C: 'Cukup baik dalam bersikap disiplin dan bekerja sama, namun masih perlu meningkatkan tanggung jawab dan kepedulian sosial.',
  K: 'Perlu bimbingan intensif dalam menumbuhkan kedisiplinan, kejujuran, tanggung jawab, dan kepedulian terhadap sesama.',
};

interface IsianSikap {
  predikat_spiritual: PredikatSikapK13 | '';
  deskripsi_spiritual: string;
  predikat_sosial: PredikatSikapK13 | '';
  deskripsi_sosial: string;
}

/**
 * Tab Sikap Spiritual & Sosial K13 pada ADM-20 Rapor Kelas (`GET/PUT /rapor/sikap-k13`).
 * Skala predikat standar Kurikulum 2013: SB (Sangat Baik), B (Baik), C (Cukup), K (Kurang).
 */
export function TabSikapK13Rapor(p: {
  idRombel: string;
  idSemester: string;
  bolehTulis: boolean;
  adalahAdmin: boolean;
  sasTertutup: boolean;
}) {
  const jenjang = host.jenjang ?? 'YAYASAN';
  const dialog = useDialog();
  const qc = useQueryClient();

  const [edit, setEdit] = useState<RaporSikapK13Siswa | null>(null);
  const [isian, setIsian] = useState<IsianSikap>({ predikat_spiritual: '', deskripsi_spiritual: '', predikat_sosial: '', deskripsi_sosial: '' });
  const [alasan, setAlasan] = useState('');

  const q = useQuery({
    queryKey: [jenjang, 'rapor', 'sikap-k13', p.idRombel, p.idSemester],
    queryFn: () => daftarSikapK13(p.idRombel, p.idSemester),
    enabled: p.idRombel !== '' && p.idSemester !== '',
    retry: false,
  });
  const baris = q.data?.data ?? [];
  const terisi = baris.filter((b) => b.predikat_spiritual && b.predikat_sosial).length;
  const diblokirPeriode = p.sasTertutup && !p.adalahAdmin;

  const simpan = useMutation({
    mutationFn: (b: RaporSikapK13Siswa) => simpanSikapK13({
      id_siswa: b.id_siswa,
      id_semester: p.idSemester,
      predikat_spiritual: isian.predikat_spiritual === '' ? null : isian.predikat_spiritual,
      deskripsi_spiritual: isian.deskripsi_spiritual.trim() === '' ? null : isian.deskripsi_spiritual.trim(),
      predikat_sosial: isian.predikat_sosial === '' ? null : isian.predikat_sosial,
      deskripsi_sosial: isian.deskripsi_sosial.trim() === '' ? null : isian.deskripsi_sosial.trim(),
      ...(p.sasTertutup && p.adalahAdmin ? { alasan_override: alasan.trim() } : {}),
    }),
    onSuccess: async (r) => {
      setEdit(null);
      setAlasan('');
      await qc.invalidateQueries({ queryKey: [jenjang, 'rapor'] });
      dialog.sukses(r.message);
    },
    onError: (e) => dialog.gagal(pesanGalat(e)),
  });

  const bukaEdit = (b: RaporSikapK13Siswa) => {
    setIsian({
      predikat_spiritual: b.predikat_spiritual ?? '',
      deskripsi_spiritual: b.deskripsi_spiritual ?? '',
      predikat_sosial: b.predikat_sosial ?? '',
      deskripsi_sosial: b.deskripsi_sosial ?? '',
    });
    setAlasan('');
    setEdit(b);
  };

  return (
    <>
      <PanelCard
        judul="Sikap Spiritual &amp; Sosial (Kurikulum 2013)"
        aksi={<CBadge color={terisi === baris.length && baris.length > 0 ? 'success' : 'warning'}>Terisi {terisi}/{baris.length}</CBadge>}
      >
        {q.isLoading ? <CSpinner size="sm" /> : q.isError ? <CAlert color="danger">{pesanGalat(q.error)}</CAlert> : (
          <CTable small hover responsive className="align-middle mb-0">
            <CTableHead>
              <CTableRow>
                <CTableHeaderCell style={{ width: 44 }}>No</CTableHeaderCell>
                <CTableHeaderCell>Nama Siswa</CTableHeaderCell>
                <CTableHeaderCell>Sikap Spiritual</CTableHeaderCell>
                <CTableHeaderCell>Sikap Sosial</CTableHeaderCell>
                <CTableHeaderCell style={{ width: 90 }}>Status</CTableHeaderCell>
                {p.bolehTulis && <CTableHeaderCell style={{ width: 84 }} />}
              </CTableRow>
            </CTableHead>
            <CTableBody>
              {baris.map((b, i) => (
                <CTableRow key={b.id_siswa}>
                  <CTableDataCell>{b.nomor_urut ?? i + 1}</CTableDataCell>
                  <CTableDataCell className="fw-semibold">{b.nama_lengkap}</CTableDataCell>
                  <CTableDataCell className="small">
                    {b.predikat_spiritual
                      ? <CBadge color={WARNA_SIKAP[b.predikat_spiritual]} className="me-1">{b.predikat_spiritual}</CBadge>
                      : <span className="text-body-secondary">Belum diisi</span>}
                    {b.deskripsi_spiritual && <div className="text-body-secondary mt-1">{b.deskripsi_spiritual}</div>}
                  </CTableDataCell>
                  <CTableDataCell className="small">
                    {b.predikat_sosial
                      ? <CBadge color={WARNA_SIKAP[b.predikat_sosial]} className="me-1">{b.predikat_sosial}</CBadge>
                      : <span className="text-body-secondary">Belum diisi</span>}
                    {b.deskripsi_sosial && <div className="text-body-secondary mt-1">{b.deskripsi_sosial}</div>}
                  </CTableDataCell>
                  <CTableDataCell>
                    <CBadge color={WARNA_STATUS[b.status_rapor]}>{LABEL_STATUS[b.status_rapor]}</CBadge>
                  </CTableDataCell>
                  {p.bolehTulis && (
                    <CTableDataCell className="text-end">
                      <CButton size="sm" color="secondary" variant="ghost" disabled={!bisaDiubah(b) || diblokirPeriode} onClick={() => bukaEdit(b)}>
                        Isi Sikap
                      </CButton>
                    </CTableDataCell>
                  )}
                </CTableRow>
              ))}
              {baris.length === 0 && (
                <CTableRow><CTableDataCell colSpan={p.bolehTulis ? 6 : 5} className="text-center text-body-secondary">Belum ada siswa di rombel ini.</CTableDataCell></CTableRow>
              )}
            </CTableBody>
          </CTable>
        )}
      </PanelCard>

      <CModal visible={edit !== null} onClose={() => setEdit(null)} size="lg" alignment="center">
        <CModalHeader><CModalTitle>Sikap K13 · {edit?.nama_lengkap}</CModalTitle></CModalHeader>
        <CModalBody>
          <div className="mb-3">
            <div className="fw-semibold mb-1">1. Sikap Spiritual</div>
            <div className="d-flex flex-wrap gap-2 align-items-center mb-2">
              <CFormSelect
                size="sm" value={isian.predikat_spiritual} style={{ width: 'auto' }} aria-label="Predikat sikap spiritual"
                onChange={(e) => {
                  const v = e.target.value as PredikatSikapK13 | '';
                  setIsian((prev) => ({
                    ...prev,
                    predikat_spiritual: v,
                    deskripsi_spiritual: prev.deskripsi_spiritual.trim() === '' && v ? TEMPLAT_SPIRITUAL[v] : prev.deskripsi_spiritual,
                  }));
                }}
              >
                <option value="">Belum dipilih</option>
                {PREDIKAT_SIKAP_K13_LIST.map((k) => <option key={k} value={k}>{k} · {LABEL_PREDIKAT_SIKAP_K13[k]}</option>)}
              </CFormSelect>
              {isian.predikat_spiritual && (
                <CButton
                  size="sm" color="link" className="p-0"
                  onClick={() => isian.predikat_spiritual && setIsian({ ...isian, deskripsi_spiritual: TEMPLAT_SPIRITUAL[isian.predikat_spiritual] })}
                >
                  Isi templat {isian.predikat_spiritual}
                </CButton>
              )}
            </div>
            <CFormTextarea
              rows={3} maxLength={2000} placeholder="Deskripsi sikap spiritual siswa..."
              value={isian.deskripsi_spiritual}
              onChange={(e) => setIsian({ ...isian, deskripsi_spiritual: e.target.value })}
            />
          </div>

          <div className="mb-2">
            <div className="fw-semibold mb-1">2. Sikap Sosial</div>
            <div className="d-flex flex-wrap gap-2 align-items-center mb-2">
              <CFormSelect
                size="sm" value={isian.predikat_sosial} style={{ width: 'auto' }} aria-label="Predikat sikap sosial"
                onChange={(e) => {
                  const v = e.target.value as PredikatSikapK13 | '';
                  setIsian((prev) => ({
                    ...prev,
                    predikat_sosial: v,
                    deskripsi_sosial: prev.deskripsi_sosial.trim() === '' && v ? TEMPLAT_SOSIAL[v] : prev.deskripsi_sosial,
                  }));
                }}
              >
                <option value="">Belum dipilih</option>
                {PREDIKAT_SIKAP_K13_LIST.map((k) => <option key={k} value={k}>{k} · {LABEL_PREDIKAT_SIKAP_K13[k]}</option>)}
              </CFormSelect>
              {isian.predikat_sosial && (
                <CButton
                  size="sm" color="link" className="p-0"
                  onClick={() => isian.predikat_sosial && setIsian({ ...isian, deskripsi_sosial: TEMPLAT_SOSIAL[isian.predikat_sosial] })}
                >
                  Isi templat {isian.predikat_sosial}
                </CButton>
              )}
            </div>
            <CFormTextarea
              rows={3} maxLength={2000} placeholder="Deskripsi sikap sosial siswa..."
              value={isian.deskripsi_sosial}
              onChange={(e) => setIsian({ ...isian, deskripsi_sosial: e.target.value })}
            />
          </div>

          {p.sasTertutup && p.adalahAdmin && (
            <div className="mt-3">
              <label className="form-label" htmlFor="alasan-sikap-override">Alasan koreksi di luar periode SAS (wajib, 3–500 karakter)</label>
              <CFormTextarea id="alasan-sikap-override" rows={2} maxLength={500} value={alasan} onChange={(e) => setAlasan(e.target.value)} />
            </div>
          )}
        </CModalBody>
        <CModalFooter>
          <CButton color="secondary" variant="outline" onClick={() => setEdit(null)}>Batal</CButton>
          <CButton
            color="primary"
            disabled={simpan.isPending || edit === null || diblokirPeriode || (p.sasTertutup && p.adalahAdmin && alasan.trim().length < 3)}
            onClick={() => edit && simpan.mutate(edit)}
          >
            Simpan
          </CButton>
        </CModalFooter>
      </CModal>
    </>
  );
}
