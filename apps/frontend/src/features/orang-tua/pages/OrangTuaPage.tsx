import { MasterCrud, type MasterConfig } from '../../master/MasterCrud';
import { HUBUNGAN_ORTU, opsi, type OrangTua } from '../../master/tipe';
import { angkaOpsional, keIsian, teks, teksOpsional } from '../../master/util';

// NIK dan penghasilan hanya di form, tidak ada di kolom daftar (ADM-09 "Aturan").
const KONFIG: MasterConfig<OrangTua> = {
  judul: 'Data Orang Tua/Wali',
  item: 'Orang Tua/Wali',
  kunci: 'orang-tua',
  path: '/orang-tua',
  kolom: [
    { judul: 'Nama', sel: (o) => o.nama_lengkap },
    { judul: 'Hubungan', sel: (o) => o.hubungan },
    { judul: 'No HP', sel: (o) => o.no_hp },
    { judul: 'Email', sel: (o) => o.email ?? '-' },
    { judul: 'Anak Terhubung', rata: 'kanan', sel: (o) => o.jumlah_anak },
    { judul: 'Akun', rata: 'tengah', sel: (o) => (o.punya_akun ? 'Sudah' : 'Belum') },
  ],
  fields: [
    { nama: 'nama_lengkap', label: 'Nama Lengkap', wajib: true, maxLength: 150 },
    { nama: 'hubungan', label: 'Hubungan', tipe: 'select', wajib: true, pilihan: opsi(HUBUNGAN_ORTU) },
    { nama: 'nik', label: 'NIK', maxLength: 16, placeholder: '16 digit' },
    { nama: 'pekerjaan', label: 'Pekerjaan', maxLength: 100 },
    { nama: 'no_hp', label: 'No HP', wajib: true, maxLength: 20 },
    { nama: 'email', label: 'Email', maxLength: 150 },
    { nama: 'alamat', label: 'Alamat', tipe: 'textarea', maxLength: 500 },
    { nama: 'penghasilan_bulanan', label: 'Penghasilan Bulanan', tipe: 'number', min: 0, placeholder: 'Rupiah, tanpa titik' },
  ],
  awal: { nama_lengkap: '', hubungan: '', nik: '', pekerjaan: '', no_hp: '', email: '', alamat: '', penghasilan_bulanan: '' },
  keBody: (n) => ({
    nama_lengkap: teks(n.nama_lengkap),
    hubungan: teks(n.hubungan),
    nik: teksOpsional(n.nik),
    pekerjaan: teksOpsional(n.pekerjaan),
    no_hp: teks(n.no_hp),
    email: teksOpsional(n.email),
    alamat: teksOpsional(n.alamat),
    penghasilan_bulanan: angkaOpsional(n.penghasilan_bulanan),
  }),
  dariBaris: (o) => ({
    nama_lengkap: o.nama_lengkap, hubungan: o.hubungan, nik: keIsian(o.nik), pekerjaan: keIsian(o.pekerjaan), no_hp: o.no_hp,
    email: keIsian(o.email), alamat: keIsian(o.alamat), penghasilan_bulanan: keIsian(o.penghasilan_bulanan),
  }),
  hapus: { pesan: (o) => `Data ${o.nama_lengkap} tidak akan tampil lagi. Keterhubungan dengan siswa tidak ikut terhapus.` },
  roleUbah: ['ADMIN_JENJANG', 'STAF_TU'],
  catatanForm: 'Perubahan hanya berlaku untuk jenjang ini. Orang tua yang punya anak di dua jenjang tercatat terpisah di tiap jenjang.',
};

/** ADM-09. SEMENTARA: PATCH dan DELETE `/orang-tua/:id` belum tertulis eksplisit di kontrak (konfirmasi ke Yosua sebelum integrasi). */
export function OrangTuaPage() {
  return (
    <>
      <h4 className="mb-3">Orang Tua/Wali</h4>
      <MasterCrud config={KONFIG} />
    </>
  );
}
