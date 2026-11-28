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
import type { ApiFieldError, ArsipDokumen } from '@siakad/shared-types';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useMemo, useState } from 'react';
import { host } from '../../../app/host';
import { DataTable, type Kolom } from '../../../components/ui/DataTable';
import { useDialog } from '../../../components/ui/Dialogs';
import { PanelCard } from '../../../components/ui/PanelCard';
import { hasRole } from '../../../lib/access';
import { ApiError } from '../../../lib/api-client';
import { tanggalIndonesia } from '../../../lib/format';
import { useSesi } from '../../auth/sesi';
import {
  ambilBerkasArsip,
  bukaBerkasArsipTab,
  daftarArsip,
  detailArsip,
  hapusArsip,
  ubahArsip,
  unduhBerkasArsip,
  unggahArsip,
} from '../api';
import {
  buatFormDataArsip,
  dariArsipKeForm,
  FORM_ARSIP_AWAL,
  formatUkuranBerkas,
  keBodyUpdateArsip,
  MAKS_DESKRIPSI_UBAH,
  MAKS_DESKRIPSI_UNGGAH,
  namaUnduhArsip,
  PILIHAN_URUT_ARSIP,
  SARAN_KATEGORI_ARSIP,
  tahunFilterValid,
  tipePratinjauBerkas,
  urutKeQueryServer,
  validasiFormArsip,
  type FormArsipNilai,
  type UrutArsip,
} from '../arsip';

const pesanGalat = (err: unknown): string =>
  err instanceof ApiError ? err.message : 'Terjadi kesalahan pada server';

/**
 * ADM-30 · Arsip Dokumen (R9).
 * Kelola (unggah, ubah metadata, hapus): ADMIN_JENJANG, STAF_TU (dan SUPER_ADMIN).
 * Baca & pratinjau: + KEPALA_SEKOLAH (tanpa tombol tambah/ubah/hapus).
 */
