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
  CMS_ROLE_LIST,
  JENJANG_SLUG_LIST,
  type CmsRole,
  type CmsUserRow,
  type JenjangSlug,
} from '@bintar-cms/types';
import { useState, type FormEvent } from 'react';
import { DataTable, type Kolom } from '../../components/ui/DataTable';
import { useDialog } from '../../components/ui/Dialogs';
import { PanelCard } from '../../components/ui/PanelCard';
import { KODE_JENJANG, NAMA_ROLE } from '../../lib/access';
import { ambil, ApiError, hapus, kirim, ubah } from '../../lib/api-client';

interface FormUserState {
  id?: string;
  username: string;
  email: string;
  nama_lengkap: string;
  password: string;
  role: CmsRole;
  jenjang_slug: JenjangSlug;
  aktif: boolean;
}

const KOSONG_FORM = (): FormUserState => ({
  username: '',
  email: '',
  nama_lengkap: '',
  password: '',
  role: 'EDITOR',
  jenjang_slug: 'sd',
  aktif: true,
});

export function UsersPage() {
  const qc = useQueryClient();
  const dialog = useDialog();
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(20);
  const [cari, setCari] = useState('');
  const [modalTerbuka, setModalTerbuka] = useState(false);
  const [form, setForm] = useState<FormUserState>(KOSONG_FORM);

  const { data, isLoading } = useQuery({
    queryKey: ['cms', 'users', page, limit, cari],
    queryFn: () => ambil<CmsUserRow[]>('/users', { params: { page, limit, q: cari || undefined } }),
  });

  const simpanMut = useMutation({
    mutationFn: (payload: FormUserState) => {
      if (payload.id) {
        return ubah<CmsUserRow>(`/users/${payload.id}`, {
          email: payload.email,
          nama_lengkap: payload.nama_lengkap,
          role: payload.role,
          jenjang_slug: payload.role === 'OPERATOR_JENJANG' ? payload.jenjang_slug : null,
          aktif: payload.aktif,
          ...(payload.password.trim() ? { password: payload.password } : {}),
        });
      }
      return kirim<CmsUserRow>('/users', {
        username: payload.username,
        email: payload.email,
        nama_lengkap: payload.nama_lengkap,
        password: payload.password,
        role: payload.role,
        jenjang_slug: payload.role === 'OPERATOR_JENJANG' ? payload.jenjang_slug : null,
        aktif: payload.aktif,
      });
    },
    onSuccess: (res) => {
      void qc.invalidateQueries({ queryKey: ['cms', 'users'] });
      setModalTerbuka(false);
      dialog.sukses(res.message);
    },
    onError: (err) => dialog.gagal(err instanceof ApiError ? err.message : 'Gagal menyimpan pengguna'),
  });

  const hapusMut = useMutation({
    mutationFn: (id: string) => hapus(`/users/${id}`),
    onSuccess: (res) => {
      void qc.invalidateQueries({ queryKey: ['cms', 'users'] });
      dialog.sukses(res.message);
    },
    onError: (err) => dialog.gagal(err instanceof ApiError ? err.message : 'Gagal menghapus pengguna'),
  });

  function bukaUbah(u: CmsUserRow) {
    setForm({
      id: u.id,
      username: u.username,
      email: u.email,
      nama_lengkap: u.nama_lengkap,
      password: '',
      role: u.role,
      jenjang_slug: u.jenjang_slug ?? 'sd',
      aktif: u.aktif,
    });
    setModalTerbuka(true);
  }

  async function konfirmasiHapus(u: CmsUserRow) {
    const ya = await dialog.konfirmasi({ pesan: `Hapus akun "${u.username}" secara permanen?` });
    if (ya) hapusMut.mutate(u.id);
  }

  const kolom: Kolom<CmsUserRow>[] = [
    { judul: 'Username', sel: (b) => <strong>{b.username}</strong> },
    { judul: 'Nama Lengkap', sel: (b) => b.nama_lengkap },
    { judul: 'Email', sel: (b) => b.email },
    {
      judul: 'Peran',
      sel: (b) => (
        <>
          {NAMA_ROLE[b.role]}
          {b.jenjang_slug ? <CBadge color="info" className="ms-1">{KODE_JENJANG[b.jenjang_slug]}</CBadge> : null}
        </>
      ),
    },
    {
      judul: 'Status',
      lebar: '90px',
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
        judul="Daftar Pengguna CMS"
        aksi={
          <CButton
            color="primary"
            size="sm"
            onClick={() => {
              setForm(KOSONG_FORM());
              setModalTerbuka(true);
            }}
          >
            + Tambah Pengguna
          </CButton>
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
          placeholderCari="Cari username, nama, email…"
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
            <CModalTitle>{form.id ? 'Ubah Pengguna' : 'Tambah Pengguna CMS'}</CModalTitle>
          </CModalHeader>
          <CModalBody>
            <CRow className="mb-3">
              <CFormLabel className="col-sm-3 col-form-label">Username</CFormLabel>
              <CCol sm={9}>
                <CFormInput
                  required
                  disabled={Boolean(form.id)}
                  value={form.username}
                  onChange={(e) => setForm({ ...form, username: e.target.value })}
                />
              </CCol>
            </CRow>
            <CRow className="mb-3">
              <CFormLabel className="col-sm-3 col-form-label">Nama Lengkap</CFormLabel>
              <CCol sm={9}>
                <CFormInput
                  required
                  value={form.nama_lengkap}
                  onChange={(e) => setForm({ ...form, nama_lengkap: e.target.value })}
                />
              </CCol>
            </CRow>
            <CRow className="mb-3">
              <CFormLabel className="col-sm-3 col-form-label">Email</CFormLabel>
              <CCol sm={9}>
                <CFormInput
                  type="email"
                  required
                  value={form.email}
                  onChange={(e) => setForm({ ...form, email: e.target.value })}
                />
              </CCol>
            </CRow>
            <CRow className="mb-3">
              <CFormLabel className="col-sm-3 col-form-label">Peran</CFormLabel>
              <CCol sm={5}>
                <CFormSelect
                  value={form.role}
                  onChange={(e) => setForm({ ...form, role: e.target.value as CmsRole })}
                >
                  {CMS_ROLE_LIST.map((r) => (
                    <option key={r} value={r}>
                      {NAMA_ROLE[r]}
                    </option>
                  ))}
                </CFormSelect>
              </CCol>
              {form.role === 'OPERATOR_JENJANG' && (
                <CCol sm={4}>
                  <CFormSelect
                    value={form.jenjang_slug}
                    onChange={(e) => setForm({ ...form, jenjang_slug: e.target.value as JenjangSlug })}
                  >
                    {JENJANG_SLUG_LIST.map((j) => (
                      <option key={j} value={j}>
                        {KODE_JENJANG[j]}
                      </option>
                    ))}
                  </CFormSelect>
                </CCol>
              )}
            </CRow>
            <CRow className="mb-3">
              <CFormLabel className="col-sm-3 col-form-label">
                {form.id ? 'Reset Kata Sandi' : 'Kata Sandi'}
              </CFormLabel>
              <CCol sm={9}>
                <CFormInput
                  type="password"
                  required={!form.id}
                  minLength={8}
                  placeholder={form.id ? 'Kosongkan jika tidak ingin mengubah kata sandi' : 'Minimal 8 karakter'}
                  value={form.password}
                  onChange={(e) => setForm({ ...form, password: e.target.value })}
                />
              </CCol>
            </CRow>
            <CRow className="mb-0">
              <CFormLabel className="col-sm-3 col-form-label">Status Akun</CFormLabel>
              <CCol sm={9} className="pt-1">
                <CFormCheck
                  id="usr-aktif"
                  label="Akun aktif dapat login"
                  checked={form.aktif}
                  onChange={(e) => setForm({ ...form, aktif: e.target.checked })}
                />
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
