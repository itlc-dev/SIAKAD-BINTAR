import {
  CButton,
  CCol,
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
} from '@coreui/react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  JENJANG_SLUG_LIST,
  STATUS_KONTEN_LIST,
  TINGKAT_PRESTASI_LIST,
  type CreatePrestasiRequest,
  type JenjangSlug,
  type PrestasiItem,
  type StatusKonten,
  type TingkatPrestasi,
} from '@bintar-cms/types';
import { useState, type FormEvent } from 'react';
import { DataTable, type Kolom } from '../../components/ui/DataTable';
import { useDialog } from '../../components/ui/Dialogs';
import { FileUploader } from '../../components/ui/FileUploader';
import { PanelCard } from '../../components/ui/PanelCard';
import { StatusBadge } from '../../components/ui/StatusBadge';
import { KODE_JENJANG, LABEL_TINGKAT_PRESTASI } from '../../lib/access';
import { ambil, ApiError, hapus, kirim, ubah } from '../../lib/api-client';

interface FormPrestasiState {
  id?: string;
  judul: string;
  nama_peraih: string;
  slug_jenjang: JenjangSlug;
  tingkat: TingkatPrestasi;
  tahun: number;
  ringkasan: string;
  foto_url: string;
  status: StatusKonten;
}

const KOSONG_FORM = (): FormPrestasiState => ({
  judul: '',
  nama_peraih: '',
  slug_jenjang: 'smp',
  tingkat: 'KABUPATEN',
  tahun: new Date().getFullYear(),
  ringkasan: '',
  foto_url: '',
  status: 'TERBIT',
});

