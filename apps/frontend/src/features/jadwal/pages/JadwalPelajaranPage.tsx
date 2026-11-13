import {
  CAlert, CBadge, CButton, CCol, CFormLabel, CFormSelect, CModal, CModalBody, CModalFooter, CModalHeader, CModalTitle, CRow, CSpinner,
} from '@coreui/react';
import type { JadwalPelajaran, MataPelajaran, Pengampu, SlotJam } from '@siakad/shared-types';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useMemo, useState } from 'react';
import { host } from '../../../app/host';
import { useDialog } from '../../../components/ui/Dialogs';
import { PanelCard } from '../../../components/ui/PanelCard';
import { hasRole } from '../../../lib/access';
import { ambil, ApiError } from '../../../lib/api-client';
import { useSesi } from '../../auth/sesi';
import { daftarSemester } from '../../kelas/api';
import type { Rombel, Ruangan, Semester } from '../../master/tipe';
import { buatJadwal, daftarJadwal, daftarSlot, hapusJadwal, ubahJadwal } from '../api';
import { bebanPengampu, namaHari, petaSel, rentangJam, susunGrid } from '../grid';
import { GridJadwal } from './GridJadwal';

const pesanGalat = (e: unknown) => (e instanceof ApiError ? e.message : 'Terjadi kesalahan pada server');
type Mode = 'rombel' | 'guru' | 'ruang';
type Dialog = { jenis: 'isi'; slot: SlotJam } | { jenis: 'ubah'; sel: JadwalPelajaran };

/** Semua halaman `/pengampu` (batas 100 per halaman, 1 jenjang bisa > 100 pengampu). */
async function semuaPengampu(idSemester: string): Promise<Pengampu[]> {
  const hasil: Pengampu[] = [];
  for (let page = 1; ; page++) {
    const r = await ambil<Pengampu[]>('/pengampu', { params: { id_semester: idSemester, limit: 100, page } });
    hasil.push(...r.data);
    if (!r.meta || page >= r.meta.total_pages) return hasil;
  }
}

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
  const [pilihSemester, setPilihSemester] = useState('');
  const [mode, setMode] = useState<Mode>('rombel');
  const [pilihan, setPilihan] = useState('');
  const [aktif, setAktif] = useState<Dialog | null>(null);
  const [galatDialog, setGalatDialog] = useState<string | null>(null);
  const [formPengampu, setFormPengampu] = useState('');
  const [formRuang, setFormRuang] = useState('');
  const [formSlot, setFormSlot] = useState('');

  const semQ = useQuery({ queryKey: [jenjang, 'semester'], queryFn: daftarSemester, retry: false });
  const semester: Semester[] = useMemo(() => semQ.data?.data ?? [], [semQ.data]);
  const idSemester = pilihSemester || semester.find((s) => s.is_active)?.id || semester[0]?.id || '';
  const slotQ = useQuery({ queryKey: [jenjang, 'jadwal', 'slot'], queryFn: daftarSlot });
  const rombelQ = useQuery({
    queryKey: [jenjang, 'rombel', 'pilihan', idSemester],
    queryFn: () => ambil<Rombel[]>('/rombel', { params: { limit: 100, id_semester: idSemester } }),
    enabled: idSemester !== '',
  });
  const pengampuQ = useQuery({ queryKey: [jenjang, 'pengampu', 'semua', idSemester], queryFn: () => semuaPengampu(idSemester), enabled: idSemester !== '' });
  const mapelQ = useQuery({ queryKey: [jenjang, 'mapel', 'pilihan'], queryFn: () => ambil<MataPelajaran[]>('/mapel', { params: { limit: 100 } }), retry: false });
  // Hanya AJ/TU yang boleh membaca daftar ruangan; WK tetap bisa memakai ruang induk rombel.
  const ruangQ = useQuery({ queryKey: [jenjang, 'ruangan', 'pilihan'], queryFn: () => ambil<Ruangan[]>('/inventaris/ruangan', { params: { limit: 100 } }), retry: false });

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
      if (aktif?.jenis === 'ubah') return ubahJadwal(aktif.sel.id, { id_slot_jam: formSlot || undefined, id_ruangan: formRuang || undefined });
      throw new Error('tidak ada dialog');
    },
    onSuccess: (r) => segarkan(r.message),
    onError: (e) => setGalatDialog(pesanGalat(e)),
  });
  const hapus = useMutation({
    mutationFn: (id: string) => hapusJadwal(id),
    onSuccess: (r) => segarkan(r.message),
    onError: (e) => setGalatDialog(pesanGalat(e)),
  });

  const bukaSel = (s: SlotJam, sel: JadwalPelajaran | undefined) => {
    if (!bolehUbah || mode !== 'rombel') return;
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
  const semesterTerpilih = semester.find((s) => s.id === idSemester);

  return (
    <>
      <h4 className="mb-3">Jadwal Pelajaran</h4>
      <div className="d-flex flex-wrap gap-3 mb-3 align-items-center">
        <label className="d-flex align-items-center gap-2">
          Semester:
          <CFormSelect size="sm" value={idSemester} onChange={(e) => setPilihSemester(e.target.value)} style={{ width: 'auto' }}>
            {semester.map((s) => <option key={s.id} value={s.id}>{s.nama}{s.is_active ? ' (aktif)' : ''}</option>)}
          </CFormSelect>
        </label>
        <label className="d-flex align-items-center gap-2">
          Tampilan:
          <CFormSelect size="sm" value={mode} onChange={(e) => { setMode(e.target.value as Mode); setPilihan(''); }} style={{ width: 'auto' }}>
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
      {semesterTerpilih && !semesterTerpilih.is_active && <CAlert color="warning">Anda sedang melihat {semesterTerpilih.nama}, bukan semester aktif.</CAlert>}

      <CRow>
        <CCol lg={mode === 'rombel' ? 9 : 12}>
          <PanelCard judul={mode === 'rombel' ? 'Grid per rombel' : mode === 'guru' ? 'Grid per guru (hanya lihat)' : 'Grid per ruang (hanya lihat)'}>
            {slotQ.isLoading || jadwalQ.isLoading ? <CSpinner size="sm" /> : jadwalQ.isError ? (
              <p className="text-danger">{pesanGalat(jadwalQ.error)}</p>
            ) : grid.hari.length === 0 ? (
              <p className="text-body-secondary">Belum ada jam pelajaran. Atur dulu di menu Jam Pelajaran.</p>
            ) : (
              <GridJadwal grid={grid} jadwal={jadwal} sudut={mode} bisaKlik={bolehUbah && mode === 'rombel'} onKlik={bukaSel} />
            )}
          </PanelCard>
        </CCol>
        {mode === 'rombel' && (
          <CCol lg={3}>
            <PanelCard judul="Beban jam">
              {pengampuRombel.length === 0 ? <p className="text-body-secondary small">Belum ada pengampu di rombel ini.</p> : (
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
