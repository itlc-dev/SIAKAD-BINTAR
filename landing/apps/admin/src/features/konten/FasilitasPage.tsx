import {
  CBadge,
  CButton,
  CCol,
  CFormCheck,
  CFormInput,
  CFormLabel,
  CFormSelect,
  CModal,
  CModalBody,
  CModalFooter,
  CModalHeader,
  CModalTitle,
  CRow,
} from '@coreui/react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  JENJANG_SLUG_LIST,
  type CreateFasilitasRequest,
  type FasilitasItem,
  type JenjangSlug,
} from '@bintar-cms/types';
import { useState, type FormEvent } from 'react';
import { DataTable, type Kolom } from '../../components/ui/DataTable';
import { useDialog } from '../../components/ui/Dialogs';
import { FileUploader } from '../../components/ui/FileUploader';
import { PanelCard } from '../../components/ui/PanelCard';
import { KODE_JENJANG, resolveMediaUrl } from '../../lib/access';
import { ambil, ApiError, hapus, kirim, ubah } from '../../lib/api-client';

interface FormFasilitasState {
  id?: string;
  judul: string;
  gambar_url: string;
  jenjang_slugs: JenjangSlug[];
  urutan: number;
  aktif: boolean;
}

const KOSONG_FORM = (): FormFasilitasState => ({
  judul: '',
  gambar_url: '',
  jenjang_slugs: [...JENJANG_SLUG_LIST],
  urutan: 0,
  aktif: true,
});

