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
import type { ApiFieldError, SuratDigitalDetail } from '@siakad/shared-types';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useMemo, useState } from 'react';
import { useDialog } from '../../../components/ui/Dialogs';
import { ApiError } from '../../../lib/api-client';
import { cariSiswa, type SiswaCari } from '../../ujian/api';
import { buatSurat, daftarTemplateSurat, ubahSurat } from '../api';
import {
  fieldManual,
  isianAwal,
  keBodyBuatSurat,
  keBodyUbahSurat,
  labelField,
  LABEL_JENIS,
  MAKS_PANJANG_ISIAN,
  validasiFormSurat,
  type FormSuratNilai,
} from '../surat';
import { kunciSurat } from './kunci';

const pesanGalat = (err: unknown): string => (err instanceof ApiError ? err.message : 'Terjadi kesalahan pada server');

/**
 * Susun surat baru (pilih template aktif, siswa opsional, isian manual) atau ubah draf (`detail` terisi: template tetap,
 * hanya siswa dan isian yang berubah). Isian otomatis (nomor, tanggal, data sekolah dan siswa) diisi server saat dirender.
 */
export function ModalFormSurat(p: { detail?: SuratDigitalDetail; onTutup: () => void; onSimpan: (id: string) => void }) {
  const dialog = useDialog();
  const qc = useQueryClient();
  const mode = p.detail ? 'ubah' : 'tambah';

  const templates = useQuery({
    queryKey: [...kunciSurat(), 'template-aktif'],
    queryFn: () => daftarTemplateSurat({ is_active: true, limit: 100 }),
  });
  const daftarTemplate = templates.data?.data ?? [];

  const [idTemplate, setIdTemplate] = useState(p.detail?.id_template ?? '');
  const [siswa, setSiswa] = useState<{ id: string; label: string } | null>(
    p.detail?.id_siswa ? { id: p.detail.id_siswa, label: p.detail.nama_siswa ?? 'Siswa terpilih' } : null,
  );
  const [kata, setKata] = useState('');
  const [kataTunda, setKataTunda] = useState('');
  const [isian, setIsian] = useState<Record<string, string>>(p.detail?.data_isian ?? {});
  const [galat, setGalat] = useState<ApiFieldError[] | null>(null);

  useEffect(() => {
    const t = setTimeout(() => setKataTunda(kata.trim()), 300);
    return () => clearTimeout(t);
  }, [kata]);

  const hasilSiswa = useQuery({
    queryKey: [...kunciSurat(), 'cari-siswa', kataTunda],
    queryFn: () => cariSiswa(kataTunda),
    enabled: kataTunda.length >= 2 && siswa === null,
  });

  const template = useMemo(() => daftarTemplate.find((t) => t.id === idTemplate) ?? null, [daftarTemplate, idTemplate]);
  // Saat ubah, template draf bisa sudah nonaktif dan tidak ada di daftar aktif: isian diambil dari data_isian yang tersimpan.
  const field = useMemo(
    () => (template ? fieldManual(template) : p.detail ? Object.keys(p.detail.data_isian) : []),
    [template, p.detail],
  );
  const isianTampil = useMemo(() => isianAwal(field, isian), [field, isian]);

  const nilai: FormSuratNilai = { id_template: idTemplate, id_siswa: siswa?.id ?? '', data_isian: isianTampil };

  const simpan = useMutation({
    mutationFn: () =>
      p.detail ? ubahSurat(p.detail.id, keBodyUbahSurat(nilai, field)) : buatSurat(keBodyBuatSurat(nilai, field)),
    onSuccess: async (res) => {
      await qc.invalidateQueries({ queryKey: kunciSurat() });
      p.onSimpan(res.data.id);
      dialog.sukses(res.message || 'Surat berhasil disimpan');
    },
    onError: (err) => {
      if (err instanceof ApiError && err.errors?.length) setGalat(err.errors);
      else dialog.gagal(pesanGalat(err));
    },
  });

  const pesan = (f: string) => galat?.find((e) => e.field === f)?.message;
  const galatLain = (galat ?? []).filter((e) => e.field !== 'id_template' && !e.field.startsWith('data_isian.'));

  function kirimForm() {
    const hasil = validasiFormSurat(nilai, field);
    setGalat(hasil.length ? hasil : null);
    if (hasil.length === 0) simpan.mutate();
  }

  return (
    <CModal visible size="lg" backdrop="static" scrollable onClose={p.onTutup}>
      <CModalHeader>
        <CModalTitle>{mode === 'tambah' ? 'Susun Surat' : 'Ubah Draf Surat'}</CModalTitle>
      </CModalHeader>
      <CModalBody>
        {templates.isError && <CAlert color="danger">{pesanGalat(templates.error)}</CAlert>}
        {galatLain.length > 0 && (
          <CAlert color="danger" className="py-2">
            {galatLain.map((e) => (
              <div key={`${e.field}-${e.message}`}>{e.message}</div>
            ))}
          </CAlert>
        )}

        <CRow className="mb-3">
          <CFormLabel htmlFor="srt-template" className="col-sm-3 col-form-label">
            Template <span className="text-danger">*</span>
          </CFormLabel>
          <CCol sm={9}>
            {mode === 'ubah' ? (
              <CFormInput id="srt-template" value={p.detail?.nama_template ?? ''} disabled readOnly />
            ) : (
              <CFormSelect
                id="srt-template"
                value={idTemplate}
                invalid={pesan('id_template') !== undefined}
                disabled={templates.isPending}
                onChange={(e) => setIdTemplate(e.target.value)}
              >
                <option value="">{templates.isPending ? 'Memuat template...' : 'Pilih template surat'}</option>
                {daftarTemplate.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.nama_template} ({LABEL_JENIS[t.jenis_surat]})
                  </option>
                ))}
              </CFormSelect>
            )}
            {pesan('id_template') && <CFormFeedback invalid className="d-block">{pesan('id_template')}</CFormFeedback>}
            {mode === 'tambah' && !templates.isPending && daftarTemplate.length === 0 && (
              <small className="text-body-secondary">Belum ada template aktif untuk unit ini.</small>
            )}
          </CCol>
        </CRow>

        <CRow className="mb-3">
          <CFormLabel htmlFor="srt-siswa" className="col-sm-3 col-form-label">
            Siswa
          </CFormLabel>
          <CCol sm={9}>
            {siswa ? (
              <div className="d-flex align-items-center gap-2">
                <CFormInput id="srt-siswa" value={siswa.label} disabled readOnly />
                <CButton size="sm" color="secondary" variant="outline" onClick={() => setSiswa(null)}>
                  Ganti
                </CButton>
              </div>
            ) : (
              <>
                <CFormInput
                  id="srt-siswa"
                  placeholder="Opsional: cari nama, NIS, atau NISN (min. 2 huruf)"
                  value={kata}
                  onChange={(e) => setKata(e.target.value)}
                />
                {kataTunda.length >= 2 && (
                  <CListGroup className="mt-1">
                    {hasilSiswa.isFetching && <CListGroupItem><CSpinner size="sm" /></CListGroupItem>}
                    {!hasilSiswa.isFetching && (hasilSiswa.data?.data ?? []).length === 0 && (
                      <CListGroupItem className="text-body-secondary">Siswa tidak ditemukan.</CListGroupItem>
                    )}
                    {(hasilSiswa.data?.data ?? []).map((s: SiswaCari) => (
                      <button
                        key={s.id}
                        type="button"
                        className="list-group-item list-group-item-action"
                        onClick={() => {
                          setSiswa({ id: s.id, label: s.nis ? `${s.nama_lengkap} (${s.nis})` : s.nama_lengkap });
                          setKata('');
                        }}
                      >
                        {s.nama_lengkap} <small className="text-body-secondary">{s.nis ?? s.nisn ?? ''}</small>
                      </button>
                    ))}
                  </CListGroup>
                )}
                <small className="text-body-secondary d-block mt-1">Nama, NIS, dan kelas siswa terisi otomatis di surat.</small>
              </>
            )}
          </CCol>
        </CRow>

        {field.length > 0 && <h6 className="mt-4 mb-3">Isian surat</h6>}
        {field.map((f) => (
          <CRow className="mb-3" key={f}>
            <CFormLabel htmlFor={`srt-isian-${f}`} className="col-sm-3 col-form-label">
              {labelField(f)}
            </CFormLabel>
            <CCol sm={9}>
              <CFormTextarea
                id={`srt-isian-${f}`}
                rows={2}
                maxLength={MAKS_PANJANG_ISIAN}
                value={isianTampil[f] ?? ''}
                invalid={pesan(`data_isian.${f}`) !== undefined}
                onChange={(e) => setIsian((s) => ({ ...s, [f]: e.target.value }))}
              />
              {pesan(`data_isian.${f}`) && <CFormFeedback invalid className="d-block">{pesan(`data_isian.${f}`)}</CFormFeedback>}
            </CCol>
          </CRow>
        ))}
        {idTemplate && field.length === 0 && (
          <p className="text-body-secondary small mb-0">Template ini tidak memerlukan isian tambahan; semuanya terisi otomatis.</p>
        )}
      </CModalBody>
      <CModalFooter>
        <CButton color="secondary" variant="outline" onClick={p.onTutup} disabled={simpan.isPending}>
          Batal
        </CButton>
        <CButton color="primary" onClick={kirimForm} disabled={simpan.isPending}>
          {simpan.isPending ? <CSpinner size="sm" /> : 'Simpan Draf'}
        </CButton>
      </CModalFooter>
    </CModal>
  );
}
