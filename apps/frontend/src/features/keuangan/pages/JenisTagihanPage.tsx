import { CBadge } from '@coreui/react';
import type { JenisTagihan, KategoriTagihan } from '@siakad/shared-types';
import { MasterCrud, type MasterConfig } from '../../master/MasterCrud';
import { rupiah } from '../keuangan';
import { bodyJenis, dariJenis, LABEL_FREKUENSI, LABEL_KATEGORI, OPSI_FREKUENSI, OPSI_KATEGORI, periksaJenis } from '../tagihan-massal';

const KONFIG: MasterConfig<JenisTagihan> = {
  judul: 'Jenis Tagihan',
  item: 'Jenis Tagihan',
  kunci: 'jenis-tagihan',
  path: '/keuangan/jenis-tagihan',
  paramCari: 'q',
  filter: { param: 'aktif', label: 'Status:', pilihan: [{ nilai: 'true', label: 'Aktif' }, { nilai: 'false', label: 'Nonaktif' }] },
  kolom: [
    { judul: 'Kode', sel: (j) => j.kode },
    { judul: 'Nama', sel: (j) => j.nama },
    { judul: 'Kategori', sel: (j) => LABEL_KATEGORI[j.kategori as KategoriTagihan] ?? j.kategori },
    { judul: 'Nominal Default', rata: 'kanan', sel: (j) => rupiah(j.nominal_default) },
    { judul: 'Berulang', rata: 'tengah', sel: (j) => (j.is_recurring ? LABEL_FREKUENSI[j.frekuensi as keyof typeof LABEL_FREKUENSI] ?? j.frekuensi ?? 'Ya' : 'Sekali bayar') },
    { judul: 'Status', rata: 'tengah', sel: (j) => <CBadge color={j.is_active ? 'success' : 'secondary'}>{j.is_active ? 'Aktif' : 'Nonaktif'}</CBadge> },
  ],
  // Frekuensi hanya tampil untuk tagihan berulang.
  fields: (n) => [
    { nama: 'kode', label: 'Kode', wajib: true, maxLength: 30, placeholder: 'mis. SPP, KEGIATAN-2026' },
    { nama: 'nama', label: 'Nama', wajib: true, maxLength: 100, placeholder: 'mis. SPP Bulanan' },
    { nama: 'kategori', label: 'Kategori', tipe: 'select', wajib: true, pilihan: OPSI_KATEGORI },
    { nama: 'nominal_default', label: 'Nominal Default (Rp)', tipe: 'number', wajib: true, angkaBulat: true, min: 1, maxLength: 10, placeholder: 'hanya angka' },
    { nama: 'is_recurring', label: 'Berulang', tipe: 'switch' },
    ...(n.is_recurring === true ? [{ nama: 'frekuensi', label: 'Frekuensi', tipe: 'select' as const, wajib: true, pilihan: OPSI_FREKUENSI }] : []),
    { nama: 'is_active', label: 'Aktif', tipe: 'switch' },
  ],
  awal: { kode: '', nama: '', kategori: 'SPP', nominal_default: '', is_recurring: true, frekuensi: 'BULANAN', is_active: true },
  periksa: (n) => periksaJenis(n),
  keBody: (n) => ({ ...bodyJenis(n) }),
  dariBaris: dariJenis,
  // Tanpa `hapus`: kontrak tidak punya hapus, jenis dinonaktifkan lewat "Aktif".
  roleUbah: ['BENDAHARA', 'ADMIN_JENJANG'],
  catatanForm: 'Tunggakan kategori SPP memblokir kartu ujian. Mengubah nominal tidak mengubah tagihan yang sudah dibuat.',
};

/** KSR-04 (F4-02): `GET,POST /keuangan/jenis-tagihan`, `PATCH /keuangan/jenis-tagihan/:id`. Dipasang di portal kasir dan admin. */
export function JenisTagihanPage() {
  return (
    <>
      <h4 className="mb-3">Jenis Tagihan</h4>
      <MasterCrud config={KONFIG} />
    </>
  );
}
