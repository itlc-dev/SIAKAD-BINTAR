import {
  CAlert, CBadge, CButton, CFormCheck, CFormInput, CFormSelect, CModal, CModalBody, CModalFooter, CModalHeader, CModalTitle, CNav, CNavItem, CNavLink,
  CSpinner, CTable, CTableBody, CTableDataCell, CTableHead, CTableHeaderCell, CTableRow,
} from '@coreui/react';
import { HARI_LIST, JENIS_SLOT_LIST, labelSemester, type Hari, type JenisSlot } from '@siakad/shared-types';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useMemo, useState } from 'react';
import { host } from '../../../app/host';
import { useDialog } from '../../../components/ui/Dialogs';
import { PanelCard } from '../../../components/ui/PanelCard';
import { useKonteksSemester } from '../../../hooks/useKonteksSemester';
import { hasRole } from '../../../lib/access';
import { ApiError } from '../../../lib/api-client';
import { useSesi } from '../../auth/sesi';
import { daftarSemester } from '../../kelas/api';
import { daftarSlot, salinSlot, simpanSusunanHari } from '../api';
import { namaHari, rentangJam } from '../grid';
import { dariSlot, hapusBaris, keSusunan, periksaSusunan, sisipSesudah, ubahSelesai, type BarisSusunan } from '../susunan';

const pesanGalat = (e: unknown) => (e instanceof ApiError ? e.message : 'Terjadi kesalahan pada server');

/**
 * ADM-40 Jam Pelajaran (bel sekolah), per semester (BUG-098). Kelola: AJ, WK. Satu hari disusun sekaligus (BUG-097): tambah jam, sisipkan
 * istirahat, perpanjang atau pendekkan, dan jam sesudahnya bergeser otomatis; semuanya disimpan atomik. Jam yang dipakai jadwal
 * tetap bisa digeser (id dipertahankan) tetapi tidak bisa dibuang; server menolaknya (409) dan `message` ditampilkan apa adanya.
 */
