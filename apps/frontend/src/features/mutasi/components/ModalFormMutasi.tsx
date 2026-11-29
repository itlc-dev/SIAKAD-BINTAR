import {
  CAlert,
  CButton,
  CCol,
  CFormCheck,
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
import { labelSemester, type ApiFieldError, type JenisMutasi, type MutasiSiswa, type StatusMutasiKeluar } from '@siakad/shared-types';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { host } from '../../../app/host';
import { useDialog } from '../../../components/ui/Dialogs';
import { FormBuilder, validasi, type FieldDef, type NilaiForm } from '../../../components/ui/FormBuilder';
import { ApiError } from '../../../lib/api-client';
import { hariIni } from '../../../lib/format';
import { daftarSemester } from '../../kelas/api';
import { AGAMA, JENIS_KELAMIN, opsi } from '../../master/tipe';
import { periksaSiswa } from '../../siswa/payload';
import { cariSiswa } from '../../ujian/api';
import { catatMutasi, ubahMutasi } from '../api';
import {
  dariMutasiKeForm,
  formAwal,
  keBodyMutasi,
  keBodyUbahMutasi,
  MAKS_ALASAN,
  MAKS_NO_SURAT,
  MAKS_SEKOLAH,
  PILIHAN_JENIS,
  PILIHAN_STATUS_KELUAR,
  validasiMutasi,
  type FormMutasiNilai,
  type SumberSiswa,
} from '../mutasi';
import { kunciMutasi } from './kunci';

const pesanGalat = (err: unknown): string => (err instanceof ApiError ? err.message : 'Terjadi kesalahan pada server');

/** Biodata siswa baru (mutasi MASUK): sama dengan form Tambah Siswa (ADM-06), tanpa orang tua. */
const FIELD_SISWA_BARU: FieldDef[] = [
  { nama: 'nisn', label: 'NISN', wajib: true, maxLength: 10 },
  { nama: 'nis', label: 'NIS', wajib: true, maxLength: 20 },
  { nama: 'nama_lengkap', label: 'Nama Lengkap', wajib: true, maxLength: 150 },
  { nama: 'tempat_lahir', label: 'Tempat Lahir', maxLength: 100 },
  { nama: 'tanggal_lahir', label: 'Tanggal Lahir', tipe: 'date', wajib: true },
  { nama: 'jenis_kelamin', label: 'Jenis Kelamin', tipe: 'select', wajib: true, pilihan: JENIS_KELAMIN.map((j) => ({ ...j })) },
  { nama: 'agama', label: 'Agama', tipe: 'select', pilihan: opsi(AGAMA) },
  { nama: 'alamat', label: 'Alamat', tipe: 'textarea', maxLength: 500 },
  { nama: 'no_hp', label: 'No HP', maxLength: 20 },
  { nama: 'email', label: 'Email', maxLength: 150 },
  { nama: 'tahun_masuk', label: 'Tahun Masuk', tipe: 'number', min: 2000, max: 2100 },
];

const FIELD_FORM = new Set(['id_siswa', 'tanggal', 'sekolah_asal_tujuan', 'alasan', 'no_surat', 'id_semester', 'status_keluar']);
const AWALAN_SISWA_BARU = 'siswa_baru.';

/**
 * Catat mutasi baru (`mutasi` kosong) atau ubah metadata catatan yang ada (jenis dan siswa tidak berubah).
 * KELUAR: pilih siswa aktif + status akhir. MASUK: pilih siswa yang sudah terdaftar atau isi biodata siswa baru.
 */
export function ModalFormMutasi(p: { mutasi?: MutasiSiswa; onTutup: () => void }) {
  const dialog = useDialog();
  const qc = useQueryClient();
  const mode = p.mutasi ? 'ubah' : 'tambah';

  const [nilai, setNilai] = useState<FormMutasiNilai>(() => (p.mutasi ? dariMutasiKeForm(p.mutasi) : formAwal(hariIni())));
  const [galat, setGalat] = useState<ApiFieldError[] | null>(null);
  const [siswaLabel, setSiswaLabel] = useState(p.mutasi ? `${p.mutasi.siswa.nama_lengkap} (${p.mutasi.siswa.nis})` : '');
  const [kata, setKata] = useState('');
  const [kataTunda, setKataTunda] = useState('');

  const ubah = (sebagian: Partial<FormMutasiNilai>) => setNilai((s) => ({ ...s, ...sebagian }));

  useEffect(() => {
    const t = setTimeout(() => setKataTunda(kata.trim()), 300);
    return () => clearTimeout(t);
  }, [kata]);

  const perluSiswaLama = mode === 'tambah' && (nilai.jenis === 'KELUAR' || nilai.sumber === 'LAMA');
  const hasilSiswa = useQuery({
    queryKey: [...kunciMutasi(), 'cari-siswa', kataTunda],
    queryFn: () => cariSiswa(kataTunda),
    enabled: perluSiswaLama && nilai.id_siswa === '' && kataTunda.length >= 2,
  });
  // Semester bersifat opsional (kosong = semester aktif): bila daftar gagal dimuat, pilihan disembunyikan, bukan memblokir form.
  const semester = useQuery({ queryKey: [...kunciMutasi(), 'semester'], queryFn: daftarSemester, retry: false });

  const simpan = useMutation({
    mutationFn: () => (p.mutasi ? ubahMutasi(p.mutasi.id, keBodyUbahMutasi(nilai)) : catatMutasi(keBodyMutasi(nilai))),
    onSuccess: async (res) => {
      await qc.invalidateQueries({ queryKey: kunciMutasi() });
      // Status siswa dan penempatan berubah: daftar siswa dan rombel perlu dimuat ulang.
      await qc.invalidateQueries({ queryKey: [host.jenjang ?? 'YAYASAN', 'siswa'] });
      await qc.invalidateQueries({ queryKey: [host.jenjang ?? 'YAYASAN', 'rombel'] });
      p.onTutup();
      dialog.sukses(res.message || 'Mutasi siswa tersimpan');
    },
    onError: (err) => {
      if (err instanceof ApiError && err.errors?.length) setGalat(err.errors);
      else dialog.gagal(pesanGalat(err));
    },
  });

  const pesan = (f: string) => galat?.find((e) => e.field === f)?.message;
  const galatSiswaBaru = (galat ?? []).map((e) => (e.field.startsWith(AWALAN_SISWA_BARU) ? { ...e, field: e.field.slice(AWALAN_SISWA_BARU.length) } : e));
  const siswaBaruAktif = mode === 'tambah' && nilai.jenis === 'MASUK' && nilai.sumber === 'BARU';
  const galatLain = (galat ?? []).filter((e) => !FIELD_FORM.has(e.field) && !(siswaBaruAktif && e.field.startsWith(AWALAN_SISWA_BARU)));

  function kirimForm() {
    const hasil = validasiMutasi(nilai, mode);
    if (siswaBaruAktif) {
      const biodata = [...validasi(FIELD_SISWA_BARU, nilai.siswa_baru), ...periksaSiswa(nilai.siswa_baru, hariIni(), host.jenjang ?? undefined)];
      hasil.push(...biodata.map((e) => ({ ...e, field: `${AWALAN_SISWA_BARU}${e.field}` })));
    }
    setGalat(hasil.length ? hasil : null);
    if (hasil.length === 0) simpan.mutate();
  }

  return (
    <CModal visible size="lg" backdrop="static" scrollable onClose={p.onTutup}>
      <CModalHeader>
        <CModalTitle>{mode === 'tambah' ? 'Catat Mutasi Siswa' : 'Ubah Catatan Mutasi'}</CModalTitle>
      </CModalHeader>
      <CModalBody>
        {mode === 'ubah' && (
          <CAlert color="info" className="py-2 small">
            Hanya keterangan yang dapat diubah. Jenis mutasi dan siswa tetap; salah catat? Hapus catatan lalu catat ulang.
          </CAlert>
        )}
        {galatLain.length > 0 && (
          <CAlert color="danger" className="py-2">
            {galatLain.map((e) => (
              <div key={`${e.field}-${e.message}`}>{e.message}</div>
            ))}
          </CAlert>
        )}

        {mode === 'tambah' && (
          <CRow className="mb-3">
            <CFormLabel className="col-sm-3 col-form-label">Jenis mutasi</CFormLabel>
            <CCol sm={9} className="d-flex align-items-center gap-4">
              {PILIHAN_JENIS.map((j) => (
                <CFormCheck
                  key={j.value}
                  type="radio"
                  name="mut-jenis"
                  id={`mut-jenis-${j.value}`}
                  label={j.value === 'MASUK' ? 'Masuk (siswa pindahan)' : 'Keluar (pindah / berhenti)'}
                  checked={nilai.jenis === j.value}
                  onChange={() => ubah({ jenis: j.value as JenisMutasi, id_siswa: '' })}
                />
              ))}
            </CCol>
          </CRow>
        )}

        {mode === 'tambah' && nilai.jenis === 'MASUK' && (
          <CRow className="mb-3">
            <CFormLabel className="col-sm-3 col-form-label">Siswa</CFormLabel>
            <CCol sm={9} className="d-flex align-items-center gap-4">
              <CFormCheck
                type="radio"
                name="mut-sumber"
                id="mut-sumber-baru"
                label="Siswa baru (isi biodata)"
                checked={nilai.sumber === 'BARU'}
                onChange={() => ubah({ sumber: 'BARU' as SumberSiswa, id_siswa: '' })}
              />
              <CFormCheck
                type="radio"
                name="mut-sumber"
                id="mut-sumber-lama"
                label="Sudah terdaftar (aktifkan kembali)"
                checked={nilai.sumber === 'LAMA'}
                onChange={() => ubah({ sumber: 'LAMA' as SumberSiswa, id_siswa: '' })}
              />
            </CCol>
          </CRow>
        )}

        {(perluSiswaLama || mode === 'ubah') && (
          <CRow className="mb-3">
            <CFormLabel htmlFor="mut-siswa" className="col-sm-3 col-form-label">
              {mode === 'tambah' ? 'Cari siswa' : 'Siswa'} {mode === 'tambah' && <span className="text-danger">*</span>}
            </CFormLabel>
            <CCol sm={9}>
              {nilai.id_siswa ? (
                <div className="d-flex align-items-center gap-2">
                  <CFormInput id="mut-siswa" value={siswaLabel} disabled readOnly />
                  {mode === 'tambah' && (
                    <CButton size="sm" color="secondary" variant="outline" onClick={() => ubah({ id_siswa: '' })}>
                      Ganti
                    </CButton>
                  )}
                </div>
              ) : (
                <>
                  <CFormInput
                    id="mut-siswa"
                    placeholder="Nama, NIS, atau NISN (min. 2 huruf)"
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
                            setSiswaLabel(`${s.nama_lengkap} (${s.nis ?? s.nisn ?? '-'})`);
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
              {mode === 'tambah' && nilai.jenis === 'KELUAR' && (
                <small className="text-body-secondary d-block mt-1">Hanya siswa berstatus aktif yang dapat dimutasi keluar.</small>
              )}
            </CCol>
          </CRow>
        )}

        {siswaBaruAktif && (
          <div className="border rounded p-3 mb-3">
            <h6 className="mb-3">Biodata siswa baru</h6>
            <FormBuilder
              fields={FIELD_SISWA_BARU}
              nilai={nilai.siswa_baru}
              errors={galatSiswaBaru}
              onUbah={(nama, v) => setNilai((s) => ({ ...s, siswa_baru: { ...s.siswa_baru, [nama]: v } as NilaiForm }))}
            />
            <small className="text-body-secondary">Akun siswa dibuat otomatis (NISN sebagai username). Data orang tua dilengkapi dari menu Siswa.</small>
          </div>
        )}

        {mode === 'tambah' && nilai.jenis === 'KELUAR' && (
          <CRow className="mb-3">
            <CFormLabel htmlFor="mut-status" className="col-sm-3 col-form-label">
              Status akhir
            </CFormLabel>
            <CCol sm={9}>
              <CFormSelect id="mut-status" value={nilai.status_keluar} onChange={(e) => ubah({ status_keluar: e.target.value as StatusMutasiKeluar })}>
                {PILIHAN_STATUS_KELUAR.map((s) => (
                  <option key={s.value} value={s.value}>
                    {s.label}
                  </option>
                ))}
              </CFormSelect>
            </CCol>
          </CRow>
        )}

        <CRow className="mb-3">
          <CFormLabel htmlFor="mut-tanggal" className="col-sm-3 col-form-label">
            Tanggal efektif <span className="text-danger">*</span>
          </CFormLabel>
          <CCol sm={4}>
            <CFormInput id="mut-tanggal" type="date" value={nilai.tanggal} invalid={pesan('tanggal') !== undefined} onChange={(e) => ubah({ tanggal: e.target.value })} />
            {pesan('tanggal') && <CFormFeedback invalid className="d-block">{pesan('tanggal')}</CFormFeedback>}
          </CCol>
          {!semester.isError && (
            <>
              <CFormLabel htmlFor="mut-semester" className="col-sm-1 col-form-label">
                Semester
              </CFormLabel>
              <CCol sm={4}>
                <CFormSelect id="mut-semester" value={nilai.id_semester} disabled={semester.isPending} onChange={(e) => ubah({ id_semester: e.target.value })}>
                  <option value="">Semester aktif</option>
                  {(semester.data?.data ?? []).map((s) => (
                    <option key={s.id} value={s.id}>
                      {labelSemester(s)}
                      {s.is_active ? ' (aktif)' : ''}
                    </option>
                  ))}
                </CFormSelect>
              </CCol>
            </>
          )}
        </CRow>

        <CRow className="mb-3">
          <CFormLabel htmlFor="mut-sekolah" className="col-sm-3 col-form-label">
            {nilai.jenis === 'MASUK' ? 'Sekolah asal' : 'Sekolah tujuan'}
          </CFormLabel>
          <CCol sm={9}>
            <CFormInput
              id="mut-sekolah"
              maxLength={MAKS_SEKOLAH}
              placeholder={nilai.jenis === 'KELUAR' ? 'Opsional; bila diisi, status akhir bawaannya "pindah"' : 'Opsional'}
              value={nilai.sekolah_asal_tujuan}
              invalid={pesan('sekolah_asal_tujuan') !== undefined}
              onChange={(e) => ubah({ sekolah_asal_tujuan: e.target.value })}
            />
            {pesan('sekolah_asal_tujuan') && <CFormFeedback invalid className="d-block">{pesan('sekolah_asal_tujuan')}</CFormFeedback>}
          </CCol>
        </CRow>

        <CRow className="mb-3">
          <CFormLabel htmlFor="mut-alasan" className="col-sm-3 col-form-label">
            Alasan
          </CFormLabel>
          <CCol sm={9}>
            <CFormTextarea id="mut-alasan" rows={3} maxLength={MAKS_ALASAN} value={nilai.alasan} invalid={pesan('alasan') !== undefined} onChange={(e) => ubah({ alasan: e.target.value })} />
            {pesan('alasan') && <CFormFeedback invalid className="d-block">{pesan('alasan')}</CFormFeedback>}
          </CCol>
        </CRow>

        <CRow>
          <CFormLabel htmlFor="mut-surat" className="col-sm-3 col-form-label">
            Nomor surat
          </CFormLabel>
          <CCol sm={9}>
            <CFormInput id="mut-surat" maxLength={MAKS_NO_SURAT} placeholder="Opsional, mis. 012/YPBT/MUT/2026" value={nilai.no_surat} invalid={pesan('no_surat') !== undefined} onChange={(e) => ubah({ no_surat: e.target.value })} />
            {pesan('no_surat') && <CFormFeedback invalid className="d-block">{pesan('no_surat')}</CFormFeedback>}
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
