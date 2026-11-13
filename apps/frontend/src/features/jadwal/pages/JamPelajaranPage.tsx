import {
  CBadge, CButton, CFormInput, CFormLabel, CFormSelect, CModal, CModalBody, CModalFooter, CModalHeader, CModalTitle, CNav, CNavItem, CNavLink,
  CSpinner, CTable, CTableBody, CTableDataCell, CTableHead, CTableHeaderCell, CTableRow,
} from '@coreui/react';
import { HARI_LIST, JENIS_SLOT_LIST, type Hari, type JenisSlot, type SlotJam } from '@siakad/shared-types';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { host } from '../../../app/host';
import { useDialog } from '../../../components/ui/Dialogs';
import { PanelCard } from '../../../components/ui/PanelCard';
import { hasRole } from '../../../lib/access';
import { ApiError } from '../../../lib/api-client';
import { useSesi } from '../../auth/sesi';
import { buatSlot, daftarSlot, hapusSlot, ubahSlot } from '../api';
import { namaHari, rentangJam } from '../grid';

const pesanGalat = (e: unknown) => (e instanceof ApiError ? e.message : 'Terjadi kesalahan pada server');

interface Form {
  id: string | null;
  jam_ke: string;
  jam_mulai: string;
  jam_selesai: string;
  jenis: JenisSlot;
}

/**
 * ADM-40 Jam Pelajaran (bel sekolah). Kelola: AJ, WK. Tab Senin-Sabtu, tabel slot urut jam ke. Rentang bertumpuk dan slot
 * terpakai ditolak server (409): `message` ditampilkan apa adanya. Salin ke hari lain (`/jadwal/slot-jam/salin`) belum dibuat.
 */
