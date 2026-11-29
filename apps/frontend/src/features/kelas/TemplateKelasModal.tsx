import {
  CAlert, CBadge, CButton, CCol, CFormInput, CFormSelect, CModal, CModalBody, CModalFooter, CModalHeader, CModalTitle, CRow, CSpinner, CTable,
} from '@coreui/react';
import { formatNamaRombel, type TemplateKelas } from '@siakad/shared-types';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { host } from '../../app/host';
import { useDialog } from '../../components/ui/Dialogs';
import { ApiError } from '../../lib/api-client';
import { buatTemplateKelas, daftarTemplateKelas, hapusTemplateKelas, ubahTemplateKelas, type PayloadPosisiTemplate } from './api';
import { parsePilihanPosisiTemplate } from './template-kelas';

const pesanGalat = (e: unknown) => (e instanceof ApiError ? e.message : 'Terjadi kesalahan pada server');

/**
 * Modal pengelolaan template akhiran/paralel nama rombel (ADM-12, tombol "Template Rombel").
 * Urutan selalu rapat 1..N (otomatis mengisi yang kosong tanpa loncat/ganda) dan dipilih lewat dropdown:
 * paling atas, paling bawah, atau tukar dengan urutan yang sudah ada.
 */
export function TemplateKelasModal(p: { visible: boolean; onClose: () => void; adaProgram: boolean; contohTingkat: string }) {
  const jenjang = host.jenjang ?? 'YAYASAN';
  const dialog = useDialog();
  const qc = useQueryClient();

  const [namaBaru, setNamaBaru] = useState('');
  const [posisiBaru, setPosisiBaru] = useState('BAWAH');
  const [galatBaru, setGalatBaru] = useState<string | null>(null);
  const [editId, setEditId] = useState<string | null>(null);
  const [editNama, setEditNama] = useState('');
  const [editPosisi, setEditPosisi] = useState('TETAP');

  const q = useQuery({
    queryKey: [jenjang, 'template-kelas'],
    queryFn: () => daftarTemplateKelas(),
    enabled: p.visible,
  });

  const segarkan = () => qc.invalidateQueries({ queryKey: [jenjang, 'template-kelas'] });

  const tambah = useMutation({
    mutationFn: () =>
      buatTemplateKelas({
        nama_template: namaBaru.trim(),
        ...parsePilihanPosisiTemplate(posisiBaru),
      }),
    onSuccess: async () => {
      setNamaBaru('');
      setPosisiBaru('BAWAH');
      setGalatBaru(null);
      await segarkan();
      dialog.sukses('Template rombel ditambahkan');
    },
    onError: (e) => setGalatBaru(pesanGalat(e)),
  });

  const simpanUbah = useMutation({
    mutationFn: (b: { id: string; nama_template?: string; is_active?: boolean } & PayloadPosisiTemplate) =>
      ubahTemplateKelas(b.id, {
        nama_template: b.nama_template,
        posisi: b.posisi,
        tukar_dengan_id: b.tukar_dengan_id,
        is_active: b.is_active,
      }),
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
      dialog.sukses('Template rombel dihapus');
    },
    onError: (e) => dialog.gagal(pesanGalat(e)),
  });

  const daftar = q.data?.data ?? [];
  const contohHasil = namaBaru.trim()
    ? formatNamaRombel(p.contohTingkat, namaBaru.trim(), p.adaProgram ? 'TKR' : null)
    : formatNamaRombel(p.contohTingkat, p.adaProgram ? '1' : 'A', p.adaProgram ? 'TKR' : null);

  function mulaiEdit(t: TemplateKelas) {
    setEditId(t.id);
    setEditNama(t.nama_template);
    setEditPosisi('TETAP');
  }

  async function konfirmasiHapus(t: TemplateKelas) {
    const ya = await dialog.konfirmasi({
      pesan: `Hapus template "${t.nama_template}"? Urutan template lain akan dirapatkan otomatis, dan nama rombel yang sudah dibuat sebelumnya tidak berubah.`,
      tombol: 'Ya, Hapus',
    });
    if (ya) hapus.mutate(t.id);
  }

  function kirimTambah() {
    if (!namaBaru.trim()) {
      setGalatBaru('Nama template wajib diisi');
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
    simpanUbah.mutate({
      id: editId,
      nama_template: editNama.trim(),
      ...parsePilihanPosisiTemplate(editPosisi),
    });
  }

  return (
    <CModal visible={p.visible} onClose={p.onClose} size="lg" scrollable>
      <CModalHeader>
        <CModalTitle>Template Nama Rombel</CModalTitle>
      </CModalHeader>
      <CModalBody>
        <p className="small text-body-secondary mb-3">
          Akhiran/paralel di bawah menentukan pilihan ujung rombel pada dropdown Nama Rombel sesuai Tingkat{p.adaProgram ? ' dan Peminatan' : ''} kelas.
          Contoh hasil: <strong>{contohHasil}</strong>. Urutan selalu rapat tanpa loncat atau duplikat.
        </p>

        {galatBaru && <CAlert color="danger" className="py-2 small">{galatBaru}</CAlert>}

        <CRow className="g-2 align-items-end mb-3">
          <CCol sm={5}>
            <label className="form-label small mb-1" htmlFor="tpl-kelas-nama">Akhiran / Ujung Rombel</label>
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
          <CCol sm={4}>
            <label className="form-label small mb-1" htmlFor="tpl-kelas-urutan">Urutan</label>
            <CFormSelect
              id="tpl-kelas-urutan"
              size="sm"
              value={daftar.length === 0 ? 'BAWAH' : posisiBaru}
              onChange={(e) => setPosisiBaru(e.target.value)}
              disabled={tambah.isPending || daftar.length === 0}
            >
              {daftar.length === 0 ? (
                <option value="BAWAH">Otomatis (urutan 1)</option>
              ) : (
                <>
                  <option value="BAWAH">Paling bawah (urutan {daftar.length + 1})</option>
                  <option value="ATAS">Paling atas (urutan 1)</option>
                  <optgroup label="Tukar dengan urutan yang ada">
                    {daftar.map((t, idx) => (
                      <option key={t.id} value={`TUKAR:${t.id}`}>
                        Tukar dengan urutan {idx + 1} ({t.nama_template})
                      </option>
                    ))}
                  </optgroup>
                </>
              )}
            </CFormSelect>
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
          <p className="text-center text-body-secondary py-3 mb-0">Belum ada template rombel. Tambahkan akhiran di atas.</p>
        ) : (
          <CTable small bordered hover className="mb-0">
            <thead>
              <tr>
                <th>Akhiran / Ujung</th>
                <th className="text-center" style={{ width: 210 }}>Urutan</th>
                <th>Contoh Rombel</th>
                <th className="text-center" style={{ width: 95 }}>Status</th>
                <th className="text-center" style={{ width: 210 }}>Aksi</th>
              </tr>
            </thead>
            <tbody>
              {daftar.map((t, idx) => {
                const sedangEdit = editId === t.id;
                const nomor = idx + 1;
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
                        <CFormSelect
                          size="sm"
                          aria-label={`Urutan template ${t.nama_template}`}
                          value={editPosisi}
                          onChange={(e) => setEditPosisi(e.target.value)}
                        >
                          <option value="TETAP">Tetap (urutan {nomor})</option>
                          {idx > 0 && <option value="ATAS">Paling atas (urutan 1)</option>}
                          {idx < daftar.length - 1 && <option value="BAWAH">Paling bawah (urutan {daftar.length})</option>}
                          {daftar.length > 1 && (
                            <optgroup label="Tukar dengan urutan yang ada">
                              {daftar.map((lain, lainIdx) =>
                                lain.id === t.id ? null : (
                                  <option key={lain.id} value={`TUKAR:${lain.id}`}>
                                    Tukar dengan urutan {lainIdx + 1} ({lain.nama_template})
                                  </option>
                                ),
                              )}
                            </optgroup>
                          )}
                        </CFormSelect>
                      ) : (
                        nomor
                      )}
                    </td>
                    <td className="text-body-secondary small">
                      {formatNamaRombel(p.contohTingkat, sedangEdit ? (editNama || t.nama_template) : t.nama_template, p.adaProgram ? 'TKR' : null)}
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
