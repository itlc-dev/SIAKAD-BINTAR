import { CAlert, CBadge, CButton, CFormSelect, CModal, CModalBody, CModalFooter, CModalHeader, CModalTitle, CSpinner, CTable } from '@coreui/react';
import { JENIS_PERIODE_INPUT_LIST, type ApiFieldError, type JenisPeriodeInput, type PeriodeInputNilai, labelSemester } from '@siakad/shared-types';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useMemo, useState } from 'react';
import { host } from '../../../app/host';
import { useDialog } from '../../../components/ui/Dialogs';
import { FormBuilder, validasi, type FieldDef, type NilaiForm } from '../../../components/ui/FormBuilder';
import { PanelCard } from '../../../components/ui/PanelCard';
import { ApiError } from '../../../lib/api-client';
import { daftarRombel, daftarSemester } from '../../kelas/api';
import { buatPeriodeInput, daftarPeriodeInput, hapusPeriodeInput } from '../api';
import { keIsoWib, NAMA_JENIS_PERIODE, waktuWib } from '../periode';

const pesanGalat = (e: unknown) => (e instanceof ApiError ? e.message : 'Terjadi kesalahan pada server');
const AWAL: NilaiForm = { jenis: '', id_rombel: '', mulai_tgl: '', mulai_jam: '07:00', selesai_tgl: '', selesai_jam: '15:00' };

/**
 * ADM-52 Periode Input Nilai (BUG-116). Mengatur kapan nilai boleh diisi per semester, jenis, dan rombel (atau semua rombel). Selama ada
 * periode untuk kombinasi itu, nilai di luar rentang ditolak server (423) kecuali Admin Jenjang; tanpa periode pengisian bebas. Periode
 * yang tumpang tindih ditolak 409. Kontrak hanya GET, POST, DELETE: memperpanjang periode = hapus lalu buat baru (PATCH menyusul lewat usulan).
 * Waktu dimasukkan dan ditampilkan dalam WIB. Spanduk buka/tutup untuk guru ada di halaman nilai (BannerPeriodeInput).
 */
