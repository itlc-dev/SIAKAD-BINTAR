import { CButton, CModal, CModalBody, CModalFooter, CModalHeader, CModalTitle, CSpinner } from '@coreui/react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import type { ApiFieldError } from '@siakad/shared-types';
import { useState } from 'react';
import { host } from '../../../app/host';
import { useDialog } from '../../../components/ui/Dialogs';
import { FormBuilder, keAngka, validasi, type FieldDef, type NilaiField, type NilaiForm } from '../../../components/ui/FormBuilder';
import { ApiError } from '../../../lib/api-client';
import { buatSiswa } from '../api';

// Nama field = nama field API (snake_case) agar errors[].field terpetakan langsung (PLAN §7.7).
const FIELDS: FieldDef[] = [
  { nama: 'nama_lengkap', label: 'Nama Lengkap', wajib: true, maxLength: 150 },
  { nama: 'nis', label: 'NIS', wajib: true, maxLength: 20 },
  { nama: 'nisn', label: 'NISN', wajib: true, maxLength: 10 },
  { nama: 'jenis_kelamin', label: 'Jenis Kelamin', tipe: 'select', wajib: true, pilihan: [{ nilai: 'L', label: 'Laki-laki' }, { nilai: 'P', label: 'Perempuan' }] },
  { nama: 'tahun_masuk', label: 'Tahun Masuk', tipe: 'number', wajib: true, min: 2000, max: 2100 },
];

const AWAL: NilaiForm = { nama_lengkap: '', nis: '', nisn: '', jenis_kelamin: '', tahun_masuk: '' };

/** Form tambah siswa di CModal lg (R8): Batal lalu Simpan di kanan bawah. SEMENTARA: payload menunggu F2-03. */
export function SiswaFormModal({ tampil, onTutup }: { tampil: boolean; onTutup: () => void }) {
  const [nilai, setNilai] = useState<NilaiForm>(AWAL);
  const [galat, setGalat] = useState<ApiFieldError[] | null>(null);
  const dialog = useDialog();
  const qc = useQueryClient();

  const simpan = useMutation({
    mutationFn: () =>
      buatSiswa({
        nama_lengkap: String(nilai.nama_lengkap).trim(),
        nis: String(nilai.nis).trim(),
        nisn: String(nilai.nisn).trim(),
        jenis_kelamin: nilai.jenis_kelamin as 'L' | 'P',
        tahun_masuk: keAngka(String(nilai.tahun_masuk)),
      }),
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: [host.jenjang ?? 'YAYASAN', 'siswa'] });
      setNilai(AWAL);
      setGalat(null);
      onTutup();
      dialog.sukses('Data berhasil disimpan');
    },
    onError: (err) => {
      if (err instanceof ApiError && err.errors?.length) setGalat(err.errors); // 400/422 dengan errors[] → di bawah field
      else dialog.gagal(err instanceof ApiError ? err.message : 'Terjadi kesalahan pada server'); // sisanya: message apa adanya
    },
  });

  function kirimForm() {
    const lokal = validasi(FIELDS, nilai);
    setGalat(lokal.length ? lokal : null);
    if (lokal.length === 0) simpan.mutate();
  }

  return (
    <CModal visible={tampil} size="lg" backdrop="static" onClose={onTutup}>
      <CModalHeader>
        <CModalTitle>Tambah Siswa</CModalTitle>
      </CModalHeader>
      <CModalBody>
        <FormBuilder
          fields={FIELDS}
          nilai={nilai}
          errors={galat}
          onUbah={(nama: string, v: NilaiField) => setNilai((s) => ({ ...s, [nama]: v }))}
        />
      </CModalBody>
      <CModalFooter>
        <CButton color="secondary" variant="outline" onClick={onTutup} disabled={simpan.isPending}>Batal</CButton>
        <CButton color="primary" onClick={kirimForm} disabled={simpan.isPending}>
          {simpan.isPending && <CSpinner size="sm" className="me-2" />}
          Simpan
        </CButton>
      </CModalFooter>
    </CModal>
  );
}
