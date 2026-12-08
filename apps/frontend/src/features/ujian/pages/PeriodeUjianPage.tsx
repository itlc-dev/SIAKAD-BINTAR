import { CAlert, CBadge, CButton, CCard, CCardBody, CFormFeedback, CFormInput, CFormLabel, CFormSelect, CModal, CModalBody, CModalFooter, CModalHeader, CModalTitle, CSpinner, CTable } from '@coreui/react';
import { JENIS_UJIAN_LIST, labelSemester, type ApiFieldError, type PeriodeUjianBaris } from '@siakad/shared-types';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { host } from '../../../app/host';
import { useDialog } from '../../../components/ui/Dialogs';
import { ApiError } from '../../../lib/api-client';
import { tanggalIndonesia } from '../../../lib/format';
import { daftarSemester } from '../../kelas/api';
import { buatPeriodeUjian, daftarPeriodeUjian, hapusPeriodeUjian, ubahPeriodeUjian } from '../api';
import { AlurKesiapanUjian } from '../components/AlurKesiapanUjian';
import { bodyBuat, bodyUbah, formDari, formKosong, NAMA_JENIS_UJIAN, peringatanAktifBersamaan, periksaFormPeriode, ringkasKartu, TEKS_KONFIRMASI_AKTIVASI, type FormPeriode } from '../periode';
import { labelStatusPenempatan } from '../ujian';

const pesanGalat = (e: unknown) => (e instanceof ApiError ? e.message : 'Terjadi kesalahan pada server');
const WARNA_PENEMPATAN = { BELUM: 'secondary', DRAFT: 'warning', DIUMUMKAN: 'success' } as const;

interface FormState extends FormPeriode { id: string | null }

/**
 * ADM-37 Periode Ujian (AJ). Tambah dan ubah periode (PTS, PAS, ...), serta mengaktifkannya. Mengaktifkan periode, atau mengubah tanggal
 * mulai periode yang aktif, menghitung ulang status kartu seluruh siswa aktif dari tunggakan SPP sampai tanggal mulai. Memperpanjang tanggal
 * selesai tidak mengubah status kartu, tetapi melonggarkan batas hari dispensasi (KSR-03 dibatasi akhir periode).
 */