export function PeriodeInputPage() {
  const kunci = host.jenjang ?? 'YAYASAN';
  const dialog = useDialog();
  const qc = useQueryClient();
  const [pilih, setPilih] = useState('');
  const [form, setForm] = useState(false);
  const [nilai, setNilai] = useState<NilaiForm>(AWAL);
  const [galat, setGalat] = useState<ApiFieldError[] | null>(null);

  const semester = useQuery({ queryKey: [kunci, 'semester'], queryFn: daftarSemester });
  const daftarSem = useMemo(() => [...(semester.data?.data ?? [])].sort((a, b) => (a.tgl_mulai < b.tgl_mulai ? 1 : -1)), [semester.data]);
  const idSemester = pilih || daftarSem.find((s) => s.is_active)?.id || daftarSem[0]?.id || '';

  const periode = useQuery({
    queryKey: [kunci, 'penilaian', 'periode-input', idSemester],
    queryFn: () => daftarPeriodeInput(idSemester),
    enabled: idSemester !== '',
  });
  const rombel = useQuery({ queryKey: [kunci, 'rombel', 'periode', idSemester], queryFn: () => daftarRombel(idSemester), enabled: idSemester !== '', retry: false });
  const daftarRombelSem = rombel.data?.data ?? [];
  const baris = useMemo(
    () => [...(periode.data?.data ?? [])].sort((a, b) => (a.jenis === b.jenis ? Date.parse(a.mulai) - Date.parse(b.mulai) : a.jenis.localeCompare(b.jenis))),
    [periode.data],
  );

  const fields: FieldDef[] = [
    { nama: 'jenis', label: 'Jenis', tipe: 'select', wajib: true, pilihan: JENIS_PERIODE_INPUT_LIST.map((j) => ({ nilai: j, label: NAMA_JENIS_PERIODE[j] })) },
    { nama: 'id_rombel', label: 'Rombel', tipe: 'select', kosong: 'Semua rombel', pilihan: daftarRombelSem.map((r) => ({ nilai: r.id, label: r.nama_rombel })) },
    { nama: 'mulai_tgl', label: 'Mulai (tanggal)', tipe: 'date', wajib: true },
    { nama: 'mulai_jam', label: 'Mulai (jam WIB, HH:MM)', wajib: true, maxLength: 5 },
    { nama: 'selesai_tgl', label: 'Selesai (tanggal)', tipe: 'date', wajib: true },
    { nama: 'selesai_jam', label: 'Selesai (jam WIB, HH:MM)', wajib: true, maxLength: 5 },
  ];

  const simpan = useMutation({
    mutationFn: (b: { jenis: JenisPeriodeInput; id_rombel: string | null; mulai: string; selesai: string }) => buatPeriodeInput({ id_semester: idSemester, ...b }),
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: [kunci, 'penilaian', 'periode-input'] });
      setForm(false);
      dialog.sukses('Periode input nilai disimpan');
    },
    onError: (err) => {
      if (err instanceof ApiError && err.errors?.length) setGalat(err.errors);
      else dialog.gagal(pesanGalat(err));
    },
  });

  const hapusMut = useMutation({
    mutationFn: (id: string) => hapusPeriodeInput(id),
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: [kunci, 'penilaian', 'periode-input'] });
      dialog.sukses('Periode dihapus');
    },
    onError: (err) => dialog.gagal(pesanGalat(err)),
  });

  function kirimForm() {
    const lokal = validasi(fields, nilai);
    const mulai = keIsoWib(String(nilai.mulai_tgl ?? ''), String(nilai.mulai_jam ?? ''));
    const selesai = keIsoWib(String(nilai.selesai_tgl ?? ''), String(nilai.selesai_jam ?? ''));
    if (!mulai && nilai.mulai_tgl && nilai.mulai_jam) lokal.push({ field: 'mulai_jam', message: 'Jam tidak valid (contoh 07:30)' });
    if (!selesai && nilai.selesai_tgl && nilai.selesai_jam) lokal.push({ field: 'selesai_jam', message: 'Jam tidak valid (contoh 15:00)' });
    if (mulai && selesai && Date.parse(selesai) <= Date.parse(mulai)) lokal.push({ field: 'selesai_tgl', message: 'Waktu selesai harus sesudah waktu mulai' });
    setGalat(lokal.length ? lokal : null);
    if (lokal.length > 0 || !mulai || !selesai) return;
    simpan.mutate({ jenis: nilai.jenis as JenisPeriodeInput, id_rombel: typeof nilai.id_rombel === 'string' && nilai.id_rombel ? nilai.id_rombel : null, mulai, selesai });
  }

  async function konfirmasiHapus(p: PeriodeInputNilai) {
    const pesan = `Hapus periode ${NAMA_JENIS_PERIODE[p.jenis]} (${p.nama_rombel ?? 'semua rombel'})? Bila ini periode terakhir untuk jenis itu, pengisian nilainya menjadi bebas lagi.`;
    if (await dialog.konfirmasi({ pesan, tombol: 'Ya, Hapus!' })) hapusMut.mutate(p.id);
  }

  const sekarang = Date.now();
  const statusBadge = (p: PeriodeInputNilai) => {
    if (Date.parse(p.mulai) <= sekarang && sekarang < Date.parse(p.selesai)) return <CBadge color="success">Berlaku sekarang</CBadge>;
    return Date.parse(p.mulai) > sekarang ? <CBadge color="info">Belum mulai</CBadge> : <CBadge color="secondary">Berakhir</CBadge>;
  };

  return (
    <>
      <h4 className="mb-3">Periode Input Nilai</h4>
      <PanelCard
        judul="Periode Pengisian Nilai"
        aksi={<CButton size="sm" color="primary" disabled={idSemester === ''} onClick={() => { setNilai(AWAL); setGalat(null); setForm(true); }}>+ Tambah</CButton>}
      >
        <label className="d-flex align-items-center gap-2 mb-3">
          Semester:
          <CFormSelect size="sm" value={idSemester} onChange={(e) => setPilih(e.target.value)} style={{ width: 'auto' }}>
            {daftarSem.map((s) => (
              <option key={s.id} value={s.id}>{labelSemester(s)} ({s.tgl_mulai}){s.is_active ? ' · aktif' : ''}</option>
            ))}
          </CFormSelect>
        </label>
        {periode.isError ? (
          <p className="text-danger">{pesanGalat(periode.error)}</p>
        ) : periode.isLoading ? (
          <CSpinner size="sm" />
        ) : baris.length === 0 ? (
          <CAlert color="info" className="mb-0">
            Belum ada periode untuk semester ini, jadi pengisian nilai tidak dibatasi waktu. Tambahkan periode untuk membatasi kapan guru boleh mengisi.
          </CAlert>
        ) : (
          <CTable small bordered className="table-aksen mb-0">
            <thead>
              <tr><th>Jenis</th><th>Rombel</th><th>Mulai</th><th>Selesai</th><th className="text-center">Status</th><th className="text-center">Aksi</th></tr>
            </thead>
            <tbody>
              {baris.map((p) => (
                <tr key={p.id}>
                  <td>{NAMA_JENIS_PERIODE[p.jenis]}</td>
                  <td>{p.nama_rombel ?? 'Semua rombel'}</td>
                  <td>{waktuWib(p.mulai)}</td>
                  <td>{waktuWib(p.selesai)}</td>
                  <td className="text-center">{statusBadge(p)}</td>
                  <td className="text-center">
                    <CButton size="sm" color="danger" disabled={hapusMut.isPending} onClick={() => void konfirmasiHapus(p)}>Hapus</CButton>
                  </td>
                </tr>
              ))}
            </tbody>
          </CTable>
        )}
        <p className="text-body-secondary small mt-3 mb-0">
          Selama ada periode untuk satu jenis, nilai hanya bisa diubah di dalam rentangnya (di luar itu ditolak, kecuali Admin Jenjang). Periode untuk semua rombel
          dan periode khusus satu rombel boleh berdampingan. Untuk memperpanjang, hapus periode lalu buat yang baru.
        </p>
      </PanelCard>
      {form && (
        <CModal visible size="lg" backdrop="static" onClose={() => setForm(false)}>
          <CModalHeader><CModalTitle>Tambah Periode Input Nilai</CModalTitle></CModalHeader>
          <CModalBody>
            <FormBuilder fields={fields} nilai={nilai} errors={galat} onUbah={(nama, v) => setNilai((s) => ({ ...s, [nama]: v }))} />
          </CModalBody>
          <CModalFooter>
            <CButton color="secondary" variant="outline" disabled={simpan.isPending} onClick={() => setForm(false)}>Batal</CButton>
            <CButton color="primary" disabled={simpan.isPending} onClick={kirimForm}>
              {simpan.isPending && <CSpinner size="sm" className="me-2" />}
              Simpan
            </CButton>
          </CModalFooter>
        </CModal>
      )}
    </>
  );
}
