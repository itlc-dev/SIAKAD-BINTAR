import { cilPencil } from '@coreui/icons';
import CIcon from '@coreui/icons-react';
import {
  CAlert, CBadge, CButton, CFormSelect, CFormTextarea, CModal, CModalBody, CModalFooter, CModalHeader, CModalTitle, CSpinner,
  CTable, CTableBody, CTableDataCell, CTableHead, CTableHeaderCell, CTableRow,
} from '@coreui/react';
import { JENIS_RAPOR_LIST, type JenisRapor, type RaporBarisIntrakurikuler, type RaporCatatanSiswa } from '@siakad/shared-types';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useMemo, useState } from 'react';
import { host } from '../../app/host';
import { useDialog } from '../../components/ui/Dialogs';
import { PanelCard } from '../../components/ui/PanelCard';
import { ApiError } from '../../lib/api-client';
import { isiRaporRombel, ubahDeskripsiRapor } from './api';
import { teksLmMapel } from './rapor';

const pesanGalat = (e: unknown) => (e instanceof ApiError ? e.message : 'Terjadi kesalahan pada server');

/**
 * Tab Nilai & Deskripsi Mapel pada ADM-20 Rapor Kelas (`FITUR-04`, `AUD-07`, `UX-WF-A11`).
 * Mendukung navigasi `←`/`→` antar siswa, lompat siswa dari Tab 1, tombol `Edit Capaian` ber-ikon pensil,
 * badge `Manual`/`Otomatis`, referensi teks otomatis + tombol `Reset ke Otomatis`, serta pengecekan periode `STS` vs `SAS` terpisah.
 */