export function ArsipPage() {
  const jenjang = host.jenjang ?? 'YAYASAN';
  const dialog = useDialog();
  const qc = useQueryClient();
  const me = useSesi((s) => s.me);
  const bolehKelola = me !== null && hasRole(me, ['SUPER_ADMIN', 'ADMIN_JENJANG', 'STAF_TU'], host.jenjang);

  const [halaman, setHalaman] = useState(1);
  const [batas, setBatas] = useState(10);
  const [cari, setCari] = useState('');
  const [cariTunda, setCariTunda] = useState('');
  const [kategori, setKategori] = useState('');
  const [kategoriTunda, setKategoriTunda] = useState('');
  const [tahun, setTahun] = useState('');
  const [urut, setUrut] = useState<UrutArsip>('terbaru');

  const [formState, setFormState] = useState<{ mode: 'tambah' | 'ubah'; arsip?: ArsipDokumen } | null>(null);
  const [pratinjau, setPratinjau] = useState<ArsipDokumen | null>(null);

  useEffect(() => {
    const t = setTimeout(() => setCariTunda(cari.trim()), 300);
    return () => clearTimeout(t);
  }, [cari]);

  useEffect(() => {
    const t = setTimeout(() => setKategoriTunda(kategori.trim()), 300);
    return () => clearTimeout(t);
  }, [kategori]);

  const tahunSah = tahunFilterValid(tahun);
  const tahunKirim = tahunSah && tahun.trim().length === 4 ? tahun.trim() : undefined;
  const kunciQuery = [jenjang, 'arsip'] as const;

  const queryUrut = urutKeQueryServer(urut);

  const query = useQuery({
    queryKey: [
      ...kunciQuery,
      { halaman, batas, q: cariTunda, kategori: kategoriTunda, tahun: tahunKirim, ...queryUrut },
    ],
    queryFn: () =>
      daftarArsip({
        page: halaman,
        limit: batas,
        ...queryUrut,
        ...(cariTunda ? { q: cariTunda } : {}),
        ...(kategoriTunda ? { kategori: kategoriTunda } : {}),
        ...(tahunKirim ? { tahun: tahunKirim } : {}),
      }),
  });

  const hapusMut = useMutation({
    mutationFn: (id: string) => hapusArsip(id),
    onSuccess: async (res) => {
      await qc.invalidateQueries({ queryKey: kunciQuery });
      dialog.sukses(res.message || 'Arsip berhasil dihapus');
    },
    onError: (err) => dialog.gagal(pesanGalat(err)),
  });

  async function konfirmasiHapus(a: ArsipDokumen) {
    const ya = await dialog.konfirmasi({
      pesan: `Arsip "${a.judul}" disembunyikan dari daftar. Berkas tetap tersimpan di server. Lanjutkan hapus?`,
      tombol: 'Ya, Hapus!',
    });
    if (ya) hapusMut.mutate(a.id);
  }

  const barisUrut = query.data?.data ?? [];

  const daftarKategoriSaran = useMemo(() => {
    const set = new Set<string>(SARAN_KATEGORI_ARSIP);
    for (const a of query.data?.data ?? []) {
      if (a.kategori.trim()) set.add(a.kategori.trim());
    }
    return [...set];
  }, [query.data]);

  const adaFilterAktif = cari !== '' || kategori !== '' || tahun !== '' || urut !== 'terbaru';

  function resetFilter() {
    setCari('');
    setCariTunda('');
    setKategori('');
    setKategoriTunda('');
    setTahun('');
    setUrut('terbaru');
    setHalaman(1);
  }

  const kolom: Kolom<ArsipDokumen>[] = [
    {
      judul: 'Judul Dokumen',
      sel: (a) => (
        <div>
          <div className="fw-medium">{a.judul}</div>
          {a.deskripsi && (
            <small className="text-body-secondary d-block text-truncate" style={{ maxWidth: '24rem' }}>
              {a.deskripsi}
            </small>
          )}
        </div>
      ),
    },
    {
      judul: 'Kategori',
      sel: (a) => <CBadge color="info">{a.kategori}</CBadge>,
    },
    {
      judul: 'Nomor Dokumen',
      sel: (a) => a.nomor_dokumen ?? '-',
    },
    {
      judul: 'Tahun',
      rata: 'tengah',
      lebar: '5.5rem',
      sel: (a) => a.tahun ?? '-',
    },
    {
      judul: 'Pengunggah',
      sel: (a) => a.nama_uploader ?? '-',
    },
    {
      judul: 'Tanggal Unggah',
      lebar: '10rem',
      sel: (a) => (
        <div>
          <div>{tanggalIndonesia(a.created_at)}</div>
          {a.ukuran_berkas !== null && a.ukuran_berkas !== undefined && (
            <small className="text-body-secondary">{formatUkuranBerkas(a.ukuran_berkas)}</small>
          )}
        </div>
      ),
    },
    {
      judul: 'Aksi',
      rata: 'tengah',
      lebar: bolehKelola ? '13.5rem' : '7rem',
      sel: (a) => (
        <span className="d-inline-flex gap-1">
          <CButton size="sm" color="info" variant="outline" onClick={() => setPratinjau(a)}>
            Pratinjau
          </CButton>
          {bolehKelola && (
            <>
              <CButton size="sm" color="warning" variant="outline" onClick={() => setFormState({ mode: 'ubah', arsip: a })}>
                Ubah
              </CButton>
              <CButton size="sm" color="danger" disabled={hapusMut.isPending} onClick={() => void konfirmasiHapus(a)}>
                Hapus
              </CButton>
            </>
          )}
        </span>
      ),
    },
  ];

  return (
    <>
      <PanelCard
        judul="Arsip Dokumen"
        aksi={
          bolehKelola && (
            <CButton size="sm" color="primary" onClick={() => setFormState({ mode: 'tambah' })}>
              + Unggah Arsip
            </CButton>
          )
        }
      >
        <div className="d-flex flex-wrap align-items-end gap-3 mb-3">
          <div>
            <label htmlFor="filter-arsip-kategori" className="form-label small mb-1">
              Kategori
            </label>
            <CFormInput
              id="filter-arsip-kategori"
              size="sm"
              list="arsip-kategori-saran"
              placeholder="Semua kategori"
              value={kategori}
              onChange={(e) => {
                setKategori(e.target.value);
                setHalaman(1);
              }}
              style={{ width: '12rem' }}
            />
          </div>
          <div>
            <label htmlFor="filter-arsip-tahun" className="form-label small mb-1">
              Tahun
            </label>
            <CFormInput
              id="filter-arsip-tahun"
              size="sm"
              inputMode="numeric"
              maxLength={4}
              placeholder="Mis. 2026"
              value={tahun}
              invalid={!tahunSah}
              onChange={(e) => {
                setTahun(e.target.value.replace(/\D/g, '').slice(0, 4));
                setHalaman(1);
              }}
              style={{ width: '7.5rem' }}
            />
          </div>
          <div>
            <label htmlFor="filter-arsip-urut" className="form-label small mb-1">
              Urutkan
            </label>
            <CFormSelect
              id="filter-arsip-urut"
              size="sm"
              value={urut}
              onChange={(e) => {
                setUrut(e.target.value as UrutArsip);
                setHalaman(1);
              }}
              style={{ width: '13rem' }}
            >
              {PILIHAN_URUT_ARSIP.map((p) => (
                <option key={p.nilai} value={p.nilai}>
                  {p.label}
                </option>
              ))}
            </CFormSelect>
          </div>
          {adaFilterAktif && (
            <CButton size="sm" color="secondary" variant="outline" onClick={resetFilter}>
              Reset
            </CButton>
          )}
        </div>

        {!tahunSah && (
          <p className="text-warning small mb-2">Masukkan 4 digit tahun (mis. 2026) untuk menyaring berdasarkan tahun.</p>
        )}

        <datalist id="arsip-kategori-saran">
          {daftarKategoriSaran.map((k) => (
            <option key={k} value={k} />
          ))}
        </datalist>

        {query.isError ? (
          <div className="text-center py-4">
            <p className="text-danger">{pesanGalat(query.error)}</p>
            <CButton size="sm" color="primary" onClick={() => void query.refetch()}>
              Coba Lagi
            </CButton>
          </div>
        ) : (
          <>
            {query.isFetching && <CSpinner size="sm" className="mb-2" />}
            <DataTable
              kolom={kolom}
              baris={barisUrut}
              total={query.data?.meta?.total ?? 0}
              halaman={halaman}
              batas={batas}
              cari={cari}
              loading={query.isFetching}
              placeholderCari="Judul atau nomor dokumen"
              kunci={(a) => a.id}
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
          </>
        )}
      </PanelCard>

      {formState && (
        <ModalFormArsip
          key={`${formState.mode}-${formState.arsip?.id ?? 'baru'}`}
          mode={formState.mode}
          arsip={formState.arsip}
          saranKategori={daftarKategoriSaran}
          onTutup={() => setFormState(null)}
        />
      )}

      {pratinjau && (
        <ModalPratinjauArsip
          key={pratinjau.id}
          arsipAwal={pratinjau}
          bolehKelola={bolehKelola}
          onUbah={(a) => {
            setPratinjau(null);
            setFormState({ mode: 'ubah', arsip: a });
          }}
          onTutup={() => setPratinjau(null)}
        />
      )}
    </>
  );
}