export function PeriodeUjianPage() {
  const dialog = useDialog();
  const qc = useQueryClient();
  const [params] = useSearchParams();
  const jenjang = host.jenjang ?? 'YAYASAN';
  const [form, setForm] = useState<FormState | null>(null);
  const [galat, setGalat] = useState<ApiFieldError[]>([]);
  const [tanpaUbah, setTanpaUbah] = useState(false);

  const periodeQ = useQuery({ queryKey: [jenjang, 'ujian', 'periode'], queryFn: daftarPeriodeUjian });
  const semesterQ = useQuery({ queryKey: [jenjang, 'ujian', 'semester'], queryFn: daftarSemester });
  const daftar = periodeQ.data?.data ?? [];
  const paramPeriode = params.get('id_periode') ?? '';
  const periodeFokus = daftar.find((p) => p.id === paramPeriode) ?? daftar.find((p) => p.is_active) ?? daftar[0] ?? null;
  const semuaSemester = semesterQ.data?.data ?? [];
  // BUG-064: periode baru hanya untuk tahun ajaran yang sedang aktif; semester aktif menunjuk tahun ajarannya.
  const idTahunAktif = semuaSemester.find((s) => s.is_active)?.id_tahun_ajaran;
  const semester = idTahunAktif ? semuaSemester.filter((s) => s.id_tahun_ajaran === idTahunAktif).sort((a, b) => a.semester_ke - b.semester_ke) : semuaSemester;
  const peringatan = peringatanAktifBersamaan(daftar);
  const lama = form?.id ? daftar.find((p) => p.id === form.id) : undefined;
  const semesterForm = form ? semuaSemester.find((s) => s.id === form.id_semester) : undefined;
  const pesan = (field: string) => galat.find((g) => g.field === field)?.message;

  const segarkan = () => qc.invalidateQueries({ queryKey: [jenjang, 'ujian'] });
  const tangani = (e: unknown) => (e instanceof ApiError && e.errors ? setGalat(e.errors) : dialog.gagal(pesanGalat(e)));

  const simpan = useMutation({
    mutationFn: (f: FormState) => (f.id && lama ? ubahPeriodeUjian(f.id, bodyUbah(f, lama)) : buatPeriodeUjian(bodyBuat(f))),
    onSuccess: async (r) => {
      setForm(null);
      await segarkan();
      dialog.sukses(r.message);
    },
    onError: tangani,
  });

  const ganti = useMutation({
    mutationFn: ({ id, aktif }: { id: string; aktif: boolean }) => ubahPeriodeUjian(id, { is_active: aktif }),
    onSuccess: async (r) => {
      await segarkan();
      const lain = r.data.aktif_bersamaan > 0 ? ` Ada ${r.data.aktif_bersamaan} periode lain yang juga aktif.` : '';
      dialog.sukses(`${r.message}.${lain}`.replace('..', '.'));
    },
    onError: (e) => dialog.gagal(pesanGalat(e)),
  });

  const hapus = useMutation({
    mutationFn: (id: string) => hapusPeriodeUjian(id),
    onSuccess: async (r) => {
      await segarkan();
      dialog.sukses(r.message);
    },
    onError: (e) => dialog.gagal(pesanGalat(e)),
  });

  async function klikHapus(p: PeriodeUjianBaris) {
    const ya = await dialog.konfirmasi({ pesan: `Hapus periode ${p.jenis_ujian} ${labelSemester(p)}? Periode yang sudah punya sesi, ruang, jadwal, peserta, atau dispensasi tidak bisa dihapus.`, tombol: 'Ya, Hapus!' });
    if (ya) hapus.mutate(p.id);
  }

  function buka(p?: PeriodeUjianBaris) {
    setGalat([]);
    setTanpaUbah(false);
    setForm(p ? { id: p.id, ...formDari(p) } : { id: null, ...formKosong() });
  }

  function ubahForm(patch: Partial<FormState>) {
    setTanpaUbah(false);
    setForm((f) => (f ? { ...f, ...patch } : f));
  }

  async function klikSimpan() {
    if (!form) return;
    setTanpaUbah(false);
    const g = periksaFormPeriode(form, form.id === null, semesterForm);
    setGalat(g);
    if (g.length) return;
    if (form.id && lama && Object.keys(bodyUbah(form, lama)).length === 0) {
      setTanpaUbah(true);
      return;
    }
    // Mengubah tanggal mulai periode aktif menghitung ulang status kartu: minta konfirmasi dulu.
    if (lama?.is_active && form.tgl_mulai !== lama.tgl_mulai) {
      const ya = await dialog.konfirmasi({
        pesan: `Tanggal mulai periode yang sedang aktif diubah. ${TEKS_KONFIRMASI_AKTIVASI} Siswa yang dianggap menunggak bisa berubah.`,
        tombol: 'Ya, Simpan dan Hitung Ulang!',
      });
      if (!ya) return;
    }
    simpan.mutate(form);
  }

  async function klikAktif(p: PeriodeUjianBaris) {
    if (p.is_active) {
      const ya = await dialog.konfirmasi({ pesan: `Nonaktifkan periode ${p.jenis_ujian}? Kartu ujian dan dispensasi bawaan tidak lagi mengikuti periode ini.`, tombol: 'Ya, Nonaktifkan!' });
      if (ya) ganti.mutate({ id: p.id, aktif: false });
      return;
    }
    const ya = await dialog.konfirmasi({ pesan: `Aktifkan periode ${p.jenis_ujian} (${tanggalIndonesia(p.tgl_mulai)}). ${TEKS_KONFIRMASI_AKTIVASI}`, tombol: 'Ya, Aktifkan!' });
    if (ya) ganti.mutate({ id: p.id, aktif: true });
  }

  const tutup = () => (simpan.isPending ? undefined : setForm(null));

  return (
    <>
      <div className="d-flex justify-content-between align-items-center mb-3">
        <h4 className="mb-0">Periode Ujian</h4>
        <CButton color="primary" onClick={() => buka()}>Tambah Periode</CButton>
      </div>

      {periodeQ.isSuccess && (
        <AlurKesiapanUjian periode={periodeFokus} tahapAktif="periode" />
      )}

      {peringatan && <CAlert color="warning">{peringatan}</CAlert>}
      {periodeQ.isLoading && <CSpinner size="sm" />}
      {periodeQ.isError && <CAlert color="danger">{pesanGalat(periodeQ.error)}</CAlert>}

      {periodeQ.isSuccess && (
        <CCard>
          <CCardBody>
            {daftar.length === 0 ? (
              <div className="text-body-secondary">Belum ada periode ujian. Klik Tambah Periode.</div>
            ) : (
              <CTable small responsive hover className="mb-0 align-middle">
                <thead>
                  <tr><th>Semester</th><th>Jenis</th><th>Tanggal</th><th>Status</th><th>Penempatan</th><th>Kartu siswa</th><th /></tr>
                </thead>
                <tbody>
                  {daftar.map((p) => {
                    const ringkas = ringkasKartu(p.kartu);
                    return (
                      <tr key={p.id}>
                        <td>{labelSemester(p)}</td>
                        <td className="fw-semibold">{p.jenis_ujian}</td>
                        <td>{tanggalIndonesia(p.tgl_mulai)} - {tanggalIndonesia(p.tgl_selesai)}</td>
                        <td><CBadge color={p.is_active ? 'success' : 'secondary'}>{p.is_active ? 'Aktif' : 'Tidak aktif'}</CBadge></td>
                        <td>
                          <CBadge color={WARNA_PENEMPATAN[p.status_penempatan]}>{labelStatusPenempatan(p.status_penempatan)}</CBadge>
                          <div className="small text-body-secondary">{p.jumlah_jadwal} jadwal</div>
                        </td>
                        <td className="small">{ringkas ?? <span className="text-body-secondary">Belum dihitung (aktifkan periode)</span>}</td>
                        <td className="text-end text-nowrap">
                          <Link
                            to={`/admin/ujian/penempatan?id_periode=${encodeURIComponent(p.id)}&tab=sesi`}
                            className="btn btn-sm btn-outline-info me-1"
                          >
                            Jadwal &amp; Penempatan
                          </Link>
                          <CButton size="sm" color="secondary" variant="outline" className="me-1" onClick={() => buka(p)}>Ubah</CButton>
                          <CButton size="sm" color={p.is_active ? 'warning' : 'primary'} variant="outline" className="me-1" disabled={ganti.isPending} onClick={() => void klikAktif(p)}>
                            {p.is_active ? 'Nonaktifkan' : 'Aktifkan'}
                          </CButton>
                          <CButton size="sm" color="danger" variant="outline" disabled={hapus.isPending || p.is_active || p.terkunci} title={p.is_active ? 'Nonaktifkan dulu' : p.terkunci ? 'Sudah punya jadwal atau penempatan' : undefined}
                            onClick={() => void klikHapus(p)}>
                            Hapus
                          </CButton>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </CTable>
            )}
            <div className="small text-body-secondary mt-3">
              Periode baru belum siap dipakai mencetak kartu sampai sesi, ruang, jadwal ujian, dan penempatan peserta dibuat dan diumumkan melalui tombol <b>Jadwal &amp; Penempatan</b>.
            </div>
          </CCardBody>
        </CCard>
      )}

      <CModal visible={form !== null} onClose={tutup} alignment="center">
        <CModalHeader><CModalTitle>{form?.id ? 'Ubah' : 'Tambah'} Periode Ujian</CModalTitle></CModalHeader>
        {form && (
          <CModalBody>
            <CFormLabel htmlFor="periode-semester">Semester <span className="text-danger">*</span></CFormLabel>
            <CFormSelect id="periode-semester" value={form.id_semester} disabled={form.id !== null} invalid={!!pesan('id_semester')} className="mb-1"
              onChange={(e) => ubahForm({ id_semester: e.target.value })}>
              <option value="">Pilih semester…</option>
              {semester.map((s) => <option key={s.id} value={s.id}>{labelSemester(s)}</option>)}
            </CFormSelect>
            {pesan('id_semester') && <CFormFeedback invalid className="d-block mb-2">{pesan('id_semester')}</CFormFeedback>}
            {form.id !== null && <div className="small text-body-secondary mb-2">Semester tidak bisa dipindah. Buat periode baru bila perlu.</div>}

            <CFormLabel htmlFor="periode-jenis" className="mt-2">Jenis ujian <span className="text-danger">*</span></CFormLabel>
            <CFormSelect id="periode-jenis" value={form.jenis_ujian} disabled={lama?.terkunci} invalid={!!pesan('jenis_ujian')}
              onChange={(e) => ubahForm({ jenis_ujian: e.target.value as FormPeriode['jenis_ujian'] })}>
              <option value="">Pilih jenis ujian…</option>
              {JENIS_UJIAN_LIST.map((j) => <option key={j} value={j}>{NAMA_JENIS_UJIAN[j]}</option>)}
            </CFormSelect>
            <div className="small text-body-secondary">{lama?.terkunci ? 'Jenis ujian terkunci karena penempatan peserta atau jadwal ujian sudah dibuat.' : 'Dalam satu semester PTS harus selesai sebelum PAS mulai.'}</div>
            {pesan('jenis_ujian') && <CFormFeedback invalid className="d-block">{pesan('jenis_ujian')}</CFormFeedback>}

            <div className="d-flex gap-2 mt-3">
              <div className="flex-fill">
                <CFormLabel htmlFor="periode-mulai">Tanggal mulai <span className="text-danger">*</span></CFormLabel>
                <CFormInput id="periode-mulai" type="date" value={form.tgl_mulai} min={semesterForm?.tgl_mulai} max={semesterForm?.tgl_selesai} invalid={!!pesan('tgl_mulai')} onChange={(e) => ubahForm({ tgl_mulai: e.target.value })} />
                {pesan('tgl_mulai') && <CFormFeedback invalid className="d-block">{pesan('tgl_mulai')}</CFormFeedback>}
              </div>
              <div className="flex-fill">
                <CFormLabel htmlFor="periode-selesai">Tanggal selesai <span className="text-danger">*</span></CFormLabel>
                <CFormInput id="periode-selesai" type="date" value={form.tgl_selesai} min={form.tgl_mulai || semesterForm?.tgl_mulai} max={semesterForm?.tgl_selesai} invalid={!!pesan('tgl_selesai')} onChange={(e) => ubahForm({ tgl_selesai: e.target.value })} />
                {pesan('tgl_selesai') && <CFormFeedback invalid className="d-block">{pesan('tgl_selesai')}</CFormFeedback>}
              </div>
            </div>
            <div className="small text-body-secondary mt-3">
              Tunggakan = sisa tagihan SPP yang jatuh tempo sampai <b>tanggal mulai</b>, termasuk semester lalu. Mengubah tanggal mulai mengubah siapa yang
              dianggap menunggak. Tanggal selesai membatasi lama dispensasi kartu.
            </div>
            {tanpaUbah && <CAlert color="info" className="mt-3 mb-0 py-2">Tidak ada perubahan.</CAlert>}
            {galat.some((g) => !['id_semester', 'jenis_ujian', 'tgl_mulai', 'tgl_selesai'].includes(g.field)) && (
              <CAlert color="danger" className="mt-3 mb-0 py-2">{galat.filter((g) => !['id_semester', 'jenis_ujian', 'tgl_mulai', 'tgl_selesai'].includes(g.field)).map((g) => g.message).join('. ')}</CAlert>
            )}
          </CModalBody>
        )}
        <CModalFooter>
          <CButton color="secondary" variant="outline" onClick={tutup}>Batal</CButton>
          <CButton color="primary" disabled={simpan.isPending} onClick={() => void klikSimpan()}>
            {simpan.isPending ? <CSpinner size="sm" /> : 'Simpan'}
          </CButton>
        </CModalFooter>
      </CModal>
    </>
  );
}