export function JamPelajaranPage() {
  const jenjang = host.jenjang ?? 'YAYASAN';
  const dialog = useDialog();
  const qc = useQueryClient();
  const me = useSesi((s) => s.me);
  const bolehUbah = me !== null && hasRole(me, ['SUPER_ADMIN', 'ADMIN_JENJANG', 'WAKIL_KEPALA_SEKOLAH'], host.jenjang);
  const [hari, setHari] = useState<Hari>(1);
  const [form, setForm] = useState<Form | null>(null);

  const slotQ = useQuery({ queryKey: [jenjang, 'jadwal', 'slot'], queryFn: daftarSlot });
  const semua = slotQ.data?.data ?? [];
  const slotHari = semua.filter((s) => s.hari === hari);

  const simpan = useMutation({
    mutationFn: (f: Form) => {
      const body = { jam_ke: Number(f.jam_ke), jam_mulai: f.jam_mulai, jam_selesai: f.jam_selesai, jenis: f.jenis };
      return f.id ? ubahSlot(f.id, body) : buatSlot({ ...body, hari });
    },
    onSuccess: async (r) => {
      setForm(null);
      await qc.invalidateQueries({ queryKey: [jenjang, 'jadwal'] });
      dialog.sukses(r.message);
    },
    onError: (e) => dialog.gagal(pesanGalat(e)),
  });

  const hapus = useMutation({
    mutationFn: (id: string) => hapusSlot(id),
    onSuccess: async (r) => {
      await qc.invalidateQueries({ queryKey: [jenjang, 'jadwal'] });
      dialog.sukses(r.message);
    },
    onError: (e) => dialog.gagal(pesanGalat(e)),
  });

  function tambah() {
    const akhir = slotHari[slotHari.length - 1];
    setForm({ id: null, jam_ke: String((akhir?.jam_ke ?? 0) + 1), jam_mulai: akhir?.jam_selesai ?? '07:00', jam_selesai: '', jenis: 'PELAJARAN' });
  }

  async function konfirmasiSimpan() {
    if (!form) return;
    if (!form.jam_mulai || !form.jam_selesai || !form.jam_ke) return dialog.gagal('Jam ke, jam mulai, dan jam selesai wajib diisi');
    if (form.jam_selesai <= form.jam_mulai) return dialog.gagal('Jam selesai harus setelah jam mulai');
    const lama = form.id ? semua.find((s) => s.id === form.id) : undefined;
    if (lama && lama.dipakai > 0) {
      const ya = await dialog.konfirmasi({ pesan: `Slot ini dipakai ${lama.dipakai} jadwal. Perubahan jam langsung berlaku di semua jadwal. Lanjutkan?`, tombol: 'Ya, Ubah!' });
      if (!ya) return;
    }
    simpan.mutate(form);
  }

  async function konfirmasiHapus(s: SlotJam) {
    const ya = await dialog.konfirmasi({ pesan: `Hapus jam ke-${s.jam_ke} (${rentangJam(s)}) hari ${namaHari(s.hari)}?` });
    if (ya) hapus.mutate(s.id);
  }

  return (
    <>
      <h4 className="mb-3">Jam Pelajaran</h4>
      <PanelCard judul="Bel sekolah per hari" aksi={bolehUbah ? <CButton color="primary" size="sm" onClick={tambah}>Tambah Jam</CButton> : undefined}>
        <CNav variant="tabs" className="mb-3">
          {HARI_LIST.map((h) => (
            <CNavItem key={h}>
              <CNavLink active={h === hari} onClick={() => setHari(h)} style={{ cursor: 'pointer' }}>
                {namaHari(h)} <CBadge color="secondary">{semua.filter((s) => s.hari === h).length}</CBadge>
              </CNavLink>
            </CNavItem>
          ))}
        </CNav>
        {slotQ.isLoading ? <CSpinner size="sm" /> : slotQ.isError ? (
          <p className="text-danger">{pesanGalat(slotQ.error)}</p>
        ) : slotHari.length === 0 ? (
          <p className="text-body-secondary">Bukan hari sekolah: belum ada jam pelajaran pada hari {namaHari(hari)}.</p>
        ) : (
          <CTable hover responsive small>
            <CTableHead>
              <CTableRow>
                <CTableHeaderCell>Jam ke</CTableHeaderCell>
                <CTableHeaderCell>Mulai - Selesai</CTableHeaderCell>
                <CTableHeaderCell>Jenis</CTableHeaderCell>
                <CTableHeaderCell>Dipakai</CTableHeaderCell>
                {bolehUbah && <CTableHeaderCell />}
              </CTableRow>
            </CTableHead>
            <CTableBody>
              {slotHari.map((s) => (
                <CTableRow key={s.id} color={s.jenis === 'ISTIRAHAT' ? 'light' : undefined}>
                  <CTableDataCell>{s.jam_ke}</CTableDataCell>
                  <CTableDataCell>{rentangJam(s)}</CTableDataCell>
                  <CTableDataCell>{s.jenis === 'ISTIRAHAT' ? 'Istirahat' : 'Pelajaran'}</CTableDataCell>
                  <CTableDataCell>{s.dipakai > 0 ? `${s.dipakai} jadwal` : '-'}</CTableDataCell>
                  {bolehUbah && (
                    <CTableDataCell className="text-end text-nowrap">
                      <CButton size="sm" color="link" onClick={() => setForm({ id: s.id, jam_ke: String(s.jam_ke), jam_mulai: s.jam_mulai, jam_selesai: s.jam_selesai, jenis: s.jenis })}>Ubah</CButton>
                      <CButton size="sm" color="link" className="text-danger" onClick={() => void konfirmasiHapus(s)}>Hapus</CButton>
                    </CTableDataCell>
                  )}
                </CTableRow>
              ))}
            </CTableBody>
          </CTable>
        )}
      </PanelCard>

      <CModal visible={form !== null} onClose={() => setForm(null)} alignment="center">
        <CModalHeader><CModalTitle>{form?.id ? 'Ubah' : 'Tambah'} Jam · {namaHari(hari)}</CModalTitle></CModalHeader>
        {form && (
          <CModalBody>
            <CFormLabel htmlFor="jam-ke">Jam ke</CFormLabel>
            <CFormInput id="jam-ke" type="number" min={1} max={20} value={form.jam_ke} onChange={(e) => setForm({ ...form, jam_ke: e.target.value })} className="mb-2" />
            <div className="d-flex gap-2 mb-2">
              <div className="flex-fill">
                <CFormLabel htmlFor="jam-mulai">Mulai</CFormLabel>
                <CFormInput id="jam-mulai" type="time" value={form.jam_mulai} onChange={(e) => setForm({ ...form, jam_mulai: e.target.value })} />
              </div>
              <div className="flex-fill">
                <CFormLabel htmlFor="jam-selesai">Selesai</CFormLabel>
                <CFormInput id="jam-selesai" type="time" value={form.jam_selesai} onChange={(e) => setForm({ ...form, jam_selesai: e.target.value })} />
              </div>
            </div>
            <CFormLabel htmlFor="jenis">Jenis</CFormLabel>
            <CFormSelect id="jenis" value={form.jenis} onChange={(e) => setForm({ ...form, jenis: e.target.value as JenisSlot })}>
              {JENIS_SLOT_LIST.map((j) => <option key={j} value={j}>{j === 'ISTIRAHAT' ? 'Istirahat' : 'Pelajaran'}</option>)}
            </CFormSelect>
          </CModalBody>
        )}
        <CModalFooter>
          <CButton color="secondary" variant="outline" onClick={() => setForm(null)}>Batal</CButton>
          <CButton color="primary" disabled={simpan.isPending} onClick={() => void konfirmasiSimpan()}>Simpan</CButton>
        </CModalFooter>
      </CModal>
    </>
  );
}
