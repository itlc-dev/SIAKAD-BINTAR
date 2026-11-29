import {
  CAlert,
  CButton,
  CCol,
  CFormFeedback,
  CFormInput,
  CFormLabel,
  CFormSelect,
  CFormTextarea,
  CListGroup,
  CListGroupItem,
  CModal,
  CModalBody,
  CModalFooter,
  CModalHeader,
  CModalTitle,
  CRow,
  CSpinner,
} from '@coreui/react';
import { labelSemester, type ApiFieldError, type JenisPrestasi, type PrestasiSiswaItem, type TingkatPrestasi } from '@siakad/shared-types';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { useDialog } from '../../../components/ui/Dialogs';
import { ApiError } from '../../../lib/api-client';
import { daftarSemester } from '../../kelas/api';
import { cariSiswa } from '../../ujian/api';
import { buatPrestasi, ubahPrestasi } from '../api';
import {
  dariItemKeForm,
  formAwal,
  keBodyBuatPrestasi,
  keBodyUbahPrestasi,
  labelSiswaPrestasi,
  MAKS_KETERANGAN,
  MAKS_NAMA,
  PILIHAN_JENIS,
  PILIHAN_TINGKAT,
  validasiPrestasi,
  type FormPrestasiNilai,
} from '../prestasi';
import { kunciPrestasi } from './kunci';

const pesanGalat = (err: unknown): string => (err instanceof ApiError ? err.message : 'Terjadi kesalahan pada server');
const FIELD_FORM = new Set(['id_siswa', 'id_semester', 'jenis', 'nama', 'tingkat', 'keterangan']);

