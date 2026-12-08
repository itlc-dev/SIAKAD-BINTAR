import {
  kalimatKeputusan, type HasilAksiRapor, type HitungRaporRombelHasil, type KeputusanRapor, type RaporBarisIntrakurikuler,
  type RaporCatatanSiswa, type StatusRapor, type TranskripSemesterItem,
} from '@siakad/shared-types';

/**
 * Logika murni layar rapor (ADM-20, ADM-22, SO-02; F5-05, F5-06). Dipisah dari komponen supaya bisa diuji Vitest tanpa DOM
 * (pelajaran Putaran 1: modul yang membaca `location` membuat Vitest crash).
 */
export const LABEL_STATUS: Record<StatusRapor, string> = { DRAFT: 'Draft', DIAJUKAN: 'Diajukan', DISETUJUI: 'Disetujui' };
export const WARNA_STATUS: Record<StatusRapor, string> = { DRAFT: 'secondary', DIAJUKAN: 'warning', DISETUJUI: 'success' };

/** Batas muat ulang otomatis status PDF setelah persetujuan (ADM-22): 5 menit, lalu pesan "cek kembali nanti". */
export const BATAS_POLLING_MS = 5 * 60 * 1000;
export const INTERVAL_POLLING_MS = 10_000;

export interface RingkasanStatus {
  DRAFT: number;
  DIAJUKAN: number;
  DISETUJUI: number;
}

export function ringkasStatus(baris: readonly Pick<RaporCatatanSiswa, 'status_rapor'>[]): RingkasanStatus {
  const r: RingkasanStatus = { DRAFT: 0, DIAJUKAN: 0, DISETUJUI: 0 };
  for (const b of baris) r[b.status_rapor] += 1;
  return r;
}

/** Semua mapel wajib punya nilai akhir. Tanpa mapel wajib sama sekali dianggap belum lengkap. */
export const nilaiLengkap = (b: Pick<RaporCatatanSiswa, 'mapel_total' | 'mapel_lengkap'>): boolean => b.mapel_total > 0 && b.mapel_lengkap >= b.mapel_total;
export const teksKelengkapan = (b: Pick<RaporCatatanSiswa, 'mapel_total' | 'mapel_lengkap'>): string => `${b.mapel_lengkap}/${b.mapel_total}`;
/** Nilai sumber berubah setelah Hitung terakhir (BUG-052). */
export const adaNilaiBasi = (b: Pick<RaporCatatanSiswa, 'mapel_basi'>): boolean => (b.mapel_basi ?? 0) > 0;
/** Mapel Merdeka dengan LM bernilai kurang dari LM terdaftar (BUG-056). */
export const adaLmKurang = (b: Pick<RaporCatatanSiswa, 'mapel_lm_kurang'>): boolean => (b.mapel_lm_kurang ?? 0) > 0;
/** Kehadiran tersimpan berbeda dengan rekap absensi terbaru saat status DRAFT (BUG-057). */
export const absensiBerubah = (b: Pick<RaporCatatanSiswa, 'status_rapor' | 'sakit' | 'izin' | 'alpha' | 'rekap_sakit' | 'rekap_izin' | 'rekap_alpha'>): boolean =>
  b.status_rapor === 'DRAFT'
  && ((b.rekap_sakit !== undefined && b.sakit !== b.rekap_sakit)
    || (b.rekap_izin !== undefined && b.izin !== b.rekap_izin)
    || (b.rekap_alpha !== undefined && b.alpha !== b.rekap_alpha));
/** Teks "n/m LM" pada pratinjau mapel Kurikulum Merdeka (BUG-056). */
export function teksLmMapel(r: Pick<RaporBarisIntrakurikuler, 'jenis_kurikulum' | 'jumlah_lm' | 'total_lm_terdaftar'>): { teks: string; kurang: boolean } | null {
  if (r.jenis_kurikulum !== 'MERDEKA' || r.total_lm_terdaftar === undefined || r.total_lm_terdaftar === null) return null;
  const terisi = r.jumlah_lm ?? 0;
  return { teks: `${terisi}/${r.total_lm_terdaftar} LM`, kurang: r.total_lm_terdaftar > 0 && terisi < r.total_lm_terdaftar };
}

export const bisaDiajukan = (b: Pick<RaporCatatanSiswa, 'status_rapor' | 'is_locked'>): boolean => b.status_rapor === 'DRAFT' && !b.is_locked;
export const bisaDisetujui = (b: Pick<RaporCatatanSiswa, 'status_rapor'>): boolean => b.status_rapor === 'DIAJUKAN';
/** Catatan dan keputusan hanya bisa diubah saat DRAFT (diajukan: kembalikan dulu; disetujui: terkunci). */
export const bisaDiubah = bisaDiajukan;

