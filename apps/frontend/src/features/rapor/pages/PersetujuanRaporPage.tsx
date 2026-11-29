import {
  CAlert, CBadge, CButton, CFormCheck, CFormSelect, CFormTextarea, CModal, CModalBody, CModalFooter, CModalHeader, CModalTitle, CSpinner,
  CTable, CTableBody, CTableDataCell, CTableHead, CTableHeaderCell, CTableRow,
} from '@coreui/react';
import { LABEL_PREDIKAT_SIKAP_K13, labelSemester, type RaporCatatanSiswa } from '@siakad/shared-types';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { host } from '../../../app/host';
import { useDialog } from '../../../components/ui/Dialogs';
import { PanelCard } from '../../../components/ui/PanelCard';
import { ApiError } from '../../../lib/api-client';
import { usePilihanRombel } from '../../absensi/pilihan-rombel';
import { daftarSemester } from '../../kelas/api';
import { bukaPdfRapor, catatanRapor, daftarSikapK13, isiRaporRombel, kembalikanRapor, setujuiRapor } from '../api';
import {
  adaLmKurang, adaNilaiBasi, bisaDisetujui, INTERVAL_POLLING_MS, LABEL_STATUS, nilaiLengkap, pdfBelumSiapSetelahBatas, perluMemuatUlang,
  pesanHasilAksi, peringatanKeputusan, ringkasStatus, tampilanPdf, teksKelengkapan, teksLmMapel, WARNA_STATUS, type PesanAksi,
} from '../rapor';

const pesanGalat = (e: unknown) => (e instanceof ApiError ? e.message : 'Terjadi kesalahan pada server');

/**
 * ADM-22 Persetujuan Rapor (F5-06). Kepala sekolah memeriksa rapor yang diajukan wali kelas, lalu menyetujui (rapor terkunci permanen,
 * tidak ada unlock; siswa pindah rombel otomatis, KEP-21) atau mengembalikan dengan catatan. PDF ber-QR dirender di belakang layar:
 * status dimuat ulang tiap 10 detik selama masih ada yang diproses, paling lama 5 menit.
 */
