import {
  CBadge,
  CButton,
  CCol,
  CFormCheck,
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
  STATUS_KONTEN_LIST,
  TIPE_POS_LIST,
  type CreatePosRequest,
  type PosItem,
  type StatusKonten,
  type TipePos,
} from '@bintar-cms/types';
import { useState, type FormEvent } from 'react';
import { DataTable, type Kolom } from '../../components/ui/DataTable';
import { useDialog } from '../../components/ui/Dialogs';
import { FileUploader } from '../../components/ui/FileUploader';
import { PanelCard } from '../../components/ui/PanelCard';
import { StatusBadge } from '../../components/ui/StatusBadge';
import { formatTanggalWib, LABEL_TIPE_POS, resolveMediaUrl } from '../../lib/access';
import { ambil, ApiError, hapus, kirim, ubah } from '../../lib/api-client';
import { useSesi } from '../auth/sesi';

interface FormPosState {
  id?: string;
  tipe: TipePos;
  judul: string;
  slug: string;
  ringkasan: string;
  isi: string;
  penulis: string;
  waktu_baca: string;
  sampul_url: string;
  disematkan: boolean;
  berlaku_sampai: string;
  status: StatusKonten;
}

const KOSONG_FORM = (namaPenulis: string): FormPosState => ({
  tipe: 'BERITA',
  judul: '',
  slug: '',
  ringkasan: '',
  isi: '',
  penulis: namaPenulis,
  waktu_baca: '3 menit baca',
  sampul_url: '',
  disematkan: false,
  berlaku_sampai: '',
  status: 'TERBIT',
});