/** Semester genap: keputusan NAIK/TINGGAL/LULUS wajib sebelum diajukan (sp_ajukan_rapor, KEP-21). */
export const kurangKeputusan = (b: Pick<RaporCatatanSiswa, 'status_rapor' | 'is_locked' | 'keputusan'>, semesterGenap: boolean): boolean =>
  semesterGenap && bisaDiajukan(b) && b.keputusan === null;

/**
 * Peringatan sebelum mengajukan (ADM-20): siswa yang nilainya belum lengkap atau keputusannya kosong akan ditolak database.
 * Pengguna tetap boleh melanjutkan; penolakan dilaporkan per siswa.
 */
export function peringatanAjukan(terpilih: readonly RaporCatatanSiswa[], semesterGenap: boolean): string | null {
  const belumLengkap = terpilih.filter((b) => !nilaiLengkap(b)).length;
  const basi = terpilih.filter(adaNilaiBasi).length;
  const tanpaKeputusan = terpilih.filter((b) => kurangKeputusan(b, semesterGenap)).length;
  const bagian: string[] = [];
  if (belumLengkap > 0) bagian.push(`${belumLengkap} siswa punya nilai akhir kosong`);
  if (basi > 0) bagian.push(`${basi} siswa punya nilai rapor belum dihitung ulang`);
  if (tanpaKeputusan > 0) bagian.push(`${tanpaKeputusan} siswa belum punya keputusan (NAIK/TINGGAL/LULUS)`);
  return bagian.length > 0 ? `${bagian.join(' dan ')}; keduanya akan ditolak saat diajukan.` : null;
}

/** Hanya admin jenjang (dicek di halaman) yang bisa membuka rapor DISETUJUI untuk koreksi keputusan; database menolak bila data tujuan sudah ada. */
export const bisaDibukaPersetujuan = (b: Pick<RaporCatatanSiswa, 'status_rapor'>): boolean => b.status_rapor === 'DISETUJUI';

/** Panduan konteks antrean saat tidak ada rapor DIAJUKAN tetapi sudah ada rapor DISETUJUI pada rombel terpilih. */
export function infoAntreanPersetujuan(antreanJumlah: number, disetujuiJumlah: number, bolehBukaPersetujuan: boolean): string | null {
  if (antreanJumlah > 0 || disetujuiJumlah === 0) return null;
  return bolehBukaPersetujuan
    ? 'Belum ada rapor berstatus Diajukan pada rombel ini. Tombol Kembalikan hanya untuk status Diajukan; untuk membuka kembali rapor yang sudah Disetujui ke Draft, klik Buka ke Draft pada baris siswa atau di Pratinjau.'
    : 'Belum ada rapor berstatus Diajukan pada rombel ini. Tombol Kembalikan hanya berlaku sebelum disetujui (status Diajukan). Rapor yang sudah Disetujui hanya dapat dibuka kembali ke Draft oleh Admin Jenjang melalui menu Rapor Kelas (tombol Buka).';
}

/** Modal Pratinjau disembunyikan sementara ketika dialog Kembalikan atau Buka Persetujuan terbuka agar tidak saling menutupi. */
export const modalPratinjauAktif = (adaPratinjau: boolean, adaKembaliModal: boolean, adaBukaModal: boolean): boolean =>
  adaPratinjau && !adaKembaliModal && !adaBukaModal;

/**
 * Peringatan keputusan (tidak memblokir): NAIK atau LULUS dengan nilai SAS belum lengkap atau di bawah KKM. KKM hanya ada pada rapor K13,
 * jadi untuk Kurikulum Merdeka hanya kelengkapan nilai yang diperiksa. TINGGAL tidak diperingatkan.
 */
export function peringatanKeputusan(
  b: Pick<RaporCatatanSiswa, 'mapel_total' | 'mapel_lengkap' | 'mapel_di_bawah_kkm'>,
  keputusan: RaporCatatanSiswa['keputusan'] | '',
): string | null {
  if (keputusan !== 'NAIK' && keputusan !== 'LULUS') return null;
  const bagian: string[] = [];
  if (!nilaiLengkap(b)) bagian.push(`${b.mapel_total - b.mapel_lengkap} mapel belum punya nilai akhir`);
  if (b.mapel_di_bawah_kkm > 0) bagian.push(`${b.mapel_di_bawah_kkm} mapel di bawah KKM`);
  return bagian.length > 0 ? `Perhatian: ${bagian.join(' dan ')}.` : null;
}

