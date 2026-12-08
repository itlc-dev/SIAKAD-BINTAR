import {
  CAlert,
  CBadge,
  CButton,
  CCard,
  CCardBody,
  CCol,
  CFormCheck,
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
import { JENJANG_LIST, type ApiFieldError, type PengumumanItem, type StatusPengumuman } from '@siakad/shared-types';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { host } from '../../../app/host';
import { DataTable, type Kolom } from '../../../components/ui/DataTable';
import { useDialog } from '../../../components/ui/Dialogs';
import { PanelCard } from '../../../components/ui/PanelCard';
import { hasRole } from '../../../lib/access';
import { ApiError } from '../../../lib/api-client';
import { tanggalIndonesia } from '../../../lib/format';
import { useSesi } from '../../auth/sesi';
import { buatPengumuman, daftarPengumuman, hapusPengumuman, ubahPengumuman } from '../api';
import {
  dariItemKeForm,
  formAwal,
  keBodyBuat,
  keBodyUbah,
  labelCakupan,
  LABEL_KATEGORI,
  LABEL_STATUS,
  LABEL_TARGET,
  MAKS_ISI,
  MAKS_JUDUL,
  PILIHAN_KATEGORI,
  PILIHAN_STATUS,
  PILIHAN_TARGET,
  sudahKedaluwarsa,
  validasiForm,
  WARNA_KATEGORI,
  WARNA_STATUS,
  type FormPengumumanNilai,
} from '../pengumuman';

const pesanGalat = (err: unknown): string => (err instanceof ApiError ? err.message : 'Terjadi kesalahan pada server');

/** Peran yang boleh mengelola, sama dengan `@Roles(...)` POST/PATCH/DELETE `/pengumuman` di backend. */
const PERAN_KELOLA = ['SUPER_ADMIN', 'YAYASAN', 'ADMIN_JENJANG', 'KEPALA_SEKOLAH', 'WAKIL_KEPALA_SEKOLAH', 'STAF_TU'] as const;

const LIMIT_BACA = 10;

/**
 * Papan Pengumuman (R13 / N10, F5-21).
 * - Pengelola (admin, kepala sekolah, TU; SUPER_ADMIN di Portal Yayasan): tabel kelola + tambah/ubah/hapus.
 * - Guru, wali kelas, siswa: daftar baca-saja, hanya yang `TERBIT` dan sesuai cakupan (disaring server).
 */
export function PengumumanPage() {
  const me = useSesi((s) => s.me);
  const bolehKelola = me !== null && hasRole(me, [...PERAN_KELOLA], host.jenjang);
  return bolehKelola ? <PengumumanKelola /> : <PengumumanBaca />;
}

const kunciQuery = () => [host.jenjang ?? 'YAYASAN', 'pengumuman'] as const;

function BadgeKategori({ p }: { p: PengumumanItem }) {
  return <CBadge color={WARNA_KATEGORI[p.kategori]}>{LABEL_KATEGORI[p.kategori]}</CBadge>;
}

// ───────────────────────────── Mode baca ─────────────────────────────

function PengumumanBaca() {
  const [halaman, setHalaman] = useState(1);
  const query = useQuery({
    queryKey: [...kunciQuery(), 'baca', halaman],
    queryFn: () => daftarPengumuman({ page: halaman, limit: LIMIT_BACA }),
  });
  const baris = query.data?.data ?? [];
  const total = query.data?.meta?.total ?? 0;
  const totalHalaman = Math.max(1, Math.ceil(total / LIMIT_BACA));

  return (
    <PanelCard judul="Papan Pengumuman">
      {query.isError ? (
        <div className="text-center py-4">
          <p className="text-danger">{pesanGalat(query.error)}</p>
          <CButton size="sm" color="primary" onClick={() => void query.refetch()}>
            Coba Lagi
          </CButton>
        </div>
      ) : query.isPending ? (
        <div className="text-center py-4">
          <CSpinner size="sm" />
        </div>
      ) : baris.length === 0 ? (
        <p className="text-body-secondary text-center py-4 mb-0">Belum ada pengumuman.</p>
      ) : (
        <div className="d-flex flex-column gap-3">
          {baris.map((p) => (
            <CCard key={p.id} className={p.disematkan ? 'border-warning' : undefined}>
              <CCardBody>
                <div className="d-flex flex-wrap align-items-center gap-2 mb-1">
                  {p.disematkan && <CBadge color="warning">Disematkan</CBadge>}
                  <BadgeKategori p={p} />
                  <small className="text-body-secondary">
                    {labelCakupan(p)} · {tanggalIndonesia(p.dipublikasikan_pada ?? p.created_at)}
                    {p.nama_pembuat ? ` · ${p.nama_pembuat}` : ''}
                  </small>
                </div>
                <h6 className="mb-2">{p.judul}</h6>
                <div style={{ whiteSpace: 'pre-wrap' }}>{p.isi}</div>
                {p.kedaluwarsa_pada && (
                  <small className="text-body-secondary d-block mt-2">
                    Berlaku sampai {tanggalIndonesia(p.kedaluwarsa_pada)}
                  </small>
                )}
              </CCardBody>
            </CCard>
          ))}
        </div>
      )}
      {totalHalaman > 1 && (
        <div className="d-flex justify-content-between align-items-center mt-3">
          <CButton size="sm" color="secondary" variant="outline" disabled={halaman <= 1} onClick={() => setHalaman(halaman - 1)}>
            Sebelumnya
          </CButton>
          <small className="text-body-secondary">
            Halaman {halaman} dari {totalHalaman}
          </small>
          <CButton size="sm" color="secondary" variant="outline" disabled={halaman >= totalHalaman} onClick={() => setHalaman(halaman + 1)}>
            Berikutnya
          </CButton>
        </div>
      )}
    </PanelCard>
  );
}

// ───────────────────────────── Mode kelola ─────────────────────────────

function PengumumanKelola() {
  const dialog = useDialog();
  const qc = useQueryClient();
  const me = useSesi((s) => s.me);
  const superAdmin = me !== null && hasRole(me, ['SUPER_ADMIN'], null);
  const yayasan = me !== null && hasRole(me, ['YAYASAN'], null);
  const bolehUbahItem = (p: PengumumanItem) => superAdmin || (yayasan ? p.kode_jenjang === null : p.kode_jenjang !== null);

  const [halaman, setHalaman] = useState(1);
  const [batas, setBatas] = useState(10);
  const [cari, setCari] = useState('');
  const [cariTunda, setCariTunda] = useState('');
  const [status, setStatus] = useState<StatusPengumuman | ''>('');
  const [kategori, setKategori] = useState('');
  const [formState, setFormState] = useState<{ mode: 'tambah' | 'ubah'; item?: PengumumanItem } | null>(null);
  const [lihat, setLihat] = useState<PengumumanItem | null>(null);

  useEffect(() => {
    const t = setTimeout(() => setCariTunda(cari.trim()), 300);
    return () => clearTimeout(t);
  }, [cari]);

  const query = useQuery({
    queryKey: [...kunciQuery(), 'kelola', { halaman, batas, q: cariTunda, status, kategori }],
    queryFn: () =>
      daftarPengumuman({
        kelola: true,
        page: halaman,
        limit: batas,
        ...(cariTunda ? { q: cariTunda } : {}),
        ...(status ? { status } : {}),
        ...(kategori ? { kategori: kategori as PengumumanItem['kategori'] } : {}),
      }),
  });

  const hapusMut = useMutation({
    mutationFn: (id: string) => hapusPengumuman(id),
    onSuccess: async (res) => {
      await qc.invalidateQueries({ queryKey: kunciQuery() });
      dialog.sukses(res.message || 'Pengumuman berhasil dihapus');
    },
    onError: (err) => dialog.gagal(pesanGalat(err)),
  });

  async function konfirmasiHapus(p: PengumumanItem) {
    const ya = await dialog.konfirmasi({ pesan: `Pengumuman "${p.judul}" akan dihapus. Lanjutkan?`, tombol: 'Ya, Hapus!' });
    if (ya) hapusMut.mutate(p.id);
  }

  const adaFilter = cari !== '' || status !== '' || kategori !== '';

  const kolom: Kolom<PengumumanItem>[] = [
    {
      judul: 'Judul',
      sel: (p) => (
        <div>
          <button type="button" className="btn btn-link p-0 text-start fw-medium" onClick={() => setLihat(p)}>
            {p.disematkan && <span title="Disematkan">📌 </span>}
            {p.judul}
          </button>
          <small className="text-body-secondary d-block">
            {p.nama_pembuat ?? '-'} · {tanggalIndonesia(p.created_at)}
          </small>
        </div>
      ),
    },
    { judul: 'Kategori', lebar: '8rem', sel: (p) => <BadgeKategori p={p} /> },
    { judul: 'Untuk', lebar: '8rem', sel: (p) => LABEL_TARGET[p.target_peran] },
    { judul: 'Cakupan', lebar: '10rem', sel: (p) => labelCakupan(p) },
    {
      judul: 'Status',
      lebar: '9rem',
      sel: (p) => (
        <span className="d-inline-flex flex-column gap-1 align-items-start">
          <CBadge color={WARNA_STATUS[p.status]}>{LABEL_STATUS[p.status]}</CBadge>
          {sudahKedaluwarsa(p) && <CBadge color="danger">Kedaluwarsa</CBadge>}
        </span>
      ),
    },
    {
      judul: 'Aksi',
      rata: 'tengah',
      lebar: '11rem',
      sel: (p) => (
        bolehUbahItem(p) ? (
          <span className="d-inline-flex gap-1">
            <CButton size="sm" color="warning" variant="outline" onClick={() => setFormState({ mode: 'ubah', item: p })}>
              Ubah
            </CButton>
            <CButton size="sm" color="danger" disabled={hapusMut.isPending} onClick={() => void konfirmasiHapus(p)}>
              Hapus
            </CButton>
          </span>
        ) : (
          <span className="text-body-secondary small">-</span>
        )
      ),
    },
  ];

  return (
    <>
      <PanelCard
        judul="Papan Pengumuman"
        aksi={
          <CButton size="sm" color="primary" onClick={() => setFormState({ mode: 'tambah' })}>
            + Buat Pengumuman
          </CButton>
        }
      >
        <div className="d-flex flex-wrap align-items-end gap-3 mb-3">
          <div>
            <label htmlFor="filter-pengumuman-status" className="form-label small mb-1">
              Status
            </label>
            <CFormSelect
              id="filter-pengumuman-status"
              size="sm"
              value={status}
              onChange={(e) => {
                setStatus(e.target.value as StatusPengumuman | '');
                setHalaman(1);
              }}
              style={{ width: '10rem' }}
            >
              <option value="">Semua status</option>
              {PILIHAN_STATUS.map((s) => (
                <option key={s.value} value={s.value}>
                  {s.label}
                </option>
              ))}
            </CFormSelect>
          </div>
          <div>
            <label htmlFor="filter-pengumuman-kategori" className="form-label small mb-1">
              Kategori
            </label>
            <CFormSelect
              id="filter-pengumuman-kategori"
              size="sm"
              value={kategori}
              onChange={(e) => {
                setKategori(e.target.value);
                setHalaman(1);
              }}
              style={{ width: '10rem' }}
            >
              <option value="">Semua kategori</option>
              {PILIHAN_KATEGORI.map((k) => (
                <option key={k.value} value={k.value}>
                  {k.label}
                </option>
              ))}
            </CFormSelect>
          </div>
          {adaFilter && (
            <CButton
              size="sm"
              color="secondary"
              variant="outline"
              onClick={() => {
                setCari('');
                setCariTunda('');
                setStatus('');
                setKategori('');
                setHalaman(1);
              }}
            >
              Reset
            </CButton>
          )}
        </div>

        {query.isError ? (
          <div className="text-center py-4">
            <p className="text-danger">{pesanGalat(query.error)}</p>
            <CButton size="sm" color="primary" onClick={() => void query.refetch()}>
              Coba Lagi
            </CButton>
          </div>
        ) : (
          <DataTable
            kolom={kolom}
            baris={query.data?.data ?? []}
            total={query.data?.meta?.total ?? 0}
            halaman={halaman}
            batas={batas}
            cari={cari}
            loading={query.isFetching}
            placeholderCari="Judul atau isi pengumuman"
            kunci={(p) => p.id}
            onHalaman={setHalaman}
            onBatas={(n) => {
              setBatas(n);
              setHalaman(1);
            }}
            onCari={(q) => {
              setCari(q);
              setHalaman(1);
            }}
          />
        )}
      </PanelCard>

      {formState && (
        <ModalFormPengumuman
          key={`${formState.mode}-${formState.item?.id ?? 'baru'}`}
          mode={formState.mode}
          item={formState.item}
          onTutup={() => setFormState(null)}
        />
      )}

      {lihat && (
        <CModal visible size="lg" onClose={() => setLihat(null)}>
          <CModalHeader>
            <CModalTitle>{lihat.judul}</CModalTitle>
          </CModalHeader>
          <CModalBody>
            <div className="d-flex flex-wrap gap-2 mb-3">
              <BadgeKategori p={lihat} />
              <CBadge color={WARNA_STATUS[lihat.status]}>{LABEL_STATUS[lihat.status]}</CBadge>
              <CBadge color="light" className="text-dark">
                Untuk: {LABEL_TARGET[lihat.target_peran]}
              </CBadge>
              <CBadge color="light" className="text-dark">
                {labelCakupan(lihat)}
              </CBadge>
            </div>
            <div style={{ whiteSpace: 'pre-wrap' }}>{lihat.isi}</div>
            {lihat.kedaluwarsa_pada && (
              <small className="text-body-secondary d-block mt-3">Berlaku sampai {tanggalIndonesia(lihat.kedaluwarsa_pada)}</small>
            )}
          </CModalBody>
          <CModalFooter>
            <CButton color="secondary" variant="outline" onClick={() => setLihat(null)}>
              Tutup
            </CButton>
          </CModalFooter>
        </CModal>
      )}
    </>
  );
}

const FIELD_FORM = new Set(['judul', 'isi', 'kategori', 'target_peran', 'kode_jenjang', 'status', 'kedaluwarsa_pada']);

function ModalFormPengumuman(p: { mode: 'tambah' | 'ubah'; item?: PengumumanItem; onTutup: () => void }) {
  const dialog = useDialog();
  const qc = useQueryClient();
  const me = useSesi((s) => s.me);
  const superAdmin = me !== null && hasRole(me, ['SUPER_ADMIN'], null);
  // Portal jenjang: terkunci ke unit itu. Portal Yayasan: SUPER_ADMIN boleh pilih unit/yayasan, YAYASAN terkunci ke tingkat yayasan.
  const jenjangTerkunci = host.jenjang;
  const kunciYayasanSaja = !jenjangTerkunci && !superAdmin;
  const [nilai, setNilai] = useState<FormPengumumanNilai>(() =>
    p.item ? dariItemKeForm(p.item) : formAwal(jenjangTerkunci ?? ''),
  );
  const [galat, setGalat] = useState<ApiFieldError[] | null>(null);

  const simpan = useMutation({
    mutationFn: () => (p.mode === 'tambah' ? buatPengumuman(keBodyBuat(nilai)) : ubahPengumuman(p.item?.id ?? '', keBodyUbah(nilai))),
    onSuccess: async (res) => {
      await qc.invalidateQueries({ queryKey: kunciQuery() });
      p.onTutup();
      dialog.sukses(res.message || 'Pengumuman berhasil disimpan');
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
        <CModalTitle>{p.mode === 'tambah' ? 'Buat Pengumuman' : 'Ubah Pengumuman'}</CModalTitle>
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
          <CFormLabel htmlFor="pgm-judul" className="col-sm-3 col-form-label">
            Judul <span className="text-danger">*</span>
          </CFormLabel>
          <CCol sm={9}>
            <CFormInput
              id="pgm-judul"
              maxLength={MAKS_JUDUL}
              value={nilai.judul}
              invalid={pesan('judul') !== undefined}
              onChange={(e) => setNilai((s) => ({ ...s, judul: e.target.value }))}
            />
            {pesan('judul') && <CFormFeedback invalid className="d-block">{pesan('judul')}</CFormFeedback>}
          </CCol>
        </CRow>

        <CRow className="mb-3">
          <CFormLabel htmlFor="pgm-isi" className="col-sm-3 col-form-label">
            Isi <span className="text-danger">*</span>
          </CFormLabel>
          <CCol sm={9}>
            <CFormTextarea
              id="pgm-isi"
              rows={6}
              maxLength={MAKS_ISI}
              value={nilai.isi}
              invalid={pesan('isi') !== undefined}
              onChange={(e) => setNilai((s) => ({ ...s, isi: e.target.value }))}
            />
            {pesan('isi') && <CFormFeedback invalid className="d-block">{pesan('isi')}</CFormFeedback>}
          </CCol>
        </CRow>

        <CRow className="mb-3">
          <CFormLabel htmlFor="pgm-kategori" className="col-sm-3 col-form-label">
            Kategori
          </CFormLabel>
          <CCol sm={4}>
            <CFormSelect
              id="pgm-kategori"
              value={nilai.kategori}
              onChange={(e) => setNilai((s) => ({ ...s, kategori: e.target.value as FormPengumumanNilai['kategori'] }))}
            >
              {PILIHAN_KATEGORI.map((k) => (
                <option key={k.value} value={k.value}>
                  {k.label}
                </option>
              ))}
            </CFormSelect>
          </CCol>
          <CFormLabel htmlFor="pgm-target" className="col-sm-1 col-form-label">
            Untuk
          </CFormLabel>
          <CCol sm={4}>
            <CFormSelect
              id="pgm-target"
              value={nilai.target_peran}
              onChange={(e) => setNilai((s) => ({ ...s, target_peran: e.target.value as FormPengumumanNilai['target_peran'] }))}
            >
              {PILIHAN_TARGET.map((t) => (
                <option key={t.value} value={t.value}>
                  {t.label}
                </option>
              ))}
            </CFormSelect>
          </CCol>
        </CRow>

        <CRow className="mb-3">
          <CFormLabel htmlFor="pgm-jenjang" className="col-sm-3 col-form-label">
            Cakupan
          </CFormLabel>
          <CCol sm={9}>
            {jenjangTerkunci ? (
              <CFormInput id="pgm-jenjang" value={`Unit ${jenjangTerkunci}`} disabled readOnly />
            ) : kunciYayasanSaja ? (
              <CFormInput id="pgm-jenjang" value="Seluruh yayasan" disabled readOnly />
            ) : (
              <CFormSelect
                id="pgm-jenjang"
                value={nilai.kode_jenjang}
                invalid={pesan('kode_jenjang') !== undefined}
                onChange={(e) => setNilai((s) => ({ ...s, kode_jenjang: e.target.value as FormPengumumanNilai['kode_jenjang'] }))}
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
          <CFormLabel htmlFor="pgm-status" className="col-sm-3 col-form-label">
            Status
          </CFormLabel>
          <CCol sm={4}>
            <CFormSelect
              id="pgm-status"
              value={nilai.status}
              onChange={(e) => setNilai((s) => ({ ...s, status: e.target.value as StatusPengumuman }))}
            >
              {PILIHAN_STATUS.map((s) => (
                <option key={s.value} value={s.value}>
                  {s.label}
                </option>
              ))}
            </CFormSelect>
          </CCol>
          <CFormLabel htmlFor="pgm-kedaluwarsa" className="col-sm-2 col-form-label">
            Berlaku s.d.
          </CFormLabel>
          <CCol sm={3}>
            <CFormInput
              id="pgm-kedaluwarsa"
              type="date"
              value={nilai.kedaluwarsa}
              invalid={pesan('kedaluwarsa_pada') !== undefined}
              onChange={(e) => setNilai((s) => ({ ...s, kedaluwarsa: e.target.value }))}
            />
          </CCol>
          {pesan('kedaluwarsa_pada') && (
            <CCol sm={{ span: 9, offset: 3 }}>
              <CFormFeedback invalid className="d-block">{pesan('kedaluwarsa_pada')}</CFormFeedback>
            </CCol>
          )}
        </CRow>

        <CRow>
          <CCol sm={{ span: 9, offset: 3 }}>
            <CFormCheck
              id="pgm-sematkan"
              label="Sematkan di bagian atas papan"
              checked={nilai.disematkan}
              onChange={(e) => setNilai((s) => ({ ...s, disematkan: e.target.checked }))}
            />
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