const FIELD_FORM = new Set(['judul', 'kategori', 'nomor_dokumen', 'tahun', 'deskripsi', 'file']);

function ModalFormArsip(p: {
  mode: 'tambah' | 'ubah';
  arsip?: ArsipDokumen;
  saranKategori: string[];
  onTutup: () => void;
}) {
  const jenjang = host.jenjang ?? 'YAYASAN';
  const dialog = useDialog();
  const qc = useQueryClient();

  const [nilai, setNilai] = useState<FormArsipNilai>(() =>
    p.arsip ? dariArsipKeForm(p.arsip) : FORM_ARSIP_AWAL,
  );
  const [berkas, setBerkas] = useState<File | null>(null);
  const [galat, setGalat] = useState<ApiFieldError[] | null>(null);

  const simpan = useMutation({
    mutationFn: () => {
      if (p.mode === 'tambah') {
        if (!berkas) throw new Error('Berkas wajib dipilih');
        return unggahArsip(buatFormDataArsip(nilai, berkas));
      }
      return ubahArsip(p.arsip?.id ?? '', keBodyUpdateArsip(nilai));
    },
    onSuccess: async (res) => {
      await qc.invalidateQueries({ queryKey: [jenjang, 'arsip'] });
      p.onTutup();
      dialog.sukses(res.message || 'Arsip berhasil disimpan');
    },
    onError: (err) => {
      if (err instanceof ApiError && err.errors?.length) setGalat(err.errors);
      else dialog.gagal(pesanGalat(err));
    },
  });

  const pesan = (field: string) => galat?.find((e) => e.field === field)?.message;
  const galatLain = (galat ?? []).filter((e) => !FIELD_FORM.has(e.field));
  const maksDeskripsi = p.mode === 'tambah' ? MAKS_DESKRIPSI_UNGGAH : MAKS_DESKRIPSI_UBAH;

  function kirimForm() {
    const hasil = validasiFormArsip(nilai, p.mode, berkas);
    setGalat(hasil.length ? hasil : null);
    if (hasil.length === 0) simpan.mutate();
  }

  return (
    <CModal visible size="lg" backdrop="static" onClose={p.onTutup}>
      <CModalHeader>
        <CModalTitle>{p.mode === 'tambah' ? 'Unggah Arsip Dokumen' : 'Ubah Metadata Arsip'}</CModalTitle>
      </CModalHeader>
      <CModalBody>
        {p.mode === 'ubah' && (
          <CAlert color="info" className="py-2 small">
            Hanya metadata yang dapat diubah. Berkas tidak dapat diganti; untuk mengganti berkas, unggah arsip baru lalu hapus arsip lama.
          </CAlert>
        )}
        {galatLain.length > 0 && (
          <CAlert color="danger" className="py-2">
            {galatLain.map((e) => (
              <div key={`${e.field}-${e.message}`}>{e.message}</div>
            ))}
          </CAlert>
        )}

        <CRow className="mb-3">
          <CFormLabel htmlFor="arsip-judul" className="col-sm-3 col-form-label">
            Judul <span className="text-danger">*</span>
          </CFormLabel>
          <CCol sm={9}>
            <CFormInput
              id="arsip-judul"
              maxLength={255}
              placeholder="Mis. SK Pengangkatan Wali Kelas 2026/2027"
              value={nilai.judul}
              invalid={pesan('judul') !== undefined}
              onChange={(e) => setNilai((s) => ({ ...s, judul: e.target.value }))}
            />
            {pesan('judul') && <CFormFeedback invalid className="d-block">{pesan('judul')}</CFormFeedback>}
          </CCol>
        </CRow>

        <CRow className="mb-3">
          <CFormLabel htmlFor="arsip-kategori" className="col-sm-3 col-form-label">
            Kategori <span className="text-danger">*</span>
          </CFormLabel>
          <CCol sm={9}>
            <CFormInput
              id="arsip-kategori"
              list="arsip-modal-kategori"
              maxLength={50}
              placeholder="Mis. SK, Akreditasi, Keuangan"
              value={nilai.kategori}
              invalid={pesan('kategori') !== undefined}
              onChange={(e) => setNilai((s) => ({ ...s, kategori: e.target.value }))}
            />
            <datalist id="arsip-modal-kategori">
              {p.saranKategori.map((k) => (
                <option key={k} value={k} />
              ))}
            </datalist>
            {pesan('kategori') && <CFormFeedback invalid className="d-block">{pesan('kategori')}</CFormFeedback>}
          </CCol>
        </CRow>

        <CRow className="mb-3">
          <CFormLabel htmlFor="arsip-nomor" className="col-sm-3 col-form-label">
            Nomor Dokumen
          </CFormLabel>
          <CCol sm={9}>
            <CFormInput
              id="arsip-nomor"
              maxLength={100}
              placeholder="Opsional, mis. 012/YPBT/SK/2026"
              value={nilai.nomor_dokumen}
              invalid={pesan('nomor_dokumen') !== undefined}
              onChange={(e) => setNilai((s) => ({ ...s, nomor_dokumen: e.target.value }))}
            />
            {pesan('nomor_dokumen') && (
              <CFormFeedback invalid className="d-block">{pesan('nomor_dokumen')}</CFormFeedback>
            )}
          </CCol>
        </CRow>

        <CRow className="mb-3">
          <CFormLabel htmlFor="arsip-tahun" className="col-sm-3 col-form-label">
            Tahun
          </CFormLabel>
          <CCol sm={9}>
            <CFormInput
              id="arsip-tahun"
              inputMode="numeric"
              maxLength={4}
              placeholder="Opsional, 4 digit (mis. 2026)"
              value={nilai.tahun}
              invalid={pesan('tahun') !== undefined}
              onChange={(e) => setNilai((s) => ({ ...s, tahun: e.target.value.replace(/\D/g, '').slice(0, 4) }))}
            />
            {pesan('tahun') && <CFormFeedback invalid className="d-block">{pesan('tahun')}</CFormFeedback>}
          </CCol>
        </CRow>

        <CRow className="mb-3">
          <CFormLabel htmlFor="arsip-deskripsi" className="col-sm-3 col-form-label">
            Deskripsi
          </CFormLabel>
          <CCol sm={9}>
            <CFormTextarea
              id="arsip-deskripsi"
              rows={3}
              maxLength={maksDeskripsi}
              placeholder="Ringkasan isi atau lokasi fisik dokumen (opsional)"
              value={nilai.deskripsi}
              invalid={pesan('deskripsi') !== undefined}
              onChange={(e) => setNilai((s) => ({ ...s, deskripsi: e.target.value }))}
            />
            <div className="d-flex justify-content-between">
              {pesan('deskripsi') ? (
                <CFormFeedback invalid className="d-block">{pesan('deskripsi')}</CFormFeedback>
              ) : (
                <span />
              )}
              <small className="text-body-secondary">
                {nilai.deskripsi.length}/{maksDeskripsi}
              </small>
            </div>
          </CCol>
        </CRow>

        {p.mode === 'tambah' && (
          <CRow className="mb-2">
            <CFormLabel htmlFor="arsip-file" className="col-sm-3 col-form-label">
              Berkas <span className="text-danger">*</span>
            </CFormLabel>
            <CCol sm={9}>
              <CFormInput
                id="arsip-file"
                type="file"
                accept="application/pdf,image/jpeg,image/png"
                invalid={pesan('file') !== undefined}
                onChange={(e) => setBerkas(e.target.files?.[0] ?? null)}
              />
              <small className="text-body-secondary d-block mt-1">
                Format PDF, JPG, atau PNG, ukuran maksimal 10 MB.
              </small>
              {berkas && (
                <div className="small mt-1">
                  Dipilih: <strong>{berkas.name}</strong> ({formatUkuranBerkas(berkas.size)})
                </div>
              )}
              {pesan('file') && <CFormFeedback invalid className="d-block">{pesan('file')}</CFormFeedback>}
            </CCol>
          </CRow>
        )}
      </CModalBody>
      <CModalFooter>
        <CButton color="secondary" variant="outline" onClick={p.onTutup} disabled={simpan.isPending}>
          Batal
        </CButton>
        <CButton color="primary" onClick={kirimForm} disabled={simpan.isPending}>
          {simpan.isPending && <CSpinner size="sm" className="me-2" />}
          {p.mode === 'tambah' ? 'Unggah' : 'Simpan Perubahan'}
        </CButton>
      </CModalFooter>
    </CModal>
  );
}