/** Peringatan sebelum mengajukan massal: siswa NAIK/LULUS yang punya nilai di bawah KKM. Tidak memblokir. */
export function peringatanKkmAjukan(terpilih: readonly RaporCatatanSiswa[]): string | null {
  const n = terpilih.filter((b) => b.mapel_di_bawah_kkm > 0 && (b.keputusan === 'NAIK' || b.keputusan === 'LULUS')).length;
  return n > 0 ? `${n} siswa berkeputusan NAIK/LULUS punya nilai di bawah KKM.` : null;
}

export interface TampilanPdf {
  teks: string;
  warna: string;
  bisaUnduh: boolean;
}

/** BELUM = kosong; DIPROSES = "Sedang diproses" (GAP-19); SIAP = tombol Unduh. */
export function tampilanPdf(b: Pick<RaporCatatanSiswa, 'pdf'>): TampilanPdf {
  if (b.pdf === 'SIAP') return { teks: 'Unduh', warna: 'success', bisaUnduh: true };
  if (b.pdf === 'DIPROSES') return { teks: 'Sedang diproses', warna: 'info', bisaUnduh: false };
  return { teks: '', warna: 'secondary', bisaUnduh: false };
}

/** Muat ulang otomatis selama masih ada rapor disetujui yang PDF-nya belum siap, paling lama `BATAS_POLLING_MS` sejak `mulai`. */
export function perluMemuatUlang(baris: readonly Pick<RaporCatatanSiswa, 'pdf'>[], mulai: number | null, sekarang: number): boolean {
  if (mulai === null || sekarang - mulai > BATAS_POLLING_MS) return false;
  return baris.some((b) => b.pdf === 'DIPROSES');
}

export function pdfBelumSiapSetelahBatas(baris: readonly Pick<RaporCatatanSiswa, 'pdf'>[], mulai: number | null, sekarang: number): boolean {
  return mulai !== null && sekarang - mulai > BATAS_POLLING_MS && baris.some((b) => b.pdf === 'DIPROSES');
}

export interface PesanAksi {
  warna: 'success' | 'warning' | 'danger';
  teks: string;
  /** Satu baris per siswa yang gagal: "Nama: alasan". */
  rincian: string[];
}

/** Ringkasan hasil aksi massal. `nama` memetakan id siswa ke nama; id tak dikenal ditulis apa adanya. */
export function pesanHasilAksi(h: HasilAksiRapor, kata: string, nama: (id: string) => string | undefined): PesanAksi {
  const rincian = h.hasil.filter((x) => !x.berhasil).map((x) => `${nama(x.id_siswa) ?? x.id_siswa}: ${x.pesan ?? 'ditolak'}`);
  if (h.gagal === 0) return { warna: 'success', teks: `${h.berhasil} rapor ${kata}.`, rincian };
  if (h.berhasil === 0) return { warna: 'danger', teks: `Tidak ada rapor yang ${kata}: ${h.gagal} ditolak.`, rincian };
  return { warna: 'warning', teks: `${h.berhasil} rapor ${kata}, ${h.gagal} ditolak.`, rincian };
}

/** Ringkasan "Hitung semua" (ADM-20). */
export function ringkasHitungRombel(h: HitungRaporRombelHasil): string {
  const dasar = `${h.mapel_diproses} dari ${h.mapel_total} mapel dihitung: ${h.rapor_dihitung} rapor lengkap, ${h.belum_lengkap} belum lengkap`;
  const kunci = h.terkunci > 0 ? `, ${h.terkunci} dilewati karena terkunci` : '';
  const gagal = h.gagal.length > 0 ? `. ${h.gagal.length} mapel gagal: ${[...new Set(h.gagal.map((g) => g.pesan))].join('; ')}` : '';
  return `${dasar}${kunci}${gagal}.`;
}

/** Label SO-02 menurut status dan PDF. */
export function labelRaporSiswa(status: StatusRapor, pdf: 'BELUM' | 'DIPROSES' | 'SIAP'): { teks: string; warna: string } {
  if (status !== 'DISETUJUI') return { teks: 'Rapor belum tersedia.', warna: 'secondary' };
  if (pdf === 'SIAP') return { teks: 'Rapor tersedia', warna: 'success' };
  return { teks: 'Rapor sedang disiapkan. Coba lagi beberapa menit lagi.', warna: 'info' };
}