export function FasilitasPage() {
  const qc = useQueryClient();
  const dialog = useDialog();
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(20);
  const [cari, setCari] = useState('');
  const [filterJenjang, setFilterJenjang] = useState('');
  const [modalTerbuka, setModalTerbuka] = useState(false);
  const [form, setForm] = useState<FormFasilitasState>(KOSONG_FORM);

  const { data, isLoading } = useQuery({
    queryKey: ['cms', 'fasilitas', page, limit, cari, filterJenjang],
    queryFn: () =>
      ambil<FasilitasItem[]>('/fasilitas', {
        params: { page, limit, q: cari || undefined, slug_jenjang: filterJenjang || undefined },
      }),
  });

  const simpanMut = useMutation({
    mutationFn: (payload: FormFasilitasState) => {
      const body: CreateFasilitasRequest = {
        judul: payload.judul,
        gambar_url: payload.gambar_url.trim() || null,
        jenjang_slugs: payload.jenjang_slugs,
        urutan: Number(payload.urutan),
        aktif: payload.aktif,
      };
      return payload.id ? ubah<FasilitasItem>(`/fasilitas/${payload.id}`, body) : kirim<FasilitasItem>('/fasilitas', body);
    },
    onSuccess: (res) => {
      void qc.invalidateQueries({ queryKey: ['cms'] });
      setModalTerbuka(false);
      dialog.sukses(res.message);
    },
    onError: (err) => dialog.gagal(err instanceof ApiError ? err.message : 'Gagal menyimpan fasilitas'),
  });

  const hapusMut = useMutation({
    mutationFn: (id: string) => hapus(`/fasilitas/${id}`),
    onSuccess: (res) => {
      void qc.invalidateQueries({ queryKey: ['cms'] });
      dialog.sukses(res.message);
    },
    onError: (err) => dialog.gagal(err instanceof ApiError ? err.message : 'Gagal menghapus fasilitas'),
  });

  function toggleJenjang(slug: JenjangSlug) {
    setForm((prev) => {
      const ada = prev.jenjang_slugs.includes(slug);
      return {
        ...prev,
        jenjang_slugs: ada ? prev.jenjang_slugs.filter((s) => s !== slug) : [...prev.jenjang_slugs, slug],
      };
    });
  }

  function bukaUbah(item: FasilitasItem) {
    setForm({
      id: item.id,
      judul: item.judul,
      gambar_url: item.gambar_url ?? '',
      jenjang_slugs: item.jenjang_slugs,
      urutan: item.urutan,
      aktif: item.aktif,
    });
    setModalTerbuka(true);
  }

  async function konfirmasiHapus(item: FasilitasItem) {
    const ya = await dialog.konfirmasi({ pesan: `Hapus fasilitas "${item.judul}"?` });
    if (ya) hapusMut.mutate(item.id);
  }

  const kolom: Kolom<FasilitasItem>[] = [
    { judul: 'Urutan', rata: 'tengah', lebar: '80px', sel: (b) => b.urutan },
    { judul: 'Nama Fasilitas', sel: (b) => b.judul },
    {
      judul: 'Jenjang',
      sel: (b) => (
        <div className="d-flex flex-wrap gap-1">
          {b.jenjang_slugs.map((j) => (
            <CBadge key={j} color="light" textColor="dark">
              {KODE_JENJANG[j]}
            </CBadge>
          ))}
        </div>
      ),
    },
    {
      judul: 'Status',
      lebar: '95px',
      sel: (b) => <CBadge color={b.aktif ? 'success' : 'secondary'}>{b.aktif ? 'Aktif' : 'Nonaktif'}</CBadge>,
    },
    {
      judul: 'Aksi',
      rata: 'tengah',
      lebar: '140px',
      sel: (b) => (
        <div className="d-flex justify-content-center gap-1">
          <CButton size="sm" color="primary" variant="outline" onClick={() => bukaUbah(b)}>
            Ubah
          </CButton>
          <CButton size="sm" color="danger" variant="outline" onClick={() => void konfirmasiHapus(b)}>
            Hapus
          </CButton>
        </div>
      ),
    },
  ];

  function submit(e: FormEvent) {
    e.preventDefault();
    simpanMut.mutate(form);
  }

  return (
    <>
      <PanelCard
        judul="Daftar Fasilitas Sekolah"
        aksi={
          <div className="d-flex flex-wrap gap-2 align-items-center">
            <CFormSelect
              size="sm"
              style={{ width: 'auto' }}
              value={filterJenjang}
              onChange={(e) => {
                setFilterJenjang(e.target.value);
                setPage(1);
              }}
            >
              <option value="">Semua Jenjang</option>
              {JENJANG_SLUG_LIST.map((j) => (
                <option key={j} value={j}>
                  {KODE_JENJANG[j]}
                </option>
              ))}
            </CFormSelect>
            <CButton
              color="primary"
              size="sm"
              onClick={() => {
                setForm(KOSONG_FORM());
                setModalTerbuka(true);
              }}
            >
              + Tambah Fasilitas
            </CButton>
          </div>
        }
      >
        <DataTable
          kolom={kolom}
          baris={data?.data ?? []}
          total={data?.meta?.total ?? 0}
          halaman={page}
          batas={limit}
          cari={cari}
          loading={isLoading}
          placeholderCari="Cari nama fasilitas…"
          onHalaman={setPage}
          onBatas={(b) => {
            setLimit(b);
            setPage(1);
          }}
          onCari={(c) => {
            setCari(c);
            setPage(1);
          }}
          kunci={(b) => b.id}
        />
      </PanelCard>

      <CModal visible={modalTerbuka} size="lg" backdrop="static" onClose={() => setModalTerbuka(false)}>
        <form onSubmit={submit}>
          <CModalHeader>
            <CModalTitle>{form.id ? 'Ubah Fasilitas' : 'Tambah Fasilitas'}</CModalTitle>
          </CModalHeader>
          <CModalBody>
            <CRow className="mb-3">
              <CFormLabel className="col-sm-3 col-form-label">
                Nama Fasilitas <span className="text-danger">*</span>
              </CFormLabel>
              <CCol sm={9}>
                <CFormInput required value={form.judul} onChange={(e) => setForm({ ...form, judul: e.target.value })} />
              </CCol>
            </CRow>
            <CRow className="mb-3">
              <CFormLabel className="col-sm-3 col-form-label">Jenjang Terkait</CFormLabel>
              <CCol sm={9} className="d-flex flex-wrap gap-3 pt-1">
                {JENJANG_SLUG_LIST.map((j) => (
                  <CFormCheck
                    key={j}
                    id={`fas-${j}`}
                    label={KODE_JENJANG[j]}
                    checked={form.jenjang_slugs.includes(j)}
                    onChange={() => toggleJenjang(j)}
                  />
                ))}
              </CCol>
            </CRow>
            <CRow className="mb-3">
              <CFormLabel className="col-sm-3 col-form-label">Urutan &amp; Status</CFormLabel>
              <CCol sm={4}>
                <CFormInput
                  type="number"
                  min={0}
                  value={form.urutan}
                  onChange={(e) => setForm({ ...form, urutan: Number(e.target.value) })}
                />
              </CCol>
              <CCol sm={5} className="d-flex align-items-center">
                <CFormCheck
                  id="fas-aktif"
                  label="Tampilkan di situs publik"
                  checked={form.aktif}
                  onChange={(e) => setForm({ ...form, aktif: e.target.checked })}
                />
              </CCol>
            </CRow>
            <CRow className="mb-0">
              <CFormLabel className="col-sm-3 col-form-label">Foto Fasilitas</CFormLabel>
              <CCol sm={9}>
                <div className="d-flex flex-wrap gap-2 align-items-center mb-2">
                  <CFormInput
                    value={form.gambar_url}
                    placeholder="/uploads/..."
                    onChange={(e) => setForm({ ...form, gambar_url: e.target.value })}
                    style={{ flex: 1 }}
                  />
                  <FileUploader
                    terima="GAMBAR"
                    label="Unggah Foto"
                    onSelesai={(m) => setForm({ ...form, gambar_url: m.url_publik })}
                  />
                </div>
                {form.gambar_url && (
                  <img
                    src={resolveMediaUrl(form.gambar_url)}
                    alt="Pratinjau fasilitas"
                    className="cms-thumb"
                    style={{ maxWidth: 260 }}
                  />
                )}
              </CCol>
            </CRow>
          </CModalBody>
          <CModalFooter>
            <CButton type="button" color="secondary" variant="outline" onClick={() => setModalTerbuka(false)}>
              Batal
            </CButton>
            <CButton type="submit" color="primary" disabled={simpanMut.isPending}>
              {simpanMut.isPending ? 'Menyimpan…' : 'Simpan'}
            </CButton>
          </CModalFooter>
        </form>
      </CModal>
    </>
  );
}