export function PrestasiPage() {
  const qc = useQueryClient();
  const dialog = useDialog();
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(20);
  const [cari, setCari] = useState('');
  const [filterJenjang, setFilterJenjang] = useState('');
  const [modalTerbuka, setModalTerbuka] = useState(false);
  const [form, setForm] = useState<FormPrestasiState>(KOSONG_FORM);

  const { data, isLoading } = useQuery({
    queryKey: ['cms', 'prestasi', page, limit, cari, filterJenjang],
    queryFn: () =>
      ambil<PrestasiItem[]>('/prestasi', {
        params: { page, limit, q: cari || undefined, slug_jenjang: filterJenjang || undefined },
      }),
  });

  const simpanMut = useMutation({
    mutationFn: (payload: FormPrestasiState) => {
      const body: CreatePrestasiRequest = {
        judul: payload.judul,
        nama_peraih: payload.nama_peraih,
        slug_jenjang: payload.slug_jenjang,
        tingkat: payload.tingkat,
        tahun: Number(payload.tahun),
        ringkasan: payload.ringkasan,
        foto_url: payload.foto_url.trim() || null,
        status: payload.status,
      };
      return payload.id ? ubah<PrestasiItem>(`/prestasi/${payload.id}`, body) : kirim<PrestasiItem>('/prestasi', body);
    },
    onSuccess: (res) => {
      void qc.invalidateQueries({ queryKey: ['cms'] });
      setModalTerbuka(false);
      dialog.sukses(res.message);
    },
    onError: (err) => dialog.gagal(err instanceof ApiError ? err.message : 'Gagal menyimpan prestasi'),
  });

  const hapusMut = useMutation({
    mutationFn: (id: string) => hapus(`/prestasi/${id}`),
    onSuccess: (res) => {
      void qc.invalidateQueries({ queryKey: ['cms'] });
      dialog.sukses(res.message);
    },
    onError: (err) => dialog.gagal(err instanceof ApiError ? err.message : 'Gagal menghapus prestasi'),
  });

  function bukaUbah(item: PrestasiItem) {
    setForm({
      id: item.id,
      judul: item.judul,
      nama_peraih: item.nama_peraih,
      slug_jenjang: item.slug_jenjang,
      tingkat: item.tingkat,
      tahun: item.tahun,
      ringkasan: item.ringkasan,
      foto_url: item.foto_url ?? '',
      status: item.status,
    });
    setModalTerbuka(true);
  }

  async function konfirmasiHapus(item: PrestasiItem) {
    const ya = await dialog.konfirmasi({ pesan: `Hapus prestasi "${item.judul}"?` });
    if (ya) hapusMut.mutate(item.id);
  }

  const kolom: Kolom<PrestasiItem>[] = [
    { judul: 'Tahun', rata: 'tengah', lebar: '80px', sel: (b) => b.tahun },
    { judul: 'Judul Prestasi', sel: (b) => b.judul },
    { judul: 'Peraih', lebar: '170px', sel: (b) => b.nama_peraih },
    { judul: 'Jenjang', lebar: '95px', sel: (b) => b.kode_jenjang },
    { judul: 'Tingkat', lebar: '125px', sel: (b) => LABEL_TINGKAT_PRESTASI[b.tingkat] },
    { judul: 'Status', lebar: '90px', sel: (b) => <StatusBadge status={b.status} /> },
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
        judul="Daftar Prestasi Siswa"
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
              + Tambah Prestasi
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
          placeholderCari="Cari judul lomba atau nama peraih…"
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
            <CModalTitle>{form.id ? 'Ubah Prestasi' : 'Tambah Prestasi'}</CModalTitle>
          </CModalHeader>
          <CModalBody>
            <CRow className="mb-3">
              <CFormLabel className="col-sm-3 col-form-label">
                Judul Prestasi <span className="text-danger">*</span>
              </CFormLabel>
              <CCol sm={9}>
                <CFormInput required value={form.judul} onChange={(e) => setForm({ ...form, judul: e.target.value })} />
              </CCol>
            </CRow>
            <CRow className="mb-3">
              <CFormLabel className="col-sm-3 col-form-label">
                Nama Siswa / Tim <span className="text-danger">*</span>
              </CFormLabel>
              <CCol sm={9}>
                <CFormInput
                  required
                  value={form.nama_peraih}
                  onChange={(e) => setForm({ ...form, nama_peraih: e.target.value })}
                />
              </CCol>
            </CRow>
            <CRow className="mb-3">
              <CFormLabel className="col-sm-3 col-form-label">Jenjang &amp; Tingkat</CFormLabel>
              <CCol sm={4}>
                <CFormSelect
                  value={form.slug_jenjang}
                  onChange={(e) => setForm({ ...form, slug_jenjang: e.target.value as JenjangSlug })}
                >
                  {JENJANG_SLUG_LIST.map((j) => (
                    <option key={j} value={j}>
                      {KODE_JENJANG[j]}
                    </option>
                  ))}
                </CFormSelect>
              </CCol>
              <CCol sm={5}>
                <CFormSelect
                  value={form.tingkat}
                  onChange={(e) => setForm({ ...form, tingkat: e.target.value as TingkatPrestasi })}
                >
                  {TINGKAT_PRESTASI_LIST.map((t) => (
                    <option key={t} value={t}>
                      {LABEL_TINGKAT_PRESTASI[t]}
                    </option>
                  ))}
                </CFormSelect>
              </CCol>
            </CRow>
            <CRow className="mb-3">
              <CFormLabel className="col-sm-3 col-form-label">Tahun &amp; Status</CFormLabel>
              <CCol sm={4}>
                <CFormInput
                  type="number"
                  min={1990}
                  max={2100}
                  required
                  value={form.tahun}
                  onChange={(e) => setForm({ ...form, tahun: Number(e.target.value) })}
                />
              </CCol>
              <CCol sm={5}>
                <CFormSelect
                  value={form.status}
                  onChange={(e) => setForm({ ...form, status: e.target.value as StatusKonten })}
                >
                  {STATUS_KONTEN_LIST.map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </CFormSelect>
              </CCol>
            </CRow>
            <CRow className="mb-3">
              <CFormLabel className="col-sm-3 col-form-label">Ringkasan</CFormLabel>
              <CCol sm={9}>
                <CFormTextarea
                  rows={2}
                  value={form.ringkasan}
                  onChange={(e) => setForm({ ...form, ringkasan: e.target.value })}
                />
              </CCol>
            </CRow>
            <CRow className="mb-0">
              <CFormLabel className="col-sm-3 col-form-label">Foto Dokumentasi</CFormLabel>
              <CCol sm={9}>
                <div className="d-flex flex-wrap gap-2 align-items-center">
                  <CFormInput
                    value={form.foto_url}
                    placeholder="/uploads/..."
                    onChange={(e) => setForm({ ...form, foto_url: e.target.value })}
                    style={{ flex: 1 }}
                  />
                  <FileUploader
                    terima="GAMBAR"
                    label="Unggah Foto"
                    onSelesai={(m) => setForm({ ...form, foto_url: m.url_publik })}
                  />
                </div>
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
