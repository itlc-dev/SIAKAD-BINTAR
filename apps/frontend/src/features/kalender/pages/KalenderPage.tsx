import {
  CAlert,
  CBadge,
  CButton,
  CCol,
  CFormFeedback,
  CFormInput,
  CFormLabel,
  CFormSelect,
  CFormTextarea,
  CModal,
  CModalBody,
  CModalFooter,
  CModalHeader,
  CModalTitle,
  CRow,
  CSpinner,
} from '@coreui/react';
import { JENJANG_LIST, type AgendaKalender, type ApiFieldError } from '@siakad/shared-types';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { host } from '../../../app/host';
import { useDialog } from '../../../components/ui/Dialogs';
import { PanelCard } from '../../../components/ui/PanelCard';
import { hasRole } from '../../../lib/access';
import { ApiError } from '../../../lib/api-client';
import { hariIni, tanggalIndonesia } from '../../../lib/format';
import { useSesi } from '../../auth/sesi';
import { buatAgenda, daftarAgenda, hapusAgenda, ubahAgenda } from '../api';
import {
  adalahLibur,
  agendaPadaTanggal,
  bangunGridBulan,
  bulanSekarang,
  dariAgendaKeForm,
  formAwal,
  geserBulan,
  keBodyBuat,
  keBodyUbah,
  labelBulan,
  labelCakupan,
  labelRentang,
  LABEL_JENIS,
  MAKS_DESKRIPSI,
  MAKS_JUDUL,
  NAMA_HARI_SINGKAT,
  PILIHAN_JENIS,
  validasiForm,
  WARNA_JENIS,
  type FormAgendaNilai,
} from '../kalender';

const pesanGalat = (err: unknown): string => (err instanceof ApiError ? err.message : 'Terjadi kesalahan pada server');

/** Peran yang boleh mengelola, sama dengan `@Roles(...)` POST/PATCH/DELETE `/kalender` di backend. */
const PERAN_KELOLA = ['SUPER_ADMIN', 'YAYASAN', 'ADMIN_JENJANG', 'WAKIL_KEPALA_SEKOLAH'] as const;
const MAKS_CHIP_PER_SEL = 2;
/** Backend membatasi `limit` 100; satu bulan jarang melampauinya. */
const LIMIT_BULAN = 100;

const kunciQuery = () => [host.jenjang ?? 'YAYASAN', 'kalender'] as const;

/**
 * Kalender Akademik (R10 / N9, F3-12).
 * Semua user login melihat grid bulanan; agenda `LIBUR` dan hari Minggu ditandai merah. Pengelola (admin unit, WKS,
 * SUPER_ADMIN di Portal Yayasan) menambah, mengubah, dan menghapus agenda. Penyaringan jenjang dilakukan server.
 */
