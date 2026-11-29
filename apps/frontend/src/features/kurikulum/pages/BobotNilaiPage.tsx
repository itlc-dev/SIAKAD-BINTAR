import {
  CAlert, CBadge, CButton, CCol, CFormInput, CFormSelect, CModal, CModalBody, CModalFooter, CModalHeader, CModalTitle, CRow, CSpinner, CTable,
  CTableBody, CTableDataCell, CTableHead, CTableHeaderCell, CTableRow,
} from '@coreui/react';
import {
  adalahSmk, FASE_LIST, JENIS_K13_KETERAMPILAN_LIST, JENIS_K13_PENGETAHUAN_LIST, labelSemester, METODE_NILAI_AKHIR_LIST,
  SUMBER_DESKRIPSI_LIST, TINGKAT_JENJANG,
  type Fase, type KonfigurasiBobotNilai, type MataPelajaran, type MetodeNilaiAkhir, type SimpanBobotNilaiRequest, type SumberDeskripsi,
} from '@siakad/shared-types';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useMemo, useState } from 'react';
import { host } from '../../../app/host';
import { useDialog } from '../../../components/ui/Dialogs';
import { keAngka } from '../../../components/ui/FormBuilder';
import { PanelCard } from '../../../components/ui/PanelCard';
import { hasRole } from '../../../lib/access';
import { ApiError } from '../../../lib/api-client';
import { useSesi } from '../../auth/sesi';
import { daftarSemester } from '../../kelas/api';
import { ambilSemua } from '../../master/semua';
import { daftarBobotNilai, hapusBobotNilai, simpanBobotNilai } from '../api';

const pesanGalat = (e: unknown) => {
  if (!(e instanceof ApiError)) return 'Terjadi kesalahan pada server';
  const rincian = (e.errors ?? []).map((x) => `${x.field}: ${x.message}`).join('; ');
  return rincian ? `${e.message} (${rincian})` : e.message;
};

interface IsianBobot {
  id?: string;
  id_mata_pelajaran: string;
  id_semester: string;
  tingkat: string;
  fase: string;
  program_keahlian: string;
  metode_nilai_akhir: MetodeNilaiAkhir;
  bobot_sumatif_lm: string;
  bobot_sumatif_akhir: string;
  sumber_deskripsi: SumberDeskripsi;
  kkm: string;
  bobot_tambahan: Record<string, string>;
}

const BOBOT_K13_AWAL: Record<string, string> = {
  HARIAN: '2', PTS: '1', PAS: '1', PRAKTIK: '1', PRODUK: '1', PROYEK: '1', PORTOFOLIO: '1',
};

const LABEL_K13: Record<string, string> = {
  HARIAN: 'Harian (PH)', PTS: 'PTS', PAS: 'PAS',
  PRAKTIK: 'Praktik', PRODUK: 'Produk', PROYEK: 'Proyek', PORTOFOLIO: 'Portofolio',
};

const ISIAN_BARU: IsianBobot = {
  id_mata_pelajaran: '', id_semester: '', tingkat: '', fase: '', program_keahlian: '',
  metode_nilai_akhir: 'RATA_LM_SAS', bobot_sumatif_lm: '60', bobot_sumatif_akhir: '40',
  sumber_deskripsi: 'SUMATIF_TP', kkm: '75', bobot_tambahan: { ...BOBOT_K13_AWAL },
};

const adalahDefault = (b: KonfigurasiBobotNilai) =>
  !b.id_mata_pelajaran && !b.id_semester && !b.tingkat && !b.fase && !b.program_keahlian;

const keIsian = (b: KonfigurasiBobotNilai): IsianBobot => {
  const bt: Record<string, string> = {};
  for (const k of [...JENIS_K13_PENGETAHUAN_LIST, ...JENIS_K13_KETERAMPILAN_LIST]) {
    bt[k] = String(b.bobot_tambahan[k] ?? Number(BOBOT_K13_AWAL[k])).replace('.', ',');
  }
  return {
    id: b.id,
    id_mata_pelajaran: b.id_mata_pelajaran ?? '',
    id_semester: b.id_semester ?? '',
    tingkat: b.tingkat ?? '',
    fase: b.fase ?? '',
    program_keahlian: b.program_keahlian ?? '',
    metode_nilai_akhir: b.metode_nilai_akhir,
    bobot_sumatif_lm: String(b.bobot_sumatif_lm).replace('.', ','),
    bobot_sumatif_akhir: String(b.bobot_sumatif_akhir).replace('.', ','),
    sumber_deskripsi: b.sumber_deskripsi,
    kkm: b.kkm === null ? '' : String(b.kkm).replace('.', ','),
    bobot_tambahan: bt,
  };
};