export function JamPelajaranPage() {
  const jenjang = host.jenjang ?? 'YAYASAN';
  const dialog = useDialog();
  const qc = useQueryClient();
  const me = useSesi((s) => s.me);
  const bolehUbah = me !== null && hasRole(me, ['SUPER_ADMIN', 'ADMIN_JENJANG', 'WAKIL_KEPALA_SEKOLAH'], host.jenjang);
  const [hari, setHari] = useState<Hari>(1);
  const [susunan, setSusunan] = useState<BarisSusunan[] | null>(null);
  const [geser, setGeser] = useState(true);
  const [modalSalinHari, setModalSalinHari] = useState(false);
  const [hariTujuan, setHariTujuan] = useState<Hari[]>([]);

  const semQ = useQuery({ queryKey: [jenjang, 'semester'], queryFn: daftarSemester, retry: false });
  const semester = useMemo(() => semQ.data?.data ?? [], [semQ.data]);
  const { idSemester, setIdSemester, semesterTerpilih, modePersiapan, kembaliKeAktif } = useKonteksSemester(semester);
  const slotQ = useQuery({ queryKey: [jenjang, 'jadwal', 'slot', idSemester], queryFn: () => daftarSlot(idSemester), enabled: idSemester !== '' });
  const semua = slotQ.data?.data ?? [];
  const slotHari = semua.filter((s) => s.hari === hari);
  const galat = susunan ? periksaSusunan(susunan) : [];

  const simpan = useMutation({
    mutationFn: (baris: BarisSusunan[]) => simpanSusunanHari({ id_semester: idSemester, hari, slot: keSusunan(baris) }),
    onSuccess: async (r) => {
      setSusunan(null);
      await qc.invalidateQueries({ queryKey: [jenjang, 'jadwal'] });
      dialog.sukses(r.message);
    },
    onError: (e) => dialog.gagal(pesanGalat(e)),
  });

  const salin = useMutation({
    mutationFn: (asal: string) => salinSlot({ id_semester_asal: asal, id_semester_tujuan: idSemester }),
    onSuccess: async (r) => {
      await qc.invalidateQueries({ queryKey: [jenjang, 'jadwal'] });
      dialog.sukses(r.message);
    },
    onError: (e) => dialog.gagal(pesanGalat(e)),
  });

  // UX-WF-A9: salin susunan jam hari aktif ke banyak hari lain sekaligus (1 klik).
  const salinKeHari = useMutation({
    mutationFn: async (daftarHari: Hari[]) => {
      const payloadSlot = keSusunan(dariSlot(slotHari).map((b) => ({ ...b, id: undefined })));
      for (const h of daftarHari) {
        await simpanSusunanHari({ id_semester: idSemester, hari: h, slot: payloadSlot });
      }
      return daftarHari.length;
    },
    onSuccess: async (n) => {
      setModalSalinHari(false);
      setHariTujuan([]);
      await qc.invalidateQueries({ queryKey: [jenjang, 'jadwal'] });
      dialog.sukses(`Susunan ${namaHari(hari)} berhasil disalin ke ${n} hari tujuan`);
    },
    onError: (e) => dialog.gagal(pesanGalat(e)),
  });

  async function klikSalin() {
    const tujuan = semester.find((s) => s.id === idSemester);
    const asal = semester.filter((s) => s.id !== idSemester && (!tujuan || s.tgl_mulai < tujuan.tgl_mulai)).sort((a, b) => b.tgl_mulai.localeCompare(a.tgl_mulai))[0];
    if (!asal) return dialog.gagal('Tidak ada semester sebelumnya untuk disalin.');
    const ya = await dialog.konfirmasi({
      pesan: `Salin jam bel dari ${labelSemester(asal)} ke ${tujuan ? labelSemester(tujuan) : 'semester ini'}? Hanya jam yang belum ada yang ditambahkan; jam yang sudah ada tidak diubah.`,
      tombol: 'Ya, Salin!',
    });
    if (ya) salin.mutate(asal.id);
  }

  const ubahBaris = (i: number, patch: Partial<BarisSusunan>) => setSusunan((b) => (b ? b.map((x, k) => (k === i ? { ...x, ...patch } : x)) : b));
  const galatBaris = (i: number) => galat.filter((g) => g.baris === i).map((g) => g.pesan).join('. ');

  return (
    <>
      <h4 className="mb-3">Jam Pelajaran</h4>
      <div className="d-flex flex-wrap gap-3 mb-3 align-items-center">
        <label className="d-flex align-items-center gap-2">
          Semester:
          <CFormSelect size="sm" value={idSemester} onChange={(e) => { setIdSemester(e.target.value); setSusunan(null); }} style={{ width: 'auto' }}>
            {semester.map((s) => <option key={s.id} value={s.id}>{labelSemester(s)}{s.is_active ? ' (aktif)' : ''}</option>)}
          </CFormSelect>
        </label>
        {bolehUbah && <CButton size="sm" color="secondary" variant="outline" disabled={salin.isPending || idSemester === ''} onClick={() => void klikSalin()}>Salin jam bel semester sebelumnya</CButton>}
      </div>
      {modePersiapan && semesterTerpilih && (
        <CAlert color="info" className="py-2 small d-flex justify-content-between align-items-center flex-wrap gap-2">
          <span>Mode Persiapan · Mengatur jam bel untuk <strong>{labelSemester(semesterTerpilih)}</strong>.</span>
          <CButton size="sm" color="primary" variant="outline" onClick={kembaliKeAktif}>Kembali ke Semester Aktif</CButton>
        </CAlert>
      )}
      <PanelCard
        judul="Bel sekolah per hari"
        aksi={bolehUbah ? (
          <div className="d-flex gap-2">
            {slotHari.length > 0 && (
              <CButton
                color="secondary"
                variant="outline"
                size="sm"
                onClick={() => {
                  setHariTujuan(HARI_LIST.filter((h) => h !== hari && h <= 5));
                  setModalSalinHari(true);
                }}
              >
                Salin ke Hari Lain…
              </CButton>
            )}
            <CButton color="primary" size="sm" disabled={slotQ.isLoading} onClick={() => setSusunan(dariSlot(slotHari))}>Atur Susunan {namaHari(hari)}</CButton>
          </div>
        ) : undefined}
      >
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
          <p className="text-body-secondary">Bukan hari sekolah: belum ada jam pelajaran pada hari {namaHari(hari)}{bolehUbah ? '. Klik Atur Susunan untuk membuatnya.' : '.'}</p>
        ) : (
          <CTable hover responsive small>
            <CTableHead>
              <CTableRow>
                <CTableHeaderCell>Jam ke</CTableHeaderCell>
                <CTableHeaderCell>Mulai - Selesai</CTableHeaderCell>
                <CTableHeaderCell>Jenis</CTableHeaderCell>
                <CTableHeaderCell>Dipakai</CTableHeaderCell>
              </CTableRow>
            </CTableHead>
            <CTableBody>
              {slotHari.map((s) => (
                <CTableRow key={s.id} color={s.jenis === 'ISTIRAHAT' ? 'light' : undefined}>
                  <CTableDataCell>{s.jam_ke}</CTableDataCell>
                  <CTableDataCell>{rentangJam(s)}</CTableDataCell>
                  <CTableDataCell>{s.jenis === 'ISTIRAHAT' ? 'Istirahat' : 'Pelajaran'}</CTableDataCell>
                  <CTableDataCell>{s.dipakai > 0 ? `${s.dipakai} jadwal` : '-'}</CTableDataCell>
                </CTableRow>
              ))}
            </CTableBody>
          </CTable>
        )}
      </PanelCard>

      <CModal visible={susunan !== null} onClose={() => (simpan.isPending ? undefined : setSusunan(null))} alignment="center" size="lg" backdrop="static">
        <CModalHeader><CModalTitle>Atur Susunan {namaHari(hari)} · {semester.find((s) => s.id === idSemester) ? labelSemester(semester.find((s) => s.id === idSemester)!) : ''}</CModalTitle></CModalHeader>
        {susunan && (
          <CModalBody>
            <CAlert color="info" className="py-2 small">
              Jam diurutkan dan diberi nomor otomatis. Mengubah jam selesai menggeser jam sesudahnya bila opsi di bawah aktif. Jam yang sudah dipakai
              jadwal tidak bisa dihapus, tetapi waktunya boleh digeser: jadwal dan presensinya ikut.
            </CAlert>
            <CFormCheck id="geser-otomatis" className="mb-2" label="Geser jam sesudahnya otomatis" checked={geser} onChange={(e) => setGeser(e.target.checked)} />
            <CTable small responsive className="align-middle">
              <CTableHead>
                <CTableRow>
                  <CTableHeaderCell style={{ width: 60 }}>Jam ke</CTableHeaderCell>
                  <CTableHeaderCell>Mulai</CTableHeaderCell>
                  <CTableHeaderCell>Selesai</CTableHeaderCell>
                  <CTableHeaderCell>Jenis</CTableHeaderCell>
                  <CTableHeaderCell>Dipakai</CTableHeaderCell>
                  <CTableHeaderCell />
                </CTableRow>
              </CTableHead>
              <CTableBody>
                {susunan.length === 0 && <CTableRow><CTableDataCell colSpan={6} className="text-body-secondary">Belum ada jam. Tambahkan di bawah.</CTableDataCell></CTableRow>}
                {susunan.map((b, i) => (
                  <CTableRow key={b.id ?? `baru-${i}`} color={b.jenis === 'ISTIRAHAT' ? 'light' : undefined}>
                    <CTableDataCell>{i + 1}</CTableDataCell>
                    <CTableDataCell>
                      <CFormInput size="sm" type="time" value={b.jam_mulai} invalid={galatBaris(i) !== ''} aria-label={`Mulai jam ${i + 1}`} onChange={(e) => ubahBaris(i, { jam_mulai: e.target.value })} />
                    </CTableDataCell>
                    <CTableDataCell>
                      <CFormInput size="sm" type="time" value={b.jam_selesai} invalid={galatBaris(i) !== ''} aria-label={`Selesai jam ${i + 1}`}
                        onChange={(e) => setSusunan((x) => (x ? ubahSelesai(x, i, e.target.value, geser) : x))} />
                    </CTableDataCell>
                    <CTableDataCell>
                      <CFormSelect size="sm" value={b.jenis} aria-label={`Jenis jam ${i + 1}`} disabled={b.dipakai > 0} onChange={(e) => ubahBaris(i, { jenis: e.target.value as JenisSlot })}>
                        {JENIS_SLOT_LIST.map((j) => <option key={j} value={j}>{j === 'ISTIRAHAT' ? 'Istirahat' : 'Pelajaran'}</option>)}
                      </CFormSelect>
                    </CTableDataCell>
                    <CTableDataCell>{b.dipakai > 0 ? `${b.dipakai} jadwal` : '-'}</CTableDataCell>
                    <CTableDataCell className="text-end text-nowrap">
                      <CButton size="sm" color="link" title="Sisipkan jam pelajaran 40 menit di bawah baris ini" onClick={() => setSusunan((x) => (x ? sisipSesudah(x, i, 'PELAJARAN', 40) : x))}>+ Jam</CButton>
                      <CButton size="sm" color="link" title="Sisipkan istirahat 20 menit di bawah baris ini" onClick={() => setSusunan((x) => (x ? sisipSesudah(x, i, 'ISTIRAHAT', 20) : x))}>+ Istirahat</CButton>
                      <CButton size="sm" color="link" className="text-danger" onClick={() => {
                        const h = hapusBaris(susunan, i);
                        if (h.galat) dialog.gagal(h.galat); else setSusunan(h.baris);
                      }}>Hapus</CButton>
                    </CTableDataCell>
                  </CTableRow>
                ))}
              </CTableBody>
            </CTable>
            {galat.map((g) => <div key={`${g.baris}-${g.pesan}`} className="text-danger small">Jam ke-{g.baris + 1}: {g.pesan}</div>)}
            <CButton size="sm" color="secondary" variant="outline" className="mt-2" onClick={() => setSusunan((x) => (x ? sisipSesudah(x, x.length - 1, 'PELAJARAN', 40) : x))}>+ Tambah jam di akhir</CButton>
          </CModalBody>
        )}
        <CModalFooter>
          <CButton color="secondary" variant="outline" disabled={simpan.isPending} onClick={() => setSusunan(null)}>Batal</CButton>
          <CButton color="primary" disabled={simpan.isPending || susunan === null || galat.length > 0} onClick={() => susunan && simpan.mutate(susunan)}>
            {simpan.isPending ? <CSpinner size="sm" /> : 'Simpan Susunan'}
          </CButton>
        </CModalFooter>
      </CModal>

      <CModal visible={modalSalinHari} onClose={() => !salinKeHari.isPending && setModalSalinHari(false)} alignment="center">
        <CModalHeader><CModalTitle>Salin Susunan {namaHari(hari)} ke Hari Lain</CModalTitle></CModalHeader>
        <CModalBody>
          <p className="small text-body-secondary">
            Menyalin <strong>{slotHari.length}</strong> slot jam dari {namaHari(hari)} ke hari tujuan yang dipilih. Hari tujuan yang belum punya jadwal akan langsung mengikuti susunan ini.
          </p>
          <div className="d-flex flex-column gap-2">
            {HARI_LIST.filter((h) => h !== hari).map((h) => (
              <CFormCheck
                key={h}
                id={`salin-hari-${h}`}
                label={`${namaHari(h)} (${semua.filter((s) => s.hari === h).length} slot saat ini)`}
                checked={hariTujuan.includes(h)}
                disabled={salinKeHari.isPending}
                onChange={(e) => setHariTujuan((prev) => (e.target.checked ? [...prev, h] : prev.filter((x) => x !== h)))}
              />
            ))}
          </div>
        </CModalBody>
        <CModalFooter>
          <CButton color="secondary" variant="outline" disabled={salinKeHari.isPending} onClick={() => setModalSalinHari(false)}>Batal</CButton>
          <CButton color="primary" disabled={salinKeHari.isPending || hariTujuan.length === 0} onClick={() => salinKeHari.mutate(hariTujuan)}>
            {salinKeHari.isPending ? 'Menyalin…' : `Salin ke ${hariTujuan.length} Hari`}
          </CButton>
        </CModalFooter>
      </CModal>
    </>
  );
}