export function TabNilaiDeskripsiRapor(p: {
  idRombel: string;
  idSemester: string;
  daftarSiswa: readonly RaporCatatanSiswa[];
  adalahK13: boolean;
  bolehTulis: boolean;
  adalahAdmin: boolean;
  sasTertutup: boolean;
  stsTertutup: boolean;
  idSiswaAwal?: string;
  onPilihSiswa?: (idSiswa: string) => void;
}) {
  const jenjang = host.jenjang ?? 'YAYASAN';
  const dialog = useDialog();
  const qc = useQueryClient();
  const [jenisRapor, setJenisRapor] = useState<JenisRapor>('SAS');
  const [idSiswaPilih, setIdSiswaPilih] = useState(p.idSiswaAwal ?? '');
  const [editBaris, setEditBaris] = useState<RaporBarisIntrakurikuler | null>(null);
  const [deskUmum, setDeskUmum] = useState('');
  const [deskP, setDeskP] = useState('');
  const [deskK, setDeskK] = useState('');
  const [alasan, setAlasan] = useState('');

  useEffect(() => {
    if (p.idSiswaAwal) setIdSiswaPilih(p.idSiswaAwal);
  }, [p.idSiswaAwal]);

  const idSiswa = p.daftarSiswa.some((s) => s.id_siswa === idSiswaPilih)
    ? idSiswaPilih
    : (p.daftarSiswa[0]?.id_siswa ?? '');
  const indeksSiswa = p.daftarSiswa.findIndex((s) => s.id_siswa === idSiswa);
  const siswaAktif = indeksSiswa >= 0 ? p.daftarSiswa[indeksSiswa]! : null;

  const gantiSiswa = (idBaru: string) => {
    setIdSiswaPilih(idBaru);
    p.onPilihSiswa?.(idBaru);
  };

  const q = useQuery({
    queryKey: [jenjang, 'rapor', 'isi', p.idRombel, p.idSemester, jenisRapor],
    queryFn: () => isiRaporRombel(p.idRombel, p.idSemester, jenisRapor),
    enabled: p.idRombel !== '' && p.idSemester !== '',
    retry: false,
  });

  const barisSiswa = useMemo(
    () => (q.data?.data ?? []).filter((r) => r.id_siswa === idSiswa),
    [q.data, idSiswa],
  );
  const modeK13 = barisSiswa.length > 0 ? barisSiswa.some((r) => r.jenis_kurikulum === 'K13') : p.adalahK13;
  // Untuk STS, status pengajuan/kunci rapor SAS pada rapor_catatan tidak memblokir deskripsi STS; baris STS tetap cek r.is_locked.
  const terkunciSiswa = jenisRapor === 'SAS'
    ? (siswaAktif ? (siswaAktif.is_locked || siswaAktif.status_rapor !== 'DRAFT') : true)
    : false;
  // AUD-07: gunakan status periode sesuai jenisRapor (STS vs SAS) di seluruh 4 titik pengaman.
  const periodeTutup = jenisRapor === 'STS' ? p.stsTertutup : p.sasTertutup;
  const diblokirPeriode = periodeTutup && !p.adalahAdmin;

  const simpan = useMutation({
    mutationFn: (opsi: { baris: RaporBarisIntrakurikuler; reset?: boolean }) => {
      const r = opsi.baris;
      return ubahDeskripsiRapor(r.id, {
        ...(r.jenis_kurikulum === 'K13'
          ? {
              deskripsi_pengetahuan_custom: opsi.reset ? null : (deskP.trim() === '' ? null : deskP.trim()),
              deskripsi_keterampilan_custom: opsi.reset ? null : (deskK.trim() === '' ? null : deskK.trim()),
            }
          : {
              deskripsi_capaian_custom: opsi.reset ? null : (deskUmum.trim() === '' ? null : deskUmum.trim()),
            }),
        ...(periodeTutup && p.adalahAdmin ? { alasan_override: alasan.trim() } : {}),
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
    <>
      <PanelCard
        judul={siswaAktif ? `Nilai & Capaian · ${siswaAktif.nama_lengkap}` : 'Nilai & Capaian Mapel'}
        aksi={(
          <div className="d-flex flex-wrap align-items-center gap-2">
            <CButton
              size="sm"
              color="secondary"
              variant="outline"
              disabled={indeksSiswa <= 0}
              title={indeksSiswa <= 0 ? 'Sudah di siswa pertama' : 'Siswa sebelumnya'}
              onClick={() => indeksSiswa > 0 && gantiSiswa(p.daftarSiswa[indeksSiswa - 1]!.id_siswa)}
            >
              ←
            </CButton>
            <CFormSelect size="sm" value={idSiswa} onChange={(e) => gantiSiswa(e.target.value)} style={{ width: 'auto', maxWidth: 260 }} aria-label="Pilih siswa">
              {p.daftarSiswa.length === 0 && <option value="">Belum ada siswa</option>}
              {p.daftarSiswa.map((s, i) => <option key={s.id_siswa} value={s.id_siswa}>{s.nomor_urut ?? i + 1}. {s.nama_lengkap}</option>)}
            </CFormSelect>
            <CButton
              size="sm"
              color="secondary"
              variant="outline"
              disabled={indeksSiswa < 0 || indeksSiswa >= p.daftarSiswa.length - 1}
              title={indeksSiswa >= p.daftarSiswa.length - 1 ? 'Sudah di siswa terakhir' : 'Siswa berikutnya'}
              onClick={() => indeksSiswa >= 0 && indeksSiswa < p.daftarSiswa.length - 1 && gantiSiswa(p.daftarSiswa[indeksSiswa + 1]!.id_siswa)}
            >
              →
            </CButton>
            <CFormSelect size="sm" value={jenisRapor} onChange={(e) => setJenisRapor(e.target.value as JenisRapor)} style={{ width: 'auto' }} aria-label="Jenis rapor">
              {JENIS_RAPOR_LIST.map((j) => <option key={j} value={j}>{j === 'SAS' ? 'Rapor Akhir (SAS/PAS)' : 'Tengah Semester (STS/PTS)'}</option>)}
            </CFormSelect>
          </div>
        )}
      >
        {q.isLoading ? <CSpinner size="sm" /> : q.isError ? <CAlert color="danger">{pesanGalat(q.error)}</CAlert> : (
          modeK13 ? (
            <CTable small bordered hover responsive className="align-middle mb-0">
              <CTableHead>
                <CTableRow>
                  <CTableHeaderCell>Mata Pelajaran</CTableHeaderCell>
                  <CTableHeaderCell className="text-center" style={{ width: 64 }}>KKM</CTableHeaderCell>
                  <CTableHeaderCell className="text-center" style={{ width: 100 }}>Pengetahuan</CTableHeaderCell>
                  <CTableHeaderCell className="text-center" style={{ width: 100 }}>Keterampilan</CTableHeaderCell>
                  <CTableHeaderCell className="text-center" style={{ width: 88 }}>Nilai Akhir</CTableHeaderCell>
                  <CTableHeaderCell>Deskripsi Pengetahuan &amp; Keterampilan</CTableHeaderCell>
                  {p.bolehTulis && <CTableHeaderCell className="text-end" style={{ width: 132 }}>Aksi</CTableHeaderCell>}
                </CTableRow>
              </CTableHead>
              <CTableBody>
                {barisSiswa.map((r) => {
                  const kkm = r.kkm ?? null;
                  const kurangNa = kkm !== null && r.nilai_akhir_angka !== null && r.nilai_akhir_angka < kkm;
                  const kurangP = kkm !== null && r.nilai_pengetahuan !== null && r.nilai_pengetahuan !== undefined && r.nilai_pengetahuan < kkm;
                  const kurangK = kkm !== null && r.nilai_keterampilan !== null && r.nilai_keterampilan !== undefined && r.nilai_keterampilan < kkm;
                  const terkunciBaris = r.is_locked || terkunciSiswa || diblokirPeriode;
                  return (
                    <CTableRow key={r.id}>
                      <CTableDataCell className="fw-semibold">{r.nama_mapel_rapor}</CTableDataCell>
                      <CTableDataCell className="text-center text-body-secondary">{kkm ?? '-'}</CTableDataCell>
                      <CTableDataCell className={`text-center ${kurangP ? 'text-danger fw-semibold' : ''}`}>
                        {r.nilai_pengetahuan !== null && r.nilai_pengetahuan !== undefined ? (
                          <>
                            <span>{r.nilai_pengetahuan.toFixed(1)}</span>{' '}
                            {r.predikat_pengetahuan && <CBadge color={kurangP ? 'danger' : 'info'}>{r.predikat_pengetahuan}</CBadge>}
                          </>
                        ) : <span className="text-body-secondary">-</span>}
                      </CTableDataCell>
                      <CTableDataCell className={`text-center ${kurangK ? 'text-danger fw-semibold' : ''}`}>
                        {r.nilai_keterampilan !== null && r.nilai_keterampilan !== undefined ? (
                          <>
                            <span>{r.nilai_keterampilan.toFixed(1)}</span>{' '}
                            {r.predikat_keterampilan && <CBadge color={kurangK ? 'danger' : 'info'}>{r.predikat_keterampilan}</CBadge>}
                          </>
                        ) : <span className="text-body-secondary">-</span>}
                      </CTableDataCell>
                      <CTableDataCell className={`text-center fw-bold ${kurangNa ? 'text-danger' : ''}`}>
                        {r.nilai_akhir_angka === null ? <span className="text-danger fw-normal">kosong</span> : (
                          <>
                            <span>{r.nilai_akhir_angka.toFixed(1)}</span>{' '}
                            {r.predikat && <CBadge color={kurangNa ? 'danger' : 'primary'}>{r.predikat}</CBadge>}
                          </>
                        )}
                      </CTableDataCell>
                      <CTableDataCell className="small">
                        <div className="mb-1">
                          <CBadge color={r.is_deskripsi_custom ? 'info' : 'secondary'}>
                            {r.is_deskripsi_custom ? 'Manual' : 'Otomatis'}
                          </CBadge>
                        </div>
                        <div><strong>P:</strong> {r.deskripsi_pengetahuan ?? '-'}</div>
                        <div className="mt-1"><strong>K:</strong> {r.deskripsi_keterampilan ?? '-'}</div>
                      </CTableDataCell>
                      {p.bolehTulis && (
                        <CTableDataCell className="text-end text-nowrap">
                          <CButton
                            size="sm"
                            color="primary"
                            variant="outline"
                            disabled={terkunciBaris}
                            title={r.is_locked || terkunciSiswa ? 'Rapor siswa ini sudah diajukan atau disetujui' : diblokirPeriode ? `Periode input ${jenisRapor} sedang ditutup` : 'Edit deskripsi pengetahuan dan keterampilan'}
                            onClick={() => bukaSunting(r)}
                          >
                            <CIcon icon={cilPencil} size="sm" className="me-1" />
                            Edit Capaian
                          </CButton>
                        </CTableDataCell>
                      )}
                    </CTableRow>
                  );
                })}
                {barisSiswa.length === 0 && (
                  <CTableRow>
                    <CTableDataCell colSpan={p.bolehTulis ? 7 : 6} className="text-center text-body-secondary py-3">
                      Belum ada nilai rapor terhitung untuk siswa ini. Tekan <strong>Hitung semua</strong> di tab Ringkasan terlebih dulu.
                    </CTableDataCell>
                  </CTableRow>
                )}
              </CTableBody>
            </CTable>
          ) : (
            <CTable small bordered hover responsive className="align-middle mb-0">
              <CTableHead>
                <CTableRow>
                  <CTableHeaderCell>Mata Pelajaran</CTableHeaderCell>
                  <CTableHeaderCell className="text-center" style={{ width: 96 }}>Nilai Akhir</CTableHeaderCell>
                  <CTableHeaderCell className="text-center" style={{ width: 80 }}>Predikat</CTableHeaderCell>
                  <CTableHeaderCell className="text-center" style={{ width: 92 }}>LM Terisi</CTableHeaderCell>
                  <CTableHeaderCell>Capaian Kompetensi</CTableHeaderCell>
                  {p.bolehTulis && <CTableHeaderCell className="text-end" style={{ width: 132 }}>Aksi</CTableHeaderCell>}
                </CTableRow>
              </CTableHead>
              <CTableBody>
                {barisSiswa.map((r) => {
                  const lm = teksLmMapel(r);
                  const terkunciBaris = r.is_locked || terkunciSiswa || diblokirPeriode;
                  return (
                    <CTableRow key={r.id}>
                      <CTableDataCell className="fw-semibold">{r.nama_mapel_rapor}</CTableDataCell>
                      <CTableDataCell className="text-center fw-bold">
                        {r.nilai_akhir_angka === null ? <span className="text-danger fw-normal">kosong</span> : r.nilai_akhir_angka.toFixed(2)}
                      </CTableDataCell>
                      <CTableDataCell className="text-center">{r.predikat ?? '-'}</CTableDataCell>
                      <CTableDataCell className={`text-center ${lm?.kurang ? 'text-warning-emphasis fw-semibold' : ''}`}>{lm ? lm.teks : '-'}</CTableDataCell>
                      <CTableDataCell className="small" style={{ whiteSpace: 'pre-line' }}>
                        <div className="mb-1">
                          <CBadge color={r.is_deskripsi_custom ? 'info' : 'secondary'}>
                            {r.is_deskripsi_custom ? 'Manual' : 'Otomatis'}
                          </CBadge>
                        </div>
                        {r.deskripsi_capaian ?? '-'}
                      </CTableDataCell>
                      {p.bolehTulis && (
                        <CTableDataCell className="text-end text-nowrap">
                          <CButton
                            size="sm"
                            color="primary"
                            variant="outline"
                            disabled={terkunciBaris}
                            title={r.is_locked || terkunciSiswa ? 'Rapor siswa ini sudah diajukan atau disetujui' : diblokirPeriode ? `Periode input ${jenisRapor} sedang ditutup` : 'Edit capaian kompetensi'}
                            onClick={() => bukaSunting(r)}
                          >
                            <CIcon icon={cilPencil} size="sm" className="me-1" />
                            Edit Capaian
                          </CButton>
                        </CTableDataCell>
                      )}
                    </CTableRow>
                  );
                })}
                {barisSiswa.length === 0 && (
                  <CTableRow>
                    <CTableDataCell colSpan={p.bolehTulis ? 6 : 5} className="text-center text-body-secondary py-3">
                      Belum ada nilai rapor terhitung untuk siswa ini. Tekan <strong>Hitung semua</strong> di tab Ringkasan terlebih dulu.
                    </CTableDataCell>
                  </CTableRow>
                )}
              </CTableBody>
            </CTable>
          )
        )}
      </PanelCard>

      <CModal visible={editBaris !== null} onClose={() => setEditBaris(null)} size="lg" alignment="center">
        <CModalHeader>
          <CModalTitle>Edit Capaian Kompetensi · {editBaris?.nama_mapel_rapor}</CModalTitle>
        </CModalHeader>
        <CModalBody>
          {editBaris?.jenis_kurikulum === 'K13' ? (
            <>
              <div className="mb-3">
                <div className="d-flex justify-content-between align-items-center mb-1">
                  <label className="form-label mb-0 fw-semibold" htmlFor="desk-k13-p">
                    Deskripsi Pengetahuan (Nilai: {editBaris.nilai_pengetahuan?.toFixed(1) ?? '-'} / {editBaris.predikat_pengetahuan ?? '-'})
                  </label>
                  <CButton size="sm" color="link" className="p-0" onClick={() => setDeskP('')}>Kosongkan (pakai otomatis)</CButton>
                </div>
                {editBaris.deskripsi_pengetahuan_otomatis && (
                  <div className="small text-body-secondary border rounded p-2 mb-2 bg-body-tertiary">
                    <strong>Referensi otomatis:</strong> {editBaris.deskripsi_pengetahuan_otomatis}
                  </div>
                )}
                <CFormTextarea id="desk-k13-p" rows={3} maxLength={2000} value={deskP} onChange={(e) => setDeskP(e.target.value)} />
              </div>
              <div className="mb-2">
                <div className="d-flex justify-content-between align-items-center mb-1">
                  <label className="form-label mb-0 fw-semibold" htmlFor="desk-k13-k">
                    Deskripsi Keterampilan (Nilai: {editBaris.nilai_keterampilan?.toFixed(1) ?? '-'} / {editBaris.predikat_keterampilan ?? '-'})
                  </label>
                  <CButton size="sm" color="link" className="p-0" onClick={() => setDeskK('')}>Kosongkan (pakai otomatis)</CButton>
                </div>
                {editBaris.deskripsi_keterampilan_otomatis && (
                  <div className="small text-body-secondary border rounded p-2 mb-2 bg-body-tertiary">
                    <strong>Referensi otomatis:</strong> {editBaris.deskripsi_keterampilan_otomatis}
                  </div>
                )}
                <CFormTextarea id="desk-k13-k" rows={3} maxLength={2000} value={deskK} onChange={(e) => setDeskK(e.target.value)} />
              </div>
              <p className="small text-body-secondary mb-0">
                Deskripsi manual tetap dipertahankan saat nilai rapor dihitung ulang. Klik <strong>Reset ke Otomatis</strong> untuk mengembalikan deskripsi bawaan sistem.
              </p>
            </>
          ) : (
            <>
              {editBaris?.deskripsi_capaian_otomatis && (
                <div className="small text-body-secondary border rounded p-2 mb-2 bg-body-tertiary" style={{ whiteSpace: 'pre-line' }}>
                  <strong>Referensi teks otomatis sistem:</strong>{'\n'}{editBaris.deskripsi_capaian_otomatis}
                </div>
              )}
              <div className="d-flex justify-content-between align-items-center mb-1">
                <label className="form-label mb-0 fw-semibold" htmlFor="desk-merdeka">Deskripsi Capaian Kompetensi</label>
                <CButton size="sm" color="link" className="p-0" onClick={() => setDeskUmum('')}>Kosongkan (pakai otomatis)</CButton>
              </div>
              <CFormTextarea id="desk-merdeka" rows={4} maxLength={2000} value={deskUmum} onChange={(e) => setDeskUmum(e.target.value)} />
              <p className="small text-body-secondary mt-2 mb-0">
                Panduan format PDF Kurikulum Merdeka: tulis <strong>2 baris</strong> dipisah Enter — baris pertama untuk capaian tertinggi siswa, baris kedua untuk capaian yang masih perlu bimbingan.
              </p>
            </>
          )}
          {periodeTutup && p.adalahAdmin && (
            <div className="mt-3">
              <label className="form-label" htmlFor="alasan-desk-override">
                Alasan koreksi di luar periode {jenisRapor} (wajib, 3–500 karakter)
              </label>
              <CFormTextarea id="alasan-desk-override" rows={2} maxLength={500} value={alasan} onChange={(e) => setAlasan(e.target.value)} />
            </div>
          )}
        </CModalBody>
        <CModalFooter className="justify-content-between">
          <CButton
            color="warning"
            variant="outline"
            disabled={simpan.isPending || editBaris === null || diblokirPeriode || (periodeTutup && p.adalahAdmin && alasan.trim().length < 3)}
            onClick={() => editBaris && simpan.mutate({ baris: editBaris, reset: true })}
          >
            Reset ke Otomatis
          </CButton>
          <div className="d-flex gap-2">
            <CButton color="secondary" variant="outline" onClick={() => setEditBaris(null)}>Batal</CButton>
            <CButton
              color="primary"
              disabled={simpan.isPending || editBaris === null || diblokirPeriode || (periodeTutup && p.adalahAdmin && alasan.trim().length < 3)}
              onClick={() => editBaris && simpan.mutate({ baris: editBaris })}
            >
              {simpan.isPending ? <CSpinner size="sm" /> : 'Simpan Capaian'}
            </CButton>
          </div>
        </CModalFooter>
      </CModal>
    </>
  );
}