const ringkasCakupan = (b: KonfigurasiBobotNilai): string[] => {
  const bagian: string[] = [];
  if (b.nama_mapel) bagian.push(`${b.kode_mapel ? `${b.kode_mapel} · ` : ''}${b.nama_mapel}`);
  if (b.tingkat) bagian.push(`Kelas ${b.tingkat}`);
  if (b.fase) bagian.push(`Fase ${b.fase}`);
  if (b.program_keahlian) bagian.push(b.program_keahlian);
  if (b.nama_semester) bagian.push(b.nama_semester);
  return bagian;
};

/**
 * ADM-17 Konfigurasi Bobot Nilai & KKM (`GET/PUT /bobot-nilai`, `DELETE /bobot-nilai/:id`).
 * Mengatur rumus nilai akhir Kurikulum Merdeka (`RATA_LM_SAS` / `BOBOT_LM_SAS`), KKM, dan bobot komponen K13 (`bobot_tambahan`).
 * Cakupan paling spesifik menang atas default jenjang (fn_konfigurasi_bobot, 20_rapor.sql).
 */
export function BobotNilaiPage() {
  const jenjang = host.jenjang;
  const kunci = jenjang ?? 'YAYASAN';
  const adaProgram = adalahSmk(jenjang);
  const tingkatSah = jenjang ? TINGKAT_JENJANG[jenjang] : [];
  const dialog = useDialog();
  const qc = useQueryClient();
  const me = useSesi((s) => s.me);
  const bolehUbah = me !== null && hasRole(me, ['SUPER_ADMIN', 'ADMIN_JENJANG', 'WAKIL_KEPALA_SEKOLAH'], host.jenjang);

  const [bukaModal, setBukaModal] = useState(false);
  const [isian, setIsian] = useState<IsianBobot>(ISIAN_BARU);

  const q = useQuery({ queryKey: [kunci, 'bobot-nilai'], queryFn: daftarBobotNilai, retry: false });
  const mapelQ = useQuery({ queryKey: [kunci, 'mapel', 'semua'], queryFn: () => ambilSemua<MataPelajaran>('/mapel', { is_active: true }), retry: false });
  const semQ = useQuery({ queryKey: [kunci, 'semester'], queryFn: daftarSemester, retry: false });

  const daftar = useMemo(() => q.data?.data ?? [], [q.data]);
  const adaDefault = daftar.some(adalahDefault);
  const daftarMapel = useMemo(() => mapelQ.data?.data ?? [], [mapelQ.data]);
  const daftarSem = useMemo(() => semQ.data?.data ?? [], [semQ.data]);

  const simpan = useMutation({
    mutationFn: () => {
      const lm = keAngka(isian.bobot_sumatif_lm);
      const sas = keAngka(isian.bobot_sumatif_akhir);
      const kkm = isian.kkm.trim() === '' ? null : keAngka(isian.kkm);
      const bt: Record<string, number> = {};
      for (const [k, v] of Object.entries(isian.bobot_tambahan)) {
        const n = keAngka(v);
        if (Number.isFinite(n)) bt[k] = n;
      }
      const body: SimpanBobotNilaiRequest = {
        ...(isian.id ? { id: isian.id } : {}),
        id_mata_pelajaran: isian.id_mata_pelajaran || null,
        id_semester: isian.id_semester || null,
        tingkat: isian.tingkat || null,
        fase: (isian.fase as Fase) || null,
        program_keahlian: adaProgram ? (isian.program_keahlian.trim().toUpperCase() || null) : null,
        bobot_sumatif_lm: lm,
        bobot_sumatif_akhir: sas,
        kkm,
        bobot_tambahan: bt,
        metode_nilai_akhir: isian.metode_nilai_akhir,
        sumber_deskripsi: isian.sumber_deskripsi,
        pembulatan: 0,
      };
      return simpanBobotNilai(body);
    },
    onSuccess: async (r) => {
      setBukaModal(false);
      await qc.invalidateQueries({ queryKey: [kunci, 'bobot-nilai'] });
      await qc.invalidateQueries({ queryKey: [kunci, 'penilaian', 'k13'] });
      dialog.sukses(r.message);
    },
    onError: (e) => dialog.gagal(pesanGalat(e)),
  });

  const hapus = useMutation({
    mutationFn: (id: string) => hapusBobotNilai(id),
    onSuccess: async (r) => {
      await qc.invalidateQueries({ queryKey: [kunci, 'bobot-nilai'] });
      dialog.sukses(r.message);
    },
    onError: (e) => dialog.gagal(pesanGalat(e)),
  });

  const lmNum = keAngka(isian.bobot_sumatif_lm);
  const sasNum = keAngka(isian.bobot_sumatif_akhir);
  const totalMerdeka = Number.isFinite(lmNum) && Number.isFinite(sasNum) ? lmNum + sasNum : 0;
  const kkmNum = isian.kkm.trim() === '' ? null : keAngka(isian.kkm);
  const validAngka = Number.isFinite(lmNum) && lmNum >= 0 && Number.isFinite(sasNum) && sasNum >= 0 && totalMerdeka > 0
    && (kkmNum === null || (Number.isFinite(kkmNum) && kkmNum >= 0 && kkmNum <= 100))
    && Object.values(isian.bobot_tambahan).every((v) => { const n = keAngka(v); return Number.isFinite(n) && n >= 0 && n <= 100; });

  const bukaTambah = () => { setIsian({ ...ISIAN_BARU, bobot_tambahan: { ...BOBOT_K13_AWAL } }); setBukaModal(true); };
  const bukaUbah = (b: KonfigurasiBobotNilai) => { setIsian(keIsian(b)); setBukaModal(true); };
  const konfirmasiHapus = async (b: KonfigurasiBobotNilai) => {
    const label = ringkasCakupan(b).join(' · ') || 'konfigurasi ini';
    const ya = await dialog.konfirmasi({ pesan: `Hapus konfigurasi bobot nilai untuk ${label}?`, tombol: 'Ya, Hapus' });
    if (ya) hapus.mutate(b.id);
  };

  return (
    <>
      <h4 className="mb-3">Bobot Nilai &amp; KKM</h4>
      {q.isSuccess && !adaDefault && (
        <CAlert color="danger">
          Unit ini belum memiliki konfigurasi <strong>Default Jenjang</strong> (semua cakupan kosong). Tanpa konfigurasi bobot, perhitungan nilai rapor akan gagal.
        </CAlert>
      )}
      <PanelCard
        judul="Konfigurasi Bobot Penilaian (Kurikulum Merdeka &amp; K13)"
        aksi={bolehUbah && <CButton size="sm" color="primary" onClick={bukaTambah}>+ Tambah Konfigurasi</CButton>}
      >
        {q.isLoading ? <CSpinner size="sm" /> : q.isError ? <CAlert color="danger">{pesanGalat(q.error)}</CAlert> : (
          <CTable small hover responsive className="align-middle mb-2">
            <CTableHead>
              <CTableRow>
                <CTableHeaderCell>Cakupan</CTableHeaderCell>
                <CTableHeaderCell>Kurikulum Merdeka</CTableHeaderCell>
                <CTableHeaderCell className="text-center">KKM</CTableHeaderCell>
                <CTableHeaderCell>Bobot K13 (Pengetahuan &amp; Keterampilan)</CTableHeaderCell>
                {bolehUbah && <CTableHeaderCell className="text-end">Aksi</CTableHeaderCell>}
              </CTableRow>
            </CTableHead>
            <CTableBody>
              {daftar.map((b) => {
                const def = adalahDefault(b);
                const tot = b.bobot_sumatif_lm + b.bobot_sumatif_akhir;
                const pLm = tot > 0 ? Math.round((b.bobot_sumatif_lm / tot) * 100) : 0;
                const pSas = tot > 0 ? 100 - pLm : 0;
                const bP = JENIS_K13_PENGETAHUAN_LIST.map((j) => `${LABEL_K13[j]?.split(' ')[0]} ${b.bobot_tambahan[j] ?? 1}`).join(' : ');
                const bK = JENIS_K13_KETERAMPILAN_LIST.map((j) => `${j.slice(0, 3)} ${b.bobot_tambahan[j] ?? 1}`).join(' · ');
                return (
                  <CTableRow key={b.id}>
                    <CTableDataCell>
                      {def ? <CBadge color="primary">Default Jenjang</CBadge> : ringkasCakupan(b).join(' · ')}
                    </CTableDataCell>
                    <CTableDataCell>
                      <div className="fw-semibold">
                        {b.metode_nilai_akhir === 'RATA_LM_SAS' ? 'Rata-rata LM + SAS (Excel)' : `Berbobot · LM ${pLm}% · SAS ${pSas}%`}
                      </div>
                      <div className="small text-body-secondary">
                        Deskripsi: {b.sumber_deskripsi === 'SUMATIF_TP' ? 'Sumatif per TP' : 'Formatif per TP'}
                      </div>
                    </CTableDataCell>
                    <CTableDataCell className="text-center fw-semibold">{b.kkm ?? '-'}</CTableDataCell>
                    <CTableDataCell>
                      <div><span className="small text-body-secondary">P:</span> {bP}</div>
                      <div className="small text-body-secondary">K: {bK} · NA = (P + K) / 2</div>
                    </CTableDataCell>
                    {bolehUbah && (
                      <CTableDataCell className="text-end text-nowrap">
                        <CButton size="sm" color="secondary" variant="ghost" onClick={() => bukaUbah(b)}>Ubah</CButton>
                        {!def && (
                          <CButton size="sm" color="danger" variant="ghost" disabled={hapus.isPending} onClick={() => void konfirmasiHapus(b)}>Hapus</CButton>
                        )}
                      </CTableDataCell>
                    )}
                  </CTableRow>
                );
              })}
              {daftar.length === 0 && (
                <CTableRow><CTableDataCell colSpan={bolehUbah ? 5 : 4} className="text-center text-body-secondary">Belum ada konfigurasi bobot nilai.</CTableDataCell></CTableRow>
              )}
            </CTableBody>
          </CTable>
        )}
        <p className="small text-body-secondary mb-0">
          Aturan prioritas: konfigurasi yang paling spesifik (Mapel → Tingkat → Fase → Peminatan → Semester) dipakai lebih dulu; selebihnya mengikuti Default Jenjang.
        </p>
      </PanelCard>

      <CModal visible={bukaModal} onClose={() => setBukaModal(false)} size="lg" alignment="center" scrollable>
        <CModalHeader><CModalTitle>{isian.id ? 'Ubah' : 'Tambah'} Konfigurasi Bobot Nilai &amp; KKM</CModalTitle></CModalHeader>
        <CModalBody>
          <div className="fw-semibold mb-2">1. Cakupan (kosongkan semua untuk Default Jenjang)</div>
          <CRow className="g-2 mb-3">
            <CCol md={6}>
              <label className="form-label small mb-1">Mata Pelajaran</label>
              <CFormSelect size="sm" value={isian.id_mata_pelajaran} onChange={(e) => setIsian({ ...isian, id_mata_pelajaran: e.target.value })}>
                <option value="">Semua mata pelajaran</option>
                {daftarMapel.map((m) => <option key={m.id} value={m.id}>{m.kode_mapel} · {m.nama_mapel}</option>)}
              </CFormSelect>
            </CCol>
            <CCol md={3}>
              <label className="form-label small mb-1">Tingkat</label>
              <CFormSelect size="sm" value={isian.tingkat} onChange={(e) => setIsian({ ...isian, tingkat: e.target.value })}>
                <option value="">Semua tingkat</option>
                {tingkatSah.map((t) => <option key={t} value={t}>Kelas {t}</option>)}
              </CFormSelect>
            </CCol>
            <CCol md={3}>
              <label className="form-label small mb-1">Fase</label>
              <CFormSelect size="sm" value={isian.fase} onChange={(e) => setIsian({ ...isian, fase: e.target.value })}>
                <option value="">Semua fase</option>
                {FASE_LIST.map((f) => <option key={f} value={f}>Fase {f}</option>)}
              </CFormSelect>
            </CCol>
            {adaProgram && (
              <CCol md={4}>
                <label className="form-label small mb-1">Peminatan (SMK)</label>
                <CFormInput size="sm" maxLength={50} placeholder="Kosong = semua" value={isian.program_keahlian} onChange={(e) => setIsian({ ...isian, program_keahlian: e.target.value })} />
              </CCol>
            )}
            <CCol md={adaProgram ? 8 : 12}>
              <label className="form-label small mb-1">Semester</label>
              <CFormSelect size="sm" value={isian.id_semester} onChange={(e) => setIsian({ ...isian, id_semester: e.target.value })}>
                <option value="">Semua semester</option>
                {daftarSem.map((s) => <option key={s.id} value={s.id}>{labelSemester(s)}{s.is_active ? ' · Aktif' : ''}</option>)}
              </CFormSelect>
            </CCol>
          </CRow>

          <hr />
          <div className="fw-semibold mb-2">2. Kurikulum 2013 (K13) — KKM &amp; Bobot Komponen</div>
          <CRow className="g-2 mb-2">
            <CCol md={3}>
              <label className="form-label small mb-1">KKM (0–100)</label>
              <CFormInput size="sm" inputMode="decimal" placeholder="75" value={isian.kkm} onChange={(e) => setIsian({ ...isian, kkm: e.target.value })} />
            </CCol>
            {JENIS_K13_PENGETAHUAN_LIST.map((j) => (
              <CCol key={j} md={3}>
                <label className="form-label small mb-1">Bobot {LABEL_K13[j]}</label>
                <CFormInput
                  size="sm" inputMode="decimal" value={isian.bobot_tambahan[j] ?? '1'}
                  onChange={(e) => setIsian({ ...isian, bobot_tambahan: { ...isian.bobot_tambahan, [j]: e.target.value } })}
                />
              </CCol>
            ))}
          </CRow>
          <CRow className="g-2 mb-2">
            {JENIS_K13_KETERAMPILAN_LIST.map((j) => (
              <CCol key={j} md={3}>
                <label className="form-label small mb-1">Bobot {LABEL_K13[j]}</label>
                <CFormInput
                  size="sm" inputMode="decimal" value={isian.bobot_tambahan[j] ?? '1'}
                  onChange={(e) => setIsian({ ...isian, bobot_tambahan: { ...isian.bobot_tambahan, [j]: e.target.value } })}
                />
              </CCol>
            ))}
          </CRow>
          <p className="small text-body-secondary mb-3">
            Rumus K13: Pengetahuan (P) = rata-rata berbobot Harian/PTS/PAS; Keterampilan (K) = rata-rata berbobot Praktik/Produk/Proyek/Portofolio; Nilai Akhir = (P + K) / 2.
          </p>

          <hr />
          <div className="fw-semibold mb-2">3. Kurikulum Merdeka</div>
          <CRow className="g-2 mb-2">
            <CCol md={6}>
              <label className="form-label small mb-1">Metode Nilai Akhir</label>
              <CFormSelect size="sm" value={isian.metode_nilai_akhir} onChange={(e) => setIsian({ ...isian, metode_nilai_akhir: e.target.value as MetodeNilaiAkhir })}>
                {METODE_NILAI_AKHIR_LIST.map((m) => (
                  <option key={m} value={m}>{m === 'RATA_LM_SAS' ? 'Rata-rata setara LM + SAS (rumus Excel sekolah)' : 'Rata-rata berbobot LM & SAS'}</option>
                ))}
              </CFormSelect>
            </CCol>
            <CCol md={6}>
              <label className="form-label small mb-1">Sumber Deskripsi Capaian</label>
              <CFormSelect size="sm" value={isian.sumber_deskripsi} onChange={(e) => setIsian({ ...isian, sumber_deskripsi: e.target.value as SumberDeskripsi })}>
                {SUMBER_DESKRIPSI_LIST.map((s) => (
                  <option key={s} value={s}>{s === 'SUMATIF_TP' ? 'Sumatif Lingkup Materi (SLM per TP)' : 'Asesmen Formatif per TP'}</option>
                ))}
              </CFormSelect>
            </CCol>
            <CCol md={4}>
              <label className="form-label small mb-1">Bobot Sumatif LM</label>
              <CFormInput size="sm" inputMode="decimal" value={isian.bobot_sumatif_lm} onChange={(e) => setIsian({ ...isian, bobot_sumatif_lm: e.target.value })} />
            </CCol>
            <CCol md={4}>
              <label className="form-label small mb-1">Bobot Sumatif Akhir (SAS/STS)</label>
              <CFormInput size="sm" inputMode="decimal" value={isian.bobot_sumatif_akhir} onChange={(e) => setIsian({ ...isian, bobot_sumatif_akhir: e.target.value })} />
            </CCol>
            <CCol md={4} className="d-flex align-items-end">
              <div className="small text-body-secondary pb-1">
                {totalMerdeka > 0
                  ? `Pratinjau: SLM ${Math.round((lmNum / totalMerdeka) * 100)}% · SAS ${100 - Math.round((lmNum / totalMerdeka) * 100)}%`
                  : 'Jumlah bobot harus > 0'}
              </div>
            </CCol>
          </CRow>
        </CModalBody>
        <CModalFooter>
          <CButton color="secondary" variant="outline" onClick={() => setBukaModal(false)}>Batal</CButton>
          <CButton color="primary" disabled={!validAngka || simpan.isPending} onClick={() => simpan.mutate()}>
            {simpan.isPending ? <CSpinner size="sm" /> : 'Simpan'}
          </CButton>
        </CModalFooter>
      </CModal>
    </>
  );
}
