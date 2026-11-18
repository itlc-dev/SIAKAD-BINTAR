import { MasterCrud, type MasterConfig } from '../../master/MasterCrud';
import { HUBUNGAN_ORTU, opsi, type OrangTua } from '../../master/tipe';
import { bodyOrangTua, dariOrangTua, periksaOrangTua } from '../payload';

// Penghasilan hanya di form, tidak ada di kolom daftar (ADM-09 "Aturan"). NIK tidak ada di form: `CreateOrangTuaDto` menolaknya
// sampai F3-10 (BUG-008). Kolom "Anak" dari `anak` di `GET /orang-tua` (BUG-040).
const KONFIG: MasterConfig<OrangTua> = {
  judul: 'Data Orang Tua/Wali',
  item: 'Orang Tua/Wali',
  kunci: 'orang-tua',
  path: '/orang-tua',
  kolom: [
    { judul: 'Nama', sel: (o) => o.nama_lengkap },
    { judul: 'Hubungan', sel: (o) => o.hubungan ?? '-' },
    { judul: 'Anak', sel: (o) => (o.anak?.length ? o.anak.map((a) => `${a.nama_lengkap} (${a.nis})`).join(', ') : '-') },
    { judul: 'No HP', sel: (o) => o.no_hp ?? '-' },
    { judul: 'Email', sel: (o) => o.email ?? '-' },
    { judul: 'Pekerjaan', sel: (o) => o.pekerjaan ?? '-' },
    { judul: 'Akun', rata: 'tengah', sel: (o) => (o.id_user ? 'Sudah' : 'Belum') },
  ],
  fields: [
    { nama: 'nama_lengkap', label: 'Nama Lengkap', wajib: true, maxLength: 150 },
    { nama: 'hubungan', label: 'Hubungan', tipe: 'select', pilihan: opsi(HUBUNGAN_ORTU) },
    { nama: 'pekerjaan', label: 'Pekerjaan', maxLength: 100 },
    { nama: 'no_hp', label: 'No HP', maxLength: 20 },
    { nama: 'email', label: 'Email', maxLength: 255 },
    { nama: 'alamat', label: 'Alamat', tipe: 'textarea', maxLength: 500 },
    { nama: 'penghasilan_bulanan', label: 'Penghasilan Bulanan', tipe: 'number', angkaBulat: true, min: 0, max: 999_999_999_999, maxLength: 12, placeholder: 'Rupiah, hanya angka' },
  ],
  awal: { nama_lengkap: '', hubungan: '', pekerjaan: '', no_hp: '', email: '', alamat: '', penghasilan_bulanan: '' },
  periksa: periksaOrangTua,
  keBody: (n, mode) => ({ ...bodyOrangTua(n, mode) }),
  dariBaris: dariOrangTua,
  // Tanpa `hapus`: tidak ada `DELETE /orang-tua/:id` di backend (BUG-008). Hubungan ke siswa dilepas lewat tab Orang Tua di detail siswa.
  roleUbah: ['ADMIN_JENJANG', 'STAF_TU'],
  catatanForm: 'Perubahan hanya berlaku untuk jenjang ini. Orang tua yang punya anak di dua jenjang tercatat terpisah di tiap jenjang.',
};

/** ADM-09. Tambah dan ubah (`POST` dan `PATCH /orang-tua/:id`, USL-025). Tidak ada hapus. */
export function OrangTuaPage() {
  return (
    <>
      <h4 className="mb-3">Orang Tua/Wali</h4>
      <MasterCrud config={KONFIG} />
    </>
  );
}
