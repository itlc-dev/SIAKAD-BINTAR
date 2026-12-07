import { CAlert, CBadge, CButton, CCol, CModal, CModalBody, CModalFooter, CModalHeader, CModalTitle, CRow, CSpinner, CTable } from '@coreui/react';
import { TINGKAT_JENJANG, type ApiFieldError, type LingkupMateri, type MataPelajaran, type TujuanPembelajaran } from '@siakad/shared-types';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useMemo, useState } from 'react';
import { Link, useLocation, useParams } from 'react-router-dom';
import { host } from '../../../app/host';
import { useDialog } from '../../../components/ui/Dialogs';
import { FormBuilder, validasi, type FieldDef, type NilaiForm } from '../../../components/ui/FormBuilder';
import { PanelCard } from '../../../components/ui/PanelCard';
import { ApiError } from '../../../lib/api-client';
import { ambilSemua } from '../../master/semua';
import { daftarRombel, daftarSemester } from '../../kelas/api';
import { buatLm, buatTp, daftarLm, daftarTp, hapusLm, hapusTp, ubahLm, ubahTp } from '../api';
import { labelSebaranTp, peringatanTp, pratinjauKalimat } from '../lm-tp';

const pesanGalat = (e: unknown) => (e instanceof ApiError ? e.message : 'Terjadi kesalahan pada server');
const angka = (v: unknown) => (typeof v === 'string' && v.trim() !== '' && Number.isFinite(Number(v)) ? Number(v) : undefined);

/** Form dalam modal: isian lokal, galat per field dari server, dan catatan tambahan (mis. pratinjau kalimat) di bawah isian. */
function FormModal(p: {
  judul: string; fields: FieldDef[]; awal: NilaiForm; catatan?: (n: NilaiForm) => string;
  onKirim: (n: NilaiForm) => Promise<void>; onTutup: () => void;
}) {
  const [nilai, setNilai] = useState<NilaiForm>(p.awal);
  const [galat, setGalat] = useState<ApiFieldError[] | null>(null);
  const [kirim, setKirim] = useState(false);
  const dialog = useDialog();

  async function simpan() {
    const lokal = validasi(p.fields, nilai);
    setGalat(lokal.length ? lokal : null);
    if (lokal.length > 0) return;
    setKirim(true);
    try {
      await p.onKirim(nilai);
    } catch (e) {
      if (e instanceof ApiError && e.errors?.length) setGalat(e.errors);
      else dialog.gagal(pesanGalat(e));
    } finally {
      setKirim(false);
    }
  }

  const catatan = p.catatan?.(nilai) ?? '';
  return (
    <CModal visible size="lg" backdrop="static" onClose={p.onTutup}>
      <CModalHeader><CModalTitle>{p.judul}</CModalTitle></CModalHeader>
      <CModalBody>
        <FormBuilder fields={p.fields} nilai={nilai} errors={galat} onUbah={(nama, v) => setNilai((s) => ({ ...s, [nama]: v }))} />
        {catatan && <p className="small text-body-secondary mb-0"><strong>Pratinjau di rapor:</strong> {catatan}</p>}
      </CModalBody>
      <CModalFooter>
        <CButton color="secondary" variant="outline" disabled={kirim} onClick={p.onTutup}>Batal</CButton>
        <CButton color="primary" disabled={kirim} onClick={() => void simpan()}>
          {kirim && <CSpinner size="sm" className="me-2" />}
          Simpan
        </CButton>
      </CModalFooter>
    </CModal>
  );
}

type Modal =
  | { jenis: 'lm'; lm?: LingkupMateri }
  | { jenis: 'tp'; tp?: TujuanPembelajaran }
  | null;

/**
 * ADM-16 Lingkup Materi & Tujuan Pembelajaran (BUG-105), rute `/admin/mapel/:id/tp`. Kiri daftar LM mapel, kanan TP milik LM terpilih.
 * Tanpa LM dan TP mapel tidak punya kolom SLM, jadi nilai akhir rapor kosong dan pengajuan rapor tertahan. TP mewarisi tingkat dan fase dari LM;
 * `id_rombel` kosong = TP terpusat untuk semua rombel. Server menentukan hak: guru mapel hanya untuk mapel yang diampunya (403 ditampilkan).
 * Impor TP lewat ADM-07 ("TP") belum dibangun.
 */
