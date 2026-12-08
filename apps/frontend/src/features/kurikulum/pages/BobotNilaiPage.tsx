import {
  CAlert, CBadge, CButton, CCard, CCardBody, CCol, CFormCheck, CFormInput, CFormSelect, CModal, CModalBody, CModalFooter, CModalHeader,
  CModalTitle, CProgress, CProgressStacked, CRow, CSpinner, CTable, CTableBody, CTableDataCell, CTableHead, CTableHeaderCell, CTableRow,
} from '@coreui/react';
import {
  adalahSmk, JENIS_K13_KETERAMPILAN_LIST, JENIS_K13_PENGETAHUAN_LIST, labelSemester, SUMBER_DESKRIPSI_LIST, TINGKAT_JENJANG,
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
import {
  adalahSemesterLampau, faseUntukJenjang, LABEL_K13_LENGKAP, persenKomponenK13, simulasiNilaiMerdeka, SINGKATAN_K13, validasiBobotK13,
} from '../bobot-nilai';

const pesanGalat = (e: unknown) => {
  if (!(e instanceof ApiError)) return 'Terjadi kesalahan pada server';
  const rincian = (e.errors ?? []).map((x) => `${x.field}: ${x.message}`).join('; ');
  return rincian ? `${e.message} (${rincian})` : e.message;
};

interface IsianBobot {
  id?: string;
  adalahDefaultJenjang: boolean;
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
  pembulatan: number;
  bobot_tambahan: Record<string, string>;
}

const BOBOT_K13_AWAL: Record<string, string> = {
  HARIAN: '2', PTS: '1', PAS: '1', PRAKTIK: '1', PRODUK: '1', PROYEK: '1', PORTOFOLIO: '1',
};

const ISIAN_BARU: IsianBobot = {
  adalahDefaultJenjang: false,
  id_mata_pelajaran: '', id_semester: '', tingkat: '', fase: '', program_keahlian: '',
  metode_nilai_akhir: 'RATA_LM_SAS', bobot_sumatif_lm: '60', bobot_sumatif_akhir: '40',
  sumber_deskripsi: 'SUMATIF_TP', kkm: '75', pembulatan: 0, bobot_tambahan: { ...BOBOT_K13_AWAL },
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
    adalahDefaultJenjang: adalahDefault(b),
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
    pembulatan: b.pembulatan ?? 0,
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

const PRESET_MERDEKA = [
  { label: '60% SLM · 40% SAS', lm: '60', sas: '40' },
  { label: '70% SLM · 30% SAS', lm: '70', sas: '30' },
  { label: '50% SLM · 50% SAS', lm: '50', sas: '50' },
] as const;

/**
 * ADM-17 Konfigurasi Bobot Nilai & KKM (`UX-01`, `AUD-12`).
 * Memisahkan Kartu Default Jenjang (cakupan terkunci agar tidak rusak) dan Kartu Aturan Khusus (Override),
 * menampilkan simulasi rumus Kurikulum Merdeka, proporsi persen K13 (`Prk/Prd/Pry/Prt`), dan Poka-Yoke cakupan & bobot > 0.
 */
export function BobotNilaiPage() {
  const jenjang = host.jenjang;
  const kunci = jenjang ?? 'YAYASAN';
  const adaProgram = adalahSmk(jenjang);
  const tingkatSah = jenjang ? TINGKAT_JENJANG[jenjang] : [];
  const faseSah = faseUntukJenjang(jenjang);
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
  const defaultJenjang = useMemo(() => daftar.find(adalahDefault) ?? null, [daftar]);
  const daftarOverride = useMemo(() => daftar.filter((b) => !adalahDefault(b)), [daftar]);
  const daftarMapel = useMemo(() => mapelQ.data?.data ?? [], [mapelQ.data]);
  const daftarSem = useMemo(() => semQ.data?.data ?? [], [semQ.data]);
  const semesterAktif = useMemo(() => daftarSem.find((s) => s.is_active) ?? null, [daftarSem]);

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
        id_mata_pelajaran: isian.adalahDefaultJenjang ? null : (isian.id_mata_pelajaran || null),
        id_semester: isian.adalahDefaultJenjang ? null : (isian.id_semester || null),
        tingkat: isian.adalahDefaultJenjang ? null : (isian.tingkat || null),
        fase: isian.adalahDefaultJenjang ? null : ((isian.fase as Fase) || null),
        program_keahlian: isian.adalahDefaultJenjang || !adaProgram ? null : (isian.program_keahlian.trim().toUpperCase() || null),
        bobot_sumatif_lm: lm,
        bobot_sumatif_akhir: sas,
        kkm,
        bobot_tambahan: bt,
        metode_nilai_akhir: isian.metode_nilai_akhir,
        sumber_deskripsi: isian.sumber_deskripsi,
        // Pertahankan nilai `pembulatan` dari record lama tanpa menampilkan kontrol yang tidak dipakai rumus SQL (UX-01).
        pembulatan: isian.pembulatan,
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
  const persenLm = totalMerdeka > 0 ? Math.round((lmNum / totalMerdeka) * 100) : 0;
  const persenSas = totalMerdeka > 0 ? 100 - persenLm : 0;
  const kkmNum = isian.kkm.trim() === '' ? null : keAngka(isian.kkm);

  const bobotK13Num = useMemo(() => {
    const m: Record<string, number> = {};
    for (const [k, v] of Object.entries(isian.bobot_tambahan)) {
      const n = keAngka(v);
      m[k] = Number.isFinite(n) ? n : Number.NaN;
    }
    return m;
  }, [isian.bobot_tambahan]);
  const cekK13 = validasiBobotK13(bobotK13Num);
  const persenP = persenKomponenK13(bobotK13Num, JENIS_K13_PENGETAHUAN_LIST);
  const persenK = persenKomponenK13(bobotK13Num, JENIS_K13_KETERAMPILAN_LIST);
  const semuaAngkaK13Sah = Object.values(bobotK13Num).every((n) => Number.isFinite(n) && n >= 0 && n <= 100);
  const konflikTingkatFase = !isian.adalahDefaultJenjang && isian.tingkat !== '' && isian.fase !== '';
  const overrideTanpaCakupan = !isian.adalahDefaultJenjang && defaultJenjang !== null
    && !isian.id_mata_pelajaran && !isian.id_semester && !isian.tingkat && !isian.fase && !isian.program_keahlian.trim();

  const validMerdeka = isian.metode_nilai_akhir === 'RATA_LM_SAS'
    ? (Number.isFinite(lmNum) && lmNum >= 0 && Number.isFinite(sasNum) && sasNum >= 0 && totalMerdeka > 0)
    : (Number.isFinite(lmNum) && lmNum >= 0 && Number.isFinite(sasNum) && sasNum >= 0 && totalMerdeka > 0);
  const validAngka = validMerdeka
    && (kkmNum === null || (Number.isFinite(kkmNum) && kkmNum >= 0 && kkmNum <= 100))
    && semuaAngkaK13Sah && cekK13.validP && cekK13.validK
    && !konflikTingkatFase && !overrideTanpaCakupan;

  const simulasiMerdeka = simulasiNilaiMerdeka(isian.metode_nilai_akhir, [80, 90], 70, lmNum || 60, sasNum || 40);

  const bukaTambahDefault = () => {
    setIsian({ ...ISIAN_BARU, adalahDefaultJenjang: true, bobot_tambahan: { ...BOBOT_K13_AWAL } });
    setBukaModal(true);
  };
  const bukaTambahOverride = () => {
    setIsian({ ...ISIAN_BARU, adalahDefaultJenjang: false, bobot_tambahan: { ...BOBOT_K13_AWAL } });
    setBukaModal(true);
  };
  const bukaUbah = (b: KonfigurasiBobotNilai) => { setIsian(keIsian(b)); setBukaModal(true); };
  const konfirmasiHapus = async (b: KonfigurasiBobotNilai) => {
    const label = ringkasCakupan(b).join(' · ') || 'konfigurasi ini';
    const ya = await dialog.konfirmasi({ pesan: `Hapus aturan khusus bobot nilai untuk ${label}?`, tombol: 'Ya, Hapus' });
    if (ya) hapus.mutate(b.id);
  };

  const formatK13Ringkas = (b: KonfigurasiBobotNilai) => {
    const pP = persenKomponenK13(b.bobot_tambahan, JENIS_K13_PENGETAHUAN_LIST);
    const pK = persenKomponenK13(b.bobot_tambahan, JENIS_K13_KETERAMPILAN_LIST);
    const bP = JENIS_K13_PENGETAHUAN_LIST.map((j) => `${SINGKATAN_K13[j]} ${b.bobot_tambahan[j] ?? 1} (${pP[j]}%)`).join(' · ');
    const bK = JENIS_K13_KETERAMPILAN_LIST.map((j) => `${SINGKATAN_K13[j]} ${b.bobot_tambahan[j] ?? 1} (${pK[j]}%)`).join(' · ');
    return { bP, bK };
  };

  return (
    <>
      <h4 className="mb-3">Bobot Nilai &amp; KKM</h4>

      {q.isLoading ? <CSpinner size="sm" /> : q.isError ? <CAlert color="danger">{pesanGalat(q.error)}</CAlert> : (
        <>
          <PanelCard
            judul="Default Jenjang (Berlaku untuk Semua Mapel &amp; Kelas)"
            aksi={bolehUbah && (
              defaultJenjang
                ? <CButton size="sm" color="primary" variant="outline" onClick={() => bukaUbah(defaultJenjang)}>Ubah Default Jenjang</CButton>
                : <CButton size="sm" color="primary" onClick={bukaTambahDefault}>+ Buat Default Jenjang</CButton>
            )}
          >
            {!defaultJenjang ? (
              <CAlert color="danger" className="mb-0">
                Unit ini belum memiliki konfigurasi <strong>Default Jenjang</strong>. Tanpa konfigurasi default, perhitungan nilai rapor akan gagal.
              </CAlert>
            ) : (() => {
              const tot = defaultJenjang.bobot_sumatif_lm + defaultJenjang.bobot_sumatif_akhir;
              const pLm = tot > 0 ? Math.round((defaultJenjang.bobot_sumatif_lm / tot) * 100) : 0;
              const pSas = tot > 0 ? 100 - pLm : 0;
              const k13 = formatK13Ringkas(defaultJenjang);
              return (
                <CRow className="g-3">
                  <CCol md={5}>
                    <div className="border rounded p-3 h-100">
                      <div className="small text-body-secondary mb-1">Kurikulum Merdeka</div>
                      <div className="fw-semibold mb-1">
                        {defaultJenjang.metode_nilai_akhir === 'RATA_LM_SAS'
                          ? 'Rata-rata Setara LM + SAS (Excel Sekolah)'
                          : `Rata-rata Berbobot · SLM ${pLm}% · SAS ${pSas}%`}
                      </div>
                      <div className="small text-body-secondary">
                        Sumber deskripsi: <strong>{defaultJenjang.sumber_deskripsi === 'SUMATIF_TP' ? 'Sumatif per TP (SLM)' : 'Asesmen Formatif per TP'}</strong>
                      </div>
                    </div>
                  </CCol>
                  <CCol md={2}>
                    <div className="border rounded p-3 h-100 text-center d-flex flex-column justify-content-center">
                      <div className="small text-body-secondary">KKM Default</div>
                      <div className="fs-4 fw-bold">{defaultJenjang.kkm ?? '-'}</div>
                    </div>
                  </CCol>
                  <CCol md={5}>
                    <div className="border rounded p-3 h-100">
                      <div className="small text-body-secondary mb-1">Kurikulum 2013 (NA = (P + K) / 2)</div>
                      <div className="small"><strong>Pengetahuan (P):</strong> {k13.bP}</div>
                      <div className="small mt-1"><strong>Keterampilan (K):</strong> {k13.bK}</div>
                    </div>
                  </CCol>
                </CRow>
              );
            })()}
          </PanelCard>

          <PanelCard
            judul={`Aturan Khusus / Override (${daftarOverride.length})`}
            aksi={bolehUbah && (
              <CButton
                size="sm"
                color="primary"
                disabled={!defaultJenjang}
                title={!defaultJenjang ? 'Buat Default Jenjang terlebih dulu sebelum menambahkan aturan khusus' : 'Tambah aturan khusus per mapel, kelas, fase, peminatan, atau semester'}
                onClick={bukaTambahOverride}
              >
                + Tambah Aturan Khusus
              </CButton>
            )}
          >
            <div className="small text-body-secondary mb-3">
              Urutan prioritas pemilihan rumus (paling spesifik menang):{' '}
              <CBadge color="secondary" className="me-1">1. Mapel</CBadge> →{' '}
              <CBadge color="secondary" className="mx-1">2. Tingkat</CBadge> →{' '}
              <CBadge color="secondary" className="mx-1">3. Fase</CBadge> →{' '}
              <CBadge color="secondary" className="mx-1">4. Peminatan</CBadge> →{' '}
              <CBadge color="secondary" className="mx-1">5. Semester</CBadge> →{' '}
              <CBadge color="primary" className="ms-1">6. Default Jenjang</CBadge>
            </div>

            {daftarOverride.length === 0 ? (
              <p className="text-body-secondary small mb-0">
                Belum ada aturan khusus. Semua mata pelajaran dan kelas mengikuti konfigurasi <strong>Default Jenjang</strong> di atas.
              </p>
            ) : (
              <CTable small hover responsive className="align-middle mb-0">
                <CTableHead>
                  <CTableRow>
                    <CTableHeaderCell>Cakupan Khusus</CTableHeaderCell>
                    <CTableHeaderCell>Kurikulum Merdeka</CTableHeaderCell>
                    <CTableHeaderCell className="text-center">KKM</CTableHeaderCell>
                    <CTableHeaderCell>Bobot K13 (Pengetahuan &amp; Keterampilan)</CTableHeaderCell>
                    {bolehUbah && <CTableHeaderCell className="text-end">Aksi</CTableHeaderCell>}
                  </CTableRow>
                </CTableHead>
                <CTableBody>
                  {daftarOverride.map((b) => {
                    const tot = b.bobot_sumatif_lm + b.bobot_sumatif_akhir;
                    const pLm = tot > 0 ? Math.round((b.bobot_sumatif_lm / tot) * 100) : 0;
                    const pSas = tot > 0 ? 100 - pLm : 0;
                    const k13 = formatK13Ringkas(b);
                    return (
                      <CTableRow key={b.id}>
                        <CTableDataCell className="fw-medium">{ringkasCakupan(b).join(' · ')}</CTableDataCell>
                        <CTableDataCell>
                          <div className="fw-semibold">
                            {b.metode_nilai_akhir === 'RATA_LM_SAS' ? 'Rata-rata Setara LM + SAS' : `Berbobot · SLM ${pLm}% · SAS ${pSas}%`}
                          </div>
                          <div className="small text-body-secondary">
                            Deskripsi: {b.sumber_deskripsi === 'SUMATIF_TP' ? 'Sumatif per TP' : 'Formatif per TP'}
                          </div>
                        </CTableDataCell>
                        <CTableDataCell className="text-center fw-semibold">{b.kkm ?? '-'}</CTableDataCell>
                        <CTableDataCell className="small">
                          <div><strong>P:</strong> {k13.bP}</div>
                          <div className="text-body-secondary"><strong>K:</strong> {k13.bK}</div>
                        </CTableDataCell>
                        {bolehUbah && (
                          <CTableDataCell className="text-end text-nowrap">
                            <CButton size="sm" color="secondary" variant="ghost" onClick={() => bukaUbah(b)}>Ubah</CButton>
                            <CButton size="sm" color="danger" variant="ghost" disabled={hapus.isPending} onClick={() => void konfirmasiHapus(b)}>Hapus</CButton>
                          </CTableDataCell>
                        )}
                      </CTableRow>
                    );
                  })}
                </CTableBody>
              </CTable>
            )}
          </PanelCard>
        </>
      )}

      <CModal visible={bukaModal} onClose={() => setBukaModal(false)} size="lg" alignment="center" scrollable>
        <CModalHeader>
          <CModalTitle>
            {isian.adalahDefaultJenjang
              ? `${isian.id ? 'Ubah' : 'Buat'} Default Jenjang`
              : `${isian.id ? 'Ubah' : 'Tambah'} Aturan Khusus Bobot Nilai & KKM`}
          </CModalTitle>
        </CModalHeader>
        <CModalBody>
          {isian.adalahDefaultJenjang ? (
            <CAlert color="info" className="py-2 small">
              Cakupan dikunci sebagai <strong>Default Jenjang</strong> (berlaku untuk semua mapel, tingkat, fase, dan semester yang tidak memiliki aturan khusus).
            </CAlert>
          ) : (
            <>
              <div className="fw-semibold mb-2">1. Cakupan Aturan Khusus (pilih minimal satu)</div>
              <CRow className="g-2 mb-2">
                <CCol md={6}>
                  <label className="form-label small mb-1">Mata Pelajaran</label>
                  <CFormSelect size="sm" value={isian.id_mata_pelajaran} onChange={(e) => setIsian({ ...isian, id_mata_pelajaran: e.target.value })}>
                    <option value="">Semua mata pelajaran</option>
                    {daftarMapel.map((m) => <option key={m.id} value={m.id}>{m.kode_mapel} · {m.nama_mapel}</option>)}
                  </CFormSelect>
                </CCol>
                <CCol md={3}>
                  <label className="form-label small mb-1">Tingkat</label>
                  <CFormSelect
                    size="sm"
                    value={isian.tingkat}
                    onChange={(e) => setIsian({ ...isian, tingkat: e.target.value, ...(e.target.value ? { fase: '' } : {}) })}
                  >
                    <option value="">Semua tingkat</option>
                    {tingkatSah.map((t) => <option key={t} value={t}>Kelas {t}</option>)}
                  </CFormSelect>
                </CCol>
                <CCol md={3}>
                  <label className="form-label small mb-1">Fase (Kur. Merdeka)</label>
                  <CFormSelect
                    size="sm"
                    value={isian.fase}
                    disabled={isian.tingkat !== ''}
                    title={isian.tingkat !== '' ? 'Kosongkan Tingkat bila ingin memilih berdasarkan Fase' : undefined}
                    onChange={(e) => setIsian({ ...isian, fase: e.target.value, ...(e.target.value ? { tingkat: '' } : {}) })}
                  >
                    <option value="">Semua fase</option>
                    {faseSah.map((f) => <option key={f} value={f}>Fase {f}</option>)}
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
                    {daftarSem.map((s) => {
                      const lampau = adalahSemesterLampau(s, semesterAktif);
                      const sedangDipilih = isian.id_semester === s.id;
                      if (lampau && !sedangDipilih) return null;
                      return (
                        <option key={s.id} value={s.id} disabled={lampau}>
                          {labelSemester(s)}{s.is_active ? ' · Aktif' : lampau ? ' · Lampau' : ''}
                        </option>
                      );
                    })}
                  </CFormSelect>
                </CCol>
              </CRow>
              {overrideTanpaCakupan && (
                <CAlert color="warning" className="py-2 small mb-2">
                  Pilih minimal satu cakupan (Mapel, Tingkat, Fase, Peminatan, atau Semester) untuk aturan khusus. Untuk mengubah default jenjang, klik tombol <strong>Ubah Default Jenjang</strong>.
                </CAlert>
              )}
              {konflikTingkatFase && (
                <CAlert color="warning" className="py-2 small mb-2">
                  Pilih salah satu saja antara <strong>Tingkat</strong> atau <strong>Fase</strong> agar tidak tumpang tindih.
                </CAlert>
              )}
              <hr />
            </>
          )}

          <div className="fw-semibold mb-2">2. Kurikulum Merdeka - Rumus Nilai Akhir &amp; Deskripsi</div>
          <CRow className="g-2 mb-3">
            <CCol md={6}>
              <CCard
                className={`h-100 ${isian.metode_nilai_akhir === 'RATA_LM_SAS' ? 'border-primary' : ''}`}
                style={{ cursor: 'pointer' }}
                onClick={() => setIsian({ ...isian, metode_nilai_akhir: 'RATA_LM_SAS' })}
              >
                <CCardBody className="p-2">
                  <CFormCheck
                    type="radio"
                    name="metode-merdeka"
                    id="metode-rata"
                    label={<strong>Rata-rata Setara LM + SAS</strong>}
                    checked={isian.metode_nilai_akhir === 'RATA_LM_SAS'}
                    onChange={() => setIsian({ ...isian, metode_nilai_akhir: 'RATA_LM_SAS' })}
                  />
                  <div className="small text-body-secondary mt-1">
                    Setiap nilai SLM dan SAS dijumlahkan lalu dibagi rata (rumus Excel sekolah). Bobot 60/40 tidak dipakai.
                  </div>
                </CCardBody>
              </CCard>
            </CCol>
            <CCol md={6}>
              <CCard
                className={`h-100 ${isian.metode_nilai_akhir === 'BOBOT_LM_SAS' ? 'border-primary' : ''}`}
                style={{ cursor: 'pointer' }}
                onClick={() => setIsian({ ...isian, metode_nilai_akhir: 'BOBOT_LM_SAS' })}
              >
                <CCardBody className="p-2">
                  <CFormCheck
                    type="radio"
                    name="metode-merdeka"
                    id="metode-bobot"
                    label={<strong>Rata-rata Berbobot SLM &amp; SAS</strong>}
                    checked={isian.metode_nilai_akhir === 'BOBOT_LM_SAS'}
                    onChange={() => setIsian({ ...isian, metode_nilai_akhir: 'BOBOT_LM_SAS' })}
                  />
                  <div className="small text-body-secondary mt-1">
                    Rata-rata SLM dikalikan bobot SLM, lalu digabung dengan SAS sesuai proporsi persen.
                  </div>
                </CCardBody>
              </CCard>
            </CCol>
          </CRow>

          {isian.metode_nilai_akhir === 'BOBOT_LM_SAS' && (
            <div className="border rounded p-2 mb-3">
              <div className="d-flex flex-wrap align-items-center justify-content-between gap-2 mb-2">
                <span className="small fw-semibold">Proporsi SLM vs SAS</span>
                <div className="d-flex flex-wrap gap-1">
                  {PRESET_MERDEKA.map((pr) => (
                    <CButton
                      key={pr.label}
                      size="sm"
                      color="secondary"
                      variant="outline"
                      onClick={() => setIsian({ ...isian, bobot_sumatif_lm: pr.lm, bobot_sumatif_akhir: pr.sas })}
                    >
                      {pr.label}
                    </CButton>
                  ))}
                </div>
              </div>
              <CRow className="g-2 mb-2">
                <CCol md={6}>
                  <label className="form-label small mb-1">Bobot Sumatif LM</label>
                  <CFormInput size="sm" inputMode="decimal" value={isian.bobot_sumatif_lm} onChange={(e) => setIsian({ ...isian, bobot_sumatif_lm: e.target.value })} />
                </CCol>
                <CCol md={6}>
                  <label className="form-label small mb-1">Bobot Sumatif Akhir (SAS/STS)</label>
                  <CFormInput size="sm" inputMode="decimal" value={isian.bobot_sumatif_akhir} onChange={(e) => setIsian({ ...isian, bobot_sumatif_akhir: e.target.value })} />
                </CCol>
              </CRow>
              {totalMerdeka > 0 ? (
                <CProgressStacked className="mb-1">
                  <CProgress color="primary" value={persenLm}>SLM {persenLm}%</CProgress>
                  <CProgress color="info" value={persenSas}>SAS {persenSas}%</CProgress>
                </CProgressStacked>
              ) : (
                <div className="small text-danger">Jumlah bobot SLM + SAS harus lebih dari 0.</div>
              )}
            </div>
          )}

          <CRow className="g-2 mb-3 align-items-end">
            <CCol md={6}>
              <label className="form-label small mb-1">Sumber Deskripsi Capaian</label>
              <CFormSelect size="sm" value={isian.sumber_deskripsi} onChange={(e) => setIsian({ ...isian, sumber_deskripsi: e.target.value as SumberDeskripsi })}>
                {SUMBER_DESKRIPSI_LIST.map((s) => (
                  <option key={s} value={s}>{s === 'SUMATIF_TP' ? 'Sumatif Lingkup Materi (SLM per TP)' : 'Asesmen Formatif per TP'}</option>
                ))}
              </CFormSelect>
            </CCol>
            <CCol md={6}>
              <div className="small text-body-secondary border rounded p-2">
                <strong>Simulasi contoh</strong> (SLM1=80, SLM2=90, SAS=70):{' '}
                <strong>{simulasiMerdeka !== null ? simulasiMerdeka.toFixed(2) : '-'}</strong>
                {isian.metode_nilai_akhir === 'RATA_LM_SAS'
                  ? ' = (80 + 90 + 70) / 3'
                  : ` = (85 × ${persenLm}%) + (70 × ${persenSas}%)`}
              </div>
            </CCol>
          </CRow>

          <hr />
          <div className="fw-semibold mb-2">3. Kurikulum 2013 (K13) - KKM &amp; Bobot Komponen</div>
          <CRow className="g-2 mb-2">
            <CCol md={3}>
              <label className="form-label small mb-1">KKM (0–100)</label>
              <CFormInput size="sm" inputMode="decimal" placeholder="75" value={isian.kkm} onChange={(e) => setIsian({ ...isian, kkm: e.target.value })} />
            </CCol>
            {JENIS_K13_PENGETAHUAN_LIST.map((j) => (
              <CCol key={j} md={3}>
                <label className="form-label small mb-1">
                  {LABEL_K13_LENGKAP[j]} <span className="text-body-secondary">({persenP[j]}%)</span>
                </label>
                <CFormInput
                  size="sm" inputMode="decimal" value={isian.bobot_tambahan[j] ?? '1'}
                  onChange={(e) => setIsian({ ...isian, bobot_tambahan: { ...isian.bobot_tambahan, [j]: e.target.value } })}
                />
              </CCol>
            ))}
          </CRow>
          {!cekK13.validP && (
            <CAlert color="danger" className="py-1 small mb-2">Total bobot Pengetahuan (PH + PTS + PAS) harus lebih dari 0.</CAlert>
          )}
          <CRow className="g-2 mb-2">
            {JENIS_K13_KETERAMPILAN_LIST.map((j) => (
              <CCol key={j} md={3}>
                <label className="form-label small mb-1">
                  {LABEL_K13_LENGKAP[j]} ({SINGKATAN_K13[j]}) <span className="text-body-secondary">({persenK[j]}%)</span>
                </label>
                <CFormInput
                  size="sm" inputMode="decimal" value={isian.bobot_tambahan[j] ?? '1'}
                  onChange={(e) => setIsian({ ...isian, bobot_tambahan: { ...isian.bobot_tambahan, [j]: e.target.value } })}
                />
              </CCol>
            ))}
          </CRow>
          {!cekK13.validK && (
            <CAlert color="danger" className="py-1 small mb-2">Total bobot Keterampilan (Praktik + Produk + Proyek + Portofolio) harus lebih dari 0.</CAlert>
          )}
          <p className="small text-body-secondary mb-0">
            Rumus K13: Pengetahuan (P) = rata-rata berbobot PH/PTS/PAS; Keterampilan (K) = rata-rata berbobot Praktik/Produk/Proyek/Portofolio; Nilai Akhir = (P + K) / 2.
          </p>
        </CModalBody>
        <CModalFooter>
          <CButton color="secondary" variant="outline" onClick={() => setBukaModal(false)}>Batal</CButton>
          <CButton
            color="primary"
            disabled={!validAngka || simpan.isPending}
            title={!validAngka ? 'Periksa cakupan dan pastikan total bobot lebih dari 0 serta angka berada di rentang 0–100' : undefined}
            onClick={() => simpan.mutate()}
          >
            {simpan.isPending ? <CSpinner size="sm" /> : 'Simpan'}
          </CButton>
        </CModalFooter>
      </CModal>
    </>
  );
}