/** Catat prestasi baru (`item` kosong) atau ubah catatan yang ada (siswa tidak dapat dipindahkan). */
export function ModalFormPrestasi(p: { item?: PrestasiSiswaItem; onTutup: () => void }) {
  const dialog = useDialog();
  const qc = useQueryClient();
  const mode = p.item ? 'ubah' : 'tambah';

  const semester = useQuery({ queryKey: [...kunciPrestasi(), 'semester'], queryFn: daftarSemester });
  const daftarSem = semester.data?.data ?? [];
  const semesterAktif = daftarSem.find((s) => s.is_active)?.id ?? '';

  const [nilai, setNilai] = useState<FormPrestasiNilai>(() => (p.item ? dariItemKeForm(p.item) : formAwal()));
  const [siswaLabel, setSiswaLabel] = useState(p.item ? labelSiswaPrestasi(p.item) : '');
  const [kata, setKata] = useState('');
  const [kataTunda, setKataTunda] = useState('');
  const [galat, setGalat] = useState<ApiFieldError[] | null>(null);

  const ubah = (sebagian: Partial<FormPrestasiNilai>) => setNilai((s) => ({ ...s, ...sebagian }));

  // Semester bawaan = semester aktif, diisi sekali setelah daftar termuat dan hanya bila pengguna belum memilih.
  useEffect(() => {
    if (mode === 'tambah' && semesterAktif) setNilai((s) => (s.id_semester === '' ? { ...s, id_semester: semesterAktif } : s));
  }, [mode, semesterAktif]);

  useEffect(() => {
    const t = setTimeout(() => setKataTunda(kata.trim()), 300);
    return () => clearTimeout(t);
  }, [kata]);

  const hasilSiswa = useQuery({
    queryKey: [...kunciPrestasi(), 'cari-siswa', kataTunda],
    queryFn: () => cariSiswa(kataTunda),
    enabled: mode === 'tambah' && nilai.id_siswa === '' && kataTunda.length >= 2,
  });

  const simpan = useMutation({
    mutationFn: () => (p.item ? ubahPrestasi(p.item.id, keBodyUbahPrestasi(nilai)) : buatPrestasi(keBodyBuatPrestasi(nilai))),
    onSuccess: async (res) => {
      await qc.invalidateQueries({ queryKey: kunciPrestasi() });
      p.onTutup();
      dialog.sukses(res.message || 'Prestasi tersimpan');
    },
    onError: (err) => {
      if (err instanceof ApiError && err.errors?.length) setGalat(err.errors);
      else dialog.gagal(pesanGalat(err));
    },
  });

  const pesan = (f: string) => galat?.find((e) => e.field === f)?.message;
  const galatLain = (galat ?? []).filter((e) => !FIELD_FORM.has(e.field));

  function kirimForm() {
    const hasil = validasiPrestasi(nilai, mode);
    setGalat(hasil.length ? hasil : null);
    if (hasil.length === 0) simpan.mutate();
  }

  return (
    <CModal visible size="lg" backdrop="static" onClose={p.onTutup}>
      <CModalHeader>
        <CModalTitle>{mode === 'tambah' ? 'Catat Prestasi' : 'Ubah Prestasi'}</CModalTitle>
      </CModalHeader>
      <CModalBody>
        {galatLain.length > 0 && (
          <CAlert color="danger" className="py-2">
            {galatLain.map((e) => (
              <div key={`${e.field}-${e.message}`}>{e.message}</div>
            ))}
          </CAlert>
        )}

        <CRow className="mb-3">
          <CFormLabel htmlFor="pre-siswa" className="col-sm-3 col-form-label">
            Siswa {mode === 'tambah' && <span className="text-danger">*</span>}
          </CFormLabel>
          <CCol sm={9}>
            {nilai.id_siswa ? (
              <div className="d-flex align-items-center gap-2">
                <CFormInput id="pre-siswa" value={siswaLabel} disabled readOnly />
                {mode === 'tambah' && (
                  <CButton size="sm" color="secondary" variant="outline" onClick={() => ubah({ id_siswa: '' })}>
                    Ganti
                  </CButton>
                )}
              </div>
            ) : (
              <>
                <CFormInput
                  id="pre-siswa"
                  placeholder="Cari nama, NIS, atau NISN (min. 2 huruf)"
                  value={kata}
                  invalid={pesan('id_siswa') !== undefined}
                  onChange={(e) => setKata(e.target.value)}
                />
                {kataTunda.length >= 2 && (
                  <CListGroup className="mt-1">
                    {hasilSiswa.isFetching && (
                      <CListGroupItem>
                        <CSpinner size="sm" />
                      </CListGroupItem>
                    )}
                    {!hasilSiswa.isFetching && (hasilSiswa.data?.data ?? []).length === 0 && (
                      <CListGroupItem className="text-body-secondary">Siswa tidak ditemukan.</CListGroupItem>
                    )}
                    {(hasilSiswa.data?.data ?? []).map((s) => (
                      <button
                        key={s.id}
                        type="button"
                        className="list-group-item list-group-item-action"
                        onClick={() => {
                          ubah({ id_siswa: s.id });
                          setSiswaLabel(s.nis ? `${s.nama_lengkap} (${s.nis})` : s.nama_lengkap);
                          setKata('');
                        }}
                      >
                        {s.nama_lengkap} <small className="text-body-secondary">{s.nis ?? s.nisn ?? ''}</small>
                      </button>
                    ))}
                  </CListGroup>
                )}
              </>
            )}
            {pesan('id_siswa') && <CFormFeedback invalid className="d-block">{pesan('id_siswa')}</CFormFeedback>}
          </CCol>
        </CRow>

        <CRow className="mb-3">
          <CFormLabel htmlFor="pre-nama" className="col-sm-3 col-form-label">
            Nama prestasi <span className="text-danger">*</span>
          </CFormLabel>
          <CCol sm={9}>
            <CFormInput
              id="pre-nama"
              maxLength={MAKS_NAMA}
              placeholder="Mis. Juara 1 Olimpiade Sains Nasional Matematika"
              value={nilai.nama}
              invalid={pesan('nama') !== undefined}
              onChange={(e) => ubah({ nama: e.target.value })}
            />
            {pesan('nama') && <CFormFeedback invalid className="d-block">{pesan('nama')}</CFormFeedback>}
          </CCol>
        </CRow>

        <CRow className="mb-3">
          <CFormLabel htmlFor="pre-jenis" className="col-sm-3 col-form-label">
            Jenis
          </CFormLabel>
          <CCol sm={4}>
            <CFormSelect id="pre-jenis" value={nilai.jenis} onChange={(e) => ubah({ jenis: e.target.value as JenisPrestasi })}>
              {PILIHAN_JENIS.map((j) => (
                <option key={j.value} value={j.value}>
                  {j.label}
                </option>
              ))}
            </CFormSelect>
          </CCol>
          <CFormLabel htmlFor="pre-tingkat" className="col-sm-1 col-form-label">
            Tingkat
          </CFormLabel>
          <CCol sm={4}>
            <CFormSelect id="pre-tingkat" value={nilai.tingkat} onChange={(e) => ubah({ tingkat: e.target.value as TingkatPrestasi })}>
              {PILIHAN_TINGKAT.map((t) => (
                <option key={t.value} value={t.value}>
                  {t.label}
                </option>
              ))}
            </CFormSelect>
          </CCol>
        </CRow>

        <CRow className="mb-3">
          <CFormLabel htmlFor="pre-semester" className="col-sm-3 col-form-label">
            Semester <span className="text-danger">*</span>
          </CFormLabel>
          <CCol sm={9}>
            <CFormSelect
              id="pre-semester"
              value={nilai.id_semester}
              disabled={semester.isPending}
              invalid={pesan('id_semester') !== undefined}
              onChange={(e) => ubah({ id_semester: e.target.value })}
            >
              <option value="">{semester.isPending ? 'Memuat semester...' : 'Pilih semester'}</option>
              {daftarSem.map((s) => (
                <option key={s.id} value={s.id}>
                  {labelSemester(s)}
                  {s.is_active ? ' (aktif)' : ''}
                </option>
              ))}
            </CFormSelect>
            {pesan('id_semester') && <CFormFeedback invalid className="d-block">{pesan('id_semester')}</CFormFeedback>}
            {semester.isError && <small className="text-danger d-block">{pesanGalat(semester.error)}</small>}
          </CCol>
        </CRow>

        <CRow>
          <CFormLabel htmlFor="pre-keterangan" className="col-sm-3 col-form-label">
            Keterangan
          </CFormLabel>
          <CCol sm={9}>
            <CFormTextarea
              id="pre-keterangan"
              rows={3}
              maxLength={MAKS_KETERANGAN}
              placeholder="Opsional: penyelenggara, peringkat, tanggal, dan sebagainya"
              value={nilai.keterangan}
              invalid={pesan('keterangan') !== undefined}
              onChange={(e) => ubah({ keterangan: e.target.value })}
            />
            {pesan('keterangan') && <CFormFeedback invalid className="d-block">{pesan('keterangan')}</CFormFeedback>}
          </CCol>
        </CRow>
      </CModalBody>
      <CModalFooter>
        <CButton color="secondary" variant="outline" onClick={p.onTutup} disabled={simpan.isPending}>
          Batal
        </CButton>
        <CButton color="primary" onClick={kirimForm} disabled={simpan.isPending}>
          {simpan.isPending ? <CSpinner size="sm" /> : 'Simpan'}
        </CButton>
      </CModalFooter>
    </CModal>
  );
}
