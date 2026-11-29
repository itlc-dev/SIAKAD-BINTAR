import { CAlert, CButton, CFormInput, CModal, CModalBody, CModalFooter, CModalHeader, CModalTitle, CSpinner, CTable } from '@coreui/react';
import type { ApiFieldError, KategoriBukuItem } from '@siakad/shared-types';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useDialog } from '../../../components/ui/Dialogs';
import { ApiError } from '../../../lib/api-client';
import { buatKategoriBuku, daftarKategoriBuku, hapusKategoriBuku, ubahKategoriBuku } from '../api';
import { keBodyKategori, validasiKategori } from '../perpustakaan';
import { kunciPustaka } from './kunci';

const pesanGalat = (err: unknown): string => (err instanceof ApiError ? err.message : 'Terjadi kesalahan pada server');

/** Kelola kategori buku dalam satu modal: daftar, tambah, ubah nama/kode, hapus (server menolak bila masih dipakai buku). */
export function ModalKategori(p: { onTutup: () => void }) {
  const dialog = useDialog();
  const qc = useQueryClient();
  const query = useQuery({ queryKey: [...kunciPustaka(), 'kategori'], queryFn: () => daftarKategoriBuku() });
  const [edit, setEdit] = useState<KategoriBukuItem | null>(null);
  const [kode, setKode] = useState('');
  const [nama, setNama] = useState('');
  const [galat, setGalat] = useState<ApiFieldError[]>([]);

  const segarkan = () => qc.invalidateQueries({ queryKey: kunciPustaka() });
  const reset = () => {
    setEdit(null);
    setKode('');
    setNama('');
    setGalat([]);
  };

  const simpan = useMutation({
    mutationFn: () => {
      const body = keBodyKategori({ kode_kategori: kode, nama_kategori: nama });
      return edit ? ubahKategoriBuku(edit.id, body) : buatKategoriBuku(body);
    },
    onSuccess: async (res) => {
      await segarkan();
      reset();
      dialog.sukses(res.message || 'Kategori tersimpan');
    },
    onError: (err) => {
      if (err instanceof ApiError && err.errors?.length) setGalat(err.errors);
      else dialog.gagal(pesanGalat(err));
    },
  });

  const hapus = useMutation({
    mutationFn: (id: string) => hapusKategoriBuku(id),
    onSuccess: async (res) => {
      await segarkan();
      dialog.sukses(res.message || 'Kategori dihapus');
    },
    onError: (err) => dialog.gagal(pesanGalat(err)),
  });

  async function konfirmasiHapus(k: KategoriBukuItem) {
    if (await dialog.konfirmasi({ pesan: `Kategori "${k.nama_kategori}" akan dihapus. Lanjutkan?`, tombol: 'Ya, Hapus!' })) hapus.mutate(k.id);
  }

  const pesan = (f: string) => galat.find((e) => e.field === f)?.message;

  return (
    <CModal visible size="lg" scrollable onClose={p.onTutup}>
      <CModalHeader>
        <CModalTitle>Kategori Buku</CModalTitle>
      </CModalHeader>
      <CModalBody>
        <div className="d-flex flex-wrap align-items-start gap-2 mb-3">
          <div>
            <CFormInput size="sm" aria-label="Kode kategori" placeholder="KODE" maxLength={20} style={{ width: '9rem' }} value={kode} invalid={pesan('kode_kategori') !== undefined} onChange={(e) => setKode(e.target.value.toUpperCase())} />
            {pesan('kode_kategori') && <div className="text-danger small">{pesan('kode_kategori')}</div>}
          </div>
          <div>
            <CFormInput size="sm" aria-label="Nama kategori" placeholder="Nama kategori" maxLength={100} style={{ width: '16rem' }} value={nama} invalid={pesan('nama_kategori') !== undefined} onChange={(e) => setNama(e.target.value)} />
            {pesan('nama_kategori') && <div className="text-danger small">{pesan('nama_kategori')}</div>}
          </div>
          <CButton
            size="sm"
            color="primary"
            disabled={simpan.isPending}
            onClick={() => {
              const g = validasiKategori({ kode_kategori: kode, nama_kategori: nama });
              setGalat(g);
              if (g.length === 0) simpan.mutate();
            }}
          >
            {edit ? 'Simpan Perubahan' : '+ Tambah'}
          </CButton>
          {edit && (
            <CButton size="sm" color="secondary" variant="outline" onClick={reset}>
              Batal ubah
            </CButton>
          )}
        </div>
        {query.isPending && <CSpinner size="sm" />}
        {query.isError && <CAlert color="danger">{pesanGalat(query.error)}</CAlert>}
        {query.isSuccess && (
          <CTable small responsive className="align-middle mb-0">
            <thead>
              <tr>
                <th style={{ width: '9rem' }}>Kode</th>
                <th>Nama</th>
                <th className="text-center" style={{ width: '6rem' }}>Buku</th>
                <th style={{ width: '10rem' }} />
              </tr>
            </thead>
            <tbody>
              {(query.data?.data ?? []).length === 0 && (
                <tr>
                  <td colSpan={4} className="text-body-secondary text-center">Belum ada kategori.</td>
                </tr>
              )}
              {(query.data?.data ?? []).map((k) => (
                <tr key={k.id}>
                  <td>{k.kode_kategori}</td>
                  <td>{k.nama_kategori}</td>
                  <td className="text-center">{k.jumlah_buku}</td>
                  <td className="text-end">
                    <span className="d-inline-flex gap-1">
                      <CButton size="sm" color="warning" variant="outline" onClick={() => { setEdit(k); setKode(k.kode_kategori); setNama(k.nama_kategori); setGalat([]); }}>
                        Ubah
                      </CButton>
                      <CButton size="sm" color="danger" disabled={hapus.isPending || k.jumlah_buku > 0} title={k.jumlah_buku > 0 ? 'Masih dipakai buku' : undefined} onClick={() => void konfirmasiHapus(k)}>
                        Hapus
                      </CButton>
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </CTable>
        )}
      </CModalBody>
      <CModalFooter>
        <CButton color="secondary" variant="outline" onClick={p.onTutup}>
          Tutup
        </CButton>
      </CModalFooter>
    </CModal>
  );
}
