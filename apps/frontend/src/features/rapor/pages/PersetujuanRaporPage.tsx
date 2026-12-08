import {
  CAlert, CBadge, CButton, CFormCheck, CFormSelect, CFormTextarea, CModal, CModalBody, CModalFooter, CModalHeader, CModalTitle, CSpinner,
  CTable, CTableBody, CTableDataCell, CTableHead, CTableHeaderCell, CTableRow,
} from '@coreui/react';
import { LABEL_PREDIKAT_SIKAP_K13, labelSemester, type AuthMe, type RaporCatatanSiswa } from '@siakad/shared-types';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { host } from '../../../app/host';
import { useDialog } from '../../../components/ui/Dialogs';
import { PanelCard } from '../../../components/ui/PanelCard';
import { hasRole } from '../../../lib/access';
import { ApiError } from '../../../lib/api-client';
import { usePilihanRombel } from '../../absensi/pilihan-rombel';
import { useSesi } from '../../auth/sesi';
import { daftarSemester } from '../../kelas/api';
import { antreanRingkasanRapor, bukaPdfRapor, bukaPersetujuanRapor, catatanRapor, daftarSikapK13, isiRaporRombel, kembalikanRapor, setujuiRapor } from '../api';
import {
  adaLmKurang, adaNilaiBasi, bisaDibukaPersetujuan, bisaDisetujui, infoAntreanPersetujuan, INTERVAL_POLLING_MS, LABEL_STATUS, modalPratinjauAktif,
  nilaiLengkap, pdfBelumSiapSetelahBatas, perluMemuatUlang, pesanHasilAksi, peringatanKeputusan, ringkasStatus, tampilanPdf, teksKelengkapan,
  teksLmMapel, WARNA_STATUS, type PesanAksi,
} from '../rapor';

const pesanGalat = (e: unknown) => (e instanceof ApiError ? e.message : 'Terjadi kesalahan pada server');
type FilterAntrean = 'menunggu' | 'semua' | 'peringatan' | 'disetujui';

const punyaPeringatan = (b: RaporCatatanSiswa) =>
  !nilaiLengkap(b) || adaNilaiBasi(b) || adaLmKurang(b) || Boolean(peringatanKeputusan(b, b.keputusan));

/**
 * ADM-22 Persetujuan Rapor (`F5-06`, `UX-WF-A12`).
 * Kepala Sekolah melihat strip antrean lintas rombel (badge jumlah `DIAJUKAN`, auto-pilih rombel pertama yang menunggu),
 * filter cepat (`Menunggu | Semua | Ada Peringatan | Disetujui`), dan **Rapid Review Modal** (`←`/`→`, `Kembalikan`, `Tandai Setujui & Lanjut →`).
 */
