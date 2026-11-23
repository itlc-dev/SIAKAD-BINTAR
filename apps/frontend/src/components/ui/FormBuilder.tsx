import { CAlert, CCol, CFormFeedback, CFormInput, CFormLabel, CFormSelect, CFormSwitch, CFormTextarea, CRow } from '@coreui/react';
import type { ApiFieldError } from '@siakad/shared-types';
import { InputSandi } from './InputSandi';

/**
 * Form dari skema field (PLAN frontend §8). Nama field sama dengan field API (snake_case) supaya `errors[].field` dari envelope
 * dipetakan langsung (§7.7). Tata letak mengikuti R8: label kiri 3 kolom, input kanan 9 kolom, tanda `*` merah untuk wajib.
 */
export type TipeField = 'text' | 'password' | 'number' | 'date' | 'select' | 'textarea' | 'switch';
export type NilaiField = string | boolean;

export interface FieldDef {
  nama: string;
  label: string;
  tipe?: TipeField;
  wajib?: boolean;
  placeholder?: string;
  maxLength?: number;
  /** Batas angka untuk tipe `number`. */
  min?: number;
  max?: number;
  /** Hanya digit 0-9 (mis. rupiah): karakter lain disaring saat diketik atau ditempel, papan ketik seluler numerik (BUG-039). */
  angkaBulat?: boolean;
  pilihan?: { nilai: string; label: string }[];
  /** Teks pilihan kosong pada `select` (bawaan "Pilih…"), untuk kolom yang kosongnya bermakna, mis. "Semua tingkat". */
  kosong?: string;
  /** Tidak bisa diubah (mis. `tingkat` kelas setelah dibuat). */
  dikunci?: boolean;
}

export type NilaiForm = Record<string, NilaiField>;

/** Angka boleh memakai koma atau titik (`87,5` → 87.5, PLAN §7.2). NaN bila bukan angka. */
export const keAngka = (teks: string): number => Number(teks.trim().replace(',', '.'));

/** Hanya digit 0-9 (BUG-039): huruf, titik, koma, minus, dan spasi dibuang, termasuk dari teks yang ditempel. */
export const saringDigit = (teks: string): string => teks.replace(/\D/g, '');

/** Validasi klien yang meniru DTO untuk kenyamanan saja. Backend tetap penentu (PLAN §7.7). */
export function validasi(fields: FieldDef[], nilai: NilaiForm): ApiFieldError[] {
  const galat: ApiFieldError[] = [];
  for (const f of fields) {
    const v = nilai[f.nama];
    if (f.tipe === 'switch') continue;
    const teks = typeof v === 'string' ? v.trim() : '';
    if (!teks) {
      if (f.wajib) galat.push({ field: f.nama, message: `${f.label} wajib diisi` });
      continue;
    }
    if (f.maxLength && teks.length > f.maxLength) galat.push({ field: f.nama, message: `${f.label} maksimal ${f.maxLength} karakter` });
    if (f.tipe === 'number') {
      const n = keAngka(teks);
      if (Number.isNaN(n)) galat.push({ field: f.nama, message: `${f.label} harus berupa angka` });
      else if (f.min !== undefined && n < f.min) galat.push({ field: f.nama, message: `${f.label} minimal ${f.min}` });
      else if (f.max !== undefined && n > f.max) galat.push({ field: f.nama, message: `${f.label} maksimal ${f.max}` });
    }
  }
  return galat;
}

export interface FormBuilderProps {
  fields: FieldDef[];
  nilai: NilaiForm;
  onUbah: (nama: string, nilai: NilaiField) => void;
  /** Dari envelope (`ApiError.errors`) atau dari `validasi`. */
  errors?: ApiFieldError[] | null;
  /** Mis. status 423: form menjadi baca-saja (PLAN §7.1). */
  bacaSaja?: boolean;
}

export function FormBuilder({ fields, nilai, onUbah, errors, bacaSaja }: FormBuilderProps) {
  const dikenal = new Set(fields.map((f) => f.nama));
  const pesan = (nama: string) => errors?.find((e) => e.field === nama)?.message;
  // Field yang tidak ada di form tampil di banner atas form (PLAN §7.1).
  const tanpaField = (errors ?? []).filter((e) => !dikenal.has(e.field));

  return (
    <>
      {tanpaField.length > 0 && (
        <CAlert color="danger" className="py-2">
          {tanpaField.map((e) => (
            <div key={`${e.field}-${e.message}`}>{e.message}</div>
          ))}
        </CAlert>
      )}
      {fields.map((f) => {
        const id = `f-${f.nama}`;
        const galat = pesan(f.nama);
        const v = nilai[f.nama];
        const teks = typeof v === 'string' ? v : '';
        const umum = { id, disabled: bacaSaja || f.dikunci, invalid: galat !== undefined };
        return (
          <CRow key={f.nama} className="mb-3">
            <CFormLabel htmlFor={id} className="col-sm-3 col-form-label">
              {f.label}
              {f.wajib && <span className="text-danger"> *</span>}
            </CFormLabel>
            <CCol sm={9}>
              {f.tipe === 'select' ? (
                <CFormSelect {...umum} value={teks} onChange={(e) => onUbah(f.nama, e.target.value)}>
                  <option value="">{f.kosong ?? 'Pilih…'}</option>
                  {f.pilihan?.map((p) => (
                    <option key={p.nilai} value={p.nilai}>{p.label}</option>
                  ))}
                </CFormSelect>
              ) : f.tipe === 'textarea' ? (
                <CFormTextarea {...umum} rows={3} maxLength={f.maxLength} placeholder={f.placeholder} value={teks} onChange={(e) => onUbah(f.nama, e.target.value)} />
              ) : f.tipe === 'switch' ? (
                <CFormSwitch id={id} disabled={bacaSaja || f.dikunci} checked={v === true} onChange={(e) => onUbah(f.nama, e.target.checked)} />
              ) : f.tipe === 'password' ? (
                <InputSandi
                  {...umum}
                  maxLength={f.maxLength}
                  placeholder={f.placeholder}
                  value={teks}
                  onChange={(val) => onUbah(f.nama, val)}
                />
              ) : (
                <CFormInput
                  {...umum}
                  // Tanggal memakai YYYY-MM-DD (PLAN §7.3). Angka memakai teks agar koma desimal diterima (§7.2).
                  type={f.tipe === 'number' ? 'text' : (f.tipe ?? 'text')}
                  inputMode={f.tipe === 'number' ? (f.angkaBulat ? 'numeric' : 'decimal') : undefined}
                  maxLength={f.maxLength}
                  placeholder={f.placeholder}
                  value={teks}
                  onChange={(e) => onUbah(f.nama, f.angkaBulat ? saringDigit(e.target.value) : e.target.value)}
                />
              )}
              {galat && <CFormFeedback invalid className="d-block">{galat}</CFormFeedback>}
            </CCol>
          </CRow>
        );
      })}
    </>
  );
}
