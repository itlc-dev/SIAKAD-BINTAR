import {
  CAlert, CBadge, CButton, CCol, CFormLabel, CFormSelect, CModal, CModalBody, CModalFooter, CModalHeader, CModalTitle, CRow, CSpinner,
} from '@coreui/react';
import { labelSemester, type JadwalPelajaran, type MataPelajaran, type Pengampu, type SlotJam } from '@siakad/shared-types';
import { useMutation, useQueries, useQuery, useQueryClient } from '@tanstack/react-query';
import { useCallback, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { host } from '../../../app/host';
import { useDialog } from '../../../components/ui/Dialogs';
import { PanelCard } from '../../../components/ui/PanelCard';
import { useKonteksSemester } from '../../../hooks/useKonteksSemester';
import { hasRole } from '../../../lib/access';
import { ApiError } from '../../../lib/api-client';
import { ambilSemua } from '../../master/semua';
import { useSesi } from '../../auth/sesi';
import { daftarSemester } from '../../kelas/api';
import type { Rombel, Ruangan, Semester } from '../../master/tipe';
import { buatJadwal, daftarJadwal, daftarSlot, hapusJadwal, salinJadwal, tukarJadwal, ubahJadwal } from '../api';
import { bebanPengampu, namaHari, petaSel, rentangJam, susunGrid } from '../grid';
import { judulPanelJadwal, sedangEditJadwal, type ModeTampilanJadwal as Mode } from '../mode-edit';
import { evaluasiTujuanSeret, gabungJadwalTerkait, type EvaluasiSeret } from '../seret';
import { GridJadwal, type HasilJatuhSeret } from './GridJadwal';

const pesanGalat = (e: unknown) => (e instanceof ApiError ? e.message : 'Terjadi kesalahan pada server');
type Dialog = { jenis: 'isi'; slot: SlotJam } | { jenis: 'ubah'; sel: JadwalPelajaran };

/**
 * ADM-41 Jadwal Pelajaran. Kelola: AJ, WK. Lihat: KS. Grid hari × jam ke dalam tiga mode; menyusun hanya di mode per rombel.
 * Bentrok (409) dan ruang tidak muat (422) diputuskan server: `message` ditampilkan apa adanya di dialog.
 * Panel beban jam dihitung dari grid rombel + `mata_pelajaran.jam_per_minggu` (pengganti `GET /jadwal/ringkasan`, belum dibuat).
 */
export function JadwalPelajaranPage() {
  const jenjang = host.jenjang ?? 'YAYASAN';
  const dialog = useDialog();
  const qc = useQueryClient();
  const me = useSesi((s) => s.me);
  const bolehUbah = me !== null && hasRole(me, ['SUPER_ADMIN', 'ADMIN_JENJANG', 'WAKIL_KEPALA_SEKOLAH'], host.jenjang);
  const [mode, setMode] = useState<Mode>('rombel');
  const [modeEdit, setModeEdit] = useState(false);
  const [pilihan, setPilihan] = useState('');
  const sedangEdit = sedangEditJadwal(bolehUbah, mode, modeEdit);
  const [aktif, setAktif] = useState<Dialog | null>(null);
  const [galatDialog, setGalatDialog] = useState<string | null>(null);
  const [formPengampu, setFormPengampu] = useState('');
  const [formRuang, setFormRuang] = useState('');
  const [formSlot, setFormSlot] = useState('');

  const semQ = useQuery({ queryKey: [jenjang, 'semester'], queryFn: daftarSemester, retry: false });
  const semester: Semester[] = useMemo(() => semQ.data?.data ?? [], [semQ.data]);
  const { idSemester, setIdSemester, semesterTerpilih, kembaliKeAktif } = useKonteksSemester(semester);
  // Jam bel per semester (BUG-098): slot yang tampil dan dipilih selalu milik semester yang dipilih.
  const slotQ = useQuery({ queryKey: [jenjang, 'jadwal', 'slot', idSemester], queryFn: () => daftarSlot(idSemester), enabled: idSemester !== '' });
  const rombelQ = useQuery({
    queryKey: [jenjang, 'rombel', 'pilihan', idSemester],
    queryFn: () => ambilSemua<Rombel>('/rombel', { id_semester: idSemester }),
    enabled: idSemester !== '',
  });
  const pengampuQ = useQuery({ queryKey: [jenjang, 'pengampu', 'semua', idSemester], queryFn: async () => (await ambilSemua<Pengampu>('/pengampu', { id_semester: idSemester })).data, enabled: idSemester !== '' });
  const mapelQ = useQuery({ queryKey: [jenjang, 'mapel', 'pilihan'], queryFn: () => ambilSemua<MataPelajaran>('/mapel'), retry: false });
  // Hanya AJ/TU yang boleh membaca daftar ruangan; WK tetap bisa memakai ruang induk rombel.
  const ruangQ = useQuery({ queryKey: [jenjang, 'ruangan', 'pilihan'], queryFn: () => ambilSemua<Ruangan>('/inventaris/ruangan'), retry: false });

  const rombel = rombelQ.data?.data ?? [];
  const pengampu = useMemo(() => pengampuQ.data ?? [], [pengampuQ.data]);
  const ruang = ruangQ.data?.data ?? [];
  const guru = useMemo(() => [...new Map(pengampu.map((p) => [p.id_guru, p.nama_guru])).entries()].sort((a, b) => a[1].localeCompare(b[1])), [pengampu]);
  const opsi: { nilai: string; label: string }[] =
    mode === 'rombel' ? rombel.map((r) => ({ nilai: r.id, label: r.nama_rombel }))
      : mode === 'guru' ? guru.map(([id, nama]) => ({ nilai: id, label: nama }))
        : ruang.map((r) => ({ nilai: r.id, label: `${r.kode_ruangan} · ${r.nama_ruangan}` }));
  const idPilihan = opsi.some((o) => o.nilai === pilihan) ? pilihan : opsi[0]?.nilai ?? '';
  const filter = mode === 'rombel' ? { id_rombel: idPilihan } : mode === 'guru' ? { id_guru: idPilihan } : { id_ruangan: idPilihan };

  const jadwalQ = useQuery({
    queryKey: [jenjang, 'jadwal', 'pelajaran', idSemester, mode, idPilihan],
    queryFn: () => daftarJadwal({ id_semester: idSemester, ...filter }),
    enabled: idSemester !== '' && idPilihan !== '',
  });
  const jadwal = useMemo(() => jadwalQ.data?.data ?? [], [jadwalQ.data]);
  const slot = useMemo(() => slotQ.data?.data ?? [], [slotQ.data]);
  const grid = useMemo(() => susunGrid(slot), [slot]);

  // PRM-12: muat jadwal guru & ruangan rombel ini saat mode edit aktif agar sel bentrok langsung merah ketika digeser.
  const guruIdsEdit = useMemo(
    () => (sedangEdit ? [...new Set(jadwal.map((j) => j.id_guru))].sort() : []),
    [sedangEdit, jadwal],
  );
  const ruangIdsEdit = useMemo(
    () => (sedangEdit ? [...new Set(jadwal.map((j) => j.id_ruangan).filter((x): x is string => Boolean(x)))].sort() : []),
    [sedangEdit, jadwal],
  );
  const jadwalLainEdit = useQueries({
    queries: [
      ...guruIdsEdit.map((idGuru) => ({
        queryKey: [jenjang, 'jadwal', 'pelajaran', idSemester, 'guru', idGuru] as const,
        queryFn: () => daftarJadwal({ id_semester: idSemester, id_guru: idGuru }),
        enabled: sedangEdit && idSemester !== '',
        staleTime: 30_000,
      })),
      ...ruangIdsEdit.map((idRuang) => ({
        queryKey: [jenjang, 'jadwal', 'pelajaran', idSemester, 'ruang', idRuang] as const,
        queryFn: () => daftarJadwal({ id_semester: idSemester, id_ruangan: idRuang }),
        enabled: sedangEdit && idSemester !== '',
        staleTime: 30_000,
      })),
    ],
    combine: (hasil) => gabungJadwalTerkait(...hasil.map((q) => q.data?.data)),
  });
  const jadwalTerkait = useMemo(() => gabungJadwalTerkait(jadwal, jadwalLainEdit), [jadwal, jadwalLainEdit]);

  // Dialog isi: slot yang sudah dipakai guru pengampu terpilih (petunjuk, server tetap penentu).
  const guruForm = pengampu.find((p) => p.id === formPengampu)?.id_guru ?? '';
  const guruSibukQ = useQuery({
    queryKey: [jenjang, 'jadwal', 'pelajaran', idSemester, 'guru', guruForm],
    queryFn: () => daftarJadwal({ id_semester: idSemester, id_guru: guruForm }),
    enabled: aktif !== null && guruForm !== '',
  });
  const ruangForm = formRuang || (aktif?.jenis === 'ubah' ? aktif.sel.id_ruangan ?? '' : '');
  const ruangSibukQ = useQuery({
    queryKey: [jenjang, 'jadwal', 'pelajaran', idSemester, 'ruang', ruangForm],
    queryFn: () => daftarJadwal({ id_semester: idSemester, id_ruangan: ruangForm }),
    enabled: aktif !== null && ruangForm !== '',
  });

  const pengampuRombel = useMemo(() => {
    const jam = new Map((mapelQ.data?.data ?? []).map((m) => [m.id, m.jam_per_minggu]));
    const daftar = pengampu.filter((p) => mode === 'rombel' && p.id_rombel === idPilihan && p.is_active);
    return bebanPengampu(daftar.map((p) => ({ ...p, jam_per_minggu: jam.get(p.id_mata_pelajaran) ?? null })), jadwal)
      // Yang belum penuh di atas (ADM-41 dialog isi).
      .sort((a, b) => Number(a.status === 'pas' || a.status === 'lebih') - Number(b.status === 'pas' || b.status === 'lebih') || a.label.localeCompare(b.label));
  }, [pengampu, mapelQ.data, mode, idPilihan, jadwal]);

  const tutup = () => {
    setAktif(null);
    setGalatDialog(null);
    setFormPengampu('');
    setFormRuang('');
    setFormSlot('');
  };
  const segarkan = async (pesan: string) => {
    tutup();
    await qc.invalidateQueries({ queryKey: [jenjang, 'jadwal'] });
    dialog.sukses(pesan);
  };

  const simpan = useMutation({
    mutationFn: async () => {
      if (aktif?.jenis === 'isi') return buatJadwal({ id_pengampu: formPengampu, id_slot_jam: aktif.slot.id, id_ruangan: formRuang || undefined });
      if (aktif?.jenis === 'ubah') return ubahJadwal(aktif.sel.id, { id_slot_jam: formSlot || undefined, id_ruangan: formRuang || null });
      throw new Error('tidak ada dialog');
    },
    onSuccess: (r) => segarkan(r.message),
    onError: (e) => setGalatDialog(pesanGalat(e)),
  });
  // BUG-082: rombel semester Genap tidak otomatis berjadwal bila dibuat dengan cara lain; admin menyalin dari semester sebelumnya.
  const salin = useMutation({
    mutationFn: (asal: string) => salinJadwal({ id_semester_asal: asal, id_semester_tujuan: idSemester }),
    onSuccess: async (r) => {
      await qc.invalidateQueries({ queryKey: [jenjang, 'jadwal'] });
      dialog.sukses(r.message);
    },
    onError: (e) => dialog.gagal(pesanGalat(e)),
  });
  async function klikSalin() {
    const asal = semester.filter((s) => s.id !== idSemester).sort((a, b) => b.tgl_mulai.localeCompare(a.tgl_mulai)).find((s) => s.tgl_mulai < (semester.find((x) => x.id === idSemester)?.tgl_mulai ?? ''));
    if (!asal) { dialog.gagal('Tidak ada semester sebelumnya untuk disalin.'); return; }
    const tujuan = semester.find((s) => s.id === idSemester);
    const ya = await dialog.konfirmasi({
      pesan: `Salin jadwal pelajaran dari ${labelSemester(asal)} ke ${tujuan ? labelSemester(tujuan) : 'semester ini'}? Rombel dipadankan menurut kelas dan nama; jadwal yang sudah ada tidak ditimpa.`,
      tombol: 'Ya, Salin!',
    });
    if (ya) salin.mutate(asal.id);
  }
  // BUG-096: tukar jam dengan pelajaran lain di rombel yang sama dalam satu transaksi.
  const [formTukar, setFormTukar] = useState('');
  const tukar = useMutation({
    mutationFn: (p: { a: string; b: string }) => tukarJadwal({ id_a: p.a, id_b: p.b }),
    onSuccess: (r) => { setFormTukar(''); return segarkan(r.message); },
    onError: (e) => setGalatDialog(pesanGalat(e)),
  });
  const hapus = useMutation({
    mutationFn: (id: string) => hapusJadwal(id),
    onSuccess: (r) => segarkan(r.message),
    onError: (e) => setGalatDialog(pesanGalat(e)),
  });
  // PRM-12: mutasi khusus seret-dan-lepas (pindah ke sel kosong atau tukar dua sel); galat server (termasuk lintas jenjang 409) tampil di dialog.
  const pindahSeret = useMutation({
    mutationFn: (p: { id: string; id_slot_jam: string }) => ubahJadwal(p.id, { id_slot_jam: p.id_slot_jam }),
    onSuccess: async (r) => {
      await qc.invalidateQueries({ queryKey: [jenjang, 'jadwal'] });
      dialog.sukses(r.message);
    },
    onError: (e) => dialog.gagal(pesanGalat(e)),
  });
  const tukarSeret = useMutation({
    mutationFn: (p: { a: string; b: string }) => tukarJadwal({ id_a: p.a, id_b: p.b }),
    onSuccess: async (r) => {
      await qc.invalidateQueries({ queryKey: [jenjang, 'jadwal'] });
      dialog.sukses(r.message);
    },
    onError: (e) => dialog.gagal(pesanGalat(e)),
  });
  const sedangMenyimpanSeret = pindahSeret.isPending || tukarSeret.isPending;

  const evaluasiSeret = useCallback(
    (sumber: JadwalPelajaran, slotTujuan: SlotJam, isiTujuan: JadwalPelajaran | undefined): EvaluasiSeret =>
      evaluasiTujuanSeret(sumber, slotTujuan, isiTujuan, jadwalTerkait),
    [jadwalTerkait],
  );
  const tanganiJatuhSeret = useCallback(
    ({ sumber, slotTujuan, isiTujuan, evaluasi }: HasilJatuhSeret) => {
      if (sedangMenyimpanSeret) return;
      if (evaluasi.status === 'bentrok') {
        dialog.gagal(evaluasi.alasan ?? 'Jadwal bentrok pada jam tujuan.');
        return;
      }
      if (evaluasi.status === 'pindah') {
        pindahSeret.mutate({ id: sumber.id, id_slot_jam: slotTujuan.id });
      } else if (evaluasi.status === 'tukar' && isiTujuan) {
        tukarSeret.mutate({ a: sumber.id, b: isiTujuan.id });
      }
    },
    [dialog, pindahSeret, sedangMenyimpanSeret, tukarSeret],
  );

  const bukaSel = (s: SlotJam, sel: JadwalPelajaran | undefined) => {
    if (!sedangEdit) return;
    setGalatDialog(null);
    if (sel) {
      setFormPengampu(sel.id_pengampu);
      setAktif({ jenis: 'ubah', sel });
    } else if (s.jenis === 'PELAJARAN') {
      setAktif({ jenis: 'isi', slot: s });
    }
  };

  const slotDialog = aktif?.jenis === 'isi' ? aktif.slot : aktif ? slot.find((s) => s.id === (formSlot || aktif.sel.id_slot_jam)) : undefined;
  const bentrokGuru = slotDialog && guruSibukQ.data?.data.find((j) => j.id_slot_jam === slotDialog.id && j.id !== (aktif?.jenis === 'ubah' ? aktif.sel.id : ''));
  const bentrokRuang = slotDialog && ruangForm && ruangSibukQ.data?.data.find((j) => j.id_slot_jam === slotDialog.id && j.id !== (aktif?.jenis === 'ubah' ? aktif.sel.id : ''));
  const terisiRombel = petaSel(mode === 'rombel' ? jadwal : []);

  return (
    <>
      <h4 className="mb-3">Jadwal Pelajaran</h4>
      <div className="d-flex flex-wrap gap-3 mb-3 align-items-center">
        <label className="d-flex align-items-center gap-2">
          Semester:
          <CFormSelect size="sm" value={idSemester} onChange={(e) => setIdSemester(e.target.value)} style={{ width: 'auto' }}>
            {semester.map((s) => <option key={s.id} value={s.id}>{labelSemester(s)}{s.is_active ? ' (aktif)' : ''}</option>)}
          </CFormSelect>
        </label>
        <label className="d-flex align-items-center gap-2">
          Tampilan:
          <CFormSelect size="sm" value={mode} onChange={(e) => { const m = e.target.value as Mode; setMode(m); setPilihan(''); if (m !== 'rombel') { setModeEdit(false); tutup(); } }} style={{ width: 'auto' }}>
            <option value="rombel">Per rombel</option>
            <option value="guru">Per guru</option>
            <option value="ruang">Per ruang</option>
          </CFormSelect>
        </label>
        <CFormSelect size="sm" value={idPilihan} onChange={(e) => setPilihan(e.target.value)} style={{ width: 'auto', minWidth: 200 }} aria-label="Pilihan">
          {opsi.length === 0 && <option value="">{mode === 'ruang' && ruangQ.isError ? 'Daftar ruangan tidak tersedia untuk peran Anda' : 'Tidak ada pilihan'}</option>}
          {opsi.map((o) => <option key={o.nilai} value={o.nilai}>{o.label}</option>)}
        </CFormSelect>
      </div>
      {bolehUbah && (
        <div className="mb-3 d-print-none">
          <CButton size="sm" color="secondary" variant="outline" disabled={salin.isPending} onClick={() => void klikSalin()}>Salin jadwal semester sebelumnya</CButton>
        </div>
      )}
      {semesterTerpilih && !semesterTerpilih.is_active && (
        <CAlert color="warning" className="py-2 small d-flex justify-content-between align-items-center flex-wrap gap-2">
          <span>Anda sedang melihat <strong>{labelSemester(semesterTerpilih)}</strong>, bukan semester aktif.</span>
          <CButton size="sm" color="primary" variant="outline" onClick={kembaliKeAktif}>Kembali ke Semester Aktif</CButton>
        </CAlert>
      )}
      {sedangEdit && (
        <CAlert color="info" className="d-flex flex-wrap justify-content-between align-items-center gap-2 py-2 d-print-none">
          <span className="d-flex align-items-center gap-2">
            {sedangMenyimpanSeret && <CSpinner size="sm" />}
            Mode edit jadwal aktif. Geser pelajaran ke sel kosong untuk memindahkan atau ke pelajaran lain untuk menukar (sel merah = bentrok). Klik sel untuk mengisi, mengganti ruang, atau menghapus.
          </span>
          <CButton size="sm" color="primary" variant="outline" onClick={() => { setModeEdit(false); tutup(); }}>Selesai</CButton>
        </CAlert>
      )}

      <CRow>
        <CCol lg={mode === 'rombel' ? 9 : 12}>
          <PanelCard
            judul={judulPanelJadwal(mode, sedangEdit)}
            aksi={bolehUbah && mode === 'rombel' ? (
              sedangEdit ? (
                <CButton size="sm" color="success" className="d-print-none" onClick={() => { setModeEdit(false); tutup(); }}>Selesai</CButton>
              ) : (
                <CButton size="sm" color="primary" className="d-print-none" onClick={() => setModeEdit(true)}>Edit Jadwal</CButton>
              )
            ) : undefined}
          >
            {slotQ.isLoading || jadwalQ.isLoading ? <CSpinner size="sm" /> : jadwalQ.isError ? (
              <p className="text-danger">{pesanGalat(jadwalQ.error)}</p>
            ) : grid.hari.length === 0 ? (
              <p className="text-body-secondary">
                Belum ada jam pelajaran untuk semester ini.{' '}
                <Link to={`/admin/jadwal/jam${idSemester ? `?id_semester=${idSemester}` : ''}`}>Atur Jam Pelajaran →</Link>
              </p>
            ) : (
              <GridJadwal
                grid={grid}
                jadwal={jadwal}
                sudut={mode}
                bisaKlik={sedangEdit}
                onKlik={bukaSel}
                bisaSeret={sedangEdit}
                evaluasiSeret={evaluasiSeret}
                onJatuhSeret={tanganiJatuhSeret}
                sedangMenyimpan={sedangMenyimpanSeret}
              />
            )}
          </PanelCard>
        </CCol>
        {mode === 'rombel' && (
          <CCol lg={3}>
            <PanelCard judul="Beban jam">
              {pengampuRombel.length === 0 ? (
                <p className="text-body-secondary small mb-0">
                  Belum ada pengampu di rombel ini.{' '}
                  <Link to={`/admin/pengampu${idSemester ? `?id_semester=${idSemester}` : ''}`}>Atur Pengampu Mapel →</Link>
                </p>
              ) : (
                <ul className="list-unstyled small mb-0">
                  {pengampuRombel.map((b) => (
                    <li key={b.id_pengampu} className="d-flex justify-content-between gap-2 mb-1">
                      <span>{b.label}</span>
                      <CBadge color={b.status === 'kurang' ? 'warning' : b.status === 'lebih' ? 'danger' : b.status === 'pas' ? 'success' : 'secondary'}>
                        {b.terpasang}{b.target !== null ? ` / ${b.target}` : ''}
                      </CBadge>
                    </li>
                  ))}
                </ul>
              )}
            </PanelCard>
          </CCol>
        )}
      </CRow>

      <CModal visible={aktif !== null} onClose={tutup} alignment="center">
        <CModalHeader>
          <CModalTitle>
            {aktif?.jenis === 'isi' ? 'Isi jadwal' : 'Ubah jadwal'} · {slotDialog ? `${namaHari(slotDialog.hari)} jam ke-${slotDialog.jam_ke} (${rentangJam(slotDialog)})` : ''}
          </CModalTitle>
        </CModalHeader>
        <CModalBody>
          {galatDialog && <CAlert color="danger">{galatDialog}</CAlert>}
          {aktif?.jenis === 'isi' ? (
            <>
              <CFormLabel htmlFor="pengampu">Pengampu</CFormLabel>
              <CFormSelect id="pengampu" value={formPengampu} onChange={(e) => setFormPengampu(e.target.value)} className="mb-2">
                <option value="">Pilih mapel dan guru</option>
                {pengampuRombel.map((b) => <option key={b.id_pengampu} value={b.id_pengampu}>{b.label} ({b.terpasang}{b.target !== null ? `/${b.target}` : ''} jam)</option>)}
              </CFormSelect>
            </>
          ) : aktif ? (
            <>
              <p className="mb-2"><strong>{aktif.sel.nama_mapel}</strong> · {aktif.sel.nama_guru}</p>
              <CFormLabel htmlFor="slot">Pindah ke jam</CFormLabel>
              <CFormSelect id="slot" value={formSlot} onChange={(e) => setFormSlot(e.target.value)} className="mb-2">
                <option value="">Tetap ({namaHari(aktif.sel.hari)} jam ke-{aktif.sel.jam_ke})</option>
                {slot.filter((s) => s.jenis === 'PELAJARAN' && !terisiRombel.has(s.id)).map((s) => (
                  <option key={s.id} value={s.id}>{namaHari(s.hari)} jam ke-{s.jam_ke} ({rentangJam(s)})</option>
                ))}
              </CFormSelect>
            </>
          ) : null}
          {aktif?.jenis === 'ubah' && (
            <>
              <CFormLabel htmlFor="tukar">Atau tukar dengan pelajaran lain</CFormLabel>
              <div className="d-flex gap-2 mb-2">
                <CFormSelect id="tukar" value={formTukar} onChange={(e) => setFormTukar(e.target.value)}>
                  <option value="">Pilih pelajaran…</option>
                  {jadwal.filter((j) => j.id !== aktif.sel.id).map((j) => (
                    <option key={j.id} value={j.id}>{j.nama_mapel} · {namaHari(j.hari)} jam ke-{j.jam_ke} ({j.nama_guru})</option>
                  ))}
                </CFormSelect>
                <CButton color="primary" variant="outline" disabled={formTukar === '' || tukar.isPending} onClick={() => tukar.mutate({ a: aktif.sel.id, b: formTukar })}>Tukar</CButton>
              </div>
            </>
          )}
          <CFormLabel htmlFor="ruang">Ruangan</CFormLabel>
          <CFormSelect id="ruang" value={formRuang} onChange={(e) => setFormRuang(e.target.value)}>
            <option value="">{aktif?.jenis === 'ubah' ? `Tetap (${aktif.sel.nama_ruangan ?? 'ruang belum ditentukan'})` : 'Ruang induk rombel'}</option>
            {ruang.map((r) => <option key={r.id} value={r.id}>{r.kode_ruangan} · {r.nama_ruangan}{r.kapasitas ? ` (${r.kapasitas})` : ''}</option>)}
          </CFormSelect>
          {bentrokGuru && <p className="text-warning small mt-2 mb-0">Petunjuk: guru ini sudah mengajar {bentrokGuru.nama_mapel} di {bentrokGuru.nama_rombel} pada jam ini.</p>}
          {bentrokRuang && <p className="text-warning small mt-1 mb-0">Petunjuk: ruang ini sudah dipakai {bentrokRuang.nama_rombel} pada jam ini.</p>}
        </CModalBody>
        <CModalFooter>
          {aktif?.jenis === 'ubah' && (
            <CButton color="danger" variant="outline" className="me-auto" disabled={hapus.isPending}
              onClick={() => void dialog.konfirmasi({ pesan: `Hapus ${aktif.sel.nama_mapel} dari jadwal ini?` }).then((ya) => ya && hapus.mutate(aktif.sel.id))}>
              Hapus
            </CButton>
          )}
          <CButton color="secondary" variant="outline" onClick={tutup}>Batal</CButton>
          <CButton color="primary" disabled={simpan.isPending || (aktif?.jenis === 'isi' && !formPengampu)} onClick={() => simpan.mutate()}>Simpan</CButton>
        </CModalFooter>
      </CModal>
    </>
  );
}