export function PersetujuanRaporPage(p: { pengguna?: AuthMe } = {}) {
  const jenjang = host.jenjang ?? 'YAYASAN';
  const dialog = useDialog();
  const qc = useQueryClient();
  const meSesi = useSesi((s) => s.me);
  const me = p.pengguna ?? meSesi;
  const bolehBukaPersetujuan = me !== null && hasRole(me, ['SUPER_ADMIN', 'ADMIN_JENJANG'], host.jenjang);
  const [params, setParams] = useSearchParams();
  const semQ = useQuery({ queryKey: [jenjang, 'semester'], queryFn: daftarSemester, retry: false });
  const daftarSem = useMemo(() => semQ.data?.data ?? [], [semQ.data]);
  const semester = daftarSem.find((s) => s.id === params.get('id_semester')) ?? daftarSem.find((s) => s.is_active) ?? daftarSem[0];
  const idSemester = semester?.id ?? '';

  const pilihan = usePilihanRombel(['KEPALA_SEKOLAH'], idSemester || undefined);
  const antreanQ = useQuery({
    queryKey: [jenjang, 'rapor', 'antrean-ringkasan', idSemester],
    queryFn: () => antreanRingkasanRapor(idSemester),
    enabled: idSemester !== '',
    retry: false,
  });
  const daftarAntreanRombel = useMemo(() => antreanQ.data?.data ?? [], [antreanQ.data]);
  const rombelDefaultAntrean = daftarAntreanRombel.find((r) => r.diajukan > 0)?.id_rombel ?? pilihan.daftar[0]?.id ?? '';
  const idRombelParam = params.get('id_rombel');
  const idRombel = idRombelParam && pilihan.daftar.some((r) => r.id === idRombelParam)
    ? idRombelParam
    : rombelDefaultAntrean;

  const [filter, setFilter] = useState<FilterAntrean>('menunggu');
  const [terpilih, setTerpilih] = useState<Set<string>>(new Set());
  const [pesan, setPesan] = useState<PesanAksi | null>(null);
  const [mulaiPolling, setMulaiPolling] = useState<number | null>(null);
  const [konfirmasiSetuju, setKonfirmasiSetuju] = useState(false);
  const [sudahPeriksa, setSudahPeriksa] = useState(false);
  const [kembaliIds, setKembaliIds] = useState<string[] | null>(null);
  const [catatanKembali, setCatatanKembali] = useState('');
  const [bukaTarget, setBukaTarget] = useState<RaporCatatanSiswa | null>(null);
  const [alasanBuka, setAlasanBuka] = useState('');
  const [pratinjau, setPratinjau] = useState<RaporCatatanSiswa | null>(null);
  const [sekarang, setSekarang] = useState(() => Date.now());

  const q = useQuery({
    queryKey: [jenjang, 'rapor', 'catatan', idRombel, idSemester],
    queryFn: () => catatanRapor(idRombel, idSemester),
    enabled: idRombel !== '' && idSemester !== '',
    retry: false,
    refetchInterval: (query) => (perluMemuatUlang(query.state.data?.data ?? [], mulaiPolling, Date.now()) ? INTERVAL_POLLING_MS : false),
  });
  const baris = useMemo(() => q.data?.data ?? [], [q.data]);
  const ringkas = ringkasStatus(baris);
  const antrean = useMemo(() => baris.filter(bisaDisetujui), [baris]);
  const jumlahPeringatan = useMemo(() => baris.filter(punyaPeringatan).length, [baris]);
  const filterAktif: FilterAntrean = filter === 'menunggu' && antrean.length === 0 && baris.length > 0 ? 'semua' : filter;

  const barisTampil = useMemo(() => {
    if (filterAktif === 'menunggu') return baris.filter(bisaDisetujui);
    if (filterAktif === 'peringatan') return baris.filter(punyaPeringatan);
    if (filterAktif === 'disetujui') return baris.filter((b) => b.status_rapor === 'DISETUJUI');
    return baris;
  }, [baris, filterAktif]);

  const namaSiswa = (id: string) => baris.find((b) => b.id_siswa === id)?.nama_lengkap;

  useEffect(() => {
    if (mulaiPolling === null && baris.some((b) => b.pdf === 'DIPROSES')) setMulaiPolling(Date.now());
  }, [baris, mulaiPolling]);
  useEffect(() => {
    const t = setInterval(() => setSekarang(Date.now()), INTERVAL_POLLING_MS);
    return () => clearInterval(t);
  }, []);

  const segarkan = () => qc.invalidateQueries({ queryKey: [jenjang, 'rapor'] });
  const idsTerpilih = () => antrean.filter((b) => terpilih.has(b.id_siswa)).map((b) => b.id_siswa);

  const setujui = useMutation({
    mutationFn: (daftar: string[]) => setujuiRapor({ id_siswa: daftar, id_semester: idSemester }),
    onSuccess: async (r) => {
      setKonfirmasiSetuju(false);
      setSudahPeriksa(false);
      setTerpilih(new Set());
      setMulaiPolling(Date.now());
      await segarkan();
      setPesan(pesanHasilAksi(r.data, 'disetujui', namaSiswa));
    },
    onError: (e) => { setKonfirmasiSetuju(false); dialog.gagal(pesanGalat(e)); },
  });

  const bukaModalKembalikan = (ids: string[]) => {
    if (ids.length === 0) return;
    setCatatanKembali('');
    setKembaliIds(ids);
  };

  const bukaModalBukaPersetujuan = (b: RaporCatatanSiswa) => {
    setAlasanBuka('');
    setBukaTarget(b);
  };

  const kembalikan = useMutation({
    mutationFn: (daftar: string[]) => kembalikanRapor({ id_siswa: daftar, id_semester: idSemester, catatan: catatanKembali.trim() }),
    onSuccess: async (r, vars) => {
      setKembaliIds(null);
      setCatatanKembali('');
      setTerpilih((prev) => {
        const next = new Set(prev);
        for (const id of vars) next.delete(id);
        return next;
      });
      if (pratinjau && vars.includes(pratinjau.id_siswa)) setPratinjau(null);
      await segarkan();
      setPesan(pesanHasilAksi(r.data, 'dikembalikan', namaSiswa));
    },
    onError: (e) => dialog.gagal(pesanGalat(e)),
  });

  const bukaPersetujuan = useMutation({
    mutationFn: (b: RaporCatatanSiswa) => bukaPersetujuanRapor({ id_siswa: [b.id_siswa], id_semester: idSemester, alasan: alasanBuka.trim() }),
    onSuccess: async (r, b) => {
      setBukaTarget(null);
      setAlasanBuka('');
      if (pratinjau && pratinjau.id_siswa === b.id_siswa) setPratinjau(null);
      await segarkan();
      setPesan(pesanHasilAksi(r.data, 'dibuka kembali ke Draft', namaSiswa));
    },
    onError: (e) => dialog.gagal(pesanGalat(e)),
  });

  const isiQ = useQuery({
    queryKey: [jenjang, 'rapor', 'isi', idRombel, idSemester],
    queryFn: () => isiRaporRombel(idRombel, idSemester),
    enabled: pratinjau !== null && idRombel !== '' && idSemester !== '',
    retry: false,
  });
  const isiSiswa = (isiQ.data?.data ?? []).filter((r) => r.id_siswa === pratinjau?.id_siswa);
  const pratinjauK13 = isiSiswa.some((r) => r.jenis_kurikulum === 'K13') || pratinjau?.jenis_kurikulum === 'K13';

  const sikapQ = useQuery({
    queryKey: [jenjang, 'rapor', 'sikap-k13', idRombel, idSemester],
    queryFn: () => daftarSikapK13(idRombel, idSemester),
    enabled: pratinjau !== null && pratinjauK13 && idRombel !== '' && idSemester !== '',
    retry: false,
  });
  const sikapSiswa = (sikapQ.data?.data ?? []).find((s) => s.id_siswa === pratinjau?.id_siswa) ?? null;

  // Navigasi keyboard ArrowLeft / ArrowRight saat Rapid Review Modal terbuka (UX-WF-A12).
  const indeksPratinjau = pratinjau ? barisTampil.findIndex((b) => b.id_siswa === pratinjau.id_siswa) : -1;
  useEffect(() => {
    if (!pratinjau || kembaliIds !== null || bukaTarget !== null) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'ArrowLeft' && indeksPratinjau > 0) {
        e.preventDefault();
        setPratinjau(barisTampil[indeksPratinjau - 1]!);
      } else if (e.key === 'ArrowRight' && indeksPratinjau >= 0 && indeksPratinjau < barisTampil.length - 1) {
        e.preventDefault();
        setPratinjau(barisTampil[indeksPratinjau + 1]!);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [pratinjau, kembaliIds, indeksPratinjau, barisTampil]);

  const pilihSemester = (id: string) => {
    const p = new URLSearchParams(params);
    p.set('id_semester', id);
    p.delete('id_rombel');
    setParams(p, { replace: true });
    setTerpilih(new Set());
    setPesan(null);
    setMulaiPolling(null);
  };

  const pilihRombel = (id: string) => {
    const p = new URLSearchParams(params);
    p.set('id_rombel', id);
    setParams(p, { replace: true });
    setTerpilih(new Set());
    setPesan(null);
    setMulaiPolling(null);
  };

  const ubah = (id: string, centang: boolean) => setTerpilih((s) => {
    const n = new Set(s);
    if (centang) n.add(id); else n.delete(id);
    return n;
  });

  const tandaiDanLanjut = () => {
    if (!pratinjau) return;
    if (bisaDisetujui(pratinjau)) ubah(pratinjau.id_siswa, true);
    if (indeksPratinjau >= 0 && indeksPratinjau < barisTampil.length - 1) {
      setPratinjau(barisTampil[indeksPratinjau + 1]!);
    } else {
      setPratinjau(null);
    }
  };

  const semuaTercentang = antrean.length > 0 && antrean.every((b) => terpilih.has(b.id_siswa));
  const unduh = async (idSiswa: string) => {
    try {
      await bukaPdfRapor(idSiswa, idSemester);
    } catch (e) {
      dialog.gagal(pesanGalat(e));
    }
  };
  const belumSiap = pdfBelumSiapSetelahBatas(baris, mulaiPolling, sekarang);
  const totalMenungguSemuaRombel = daftarAntreanRombel.reduce((s, r) => s + r.diajukan, 0);
  const infoAntrean = infoAntreanPersetujuan(antrean.length, ringkas.DISETUJUI, bolehBukaPersetujuan);

  return (
    <>
      <h4 className="mb-3">Persetujuan Rapor</h4>
      <div className="d-flex flex-wrap gap-3 mb-3 align-items-center">
        <label className="d-flex align-items-center gap-2">
          Semester:
          <CFormSelect size="sm" value={idSemester} onChange={(e) => pilihSemester(e.target.value)} style={{ width: 'auto' }}>
            {daftarSem.length === 0 && <option value="">Belum ada semester</option>}
            {daftarSem.map((s) => <option key={s.id} value={s.id}>{labelSemester(s)}{s.is_active ? ' · Aktif' : ''}</option>)}
          </CFormSelect>
        </label>
        <label className="d-flex align-items-center gap-2">
          Rombel:
          <CFormSelect size="sm" value={idRombel} onChange={(e) => pilihRombel(e.target.value)} style={{ width: 'auto' }}>
            {pilihan.daftar.length === 0 && <option value="">Tidak ada rombel</option>}
            {pilihan.daftar.map((r) => <option key={r.id} value={r.id}>{r.nama_rombel}</option>)}
          </CFormSelect>
        </label>
        {daftarAntreanRombel.length > 0 && (
          <CBadge color={totalMenungguSemuaRombel > 0 ? 'warning' : 'success'}>
            Total antrean jenjang: {totalMenungguSemuaRombel} rapor menunggu
          </CBadge>
        )}
      </div>

      {daftarAntreanRombel.length > 1 && (
        <div className="d-flex flex-wrap gap-2 mb-3" role="navigation" aria-label="Antrean persetujuan per rombel">
          {daftarAntreanRombel.map((r) => {
            const aktif = r.id_rombel === idRombel;
            return (
              <CButton
                key={r.id_rombel}
                size="sm"
                color={aktif ? 'primary' : r.diajukan > 0 ? 'warning' : 'secondary'}
                variant={aktif ? undefined : 'outline'}
                onClick={() => pilihRombel(r.id_rombel)}
              >
                {r.nama_rombel}
                {r.diajukan > 0 && <CBadge color={aktif ? 'light' : 'warning'} textColor="dark" className="ms-1">{r.diajukan}</CBadge>}
                {r.diajukan === 0 && r.disetujui === r.total_siswa && r.total_siswa > 0 && (
                  <CBadge color="success" className="ms-1">✓</CBadge>
                )}
              </CButton>
            );
          })}
        </div>
      )}

      {pilihan.galat && <CAlert color="danger">{pesanGalat(pilihan.galat)}</CAlert>}
      {semQ.isSuccess && !semester && <CAlert color="warning">Belum ada semester.</CAlert>}
      {pesan && (
        <CAlert color={pesan.warna} dismissible onClose={() => setPesan(null)}>
          {pesan.teks}
          {pesan.rincian.length > 0 && <ul className="mb-0 mt-1">{pesan.rincian.map((r) => <li key={r}>{r}</li>)}</ul>}
        </CAlert>
      )}
      {belumSiap && <CAlert color="info">PDF belum siap, cek kembali nanti. Muat ulang halaman ini bila perlu.</CAlert>}

      {idRombel && idSemester && (q.isLoading ? <CSpinner size="sm" /> : q.isError ? <CAlert color="danger">{pesanGalat(q.error)}</CAlert> : (
        <PanelCard
          judul={`Menunggu persetujuan ${ringkas.DIAJUKAN} · Disetujui ${ringkas.DISETUJUI} · Draft ${ringkas.DRAFT}`}
          aksi={(
            <div className="d-flex flex-wrap gap-2">
              <CButton
                size="sm" color="secondary" variant="outline"
                disabled={terpilih.size === 0 || kembalikan.isPending}
                title={terpilih.size === 0 ? (antrean.length === 0 ? 'Tidak ada rapor berstatus Diajukan untuk dikembalikan' : 'Centang siswa yang menunggu persetujuan terlebih dulu') : undefined}
                onClick={() => bukaModalKembalikan(idsTerpilih())}
              >
                Kembalikan
              </CButton>
              <CButton
                size="sm" color="success"
                disabled={terpilih.size === 0 || setujui.isPending}
                title={terpilih.size === 0 ? 'Centang siswa atau tandai lewat Rapid Review terlebih dulu' : undefined}
                onClick={() => setKonfirmasiSetuju(true)}
              >
                Setujui{terpilih.size > 0 ? ` (${terpilih.size})` : ''}
              </CButton>
            </div>
          )}
        >
          <div className="d-flex flex-wrap gap-1 mb-3">
            {([
              ['menunggu', `Menunggu (${antrean.length})`],
              ['semua', `Semua (${baris.length})`],
              ['peringatan', `Ada Peringatan (${jumlahPeringatan})`],
              ['disetujui', `Disetujui (${ringkas.DISETUJUI})`],
            ] as const).map(([kode, label]) => (
              <CButton
                key={kode}
                size="sm"
                color={filterAktif === kode ? 'primary' : 'secondary'}
                variant={filterAktif === kode ? undefined : 'outline'}
                onClick={() => setFilter(kode)}
              >
                {label}
              </CButton>
            ))}
          </div>

          {infoAntrean && <CAlert color="info" className="py-2 small mb-3">{infoAntrean}</CAlert>}

          <CTable small hover responsive>
            <CTableHead>
              <CTableRow>
                <CTableHeaderCell style={{ width: 36 }}>
                  <CFormCheck aria-label="Pilih semua yang menunggu" checked={semuaTercentang} disabled={antrean.length === 0}
                    onChange={(e) => setTerpilih(e.target.checked ? new Set(antrean.map((b) => b.id_siswa)) : new Set())} />
                </CTableHeaderCell>
                <CTableHeaderCell>Nama</CTableHeaderCell>
                <CTableHeaderCell>Mapel lengkap</CTableHeaderCell>
                <CTableHeaderCell>Keputusan</CTableHeaderCell>
                <CTableHeaderCell>Status</CTableHeaderCell>
                <CTableHeaderCell>PDF</CTableHeaderCell>
                <CTableHeaderCell />
              </CTableRow>
            </CTableHead>
            <CTableBody>
              {barisTampil.map((b) => {
                const pdf = tampilanPdf(b);
                return (
                  <CTableRow key={b.id_siswa}>
                    <CTableDataCell>
                      <CFormCheck
                        aria-label={`Pilih ${b.nama_lengkap}`}
                        checked={terpilih.has(b.id_siswa)}
                        disabled={!bisaDisetujui(b)}
                        title={!bisaDisetujui(b) ? 'Hanya rapor berstatus Diajukan yang dapat dipilih' : undefined}
                        onChange={(e) => ubah(b.id_siswa, e.target.checked)}
                      />
                    </CTableDataCell>
                    <CTableDataCell>{b.nama_lengkap}</CTableDataCell>
                    <CTableDataCell className={nilaiLengkap(b) && !adaNilaiBasi(b) ? '' : 'text-danger fw-semibold'}>
                      <div>{teksKelengkapan(b)}</div>
                      {adaNilaiBasi(b) && <div className="small text-danger">{b.mapel_basi} mapel berubah sejak dihitung</div>}
                      {adaLmKurang(b) && <div className="small text-warning-emphasis fw-normal">{b.mapel_lm_kurang} mapel LM belum penuh</div>}
                    </CTableDataCell>
                    <CTableDataCell>
                      {b.keputusan ?? '-'}
                      {peringatanKeputusan(b, b.keputusan) && (
                        <div className="small text-warning-emphasis">{peringatanKeputusan(b, b.keputusan)}</div>
                      )}
                    </CTableDataCell>
                    <CTableDataCell>
                      <CBadge color={WARNA_STATUS[b.status_rapor]}>{LABEL_STATUS[b.status_rapor]}</CBadge>
                      {b.pdf === 'DIPROSES' && <span className="ms-2 small text-body-secondary">PDF sedang diproses</span>}
                    </CTableDataCell>
                    <CTableDataCell>
                      {pdf.bisaUnduh ? <CButton size="sm" color={pdf.warna} variant="outline" onClick={() => void unduh(b.id_siswa)}>{pdf.teks}</CButton> : <span className="text-body-secondary">-</span>}
                    </CTableDataCell>
                    <CTableDataCell className="text-end text-nowrap">
                      {bolehBukaPersetujuan && bisaDibukaPersetujuan(b) && (
                        <CButton size="sm" color="warning" variant="outline" className="me-1" onClick={() => bukaModalBukaPersetujuan(b)}>
                          Buka ke Draft
                        </CButton>
                      )}
                      <CButton size="sm" color="secondary" onClick={() => setPratinjau(b)}>Pratinjau</CButton>
                    </CTableDataCell>
                  </CTableRow>
                );
              })}
              {barisTampil.length === 0 && (
                <CTableRow><CTableDataCell colSpan={7} className="text-center text-body-secondary">Tidak ada rapor pada filter ini.</CTableDataCell></CTableRow>
              )}
            </CTableBody>
          </CTable>
        </PanelCard>
      ))}

      <CModal visible={konfirmasiSetuju} onClose={() => setKonfirmasiSetuju(false)} alignment="center">
        <CModalHeader><CModalTitle>Setujui {terpilih.size} rapor?</CModalTitle></CModalHeader>
        <CModalBody>
          <p>Rapor akan <strong>dikunci</strong> dan ditandatangani digital. Siswa tetap aktif di rombel semester berjalan sampai Admin Jenjang menjalankan <strong>Naik Semester</strong> (K-14). Pembukaan kunci untuk koreksi hanya bisa dilakukan oleh Admin Jenjang sebelum naik semester.</p>
          <CFormCheck id="sudah-periksa" label="Saya sudah memeriksa isi rapor." checked={sudahPeriksa} onChange={(e) => setSudahPeriksa(e.target.checked)} />
        </CModalBody>
        <CModalFooter>
          <CButton color="secondary" variant="outline" onClick={() => setKonfirmasiSetuju(false)}>Batal</CButton>
          <CButton color="success" disabled={!sudahPeriksa || setujui.isPending} onClick={() => setujui.mutate(idsTerpilih())}>Ya, Setujui</CButton>
        </CModalFooter>
      </CModal>

      <CModal visible={modalPratinjauAktif(pratinjau !== null, kembaliIds !== null, bukaTarget !== null)} onClose={() => setPratinjau(null)} size="xl" scrollable>
        <CModalHeader>
          <CModalTitle className="d-flex align-items-center flex-wrap gap-2">
            <span>Pratinjau · {pratinjau?.nama_lengkap}</span>
            {indeksPratinjau >= 0 && (
              <CBadge color="secondary">{indeksPratinjau + 1} / {barisTampil.length}</CBadge>
            )}
            {pratinjau && <CBadge color={WARNA_STATUS[pratinjau.status_rapor]}>{LABEL_STATUS[pratinjau.status_rapor]}</CBadge>}
            {pratinjauK13 && <CBadge color="info">Kurikulum 2013</CBadge>}
            {pratinjau && terpilih.has(pratinjau.id_siswa) && <CBadge color="success">✓ Ditandai Setujui</CBadge>}
          </CModalTitle>
        </CModalHeader>
        <CModalBody>
          {pratinjauK13 && (
            <div className="border rounded p-2 mb-3 small">
              <div className="fw-semibold mb-1">Sikap Spiritual &amp; Sosial</div>
              {sikapQ.isLoading ? <CSpinner size="sm" /> : (
                <>
                  <div>
                    <strong>Spiritual:</strong>{' '}
                    {sikapSiswa?.predikat_spiritual
                      ? `${sikapSiswa.predikat_spiritual} (${LABEL_PREDIKAT_SIKAP_K13[sikapSiswa.predikat_spiritual]})`
                      : <span className="text-body-secondary">Belum diisi</span>}
                    {sikapSiswa?.deskripsi_spiritual ? ` - ${sikapSiswa.deskripsi_spiritual}` : ''}
                  </div>
                  <div className="mt-1">
                    <strong>Sosial:</strong>{' '}
                    {sikapSiswa?.predikat_sosial
                      ? `${sikapSiswa.predikat_sosial} (${LABEL_PREDIKAT_SIKAP_K13[sikapSiswa.predikat_sosial]})`
                      : <span className="text-body-secondary">Belum diisi</span>}
                    {sikapSiswa?.deskripsi_sosial ? ` - ${sikapSiswa.deskripsi_sosial}` : ''}
                  </div>
                </>
              )}
            </div>
          )}
          {isiQ.isLoading ? <CSpinner size="sm" /> : isiQ.isError ? <CAlert color="danger">{pesanGalat(isiQ.error)}</CAlert> : (
            pratinjauK13 ? (
              <CTable small bordered responsive>
                <CTableHead>
                  <CTableRow>
                    <CTableHeaderCell>Mata pelajaran</CTableHeaderCell>
                    <CTableHeaderCell className="text-center">KKM</CTableHeaderCell>
                    <CTableHeaderCell className="text-center">Pengetahuan (P)</CTableHeaderCell>
                    <CTableHeaderCell className="text-center">Keterampilan (K)</CTableHeaderCell>
                    <CTableHeaderCell className="text-center">Akhir</CTableHeaderCell>
                    <CTableHeaderCell>Deskripsi P &amp; K</CTableHeaderCell>
                  </CTableRow>
                </CTableHead>
                <CTableBody>
                  {isiSiswa.map((r) => {
                    const kkm = r.kkm ?? null;
                    const kurang = kkm !== null && r.nilai_akhir_angka !== null && r.nilai_akhir_angka < kkm;
                    return (
                      <CTableRow key={r.id}>
                        <CTableDataCell className="fw-semibold">{r.nama_mapel_rapor}</CTableDataCell>
                        <CTableDataCell className="text-center">{kkm ?? '-'}</CTableDataCell>
                        <CTableDataCell className="text-center">
                          {r.nilai_pengetahuan !== null && r.nilai_pengetahuan !== undefined
                            ? `${r.nilai_pengetahuan.toFixed(1)} (${r.predikat_pengetahuan ?? '-'})`
                            : '-'}
                        </CTableDataCell>
                        <CTableDataCell className="text-center">
                          {r.nilai_keterampilan !== null && r.nilai_keterampilan !== undefined
                            ? `${r.nilai_keterampilan.toFixed(1)} (${r.predikat_keterampilan ?? '-'})`
                            : '-'}
                        </CTableDataCell>
                        <CTableDataCell className={`text-center fw-bold ${kurang ? 'text-danger' : ''}`}>
                          {r.nilai_akhir_angka === null ? <span className="text-danger fw-normal">kosong</span> : `${r.nilai_akhir_angka.toFixed(1)} (${r.predikat ?? '-'})`}
                        </CTableDataCell>
                        <CTableDataCell className="small">
                          <div><strong>P:</strong> {r.deskripsi_pengetahuan ?? '-'}</div>
                          <div className="mt-1"><strong>K:</strong> {r.deskripsi_keterampilan ?? '-'}</div>
                        </CTableDataCell>
                      </CTableRow>
                    );
                  })}
                  {isiSiswa.length === 0 && <CTableRow><CTableDataCell colSpan={6} className="text-center text-body-secondary">Belum ada nilai.</CTableDataCell></CTableRow>}
                </CTableBody>
              </CTable>
            ) : (
              <CTable small bordered>
                <CTableHead><CTableRow><CTableHeaderCell>Mata pelajaran</CTableHeaderCell><CTableHeaderCell>Nilai</CTableHeaderCell><CTableHeaderCell>Pred.</CTableHeaderCell><CTableHeaderCell>LM terisi</CTableHeaderCell><CTableHeaderCell>Capaian</CTableHeaderCell></CTableRow></CTableHead>
                <CTableBody>
                  {isiSiswa.map((r) => {
                    const lm = teksLmMapel(r);
                    return (
                      <CTableRow key={r.id}>
                        <CTableDataCell>{r.nama_mapel_rapor}</CTableDataCell>
                        <CTableDataCell>{r.nilai_akhir_angka === null ? <span className="text-danger">kosong</span> : r.nilai_akhir_angka.toFixed(2)}</CTableDataCell>
                        <CTableDataCell>{r.predikat ?? '-'}</CTableDataCell>
                        <CTableDataCell className={lm?.kurang ? 'text-warning-emphasis fw-semibold' : ''}>{lm ? lm.teks : '-'}</CTableDataCell>
                        <CTableDataCell style={{ whiteSpace: 'pre-line' }}>{r.deskripsi_capaian ?? '-'}</CTableDataCell>
                      </CTableRow>
                    );
                  })}
                  {isiSiswa.length === 0 && <CTableRow><CTableDataCell colSpan={5} className="text-center text-body-secondary">Belum ada nilai.</CTableDataCell></CTableRow>}
                </CTableBody>
              </CTable>
            )
          )}
          {pratinjau && (
            <p className="small mb-0">
              Catatan wali kelas: {pratinjau.catatan_wali_kelas?.trim() || '-'} · Sakit {pratinjau.sakit}, izin {pratinjau.izin}, tanpa keterangan {pratinjau.alpha} hari
              {pratinjau.keputusan ? ` · Keputusan: ${pratinjau.keputusan}` : ''}
            </p>
          )}
        </CModalBody>
        <CModalFooter className="justify-content-between">
          <div className="d-flex gap-2 align-items-center">
            <CButton
              size="sm"
              color="secondary"
              variant="outline"
              disabled={indeksPratinjau <= 0}
              onClick={() => indeksPratinjau > 0 && setPratinjau(barisTampil[indeksPratinjau - 1]!)}
            >
              ← Sebelumnya
            </CButton>
            <CButton
              size="sm"
              color="secondary"
              variant="outline"
              disabled={indeksPratinjau < 0 || indeksPratinjau >= barisTampil.length - 1}
              onClick={() => indeksPratinjau >= 0 && indeksPratinjau < barisTampil.length - 1 && setPratinjau(barisTampil[indeksPratinjau + 1]!)}
            >
              Berikutnya →
            </CButton>
            <span className="small text-body-secondary d-none d-md-inline">Gunakan tombol panah ← / →</span>
          </div>
          <div className="d-flex gap-2">
            {pratinjau && bisaDisetujui(pratinjau) && (
              <>
                <CButton
                  size="sm"
                  color="warning"
                  variant="outline"
                  onClick={() => bukaModalKembalikan([pratinjau.id_siswa])}
                >
                  Kembalikan
                </CButton>
                <CButton
                  size="sm"
                  color="success"
                  onClick={tandaiDanLanjut}
                >
                  {indeksPratinjau < barisTampil.length - 1 ? 'Tandai Setujui & Lanjut →' : 'Tandai Setujui & Tutup'}
                </CButton>
              </>
            )}
            {pratinjau && bolehBukaPersetujuan && bisaDibukaPersetujuan(pratinjau) && (
              <CButton
                size="sm"
                color="warning"
                variant="outline"
                onClick={() => bukaModalBukaPersetujuan(pratinjau)}
              >
                Buka ke Draft
              </CButton>
            )}
            <CButton size="sm" color="secondary" variant="outline" onClick={() => setPratinjau(null)}>Tutup</CButton>
          </div>
        </CModalFooter>
      </CModal>

      <CModal visible={kembaliIds !== null} onClose={() => setKembaliIds(null)} alignment="center">
        <CModalHeader><CModalTitle>Kembalikan {kembaliIds?.length ?? 0} rapor</CModalTitle></CModalHeader>
        <CModalBody>
          <label className="form-label" htmlFor="catatan-kembali">Catatan untuk wali kelas (wajib, min. 3 karakter)</label>
          <CFormTextarea id="catatan-kembali" rows={3} maxLength={500} value={catatanKembali} onChange={(e) => setCatatanKembali(e.target.value)} />
        </CModalBody>
        <CModalFooter>
          <CButton color="secondary" variant="outline" onClick={() => setKembaliIds(null)}>Batal</CButton>
          <CButton color="primary" disabled={catatanKembali.trim().length < 3 || kembalikan.isPending || !kembaliIds?.length} onClick={() => kembaliIds && kembalikan.mutate(kembaliIds)}>
            Kembalikan
          </CButton>
        </CModalFooter>
      </CModal>

      <CModal visible={bukaTarget !== null} onClose={() => setBukaTarget(null)} alignment="center">
        <CModalHeader><CModalTitle>Buka persetujuan · {bukaTarget?.nama_lengkap}</CModalTitle></CModalHeader>
        <CModalBody>
          <p className="small">
            Rapor kembali ke status <strong>Draft</strong> agar nilai atau keputusan dapat dikoreksi, dan PDF lama dilepas.
            Pembukaan ditolak bila semester ini sudah selesai (terkunci setelah naik semester).
          </p>
          <label className="form-label" htmlFor="alasan-buka-persetujuan">Alasan membuka persetujuan (wajib, min. 3 karakter)</label>
          <CFormTextarea id="alasan-buka-persetujuan" rows={3} maxLength={500} value={alasanBuka} onChange={(e) => setAlasanBuka(e.target.value)} />
        </CModalBody>
        <CModalFooter>
          <CButton color="secondary" variant="outline" onClick={() => setBukaTarget(null)}>Batal</CButton>
          <CButton color="warning" disabled={alasanBuka.trim().length < 3 || bukaPersetujuan.isPending || bukaTarget === null} onClick={() => bukaTarget && bukaPersetujuan.mutate(bukaTarget)}>
            Ya, Buka ke Draft
          </CButton>
        </CModalFooter>
      </CModal>
    </>
  );
}
