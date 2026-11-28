import {
  CAlert, CBadge, CButton, CCol, CFormInput, CModal, CModalBody, CModalFooter, CModalHeader, CModalTitle, CRow, CSpinner, CTable,
} from '@coreui/react';
import { formatNamaKelas, type TemplateKelas } from '@siakad/shared-types';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { host } from '../../app/host';
import { useDialog } from '../../components/ui/Dialogs';
import { ApiError } from '../../lib/api-client';
import { buatTemplateKelas, daftarTemplateKelas, hapusTemplateKelas, ubahTemplateKelas } from './api';

const pesanGalat = (e: unknown) => (e instanceof ApiError ? e.message : 'Terjadi kesalahan pada server');

/**
 * Modal pengelolaan template akhiran/paralel nama kelas (ADM-11, tombol "Template Kelas").
 * Perubahan langsung menyegarkan daftar template sehingga dropdown Nama Kelas di Tambah/Ubah Kelas ikut terbarui.
 */
export function TemplateKelasModal(p: { visible: boolean; onClose: () => void; adaProgram: boolean; contohTingkat: string }) {
  const jenjang = host.jenjang ?? 'YAYASAN';
  const dialog = useDialog();
  const qc = useQueryClient();

  const [namaBaru, setNamaBaru] = useState('');
  const [urutanBaru, setUrutanBaru] = useState('');
  const [galatBaru, setGalatBaru] = useState<string | null>(null);
  const [editId, setEditId] = useState<string | null>(null);
  const [editNama, setEditNama] = useState('');
  const [editUrutan, setEditUrutan] = useState('');

  const q = useQuery({
    queryKey: [jenjang, 'template-kelas'],
    queryFn: () => daftarTemplateKelas(),
    enabled: p.visible,
  });

  const segarkan = () => qc.invalidateQueries({ queryKey: [jenjang, 'template-kelas'] });

  const tambah = useMutation({
    mutationFn: () => {
      const urutan = urutanBaru.trim() === '' ? undefined : Number(urutanBaru);
      return buatTemplateKelas({ nama_template: namaBaru.trim(), ...(urutan !== undefined && Number.isInteger(urutan) ? { urutan } : {}) });
    },
    onSuccess: async () => {
      setNamaBaru('');
      setUrutanBaru('');
      setGalatBaru(null);
      await segarkan();
      dialog.sukses('Template kelas ditambahkan');
    },
    onError: (e) => setGalatBaru(pesanGalat(e)),
  });

  const simpanUbah = useMutation({
    mutationFn: (b: { id: string; nama_template?: string; urutan?: number; is_active?: boolean }) =>
      ubahTemplateKelas(b.id, { nama_template: b.nama_template, urutan: b.urutan, is_active: b.is_active }),
    onSuccess: async () => {
      setEditId(null);
      await segarkan();
    },
    onError: (e) => dialog.gagal(pesanGalat(e)),
  });

  const hapus = useMutation({
    mutationFn: (id: string) => hapusTemplateKelas(id),
    onSuccess: async () => {
      await segarkan();
      dialog.sukses('Template kelas dihapus');
    },
    onError: (e) => dialog.gagal(pesanGalat(e)),
  });

  const daftar = q.data?.data ?? [];
  const contohHasil = namaBaru.trim()
    ? formatNamaKelas(p.contohTingkat, namaBaru.trim(), p.adaProgram ? 'TKR' : null)
    : formatNamaKelas(p.contohTingkat, p.adaProgram ? '1' : 'A', p.adaProgram ? 'TKR' : null);

  function mulaiEdit(t: TemplateKelas) {
    setEditId(t.id);
    setEditNama(t.nama_template);
    setEditUrutan(String(t.urutan));
  }

  async function konfirmasiHapus(t: TemplateKelas) {
    const ya = await dialog.konfirmasi({
      pesan: `Hapus template "${t.nama_template}"? Data kelas yang sudah dibuat sebelumnya tidak akan berubah.`,
      tombol: 'Ya, Hapus',
    });
    if (ya) hapus.mutate(t.id);
  }

  function kirimTambah() {
    if (!namaBaru.trim()) {
      setGalatBaru('Nama template wajib diisi');
      return;
    }
    if (urutanBaru.trim() !== '' && (!/^\d+$/.test(urutanBaru.trim()) || Number(urutanBaru) > 999)) {
      setGalatBaru('Urutan harus angka 0 sampai 999');
      return;
    }
    setGalatBaru(null);
    tambah.mutate();
  }

  function kirimEdit() {
    if (!editId) return;
    if (!editNama.trim()) {
      dialog.gagal('Nama template wajib diisi');
      return;
    }
    const u = Number(editUrutan);
    if (!Number.isInteger(u) || u < 0 || u > 999) {
      dialog.gagal('Urutan harus angka 0 sampai 999');
      return;
    }
    simpanUbah.mutate({ id: editId, nama_template: editNama.trim(), urutan: u });
  }

  return (
    <CModal visible={p.visible} onClose={p.onClose} size="lg" scrollable>
      <CModalHeader>
        <CModalTitle>Template Nama Kelas</CModalTitle>
      </CModalHeader>
      <CModalBody>
        <p className="small text-body-secondary mb-3">
          Akhiran/paralel di bawah digabungkan otomatis dengan Tingkat{p.adaProgram ? ' dan Peminatan' : ''} pada dropdown Nama Kelas.
          Contoh hasil: <strong>{contohHasil}</strong>.
        </p>

        {galatBaru && <CAlert color="danger" className="py-2 small">{galatBaru}</CAlert>}

        <CRow className="g-2 align-items-end mb-3">
          <CCol sm={6}>
            <label className="form-label small mb-1" htmlFor="tpl-kelas-nama">Akhiran / Label Template</label>
            <CFormInput
              id="tpl-kelas-nama"
              size="sm"
              maxLength={30}
              placeholder={p.adaProgram ? 'Mis. 1, 2, A, Unggulan' : 'Mis. A, B, C, Unggulan'}
              value={namaBaru}
              onChange={(e) => setNamaBaru(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Enter') kirimTambah(); }}
              disabled={tambah.isPending}
            />
          </CCol>
          <CCol sm={3}>
            <label className="form-label small mb-1" htmlFor="tpl-kelas-urutan">Urutan</label>
            <CFormInput
              id="tpl-kelas-urutan"
              size="sm"
              inputMode="numeric"
              placeholder={String(daftar.length + 1)}
              value={urutanBaru}
              onChange={(e) => setUrutanBaru(e.target.value.replace(/\D/g, ''))}
              onKeyDown={(e) => { if (e.key === 'Enter') kirimTambah(); }}
              disabled={tambah.isPending}
            />
          </CCol>
          <CCol sm={3}>
            <CButton size="sm" color="primary" className="w-100" onClick={kirimTambah} disabled={tambah.isPending}>
              {tambah.isPending ? 'Menyimpan…' : '+ Tambah'}
            </CButton>
          </CCol>
        </CRow>

        {q.isLoading ? (
          <CSpinner size="sm" />
        ) : q.isError ? (
          <CAlert color="danger" className="small">{pesanGalat(q.error)}</CAlert>
        ) : daftar.length === 0 ? (
          <p className="text-center text-body-secondary py-3 mb-0">Belum ada template kelas. Tambahkan akhiran di atas.</p>
        ) : (
          <CTable small bordered hover className="mb-0">
            <thead>
              <tr>
                <th>Akhiran / Label</th>
                <th className="text-center" style={{ width: 90 }}>Urutan</th>
                <th>Contoh Nama</th>
                <th className="text-center" style={{ width: 100 }}>Status</th>
                <th className="text-center" style={{ width: 210 }}>Aksi</th>
              </tr>
            </thead>
            <tbody>
              {daftar.map((t) => {
                const sedangEdit = editId === t.id;
                return (
                  <tr key={t.id}>
                    <td>
                      {sedangEdit ? (
                        <CFormInput size="sm" maxLength={30} value={editNama} onChange={(e) => setEditNama(e.target.value)} />
                      ) : (
                        <strong>{t.nama_template}</strong>
                      )}
                    </td>
                    <td className="text-center">
                      {sedangEdit ? (
                        <CFormInput size="sm" inputMode="numeric" value={editUrutan} onChange={(e) => setEditUrutan(e.target.value.replace(/\D/g, ''))} />
                      ) : (
                        t.urutan
                      )}
                    </td>
                    <td className="text-body-secondary small">
                      {formatNamaKelas(p.contohTingkat, sedangEdit ? (editNama || t.nama_template) : t.nama_template, p.adaProgram ? 'TKR' : null)}
                    </td>
                    <td className="text-center">
                      <CBadge color={t.is_active ? 'success' : 'secondary'}>{t.is_active ? 'Aktif' : 'Nonaktif'}</CBadge>
                    </td>
                    <td className="text-center">
                      <span className="d-inline-flex gap-1">
                        {sedangEdit ? (
                          <>
                            <CButton size="sm" color="primary" disabled={simpanUbah.isPending} onClick={kirimEdit}>Simpan</CButton>
                            <CButton size="sm" color="secondary" variant="outline" onClick={() => setEditId(null)}>Batal</CButton>
                          </>
                        ) : (
                          <>
                            <CButton size="sm" color="warning" variant="outline" onClick={() => mulaiEdit(t)}>Ubah</CButton>
                            <CButton
                              size="sm"
                              color={t.is_active ? 'secondary' : 'success'}
                              variant="outline"
                              disabled={simpanUbah.isPending}
                              onClick={() => simpanUbah.mutate({ id: t.id, is_active: !t.is_active })}
                            >
                              {t.is_active ? 'Nonaktifkan' : 'Aktifkan'}
                            </CButton>
                            <CButton size="sm" color="danger" variant="outline" disabled={hapus.isPending} onClick={() => void konfirmasiHapus(t)}>
                              Hapus
                            </CButton>
                          </>
                        )}
                      </span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </CTable>
        )}
      </CModalBody>
      <CModalFooter>
        <CButton color="secondary" variant="outline" onClick={p.onClose}>Tutup</CButton>
      </CModalFooter>
    </CModal>
  );
}