export function KalenderPage() {
  const dialog = useDialog();
  const qc = useQueryClient();
  const me = useSesi((s) => s.me);
  const bolehKelola = me !== null && hasRole(me, [...PERAN_KELOLA], host.jenjang);
  const superAdmin = me !== null && hasRole(me, ['SUPER_ADMIN'], host.jenjang);
  const yayasan = me !== null && hasRole(me, ['YAYASAN'], null);

  const [bulan, setBulan] = useState(() => bulanSekarang());
  const [tanggalDipilih, setTanggalDipilih] = useState<string | null>(null);
  const [formState, setFormState] = useState<{ mode: 'tambah' | 'ubah'; agenda?: AgendaKalender; tanggal?: string } | null>(null);

  const query = useQuery({
    queryKey: [...kunciQuery(), bulan],
    queryFn: () => daftarAgenda({ bulan, limit: LIMIT_BULAN, ...(host.jenjang ? { jenjang: host.jenjang } : {}) }),
  });
  const agenda = query.data?.data ?? [];
  const grid = bangunGridBulan(bulan);
  const hariIniStr = hariIni();

  const hapusMut = useMutation({
    mutationFn: (id: string) => hapusAgenda(id),
    onSuccess: async (res) => {
      await qc.invalidateQueries({ queryKey: kunciQuery() });
      dialog.sukses(res.message || 'Agenda berhasil dihapus');
    },
    onError: (err) => dialog.gagal(pesanGalat(err)),
  });

  /** Admin unit mengubah agenda unitnya; YAYASAN mengubah agenda tingkat yayasan; SUPER_ADMIN semua. */
  const bolehUbah = (a: AgendaKalender) =>
    bolehKelola && (superAdmin || (yayasan ? a.kode_jenjang === null : a.kode_jenjang !== null));

  async function konfirmasiHapus(a: AgendaKalender) {
    const ya = await dialog.konfirmasi({ pesan: `Agenda "${a.judul}" akan dihapus. Lanjutkan?`, tombol: 'Ya, Hapus!' });
    if (ya) hapusMut.mutate(a.id);
  }

  const agendaHariDipilih = tanggalDipilih ? agendaPadaTanggal(agenda, tanggalDipilih) : [];

  return (
    <>
      <PanelCard
        judul="Kalender Akademik"
        aksi={
          bolehKelola && (
            <CButton size="sm" color="primary" onClick={() => setFormState({ mode: 'tambah' })}>
              + Tambah Agenda
            </CButton>
          )
        }
      >
        <div className="d-flex flex-wrap align-items-center justify-content-between gap-2 mb-3">
          <div className="d-flex align-items-center gap-2">
            <CButton size="sm" color="secondary" variant="outline" aria-label="Bulan sebelumnya" onClick={() => setBulan(geserBulan(bulan, -1))}>
              ‹
            </CButton>
            <strong style={{ minWidth: '9rem', textAlign: 'center' }}>{labelBulan(bulan)}</strong>
            <CButton size="sm" color="secondary" variant="outline" aria-label="Bulan berikutnya" onClick={() => setBulan(geserBulan(bulan, 1))}>
              ›
            </CButton>
            <CButton size="sm" color="secondary" variant="outline" onClick={() => setBulan(bulanSekarang())}>
              Hari ini
            </CButton>
            {query.isFetching && <CSpinner size="sm" />}
          </div>
          <div className="d-flex flex-wrap gap-2 small">
            {PILIHAN_JENIS.map((j) => (
              <CBadge key={j.value} color={WARNA_JENIS[j.value]}>
                {j.label}
              </CBadge>
            ))}
          </div>
        </div>

        {query.isError ? (
          <div className="text-center py-4">
            <p className="text-danger">{pesanGalat(query.error)}</p>
            <CButton size="sm" color="primary" onClick={() => void query.refetch()}>
              Coba Lagi
            </CButton>
          </div>
        ) : (
          <div style={{ overflowX: 'auto' }}>
            <table className="table table-bordered mb-0" style={{ tableLayout: 'fixed', minWidth: '44rem' }}>
              <thead>
                <tr>
                  {NAMA_HARI_SINGKAT.map((h, i) => (
                    <th key={h} className={`text-center small ${i === 6 ? 'text-danger' : ''}`}>
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {grid.map((minggu) => (
                  <tr key={minggu[0]?.tanggal}>
                    {minggu.map((sel) => {
                      const agendaSel = agendaPadaTanggal(agenda, sel.tanggal);
                      const libur = adalahLibur(agenda, sel.tanggal);
                      const merah = libur || sel.minggu;
                      const hariIniSel = sel.tanggal === hariIniStr;
                      return (
                        <td
                          key={sel.tanggal}
                          onClick={() => setTanggalDipilih(sel.tanggal)}
                          style={{
                            height: '5.5rem',
                            verticalAlign: 'top',
                            cursor: 'pointer',
                            padding: '0.25rem',
                            opacity: sel.dalamBulan ? 1 : 0.45,
                            background: libur ? 'var(--cui-danger-bg-subtle, #fde8ea)' : undefined,
                            outline: hariIniSel ? '2px solid var(--cui-primary, #321fdb)' : undefined,
                            outlineOffset: '-2px',
                          }}
                        >
                          <div className={`small fw-semibold ${merah ? 'text-danger' : ''}`}>{Number(sel.tanggal.slice(8))}</div>
                          {agendaSel.slice(0, MAKS_CHIP_PER_SEL).map((a) => (
                            <div key={a.id} className="mb-1">
                              <CBadge color={WARNA_JENIS[a.jenis]} className="d-block text-truncate text-start" title={a.judul} style={{ fontWeight: 400 }}>
                                {a.judul}
                              </CBadge>
                            </div>
                          ))}
                          {agendaSel.length > MAKS_CHIP_PER_SEL && (
                            <small className="text-body-secondary">+{agendaSel.length - MAKS_CHIP_PER_SEL} lagi</small>
                          )}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        <h6 className="mt-4 mb-2">Agenda bulan {labelBulan(bulan)}</h6>
        {query.isPending ? null : agenda.length === 0 ? (
          <p className="text-body-secondary mb-0">Tidak ada agenda pada bulan ini.</p>
        ) : (
          <ul className="list-unstyled mb-0">
            {agenda.map((a) => (
              <li key={a.id} className="d-flex flex-wrap align-items-start gap-2 py-2 border-bottom">
                <CBadge color={WARNA_JENIS[a.jenis]} style={{ minWidth: '4.5rem' }}>
                  {LABEL_JENIS[a.jenis]}
                </CBadge>
                <div className="flex-grow-1">
                  <div className="fw-medium">{a.judul}</div>
                  <small className="text-body-secondary">
                    {labelRentang(a)} · {labelCakupan(a)}
                    {a.tahun_ajaran ? ` · TA ${a.tahun_ajaran}` : ''}
                  </small>
                  {a.deskripsi && <div className="small mt-1" style={{ whiteSpace: 'pre-wrap' }}>{a.deskripsi}</div>}
                </div>
                {bolehUbah(a) && (
                  <span className="d-inline-flex gap-1">
                    <CButton size="sm" color="warning" variant="outline" onClick={() => setFormState({ mode: 'ubah', agenda: a })}>
                      Ubah
                    </CButton>
                    <CButton size="sm" color="danger" disabled={hapusMut.isPending} onClick={() => void konfirmasiHapus(a)}>
                      Hapus
                    </CButton>
                  </span>
                )}
              </li>
            ))}
          </ul>
        )}
      </PanelCard>

      {tanggalDipilih && (
        <CModal visible onClose={() => setTanggalDipilih(null)}>
          <CModalHeader>
            <CModalTitle>{tanggalIndonesia(tanggalDipilih)}</CModalTitle>
          </CModalHeader>
          <CModalBody>
            {agendaHariDipilih.length === 0 ? (
              <p className="text-body-secondary mb-0">Tidak ada agenda pada tanggal ini.</p>
            ) : (
              <ul className="list-unstyled mb-0">
                {agendaHariDipilih.map((a) => (
                  <li key={a.id} className="mb-3">
                    <CBadge color={WARNA_JENIS[a.jenis]} className="me-2">
                      {LABEL_JENIS[a.jenis]}
                    </CBadge>
                    <span className="fw-medium">{a.judul}</span>
                    <div className="small text-body-secondary">
                      {labelRentang(a)} · {labelCakupan(a)}
                    </div>
                    {a.deskripsi && <div className="small mt-1" style={{ whiteSpace: 'pre-wrap' }}>{a.deskripsi}</div>}
                  </li>
                ))}
              </ul>
            )}
          </CModalBody>
          <CModalFooter>
            {bolehKelola && (
              <CButton
                color="primary"
                variant="outline"
                onClick={() => {
                  setFormState({ mode: 'tambah', tanggal: tanggalDipilih });
                  setTanggalDipilih(null);
                }}
              >
                + Agenda di tanggal ini
              </CButton>
            )}
            <CButton color="secondary" variant="outline" onClick={() => setTanggalDipilih(null)}>
              Tutup
            </CButton>
          </CModalFooter>
        </CModal>
      )}

      {formState && (
        <ModalFormAgenda
          key={`${formState.mode}-${formState.agenda?.id ?? formState.tanggal ?? 'baru'}`}
          mode={formState.mode}
          agenda={formState.agenda}
          tanggal={formState.tanggal}
          onTutup={() => setFormState(null)}
        />
      )}
    </>
  );
}

const FIELD_FORM = new Set(['judul', 'deskripsi', 'jenis', 'tgl_mulai', 'tgl_selesai', 'kode_jenjang', 'tahun_ajaran']);

function ModalFormAgenda(p: { mode: 'tambah' | 'ubah'; agenda?: AgendaKalender; tanggal?: string; onTutup: () => void }) {
  const dialog = useDialog();
  const qc = useQueryClient();
  const me = useSesi((s) => s.me);
  const superAdmin = me !== null && hasRole(me, ['SUPER_ADMIN'], null);
  // Portal jenjang: terkunci ke unit itu. Portal Yayasan: SUPER_ADMIN boleh memilih, YAYASAN terkunci ke tingkat yayasan.
  const jenjangTerkunci = host.jenjang;
  const kunciYayasanSaja = !jenjangTerkunci && !superAdmin;
  const [nilai, setNilai] = useState<FormAgendaNilai>(() =>
    p.agenda ? dariAgendaKeForm(p.agenda) : formAwal(jenjangTerkunci ?? '', p.tanggal ?? hariIni()),
  );
  const [galat, setGalat] = useState<ApiFieldError[] | null>(null);

  const simpan = useMutation({
    mutationFn: () => (p.mode === 'tambah' ? buatAgenda(keBodyBuat(nilai)) : ubahAgenda(p.agenda?.id ?? '', keBodyUbah(nilai))),
    onSuccess: async (res) => {
      await qc.invalidateQueries({ queryKey: kunciQuery() });
      p.onTutup();
      dialog.sukses(res.message || 'Agenda berhasil disimpan');
    },
    onError: (err) => {
      if (err instanceof ApiError && err.errors?.length) setGalat(err.errors);
      else dialog.gagal(pesanGalat(err));
    },
  });

  const pesan = (field: string) => galat?.find((e) => e.field === field)?.message;
  const galatLain = (galat ?? []).filter((e) => !FIELD_FORM.has(e.field));

  function kirimForm() {
    const hasil = validasiForm(nilai);
    setGalat(hasil.length ? hasil : null);
    if (hasil.length === 0) simpan.mutate();
  }

  return (
    <CModal visible size="lg" backdrop="static" onClose={p.onTutup}>
      <CModalHeader>
        <CModalTitle>{p.mode === 'tambah' ? 'Tambah Agenda' : 'Ubah Agenda'}</CModalTitle>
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
          <CFormLabel htmlFor="kal-judul" className="col-sm-3 col-form-label">
            Judul <span className="text-danger">*</span>
          </CFormLabel>
          <CCol sm={9}>
            <CFormInput
              id="kal-judul"
              maxLength={MAKS_JUDUL}
              placeholder="Mis. Penilaian Akhir Semester Ganjil"
              value={nilai.judul}
              invalid={pesan('judul') !== undefined}
              onChange={(e) => setNilai((s) => ({ ...s, judul: e.target.value }))}
            />
            {pesan('judul') && <CFormFeedback invalid className="d-block">{pesan('judul')}</CFormFeedback>}
          </CCol>
        </CRow>

        <CRow className="mb-3">
          <CFormLabel htmlFor="kal-jenis" className="col-sm-3 col-form-label">
            Jenis
          </CFormLabel>
          <CCol sm={9}>
            <CFormSelect
              id="kal-jenis"
              value={nilai.jenis}
              onChange={(e) => setNilai((s) => ({ ...s, jenis: e.target.value as FormAgendaNilai['jenis'] }))}
            >
              {PILIHAN_JENIS.map((j) => (
                <option key={j.value} value={j.value}>
                  {j.label}
                </option>
              ))}
            </CFormSelect>
            {nilai.jenis === 'LIBUR' && (
              <small className="text-body-secondary">Tanggal libur ditandai merah di kalender.</small>
            )}
          </CCol>
        </CRow>

        <CRow className="mb-3">
          <CFormLabel htmlFor="kal-mulai" className="col-sm-3 col-form-label">
            Mulai <span className="text-danger">*</span>
          </CFormLabel>
          <CCol sm={4}>
            <CFormInput
              id="kal-mulai"
              type="date"
              value={nilai.tgl_mulai}
              invalid={pesan('tgl_mulai') !== undefined}
              onChange={(e) =>
                setNilai((s) => ({
                  ...s,
                  tgl_mulai: e.target.value,
                  // Agenda satu hari adalah kasus umum: selesai ikut mulai selama belum diubah terpisah.
                  tgl_selesai: s.tgl_selesai === '' || s.tgl_selesai === s.tgl_mulai ? e.target.value : s.tgl_selesai,
                }))
              }
            />
            {pesan('tgl_mulai') && <CFormFeedback invalid className="d-block">{pesan('tgl_mulai')}</CFormFeedback>}
          </CCol>
          <CFormLabel htmlFor="kal-selesai" className="col-sm-1 col-form-label">
            Selesai
          </CFormLabel>
          <CCol sm={4}>
            <CFormInput
              id="kal-selesai"
              type="date"
              min={nilai.tgl_mulai || undefined}
              value={nilai.tgl_selesai}
              invalid={pesan('tgl_selesai') !== undefined}
              onChange={(e) => setNilai((s) => ({ ...s, tgl_selesai: e.target.value }))}
            />
            {pesan('tgl_selesai') && <CFormFeedback invalid className="d-block">{pesan('tgl_selesai')}</CFormFeedback>}
          </CCol>
        </CRow>

        <CRow className="mb-3">
          <CFormLabel htmlFor="kal-jenjang" className="col-sm-3 col-form-label">
            Cakupan
          </CFormLabel>
          <CCol sm={9}>
            {jenjangTerkunci ? (
              <CFormInput id="kal-jenjang" value={`Unit ${jenjangTerkunci}`} disabled readOnly />
            ) : kunciYayasanSaja ? (
              <CFormInput id="kal-jenjang" value="Seluruh yayasan" disabled readOnly />
            ) : (
              <CFormSelect
                id="kal-jenjang"
                value={nilai.kode_jenjang}
                invalid={pesan('kode_jenjang') !== undefined}
                onChange={(e) => setNilai((s) => ({ ...s, kode_jenjang: e.target.value as FormAgendaNilai['kode_jenjang'] }))}
              >
                <option value="">Seluruh yayasan</option>
                {JENJANG_LIST.map((j) => (
                  <option key={j} value={j}>
                    Unit {j}
                  </option>
                ))}
              </CFormSelect>
            )}
            {pesan('kode_jenjang') && <CFormFeedback invalid className="d-block">{pesan('kode_jenjang')}</CFormFeedback>}
          </CCol>
        </CRow>

        <CRow className="mb-3">
          <CFormLabel htmlFor="kal-ta" className="col-sm-3 col-form-label">
            Tahun ajaran
          </CFormLabel>
          <CCol sm={9}>
            <CFormInput
              id="kal-ta"
              maxLength={9}
              placeholder="Opsional, mis. 2026/2027"
              value={nilai.tahun_ajaran}
              invalid={pesan('tahun_ajaran') !== undefined}
              onChange={(e) => setNilai((s) => ({ ...s, tahun_ajaran: e.target.value }))}
            />
            {pesan('tahun_ajaran') && <CFormFeedback invalid className="d-block">{pesan('tahun_ajaran')}</CFormFeedback>}
          </CCol>
        </CRow>

        <CRow>
          <CFormLabel htmlFor="kal-deskripsi" className="col-sm-3 col-form-label">
            Deskripsi
          </CFormLabel>
          <CCol sm={9}>
            <CFormTextarea
              id="kal-deskripsi"
              rows={3}
              maxLength={MAKS_DESKRIPSI}
              placeholder="Opsional"
              value={nilai.deskripsi}
              invalid={pesan('deskripsi') !== undefined}
              onChange={(e) => setNilai((s) => ({ ...s, deskripsi: e.target.value }))}
            />
            {pesan('deskripsi') && <CFormFeedback invalid className="d-block">{pesan('deskripsi')}</CFormFeedback>}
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
