import { CButton, CModal, CModalBody, CModalFooter, CModalHeader, CModalTitle, CSpinner } from '@coreui/react';
import type { ApiFieldError } from '@siakad/shared-types';
import { useMutation } from '@tanstack/react-query';
import { useState } from 'react';
import { useDialog } from '../../components/ui/Dialogs';
import { FormBuilder, validasi, type FieldDef, type NilaiField, type NilaiForm } from '../../components/ui/FormBuilder';
import { ApiError } from '../../lib/api-client';

/**
 * Modal form untuk halaman yang tidak cocok dengan `MasterCrud` (ADM-10, 12, 04). Pola sama: validasi klien, `errors[]` di
 * bawah field, `message` server apa adanya. Dibuat ulang tiap dibuka (beri `key` dari pemanggil bila isinya berganti).
 */
export function FormModal(p: {
  judul: string;
  fields: FieldDef[];
  awal: NilaiForm;
  /** Validasi tambahan yang butuh lebih dari satu field (mis. rentang tanggal). */
  periksa?: (nilai: NilaiForm) => ApiFieldError[];
  /** Efek samping perubahan satu field (mis. format otomatis dan nama turunan). */
  efek?: (nama: string, nilai: NilaiField, sekarang: NilaiForm) => NilaiForm;
  simpan: (nilai: NilaiForm) => Promise<unknown>;
  onTutup: () => void;
  onSukses?: () => void | Promise<void>;
  catatan?: string;
}) {
  const [nilai, setNilai] = useState<NilaiForm>(p.awal);
  const [galat, setGalat] = useState<ApiFieldError[] | null>(null);
  const dialog = useDialog();

  const mut = useMutation({
    mutationFn: () => p.simpan(nilai),
    onSuccess: async () => {
      await p.onSukses?.();
      p.onTutup();
      dialog.sukses('Data berhasil disimpan');
    },
    onError: (err) => {
      if (err instanceof ApiError && err.errors?.length) setGalat(err.errors);
      else dialog.gagal(err instanceof ApiError ? err.message : 'Terjadi kesalahan pada server');
    },
  });

  function kirimForm() {
    const lokal = [...validasi(p.fields, nilai), ...(p.periksa?.(nilai) ?? [])];
    setGalat(lokal.length ? lokal : null);
    if (lokal.length === 0) mut.mutate();
  }

  return (
    <CModal visible size="lg" backdrop="static" onClose={p.onTutup}>
      <CModalHeader>
        <CModalTitle>{p.judul}</CModalTitle>
      </CModalHeader>
      <CModalBody>
        {p.catatan && <p className="text-body-secondary small">{p.catatan}</p>}
        <FormBuilder
          fields={p.fields}
          nilai={nilai}
          errors={galat}
          onUbah={(nama, v) => setNilai((s) => ({ ...s, [nama]: v, ...p.efek?.(nama, v, s) }))}
        />
      </CModalBody>
      <CModalFooter>
        <CButton color="secondary" variant="outline" onClick={p.onTutup} disabled={mut.isPending}>Batal</CButton>
        <CButton color="primary" onClick={kirimForm} disabled={mut.isPending}>
          {mut.isPending && <CSpinner size="sm" className="me-2" />}
          Simpan
        </CButton>
      </CModalFooter>
    </CModal>
  );
}