/** Label status semester pada halaman Transkrip Nilai siswa/orang tua (SO-02, BUG-03). */
export function labelStatusTranskrip(
  status: StatusRapor,
  sppLunas = true,
): { teks: string; warna: 'success' | 'warning' | 'secondary' } {
  if (status !== 'DISETUJUI') {
    return { teks: 'Menunggu persetujuan Kepala Sekolah', warna: 'secondary' };
  }
  return sppLunas
    ? { teks: 'Disetujui · Nilai tersedia', warna: 'success' }
    : { teks: 'Disetujui · Tertahan SPP belum lunas', warna: 'warning' };
}

/** Nilai satu semester terbuka bagi siswa hanya bila rapornya DISETUJUI dan SPP semester itu lunas (server menyembunyikan isinya bila tidak). */
export const semesterTerbuka = (s: Pick<TranskripSemesterItem, 'status_rapor' | 'spp_lunas'>): boolean =>
  s.status_rapor === 'DISETUJUI' && s.spp_lunas;

/** Semester disetujui tetapi tertahan karena SPP belum lunas. */
export const tertahanSpp = (s: Pick<TranskripSemesterItem, 'status_rapor' | 'spp_lunas'>): boolean =>
  s.status_rapor === 'DISETUJUI' && !s.spp_lunas;

/** Lencana tab semester pada Transkrip Nilai: Disetujui (terbuka), SPP belum lunas (tertahan), atau Belum (menunggu persetujuan). */
export function labelTabTranskrip(s: Pick<TranskripSemesterItem, 'status_rapor' | 'spp_lunas'>): { teks: string; warna: 'success' | 'warning' | 'secondary' } {
  if (semesterTerbuka(s)) return { teks: 'Disetujui', warna: 'success' };
  if (tertahanSpp(s)) return { teks: 'SPP belum lunas', warna: 'warning' };
  return { teks: 'Belum', warna: 'secondary' };
}

export const rupiah = (n: number): string => `Rp ${Math.round(n).toLocaleString('id-ID')}`;

/** Ringkasan kumulatif lintas semester yang terbuka (disetujui dan SPP lunas) untuk kartu statistik Transkrip Nilai siswa. */
export function ringkasTranskrip(
  semesters: readonly Pick<TranskripSemesterItem, 'status_rapor' | 'spp_lunas' | 'mapel'>[],
): { semesterDisetujui: number; totalMapel: number; rataKumulatif: number | null } {
  const disetujui = semesters.filter(semesterTerbuka);
  const nilai: number[] = [];
  for (const s of disetujui) {
    for (const m of s.mapel) {
      if (m.nilai_akhir_angka !== null) nilai.push(m.nilai_akhir_angka);
    }
  }
  return {
    semesterDisetujui: disetujui.length,
    totalMapel: nilai.length,
    rataKumulatif: nilai.length > 0 ? Math.round((nilai.reduce((a, b) => a + b, 0) / nilai.length) * 100) / 100 : null,
  };
}

/** Label opsi keputusan di dropdown, sama dengan kalimat PDF: "Naik ke kelas 11", "Tinggal di kelas 10", "Lulus" (BUG-084). */
export const labelKeputusan = (k: KeputusanRapor, tingkat: number | null): string => kalimatKeputusan(k, tingkat);

/**
 * Galat isian catatan sebelum disimpan (BUG-083, BUG-084, BUG-087); kosong bila boleh dikirim. Server dan database memeriksa ulang.
 * Keputusan lama yang tidak lagi sah (mis. NAIK di kelas akhir) ditandai supaya wali kelas menggantinya.
 */
export function periksaIsianCatatan(
  b: Pick<RaporCatatanSiswa, 'pilihan_keputusan' | 'tingkat' | 'hari_semester'>,
  i: { sakit: number; izin: number; alpha: number; keputusan: KeputusanRapor | '' },
): string[] {
  const g: string[] = [];
  if (i.keputusan !== '' && !b.pilihan_keputusan.includes(i.keputusan)) {
    g.push(b.pilihan_keputusan.length === 0
      ? 'Keputusan kenaikan hanya diisi pada semester Genap. Kosongkan pilihan keputusan.'
      : `Keputusan harus ${b.pilihan_keputusan.map((k) => labelKeputusan(k, b.tingkat)).join(' atau ')}.`);
  }
  const total = i.sakit + i.izin + i.alpha;
  if (b.hari_semester > 0 && total > b.hari_semester) g.push(`Jumlah sakit, izin, dan tanpa keterangan (${total} hari) melebihi jumlah hari semester (${b.hari_semester} hari).`);
  return g;
}
