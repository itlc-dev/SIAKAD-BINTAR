import type { ComponentType } from 'react';
import { ROUTES } from './routes.config';

type Halaman = () => Promise<{ default: ComponentType }>;

/**
 * Kode halaman → komponen (dimuat malas). Route di routes.config.ts tanpa entri di sini dilewati dan tidak muncul di menu
 * sampai halamannya dibangun.
 */
export const HALAMAN: Record<string, Halaman> = {
  'ADM-05': () => import('../features/siswa/pages/SiswaDaftarPage').then((m) => ({ default: m.SiswaDaftarPage })),
  'ADM-08': () => import('../features/guru/pages/GuruStafPage').then((m) => ({ default: m.GuruStafPage })),
  'ADM-08S': () => import('../features/guru/pages/GuruStafPage').then((m) => ({ default: m.GuruStafPage })),
  'ADM-09': () => import('../features/orang-tua/pages/OrangTuaPage').then((m) => ({ default: m.OrangTuaPage })),
  'ADM-11': () => import('../features/kelas/pages/KelasPage').then((m) => ({ default: m.KelasPage })),
  'ADM-33': () => import('../features/inventaris/pages/MasterInventarisPage').then((m) => ({ default: m.MasterInventarisPage })),
  'ADM-10': () => import('../features/kelas/pages/TahunAjaranPage').then((m) => ({ default: m.TahunAjaranPage })),
  'ADM-12': () => import('../features/kelas/pages/RombelPage').then((m) => ({ default: m.RombelPage })),
  'ADM-14': () => import('../features/kurikulum/pages/MapelPage').then((m) => ({ default: m.MapelPage })),
  'ADM-16': () => import('../features/kurikulum/pages/LingkupTpPage').then((m) => ({ default: m.LingkupTpPage })),
  'ADM-15': () => import('../features/kurikulum/pages/PengampuPage').then((m) => ({ default: m.PengampuPage })),
  'ADM-52': () => import('../features/penilaian/pages/PeriodeInputPage').then((m) => ({ default: m.PeriodeInputPage })),
  'ADM-45': () => import('../features/kurikulum/pages/PenyiapanKurikulumPage').then((m) => ({ default: m.PenyiapanKurikulumPage })),
  'ADM-50': () => import('../features/kurikulum/pages/IntervalPredikatPage').then((m) => ({ default: m.IntervalPredikatPage })),
  'ADM-17': () => import('../features/kurikulum/pages/BobotNilaiPage').then((m) => ({ default: m.BobotNilaiPage })),
  'ADM-13': () => import('../features/kelas/pages/RombelAnggotaPage').then((m) => ({ default: m.RombelAnggotaPage })),
  'ADM-04': () => import('../features/user/pages/UserPage').then((m) => ({ default: m.UserPage })),
  'YAY-03': () => import('../features/user/pages/UserPage').then((m) => ({ default: m.UserPage })),
  'ADM-56': () => import('../features/sistem/pages/LogPage').then((m) => ({ default: m.LogPage })),
  'ADM-57': () => import('../features/user/pages/BulkGeneratePage').then((m) => ({ default: m.BulkGeneratePage })),
  'YAY-06': () => import('../features/sistem/pages/LogPage').then((m) => ({ default: m.LogPage })),
  'YAY-07': () => import('../features/user/pages/BulkGeneratePage').then((m) => ({ default: m.BulkGeneratePage })),
  'ADM-06': () => import('../features/siswa/pages/SiswaFormDetailPage').then((m) => ({ default: m.SiswaDetailPage })),
  'ADM-06B': () => import('../features/siswa/pages/SiswaFormDetailPage').then((m) => ({ default: m.SiswaBaruPage })),
  'ADM-06U': () => import('../features/siswa/pages/SiswaFormDetailPage').then((m) => ({ default: m.SiswaUbahPage })),
  'ADM-01': () => import('../features/dashboard/pages/DashboardJenjangPage').then((m) => ({ default: m.DashboardJenjangPage })),
  'SO-01': () => import('../features/dashboard/pages/DashboardSiswaOrtuPage').then((m) => ({ default: m.DashboardSiswaOrtuPage })),
  'ADM-40': () => import('../features/jadwal/pages/JamPelajaranPage').then((m) => ({ default: m.JamPelajaranPage })),
  'ADM-41': () => import('../features/jadwal/pages/JadwalPelajaranPage').then((m) => ({ default: m.JadwalPelajaranPage })),
  'ADM-44': () => import('../features/jadwal/pages/JadwalSayaGuruPage').then((m) => ({ default: m.JadwalSayaGuruPage })),
  'ADM-25': () => import('../features/absensi/pages/AbsensiHarianPage').then((m) => ({ default: m.AbsensiHarianPage })),
  'ADM-26': () => import('../features/absensi/pages/RekapAbsensiPage').then((m) => ({ default: m.RekapAbsensiPage })),
  'ADM-54': () => import('../features/absensi/pages/AbsensiMapelPage').then((m) => ({ default: m.AbsensiMapelPage })),
  'ADM-18': () => import('../features/penilaian/pages/NilaiFormatifPage').then((m) => ({ default: m.NilaiFormatifPage })),
  'ADM-20': () => import('../features/rapor/pages/RaporKelasPage').then((m) => ({ default: m.RaporKelasPage })),
  'ADM-22': () => import('../features/rapor/pages/PersetujuanRaporPage').then((m) => ({ default: m.PersetujuanRaporPage })),
  'SO-02': () => import('../features/rapor/pages/TranskripNilaiPage').then((m) => ({ default: m.TranskripNilaiPage })),
  // Putaran 5: kasir SPP, tagihan, kartu ujian.
  'KSR-01': () => import('../features/keuangan/pages/DashboardShiftPage').then((m) => ({ default: m.DashboardShiftPage })),
  'KSR-02': () => import('../features/keuangan/pages/PembayaranPage').then((m) => ({ default: m.PembayaranPage })),
  'KSR-06': () => import('../features/keuangan/pages/DaftarTagihanPage').then((m) => ({ default: m.DaftarTagihanPage })),
  'KSR-06A': () => import('../features/keuangan/pages/DaftarTagihanPage').then((m) => ({ default: m.DaftarTagihanPage })),
  'KSR-03': () => import('../features/ujian/pages/DispensasiKartuPage').then((m) => ({ default: m.DispensasiKartuPage })),
  'KSR-09': () => import('../features/ujian/pages/RiwayatDispensasiPage').then((m) => ({ default: m.RiwayatDispensasiPage })),
  'KSR-09A': () => import('../features/ujian/pages/RiwayatDispensasiPage').then((m) => ({ default: m.RiwayatDispensasiPage })),
  'KSR-04': () => import('../features/keuangan/pages/JenisTagihanPage').then((m) => ({ default: m.JenisTagihanPage })),
  'KSR-04A': () => import('../features/keuangan/pages/JenisTagihanPage').then((m) => ({ default: m.JenisTagihanPage })),
  'KSR-05': () => import('../features/keuangan/pages/GenerateTagihanPage').then((m) => ({ default: m.GenerateTagihanPage })),
  'KSR-05A': () => import('../features/keuangan/pages/GenerateTagihanPage').then((m) => ({ default: m.GenerateTagihanPage })),
  'KSR-10': () => import('../features/guru/pages/GuruStafPage').then((m) => ({ default: m.GuruStafPage })),
  'KSR-10A': () => import('../features/guru/pages/GuruStafPage').then((m) => ({ default: m.GuruStafPage })),
  'SO-03': () => import('../features/keuangan/pages/TagihanSayaPage').then((m) => ({ default: m.TagihanSayaPage })),
  'SO-04': () => import('../features/ujian/pages/KartuUjianSayaPage').then((m) => ({ default: m.KartuUjianSayaPage })),
  'ADM-37': () => import('../features/ujian/pages/PeriodeUjianPage').then((m) => ({ default: m.PeriodeUjianPage })),
  'ADM-42': () => import('../features/ujian/pages/PenempatanUjianPage').then((m) => ({ default: m.PenempatanUjianPage })),
  'ADM-38': () => import('../features/ujian/pages/CetakKartuPage').then((m) => ({ default: m.CetakKartuPage })),
  'ADM-19': () => import('../features/penilaian/pages/NilaiSumatifPage').then((m) => ({ default: m.NilaiSumatifPage })),
  'SO-10': () => import('../features/jadwal/pages/JadwalSiswaPage').then((m) => ({ default: m.JadwalSiswaPage })),
  'SO-05': () => import('../features/absensi/pages/PresensiSayaPage').then((m) => ({ default: m.PresensiSayaPage })),
  // Profil Saya: satu berkas, dua halaman (siswa dan guru).
  'SO-11': () => import('../features/profil/pages/ProfilSayaPage').then((m) => ({ default: m.ProfilSiswaPage })),
  'ADM-55': () => import('../features/profil/pages/ProfilSayaPage').then((m) => ({ default: m.ProfilGuruPage })),
  // Gelombang 1 · N1 Arsip Dokumen (R9), N2 Inventaris Aset (ADM-34), & N5 Portal Yayasan (YAY-01, YAY-05).
  'ADM-30': () => import('../features/arsip/pages/ArsipPage').then((m) => ({ default: m.ArsipPage })),
  'ADM-34': () => import('../features/inventaris/pages/AsetPage').then((m) => ({ default: m.AsetPage })),
  'ADM-34D': () => import('../features/inventaris/pages/AsetDetailPage').then((m) => ({ default: m.AsetDetailPage })),
  'KSR-07': () => import('../features/keuangan/pages/LaporanKeuanganPage').then((m) => ({ default: m.LaporanKeuanganPage })),
  'KSR-07A': () => import('../features/keuangan/pages/LaporanKeuanganPage').then((m) => ({ default: m.LaporanKeuanganPage })),
  'ADM-53': () => import('../features/rapor/pages/EksporRaporZipPage').then((m) => ({ default: m.EksporRaporZipPage })),
  'YAY-01': () => import('../features/yayasan/pages/DashboardYayasanPage').then((m) => ({ default: m.DashboardYayasanPage })),
  'YAY-05': () => import('../features/yayasan/pages/KeuanganYayasanPage').then((m) => ({ default: m.KeuanganYayasanPage })),
  // Gelombang 2 · N10 Papan Pengumuman (R13): satu halaman, mode kelola/baca ditentukan peran.
  'ADM-58': () => import('../features/pengumuman/pages/PengumumanPage').then((m) => ({ default: m.PengumumanPage })),
  'SO-12': () => import('../features/pengumuman/pages/PengumumanPage').then((m) => ({ default: m.PengumumanPage })),
  'YAY-08': () => import('../features/pengumuman/pages/PengumumanPage').then((m) => ({ default: m.PengumumanPage })),
  // Gelombang 2 · N9 Kalender Akademik (R10): satu halaman, mode kelola/baca ditentukan peran.
  'ADM-59': () => import('../features/kalender/pages/KalenderPage').then((m) => ({ default: m.KalenderPage })),
  'SO-13': () => import('../features/kalender/pages/KalenderPage').then((m) => ({ default: m.KalenderPage })),
  'YAY-09': () => import('../features/kalender/pages/KalenderPage').then((m) => ({ default: m.KalenderPage })),
  // Gelombang 2 · N11 Direktori Tendik (R8): satu halaman untuk portal admin/guru dan siswa.
  'ADM-60': () => import('../features/direktori/pages/DirektoriTendikPage').then((m) => ({ default: m.DirektoriTendikPage })),
  'SO-14': () => import('../features/direktori/pages/DirektoriTendikPage').then((m) => ({ default: m.DirektoriTendikPage })),
  // Gelombang 2 · N8 Pengaduan (R12): ADM-39 untuk penangan, SO-06 untuk pelapor, YAY-10 untuk Super Admin Yayasan.
  'ADM-39': () => import('../features/pengaduan/pages/PengaduanAdminPage').then((m) => ({ default: m.PengaduanAdminPage })),
  'SO-06': () => import('../features/pengaduan/pages/PengaduanSayaPage').then((m) => ({ default: m.PengaduanSayaPage })),
  'YAY-10': () => import('../features/pengaduan/pages/PengaduanYayasanPage').then((m) => ({ default: m.PengaduanYayasanPage })),
  // Gelombang 2 · N7 Surat Digital (R6): ADM-28 untuk staf dan kepala sekolah, SO-08 untuk siswa.
  'ADM-28': () => import('../features/surat/pages/SuratAdminPage').then((m) => ({ default: m.SuratAdminPage })),
  'SO-08': () => import('../features/surat/pages/SuratSayaPage').then((m) => ({ default: m.SuratSayaPage })),
  // Gelombang 2 · N6 Mutasi Siswa (F3-16): riwayat masuk/keluar siswa.
  'ADM-49': () => import('../features/mutasi/pages/MutasiSiswaPage').then((m) => ({ default: m.MutasiSiswaPage })),
  // Gelombang 2 · N12 Prestasi Siswa: PRESTASI untuk staf/guru, SO-15 untuk siswa.
  'PRESTASI': () => import('../features/prestasi/pages/PrestasiPage').then((m) => ({ default: m.PrestasiPage })),
  'SO-15': () => import('../features/prestasi/pages/PrestasiSayaPage').then((m) => ({ default: m.PrestasiSayaPage })),
  // Gelombang 3 · S1 PPDB Online: layar admin unit (portal pendaftar publik dirutekan di router.tsx).
  'ADM-35': () => import('../features/ppdb/pages/PpdbPeriodePage').then((m) => ({ default: m.PpdbPeriodePage })),
  'ADM-36': () => import('../features/ppdb/pages/PpdbPendaftarPage').then((m) => ({ default: m.PpdbPendaftarPage })),
  // Gelombang 3 · S2 Perpustakaan Yayasan: layar petugas (ADM-31, ADM-32), siswa (SO-07), dan portal perpustakaan.<domain> (PERP-xx).
  'ADM-31': () => import('../features/perpustakaan/pages/DaftarBukuPage').then((m) => ({ default: m.KoleksiPage })),
  'ADM-32': () => import('../features/perpustakaan/pages/SirkulasiPage').then((m) => ({ default: m.SirkulasiPage })),
  'SO-07': () => import('../features/perpustakaan/pages/PinjamanSayaPage').then((m) => ({ default: m.PerpustakaanSayaPage })),
  'PERP-01': () => import('../features/perpustakaan/pages/RingkasanPerpustakaanPage').then((m) => ({ default: m.RingkasanPerpustakaanPage })),
  'PERP-02': () => import('../features/perpustakaan/pages/DaftarBukuPage').then((m) => ({ default: m.KatalogPage })),
  'PERP-03': () => import('../features/perpustakaan/pages/PinjamanSayaPage').then((m) => ({ default: m.PinjamanSayaPage })),
  'PERP-04': () => import('../features/perpustakaan/pages/DaftarBukuPage').then((m) => ({ default: m.KoleksiPage })),
  'PERP-05': () => import('../features/perpustakaan/pages/SirkulasiPage').then((m) => ({ default: m.SirkulasiPage })),
};

/** F3-15: semua route bertanda `dikunci` memakai SATU halaman reusable "Fitur Dalam Pengembangan". */
const FITUR_DALAM_PENGEMBANGAN: Halaman = () =>
  import('../features/sistem/pages/FiturDalamPengembanganPage').then((m) => ({ default: m.FiturDalamPengembanganPage }));
for (const r of ROUTES) if (r.dikunci && !HALAMAN[r.kode]) HALAMAN[r.kode] = FITUR_DALAM_PENGEMBANGAN;