function ModalPratinjauArsip(p: {
  arsipAwal: ArsipDokumen;
  bolehKelola: boolean;
  onUbah: (a: ArsipDokumen) => void;
  onTutup: () => void;
}) {
  const jenjang = host.jenjang ?? 'YAYASAN';
  const dialog = useDialog();
  const detailQ = useQuery({
    queryKey: [jenjang, 'arsip', 'detail', p.arsipAwal.id],
    queryFn: () => detailArsip(p.arsipAwal.id),
    retry: false,
  });

  const data = detailQ.data?.data ?? p.arsipAwal;
  const namaUnduh = namaUnduhArsip(data);

  const [urlPratinjau, setUrlPratinjau] = useState<string | null>(null);
  const [mimePratinjau, setMimePratinjau] = useState<string | null>(data.mime_type ?? null);
  const [memuatBerkas, setMemuatBerkas] = useState(true);
  const [galatBerkas, setGalatBerkas] = useState<string | null>(null);

  useEffect(() => {
    let aktif = true;
    let urlLokal: string | null = null;
    setMemuatBerkas(true);
    setGalatBerkas(null);
    ambilBerkasArsip(p.arsipAwal.id, false)
      .then((blob) => {
        if (!aktif) return;
        urlLokal = URL.createObjectURL(blob);
        setUrlPratinjau(urlLokal);
        setMimePratinjau(blob.type || data.mime_type || null);
      })
      .catch((err) => {
        if (!aktif) return;
        setGalatBerkas(pesanGalat(err));
      })
      .finally(() => {
        if (aktif) setMemuatBerkas(false);
      });
    return () => {
      aktif = false;
      if (urlLokal) URL.revokeObjectURL(urlLokal);
    };
  }, [p.arsipAwal.id, data.mime_type]);

  const unduhMut = useMutation({
    mutationFn: () => unduhBerkasArsip(data.id, namaUnduh),
    onError: (err) => dialog.gagal(pesanGalat(err)),
  });

  const tabMut = useMutation({
    mutationFn: () => bukaBerkasArsipTab(data.id),
    onError: (err) => dialog.gagal(pesanGalat(err)),
  });

  const tipe = tipePratinjauBerkas(mimePratinjau ?? data.mime_type);

  return (
    <CModal visible size="xl" onClose={p.onTutup}>
      <CModalHeader>
        <CModalTitle>Pratinjau Arsip Dokumen</CModalTitle>
      </CModalHeader>
      <CModalBody>
        {detailQ.isFetching && <CSpinner size="sm" className="mb-2" />}
        {detailQ.isError && <CAlert color="warning" className="py-2 small">{pesanGalat(detailQ.error)}</CAlert>}

        <dl className="row mb-3 small">
          <dt className="col-sm-3 text-body-secondary">Judul</dt>
          <dd className="col-sm-9 fw-medium">{data.judul}</dd>

          <dt className="col-sm-3 text-body-secondary">Kategori</dt>
          <dd className="col-sm-9"><CBadge color="info">{data.kategori}</CBadge></dd>

          <dt className="col-sm-3 text-body-secondary">Nomor Dokumen</dt>
          <dd className="col-sm-9">{data.nomor_dokumen ?? '-'}</dd>

          <dt className="col-sm-3 text-body-secondary">Tahun</dt>
          <dd className="col-sm-9">{data.tahun ?? '-'}</dd>

          <dt className="col-sm-3 text-body-secondary">Pengunggah</dt>
          <dd className="col-sm-9">{data.nama_uploader ?? '-'}</dd>

          <dt className="col-sm-3 text-body-secondary">Berkas</dt>
          <dd className="col-sm-9">
            {data.nama_berkas ?? '-'}
            {data.ukuran_berkas !== null && data.ukuran_berkas !== undefined
              ? ` (${formatUkuranBerkas(data.ukuran_berkas)})`
              : ''}
          </dd>

          <dt className="col-sm-3 text-body-secondary">Tanggal Unggah</dt>
          <dd className="col-sm-9">
            {tanggalIndonesia(data.created_at)}
            {data.updated_at !== data.created_at ? ` · Diperbarui ${tanggalIndonesia(data.updated_at)}` : ''}
          </dd>

          {data.deskripsi && (
            <>
              <dt className="col-sm-3 text-body-secondary">Deskripsi</dt>
              <dd className="col-sm-9" style={{ whiteSpace: 'pre-wrap' }}>{data.deskripsi}</dd>
            </>
          )}
        </dl>

        <div className="border rounded p-2 bg-body-tertiary">
          {memuatBerkas ? (
            <div className="text-center py-5">
              <CSpinner size="sm" className="me-2" />
              Memuat pratinjau berkas…
            </div>
          ) : galatBerkas ? (
            <CAlert color="warning" className="mb-0 small">
              Pratinjau berkas tidak dapat dimuat: {galatBerkas}
            </CAlert>
          ) : urlPratinjau && tipe === 'gambar' ? (
            <div className="text-center">
              <img
                src={urlPratinjau}
                alt={data.judul}
                style={{ maxWidth: '100%', maxHeight: '65vh', objectFit: 'contain' }}
              />
            </div>
          ) : urlPratinjau && tipe === 'pdf' ? (
            <iframe
              src={urlPratinjau}
              title={`Pratinjau ${data.judul}`}
              style={{ width: '100%', height: '65vh', border: 0 }}
            />
          ) : (
            <div className="text-center py-4 small text-body-secondary">
              Pratinjau langsung tidak tersedia untuk format ini. Gunakan tombol Unduh Berkas di bawah.
            </div>
          )}
        </div>
      </CModalBody>
      <CModalFooter>
        <CButton color="primary" variant="outline" disabled={tabMut.isPending} onClick={() => tabMut.mutate()}>
          Buka di Tab Baru
        </CButton>
        <CButton color="success" variant="outline" disabled={unduhMut.isPending} onClick={() => unduhMut.mutate()}>
          {unduhMut.isPending && <CSpinner size="sm" className="me-1" />}
          Unduh Berkas
        </CButton>
        {p.bolehKelola && (
          <CButton color="warning" variant="outline" onClick={() => p.onUbah(data)}>
            Ubah Metadata
          </CButton>
        )}
        <CButton color="secondary" onClick={p.onTutup}>
          Tutup
        </CButton>
      </CModalFooter>
    </CModal>
  );
}