export function PosPage() {
  const { user } = useSesi();
  const qc = useQueryClient();
  const dialog = useDialog();
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(20);
  const [cari, setCari] = useState('');
  const [filterTipe, setFilterTipe] = useState<string>('');
  const [filterStatus, setFilterStatus] = useState<string>('');
  const [modalTerbuka, setModalTerbuka] = useState(false);
  const [form, setForm] = useState<FormPosState>(() => KOSONG_FORM(user?.nama_lengkap ?? 'Tim Redaksi'));

  const { data, isLoading } = useQuery({
    queryKey: ['cms', 'pos', page, limit, cari, filterTipe, filterStatus],
    queryFn: () =>
      ambil<PosItem[]>('/pos', {
        params: {
          page,
          limit,
          q: cari || undefined,
          tipe: filterTipe || undefined,
          status: filterStatus || undefined,
        },
      }),
  });

  const simpanMut = useMutation({
    mutationFn: (payload: FormPosState) => {
      const body: CreatePosRequest = {
        tipe: payload.tipe,
        judul: payload.judul,
        slug: payload.slug.trim() || undefined,
        ringkasan: payload.ringkasan,
        isi: payload.isi,
        penulis: payload.penulis,
        waktu_baca: payload.waktu_baca.trim() || null,
        sampul_url: payload.sampul_url.trim() || null,
        disematkan: payload.tipe === 'PENGUMUMAN' ? payload.disematkan : false,
        berlaku_sampai: payload.tipe === 'PENGUMUMAN' && payload.berlaku_sampai ? payload.berlaku_sampai : null,
        status: payload.status,
      };
      return payload.id ? ubah<PosItem>(`/pos/${payload.id}`, body) : kirim<PosItem>('/pos', body);
    },
    onSuccess: (res) => {
      void qc.invalidateQueries({ queryKey: ['cms'] });
      setModalTerbuka(false);
      dialog.sukses(res.message);
    },
    onError: (err) => dialog.gagal(err instanceof ApiError ? err.message : 'Gagal menyimpan pos'),
  });

  const hapusMut = useMutation({
    mutationFn: (id: string) => hapus(`/pos/${id}`),
    onSuccess: (res) => {
      void qc.invalidateQueries({ queryKey: ['cms'] });
      dialog.sukses(res.message);
    },
    onError: (err) => dialog.gagal(err instanceof ApiError ? err.message : 'Gagal menghapus pos'),
  });

  function bukaTambah() {
    setForm(KOSONG_FORM(user?.nama_lengkap ?? 'Tim Redaksi'));
    setModalTerbuka(true);
  }

  function bukaUbah(item: PosItem) {
    setForm({
      id: item.id,
      tipe: item.tipe,
      judul: item.judul,
      slug: item.slug,
      ringkasan: item.ringkasan,
      isi: item.isi,
      penulis: item.penulis,
      waktu_baca: item.waktu_baca ?? '',
      sampul_url: item.sampul_url ?? '',
      disematkan: item.disematkan,
      berlaku_sampai: item.berlaku_sampai ?? '',
      status: item.status,
    });
    setModalTerbuka(true);
  }

  async function konfirmasiHapus(item: PosItem) {
    const ya = await dialog.konfirmasi({
      pesan: `Apakah Anda yakin akan menghapus "${item.judul}"?`,
    });
    if (ya) hapusMut.mutate(item.id);
  }

  const kolom: Kolom<PosItem>[] = [
    {
      judul: 'Judul',
      sel: (b) => (
        <div>
          <div className="fw-semibold">
            {b.judul}{' '}
            {b.disematkan && (
              <CBadge color="info" className="ms-1">
                Disematkan
              </CBadge>
            )}
          </div>
          <small className="text-body-secondary">/{b.slug}</small>
        </div>
      ),
    },
    { judul: 'Tipe', lebar: '120px', sel: (b) => LABEL_TIPE_POS[b.tipe] },
    { judul: 'Penulis', lebar: '160px', sel: (b) => b.penulis },
    { judul: 'Status', lebar: '95px', sel: (b) => <StatusBadge status={b.status} /> },
    { judul: 'Diperbarui', lebar: '170px', sel: (b) => formatTanggalWib(b.updated_at) },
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
        judul="Daftar Pos (Berita, Pengumuman, Artikel, Prestasi)"
        aksi={
          <div className="d-flex flex-wrap gap-2 align-items-center">
            <CFormSelect
              size="sm"
              style={{ width: 'auto' }}
              value={filterTipe}
              onChange={(e) => {
                setFilterTipe(e.target.value);
                setPage(1);
              }}
            >
              <option value="">Semua Tipe</option>
              {TIPE_POS_LIST.map((t) => (
                <option key={t} value={t}>
                  {LABEL_TIPE_POS[t]}
                </option>
              ))}
            </CFormSelect>
            <CFormSelect
              size="sm"
              style={{ width: 'auto' }}
              value={filterStatus}
              onChange={(e) => {
                setFilterStatus(e.target.value);
                setPage(1);
              }}
            >
              <option value="">Semua Status</option>
              {STATUS_KONTEN_LIST.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </CFormSelect>
            <CButton color="primary" size="sm" onClick={bukaTambah}>
              + Tambah Pos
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
          placeholderCari="Cari judul, ringkasan, penulis…"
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
        <CFormLabel className="d-none" />
        <form onSubmit={submit}>
          <CModalHeader>
            <CModalTitle>{form.id ? 'Ubah Pos' : 'Tambah Pos Baru'}</CModalTitle>
          </CModalHeader>
          <CModalBody>
            <CRow className="mb-3">
              <CFormLabel className="col-sm-3 col-form-label">
                Tipe <span className="text-danger">*</span>
              </CFormLabel>
              <CCol sm={9}>
                <CFormSelect
                  value={form.tipe}
                  onChange={(e) => setForm({ ...form, tipe: e.target.value as TipePos })}
                >
                  {TIPE_POS_LIST.map((t) => (
                    <option key={t} value={t}>
                      {LABEL_TIPE_POS[t]}
                    </option>
                  ))}
                </CFormSelect>
              </CCol>
            </CRow>

            <CRow className="mb-3">
              <CFormLabel className="col-sm-3 col-form-label">
                Judul <span className="text-danger">*</span>
              </CFormLabel>
              <CCol sm={9}>
                <CFormInput
                  required
                  value={form.judul}
                  onChange={(e) => setForm({ ...form, judul: e.target.value })}
                />
              </CCol>
            </CRow>

            <CRow className="mb-3">
              <CFormLabel className="col-sm-3 col-form-label">Slug URL</CFormLabel>
              <CCol sm={9}>
                <CFormInput
                  placeholder="Kosongkan agar dibuat otomatis dari judul"
                  value={form.slug}
                  onChange={(e) => setForm({ ...form, slug: e.target.value })}
                />
              </CCol>
            </CRow>

            <CRow className="mb-3">
              <CFormLabel className="col-sm-3 col-form-label">
                Ringkasan <span className="text-danger">*</span>
              </CFormLabel>
              <CCol sm={9}>
                <CFormTextarea
                  required
                  rows={2}
                  value={form.ringkasan}
                  onChange={(e) => setForm({ ...form, ringkasan: e.target.value })}
                />
              </CCol>
            </CRow>

            <CRow className="mb-3">
              <CFormLabel className="col-sm-3 col-form-label">
                Isi Lengkap <span className="text-danger">*</span>
              </CFormLabel>
              <CCol sm={9}>
                <CFormTextarea
                  required
                  rows={6}
                  placeholder="Pisahkan paragraf dengan baris kosong"
                  value={form.isi}
                  onChange={(e) => setForm({ ...form, isi: e.target.value })}
                />
              </CCol>
            </CRow>

            <CRow className="mb-3">
              <CFormLabel className="col-sm-3 col-form-label">
                Penulis <span className="text-danger">*</span>
              </CFormLabel>
              <CCol sm={5}>
                <CFormInput
                  required
                  value={form.penulis}
                  onChange={(e) => setForm({ ...form, penulis: e.target.value })}
                />
              </CCol>
              <CCol sm={4}>
                <CFormInput
                  placeholder="Waktu baca (opsional)"
                  value={form.waktu_baca}
                  onChange={(e) => setForm({ ...form, waktu_baca: e.target.value })}
                />
              </CCol>
            </CRow>

            <CRow className="mb-3">
              <CFormLabel className="col-sm-3 col-form-label">Gambar Sampul</CFormLabel>
              <CCol sm={9}>
                <div className="d-flex flex-wrap gap-2 align-items-center mb-2">
                  <CFormInput
                    value={form.sampul_url}
                    placeholder="/uploads/..."
                    onChange={(e) => setForm({ ...form, sampul_url: e.target.value })}
                    style={{ flex: 1 }}
                  />
                  <FileUploader
                    terima="GAMBAR"
                    label="Unggah Sampul"
                    onSelesai={(m) => setForm({ ...form, sampul_url: m.url_publik })}
                  />
                </div>
                {form.sampul_url && (
                  <img src={resolveMediaUrl(form.sampul_url)} alt="Pratinjau sampul" className="cms-thumb" style={{ maxWidth: 260 }} />
                )}
              </CCol>
            </CRow>

            {form.tipe === 'PENGUMUMAN' && (
              <CRow className="mb-3">
                <CFormLabel className="col-sm-3 col-form-label">Opsi Pengumuman</CFormLabel>
                <CCol sm={9} className="d-flex flex-wrap gap-3 align-items-center">
                  <CFormCheck
                    id="pos-disematkan"
                    label="Sematkan di bagian atas"
                    checked={form.disematkan}
                    onChange={(e) => setForm({ ...form, disematkan: e.target.checked })}
                  />
                  <CFormInput
                    type="date"
                    style={{ width: 'auto' }}
                    value={form.berlaku_sampai}
                    onChange={(e) => setForm({ ...form, berlaku_sampai: e.target.value })}
                  />
                </CCol>
              </CRow>
            )}

            <CRow className="mb-0">
              <CFormLabel className="col-sm-3 col-form-label">Status</CFormLabel>
              <CCol sm={9}>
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