export function PersetujuanRaporPage() {
  const jenjang = host.jenjang ?? 'YAYASAN';
  const dialog = useDialog();
  const qc = useQueryClient();
  const [params, setParams] = useSearchParams();
  const semQ = useQuery({ queryKey: [jenjang, 'semester'], queryFn: daftarSemester, retry: false });
  const daftarSem = useMemo(() => semQ.data?.data ?? [], [semQ.data]);
  const semester = daftarSem.find((s) => s.id === params.get('id_semester')) ?? daftarSem.find((s) => s.is_active) ?? daftarSem[0];
  const idSemester = semester?.id ?? '';

  const pilihan = usePilihanRombel(['KEPALA_SEKOLAH'], idSemester || undefined);
  const idRombel = pilihan.daftar.some((r) => r.id === params.get('id_rombel'))
    ? (params.get('id_rombel') ?? '')
    : (pilihan.daftar[0]?.id ?? '');
  const [terpilih, setTerpilih] = useState<Set<string>>(new Set());
  const [pesan, setPesan] = useState<PesanAksi | null>(null);
  const [mulaiPolling, setMulaiPolling] = useState<number | null>(null);
  const [konfirmasiSetuju, setKonfirmasiSetuju] = useState(false);
  const [sudahPeriksa, setSudahPeriksa] = useState(false);
  const [kembaliDialog, setKembaliDialog] = useState(false);
  const [catatanKembali, setCatatanKembali] = useState('');
  const [pratinjau, setPratinjau] = useState<RaporCatatanSiswa | null>(null);
  const [sekarang, setSekarang] = useState(() => Date.now());

  const q = useQuery({
    queryKey: [jenjang, 'rapor', 'catatan', idRombel, idSemester],
    queryFn: () => catatanRapor(idRombel, idSemester),
    enabled: idRombel !== '' && idSemester !== '',
    retry: false,
    // Muat ulang tiap 10 detik selama ada PDF diproses dan belum lewat 5 menit (GAP-19).
    refetchInterval: (query) => (perluMemuatUlang(query.state.data?.data ?? [], mulaiPolling, Date.now()) ? INTERVAL_POLLING_MS : false),
  });
  const baris = useMemo(() => q.data?.data ?? [], [q.data]);
  const ringkas = ringkasStatus(baris);
  const antrean = baris.filter(bisaDisetujui);
  const namaSiswa = (id: string) => baris.find((b) => b.id_siswa === id)?.nama_lengkap;

  // Masuk halaman saat PDF masih diproses (mis. dibuka ulang): tetap dipantau 5 menit.
  useEffect(() => {
    if (mulaiPolling === null && baris.some((b) => b.pdf === 'DIPROSES')) setMulaiPolling(Date.now());
  }, [baris, mulaiPolling]);
  useEffect(() => {
    const t = setInterval(() => setSekarang(Date.now()), INTERVAL_POLLING_MS);
    return () => clearInterval(t);
  }, []);

  const segarkan = () => qc.invalidateQueries({ queryKey: [jenjang, 'rapor'] });
  const ids = () => antrean.filter((b) => terpilih.has(b.id_siswa)).map((b) => b.id_siswa);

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

  const kembalikan = useMutation({
    mutationFn: (daftar: string[]) => kembalikanRapor({ id_siswa: daftar, id_semester: idSemester, catatan: catatanKembali.trim() }),
    onSuccess: async (r) => {
      setKembaliDialog(false);
      setCatatanKembali('');
      setTerpilih(new Set());
      await segarkan();
      setPesan(pesanHasilAksi(r.data, 'dikembalikan', namaSiswa));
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
  const semuaTercentang = antrean.length > 0 && antrean.every((b) => terpilih.has(b.id_siswa));
  const unduh = async (idSiswa: string) => {
    try {
      await bukaPdfRapor(idSiswa, idSemester);
    } catch (e) {
      dialog.gagal(pesanGalat(e));
    }
  };
  const belumSiap = pdfBelumSiapSetelahBatas(baris, mulaiPolling, sekarang);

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
      </div>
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
            <>
              <CButton size="sm" color="secondary" variant="outline" disabled={terpilih.size === 0 || kembalikan.isPending} onClick={() => setKembaliDialog(true)}>Kembalikan</CButton>
              <CButton size="sm" color="success" disabled={terpilih.size === 0 || setujui.isPending} onClick={() => setKonfirmasiSetuju(true)}>
                Setujui{terpilih.size > 0 ? ` (${terpilih.size})` : ''}
              </CButton>
            </>
          )}
        >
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
              {baris.map((b) => {
                const pdf = tampilanPdf(b);
                return (
                  <CTableRow key={b.id_siswa}>
                    <CTableDataCell><CFormCheck aria-label={`Pilih ${b.nama_lengkap}`} checked={terpilih.has(b.id_siswa)} disabled={!bisaDisetujui(b)} onChange={(e) => ubah(b.id_siswa, e.target.checked)} /></CTableDataCell>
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
                    <CTableDataCell className="text-end">
                      <CButton size="sm" color="secondary" onClick={() => setPratinjau(b)}>Pratinjau</CButton>
                    </CTableDataCell>
                  </CTableRow>
                );
              })}
              {baris.length === 0 && <CTableRow><CTableDataCell colSpan={7} className="text-center text-body-secondary">Belum ada siswa di rombel ini.</CTableDataCell></CTableRow>}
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
          <CButton color="success" disabled={!sudahPeriksa || setujui.isPending} onClick={() => setujui.mutate(ids())}>Ya, Setujui</CButton>
        </CModalFooter>
      </CModal>

      <CModal visible={kembaliDialog} onClose={() => setKembaliDialog(false)} alignment="center">
        <CModalHeader><CModalTitle>Kembalikan {terpilih.size} rapor</CModalTitle></CModalHeader>
        <CModalBody>
          <label className="form-label" htmlFor="catatan-kembali">Catatan untuk wali kelas (wajib)</label>
          <CFormTextarea id="catatan-kembali" rows={3} maxLength={500} value={catatanKembali} onChange={(e) => setCatatanKembali(e.target.value)} />
        </CModalBody>
        <CModalFooter>
          <CButton color="secondary" variant="outline" onClick={() => setKembaliDialog(false)}>Batal</CButton>
          <CButton color="primary" disabled={catatanKembali.trim().length < 3 || kembalikan.isPending} onClick={() => kembalikan.mutate(ids())}>Kembalikan</CButton>
        </CModalFooter>
      </CModal>

      <CModal visible={pratinjau !== null} onClose={() => setPratinjau(null)} size="xl" scrollable>
        <CModalHeader>
          <CModalTitle>
            Pratinjau · {pratinjau?.nama_lengkap}
            {pratinjauK13 && <CBadge color="info" className="ms-2">Kurikulum 2013</CBadge>}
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
                    {sikapSiswa?.deskripsi_spiritual ? ` — ${sikapSiswa.deskripsi_spiritual}` : ''}
                  </div>
                  <div className="mt-1">
                    <strong>Sosial:</strong>{' '}
                    {sikapSiswa?.predikat_sosial
                      ? `${sikapSiswa.predikat_sosial} (${LABEL_PREDIKAT_SIKAP_K13[sikapSiswa.predikat_sosial]})`
                      : <span className="text-body-secondary">Belum diisi</span>}
                    {sikapSiswa?.deskripsi_sosial ? ` — ${sikapSiswa.deskripsi_sosial}` : ''}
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
      </CModal>
    </>
  );
}