export function LingkupTpPage() {
  const { id: idMapel = '' } = useParams();
  const lokasi = useLocation();
  const kunci = host.jenjang ?? 'YAYASAN';
  const jenjang = host.jenjang;
  const tingkatSah = jenjang ? TINGKAT_JENJANG[jenjang] : [];
  const dialog = useDialog();
  const qc = useQueryClient();
  const [pilih, setPilih] = useState('');
  const [modal, setModal] = useState<Modal>(null);

  const namaDariState = (lokasi.state as { nama?: string } | null)?.nama;
  const mapel = useQuery({ queryKey: [kunci, 'mapel', 'nama'], queryFn: () => ambilSemua<MataPelajaran>('/mapel'), enabled: !namaDariState, retry: false });
  const namaMapel = namaDariState ?? mapel.data?.data.find((m) => m.id === idMapel)?.nama_mapel ?? 'Mata Pelajaran';

  const lm = useQuery({ queryKey: [kunci, 'lm', idMapel], queryFn: () => daftarLm(idMapel), enabled: idMapel !== '' });
  const daftarLmData = useMemo(() => lm.data?.data ?? [], [lm.data]);
  const idLm = daftarLmData.some((l) => l.id === pilih) ? pilih : (daftarLmData[0]?.id ?? '');
  const lmTerpilih = daftarLmData.find((l) => l.id === idLm);
  const tp = useQuery({ queryKey: [kunci, 'tp', idMapel, idLm], queryFn: () => daftarTp(idMapel, idLm), enabled: idLm !== '' });
  const daftarTpData = tp.data?.data ?? [];

  // Rombel untuk TP khusus rombel: semester aktif, dan hanya yang bertingkat sama dengan LM bila LM bertingkat. Peran tanpa hak baca = pilihan kosong.
  const semester = useQuery({ queryKey: [kunci, 'semester'], queryFn: daftarSemester, retry: false });
  const idSemester = semester.data?.data.find((s) => s.is_active)?.id ?? '';
  const rombel = useQuery({ queryKey: [kunci, 'rombel', 'tp', idSemester], queryFn: () => daftarRombel(idSemester), enabled: idSemester !== '', retry: false });
  const pilihanRombel = (rombel.data?.data ?? []).filter((r) => !lmTerpilih?.tingkat || r.tingkat === lmTerpilih.tingkat).map((r) => ({ nilai: r.id, label: r.nama_rombel }));

  const segarkan = () =>
    Promise.all([
      qc.invalidateQueries({ queryKey: [kunci, 'lm', idMapel] }),
      qc.invalidateQueries({ queryKey: [kunci, 'tp', idMapel] }),
    ]);
  const hapusLmMut = useMutation({
    mutationFn: (x: string) => hapusLm(x),
    onSuccess: async () => { await segarkan(); dialog.sukses('Lingkup materi dihapus'); },
    onError: (e) => dialog.gagal(pesanGalat(e)),
  });
  const hapusTpMut = useMutation({
    mutationFn: (x: string) => hapusTp(x),
    onSuccess: async () => { await segarkan(); dialog.sukses('Tujuan pembelajaran dihapus'); },
    onError: (e) => dialog.gagal(pesanGalat(e)),
  });

  async function konfirmasiHapusLm(l: LingkupMateri) {
    const pesan = l.jumlah_tp > 0 ? `LM ${l.kode_lm} masih punya ${l.jumlah_tp} TP, jadi server akan menolak. Hapus TP-nya dulu. Tetap coba?` : `Hapus lingkup materi ${l.kode_lm}?`;
    if (await dialog.konfirmasi({ pesan, tombol: 'Ya, Hapus!' })) hapusLmMut.mutate(l.id);
  }
  async function konfirmasiHapusTp(t: TujuanPembelajaran) {
    const peringatan = peringatanTp(t, 'hapus');
    if (peringatan) { dialog.gagal(peringatan); return; }
    if (await dialog.konfirmasi({ pesan: `Hapus tujuan pembelajaran ${t.kode_tp}?`, tombol: 'Ya, Hapus!' })) hapusTpMut.mutate(t.id);
  }
  async function bukaUbahTp(t: TujuanPembelajaran) {
    const peringatan = peringatanTp(t, 'ubah');
    if (peringatan && !(await dialog.konfirmasi({ pesan: peringatan, tombol: 'Ya, Lanjutkan' }))) return;
    setModal({ jenis: 'tp', tp: t });
  }

  const fieldsLm = (ubah: boolean): FieldDef[] => [
    { nama: 'kode_lm', label: 'Kode LM', wajib: true, maxLength: 30 },
    { nama: 'nama_lingkup_materi', label: 'Nama Lingkup Materi', wajib: true, maxLength: 255 },
    { nama: 'urutan', label: 'Urutan (kosong = paling akhir)', tipe: 'number', min: 0, max: 9999 },
    ...(ubah ? [] : [{ nama: 'tingkat', label: 'Tingkat', tipe: 'select' as const, kosong: 'Semua tingkat', pilihan: tingkatSah.map((t) => ({ nilai: t, label: t })) }]),
  ];
  const fieldsTp = (ubah: boolean): FieldDef[] => [
    { nama: 'kode_tp', label: 'Kode TP', wajib: true, maxLength: 30 },
    { nama: 'deskripsi_tp', label: 'Deskripsi TP', tipe: 'textarea', wajib: true, maxLength: 1000 },
    { nama: 'urutan', label: 'Urutan (kosong = paling akhir)', tipe: 'number', min: 0, max: 9999 },
    ...(ubah ? [] : [{ nama: 'id_rombel', label: 'Rombel', tipe: 'select' as const, kosong: 'Semua rombel (TP terpusat)', pilihan: pilihanRombel }]),
  ];

  return (
    <>
      <div className="d-flex justify-content-between align-items-center mb-3">
        <h4 className="mb-0">Lingkup Materi &amp; Tujuan Pembelajaran</h4>
        <Link to="/admin/mapel" className="btn btn-sm btn-outline-secondary">Kembali ke Mata Pelajaran</Link>
      </div>
      <p className="text-body-secondary">Mata pelajaran: <strong>{namaMapel}</strong></p>
      {lm.isError && <CAlert color="danger">{pesanGalat(lm.error)}</CAlert>}
      <CRow>
        <CCol lg={5}>
          <PanelCard judul="Lingkup Materi" aksi={<CButton size="sm" color="primary" onClick={() => setModal({ jenis: 'lm' })}>+ LM</CButton>}>
            {lm.isLoading ? <CSpinner size="sm" /> : daftarLmData.length === 0 ? (
              <CAlert color="warning" className="mb-0">
                Mapel ini belum punya lingkup materi, jadi belum ada kolom nilai SLM dan nilai akhir rapor akan kosong. Tambahkan LM, lalu TP-nya.
              </CAlert>
            ) : (
              <CTable small bordered hover className="table-aksen mb-0">
                <thead><tr><th>Kode</th><th>Nama</th><th className="text-center">TP</th><th className="text-center">Aksi</th></tr></thead>
                <tbody>
                  {daftarLmData.map((l) => (
                    <tr key={l.id} className={l.id === idLm ? 'table-active' : ''} style={{ cursor: 'pointer' }} onClick={() => setPilih(l.id)}>
                      <td><strong>{l.kode_lm}</strong>{l.tingkat && <> <CBadge color="secondary">T{l.tingkat}</CBadge></>}</td>
                      <td>{l.nama_lingkup_materi}</td>
                      <td className="text-center">{l.jumlah_tp}</td>
                      <td className="text-center text-nowrap" onClick={(e) => e.stopPropagation()}>
                        <CButton size="sm" color="warning" variant="outline" className="me-1" onClick={() => setModal({ jenis: 'lm', lm: l })}>Ubah</CButton>
                        <CButton size="sm" color="danger" variant="outline" disabled={hapusLmMut.isPending} onClick={() => void konfirmasiHapusLm(l)}>Hapus</CButton>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </CTable>
            )}
          </PanelCard>
        </CCol>
        <CCol lg={7}>
          <PanelCard
            judul={lmTerpilih ? `Tujuan Pembelajaran · ${lmTerpilih.kode_lm}` : 'Tujuan Pembelajaran'}
            aksi={<CButton size="sm" color="primary" disabled={!lmTerpilih} onClick={() => setModal({ jenis: 'tp' })}>+ TP</CButton>}
          >
            {!lmTerpilih ? <p className="text-body-secondary mb-0">Pilih lingkup materi di sebelah kiri.</p>
              : tp.isLoading ? <CSpinner size="sm" />
              : daftarTpData.length === 0 ? <CAlert color="warning" className="mb-0">LM ini belum punya tujuan pembelajaran.</CAlert>
              : (
                <CTable small bordered className="table-aksen mb-0">
                  <thead><tr><th>Kode</th><th>Deskripsi</th><th>Sebaran</th><th className="text-center">Nilai</th><th className="text-center">Aksi</th></tr></thead>
                  <tbody>
                    {daftarTpData.map((t) => (
                      <tr key={t.id}>
                        <td><strong>{t.kode_tp}</strong></td>
                        <td>{t.deskripsi_tp}</td>
                        <td><CBadge color={t.id_rombel ? 'info' : 'success'}>{labelSebaranTp(t)}</CBadge></td>
                        <td className="text-center">{t.jumlah_nilai}</td>
                        <td className="text-center text-nowrap">
                          <CButton size="sm" color="warning" variant="outline" className="me-1" onClick={() => void bukaUbahTp(t)}>Ubah</CButton>
                          <CButton size="sm" color="danger" variant="outline" disabled={hapusTpMut.isPending} onClick={() => void konfirmasiHapusTp(t)}>Hapus</CButton>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </CTable>
              )}
          </PanelCard>
        </CCol>
      </CRow>

      {modal?.jenis === 'lm' && (
        <FormModal
          key={modal.lm?.id ?? 'baru'}
          judul={modal.lm ? 'Ubah Lingkup Materi' : 'Tambah Lingkup Materi'}
          fields={fieldsLm(!!modal.lm)}
          awal={modal.lm ? { kode_lm: modal.lm.kode_lm, nama_lingkup_materi: modal.lm.nama_lingkup_materi, urutan: String(modal.lm.urutan) } : { kode_lm: '', nama_lingkup_materi: '', urutan: '', tingkat: '' }}
          onKirim={async (n) => {
            const urutan = angka(n.urutan);
            if (modal.lm) await ubahLm(modal.lm.id, { kode_lm: String(n.kode_lm).trim(), nama_lingkup_materi: String(n.nama_lingkup_materi).trim(), ...(urutan !== undefined ? { urutan } : {}) });
            else await buatLm({ id_mata_pelajaran: idMapel, kode_lm: String(n.kode_lm).trim(), nama_lingkup_materi: String(n.nama_lingkup_materi).trim(), ...(urutan !== undefined ? { urutan } : {}), ...(n.tingkat ? { tingkat: String(n.tingkat) } : {}) });
            await segarkan();
            setModal(null);
            dialog.sukses('Lingkup materi disimpan');
          }}
          onTutup={() => setModal(null)}
        />
      )}
      {modal?.jenis === 'tp' && lmTerpilih && (
        <FormModal
          key={modal.tp?.id ?? 'baru'}
          judul={modal.tp ? 'Ubah Tujuan Pembelajaran' : `Tambah Tujuan Pembelajaran (${lmTerpilih.kode_lm})`}
          fields={fieldsTp(!!modal.tp)}
          awal={modal.tp ? { kode_tp: modal.tp.kode_tp, deskripsi_tp: modal.tp.deskripsi_tp, urutan: String(modal.tp.urutan) } : { kode_tp: '', deskripsi_tp: '', urutan: '', id_rombel: '' }}
          catatan={(n) => pratinjauKalimat(String(n.deskripsi_tp ?? ''))}
          onKirim={async (n) => {
            const urutan = angka(n.urutan);
            if (modal.tp) await ubahTp(modal.tp.id, { kode_tp: String(n.kode_tp).trim(), deskripsi_tp: String(n.deskripsi_tp).trim(), ...(urutan !== undefined ? { urutan } : {}) });
            else {
              await buatTp({
                id_mata_pelajaran: idMapel, id_lingkup_materi: lmTerpilih.id, kode_tp: String(n.kode_tp).trim(), deskripsi_tp: String(n.deskripsi_tp).trim(),
                ...(urutan !== undefined ? { urutan } : {}), id_rombel: n.id_rombel ? String(n.id_rombel) : null,
              });
            }
            await segarkan();
            setModal(null);
            dialog.sukses('Tujuan pembelajaran disimpan');
          }}
          onTutup={() => setModal(null)}
        />
      )}
    </>
  );
}
