import { JENJANG_LIST, type Jenjang } from '@siakad/shared-types';

export interface InfoDomainAudit {
  domain: string;
  label: string;
  modulApp: string[];
  tabel: string[];
}

export interface InfoTabelAudit {
  domain: string;
  labelModul: string;
  labelTabel: string;
}

export const KAMUS_DOMAIN_AUDIT: readonly InfoDomainAudit[] = [
  { domain: 'auth', label: 'Autentikasi & Sesi', modulApp: ['auth'], tabel: ['refresh_tokens', 'riwayat_reset_sandi'] },
  { domain: 'user', label: 'Pengguna & Hak Akses', modulApp: ['user'], tabel: ['users', 'user_roles', 'user_jenjang_access'] },
  { domain: 'guru', label: 'Guru & Staf', modulApp: ['guru', 'pegawai'], tabel: ['guru', 'staf'] },
  { domain: 'siswa', label: 'Siswa, Ortu & Mutasi', modulApp: ['siswa', 'mutasi', 'prestasi'], tabel: ['siswa', 'orang_tua', 'mutasi_siswa', 'prestasi_siswa'] },
  { domain: 'kelas', label: 'Tahun Ajaran, Kelas & Rombel', modulApp: ['kelas'], tabel: ['tahun_ajaran', 'semester', 'kelas', 'template_kelas', 'rombel', 'penempatan_siswa'] },
  { domain: 'kurikulum', label: 'Kurikulum, Mapel & Bobot', modulApp: ['kurikulum'], tabel: ['kurikulum_berlaku', 'mata_pelajaran', 'lingkup_materi', 'tujuan_pembelajaran', 'pengampu_mapel', 'konfigurasi_bobot_nilai', 'interval_predikat'] },
  { domain: 'jadwal', label: 'Jadwal & Jam Pelajaran', modulApp: ['jadwal'], tabel: ['slot_jam', 'jadwal_pelajaran'] },
  { domain: 'absensi', label: 'Absensi & Presensi', modulApp: ['absensi'], tabel: ['absensi_harian', 'absensi_mapel'] },
  { domain: 'penilaian', label: 'Penilaian & Periode Input', modulApp: ['penilaian'], tabel: ['periode_input_nilai', 'penilaian_formatif', 'penilaian_sumatif', 'penilaian_k13', 'penilaian_kokurikuler'] },
  { domain: 'rapor', label: 'Rapor & Kenaikan Kelas', modulApp: ['rapor'], tabel: ['rapor_intrakurikuler', 'rapor_detail_merdeka', 'rapor_detail_k13', 'rapor_catatan', 'rapor_kokurikuler', 'rapor_p5', 'rapor_sikap_k13', 'ekstrakurikuler', 'rapor_ekstrakurikuler'] },
  { domain: 'keuangan', label: 'Keuangan, SPP & Kasir', modulApp: ['keuangan', 'kasir'], tabel: ['tagihan_spp', 'pembayaran', 'shift_kasir', 'riwayat_override_kasir'] },
  { domain: 'ujian', label: 'Ujian & Kartu Ujian', modulApp: ['ujian'], tabel: ['periode_ujian', 'sesi_ujian', 'ruang_ujian', 'jadwal_ujian', 'peserta_ujian', 'pengawas_ujian', 'hak_akses_kartu_ujian'] },
  { domain: 'perpustakaan', label: 'Perpustakaan', modulApp: ['perpustakaan'], tabel: ['kategori_buku', 'buku', 'eksemplar_buku', 'peminjaman'] },
  { domain: 'pengaduan', label: 'Pengaduan', modulApp: ['pengaduan'], tabel: ['pengaduan', 'pengaduan_respon'] },
  { domain: 'surat', label: 'Surat Digital', modulApp: ['surat'], tabel: ['template_surat', 'surat_digital'] },
  { domain: 'inventaris', label: 'Sarana & Inventaris Aset', modulApp: ['inventaris', 'sarana'], tabel: ['ruangan', 'kategori_aset', 'inventaris_aset'] },
  { domain: 'ppdb', label: 'PPDB Online', modulApp: ['ppdb'], tabel: ['ppdb_periode', 'ppdb_pendaftar', 'ppdb_berkas', 'ppdb_seleksi'] },
  { domain: 'sistem', label: 'Unit, Pengumuman & Kalender', modulApp: ['sistem', 'yayasan', 'pengumuman', 'kalender'], tabel: ['unit_jenjang', 'master_yayasan', 'agenda_kalender', 'pengumuman'] },
];

export const LABEL_TABEL_AUDIT: Record<string, string> = {
  refresh_tokens: 'Token Sesi',
  riwayat_reset_sandi: 'Riwayat Reset Sandi',
  users: 'Akun Pengguna',
  user_roles: 'Role Pengguna',
  user_jenjang_access: 'Akses Unit Pengguna',
  unit_jenjang: 'Unit Jenjang',
  master_yayasan: 'Profil Yayasan',
  guru: 'Data Guru',
  staf: 'Data Staf',
  siswa: 'Data Siswa',
  orang_tua: 'Data Orang Tua/Wali',
  mutasi_siswa: 'Mutasi Siswa',
  prestasi_siswa: 'Prestasi Siswa',
  tahun_ajaran: 'Tahun Ajaran',
  semester: 'Semester',
  kelas: 'Master Kelas',
  template_kelas: 'Template Kelas',
  rombel: 'Rombel',
  penempatan_siswa: 'Penempatan Siswa',
  kurikulum_berlaku: 'Kurikulum Berlaku',
  mata_pelajaran: 'Mata Pelajaran',
  lingkup_materi: 'Lingkup Materi',
  tujuan_pembelajaran: 'Tujuan Pembelajaran',
  pengampu_mapel: 'Pengampu Mapel',
  konfigurasi_bobot_nilai: 'Bobot Nilai & KKM',
  interval_predikat: 'Interval Predikat',
  periode_input_nilai: 'Periode Input Nilai',
  penilaian_formatif: 'Nilai Formatif',
  penilaian_sumatif: 'Nilai Sumatif',
  penilaian_k13: 'Nilai K13',
  penilaian_kokurikuler: 'Nilai Kokurikuler',
  rapor_intrakurikuler: 'Nilai Rapor Intrakurikuler',
  rapor_detail_merdeka: 'Detail Rapor Merdeka',
  rapor_detail_k13: 'Detail Rapor K13',
  rapor_catatan: 'Catatan & Status Rapor',
  rapor_kokurikuler: 'Rapor Kokurikuler',
  rapor_p5: 'Rapor P5',
  rapor_sikap_k13: 'Nilai Sikap K13',
  ekstrakurikuler: 'Ekstrakurikuler',
  rapor_ekstrakurikuler: 'Rapor Ekstrakurikuler',
  absensi_harian: 'Absensi Harian',
  absensi_mapel: 'Presensi Mapel',
  tagihan_spp: 'Tagihan Siswa',
  pembayaran: 'Pembayaran Kasir',
  shift_kasir: 'Shift Kasir',
  riwayat_override_kasir: 'Dispensasi Kartu Kasir',
  periode_ujian: 'Periode Ujian',
  sesi_ujian: 'Sesi Ujian',
  ruang_ujian: 'Ruang Ujian',
  jadwal_ujian: 'Jadwal Ujian',
  peserta_ujian: 'Peserta Ujian',
  pengawas_ujian: 'Pengawas Ujian',
  hak_akses_kartu_ujian: 'Hak Akses Kartu Ujian',
  kategori_buku: 'Kategori Buku',
  buku: 'Katalog Buku',
  eksemplar_buku: 'Eksemplar Buku',
  peminjaman: 'Peminjaman Buku',
  pengaduan: 'Pengaduan',
  pengaduan_respon: 'Tanggapan Pengaduan',
  template_surat: 'Template Surat',
  surat_digital: 'Surat Digital',
  ruangan: 'Ruangan',
  kategori_aset: 'Kategori Aset',
  inventaris_aset: 'Inventaris Aset',
  slot_jam: 'Jam Pelajaran',
  jadwal_pelajaran: 'Jadwal Pelajaran',
  ppdb_periode: 'Periode PPDB',
  ppdb_pendaftar: 'Pendaftar PPDB',
  ppdb_berkas: 'Berkas PPDB',
  ppdb_seleksi: 'Seleksi PPDB',
  agenda_kalender: 'Agenda Kalender',
  pengumuman: 'Pengumuman',
};

export const LABEL_AKSI_AUDIT: Record<string, string> = {
  INSERT: 'Tambah Data',
  UPDATE: 'Ubah Data',
  DELETE: 'Hapus Data',
  INSERT_MASSAL: 'Input Massal',
  LOGIN_BERHASIL: 'Login Berhasil',
  LOGIN_GAGAL: 'Login Gagal',
  BULK_GENERATE: 'Generate Akun Massal',
  HAPUS_SISWA: 'Hapus Siswa',
  UBAH_STATUS_SISWA: 'Ubah Status Siswa',
  NAIK_SEMESTER: 'Naik Semester',
  GANTI_TAHUN_AJARAN: 'Ganti Tahun Ajaran',
  GANTI_SEMESTER: 'Ganti Semester',
  OVERRIDE_PERIODE: 'Override Periode Nilai',
  KEMBALIKAN_RAPOR: 'Kembalikan Rapor',
  BUKA_RAPOR: 'Buka Kunci Rapor',
  EKSPOR_RAPOR_ZIP: 'Ekspor Rapor ZIP',
  NONAKTIFKAN_PEGAWAI: 'Nonaktifkan Pegawai',
  FINALISASI: 'Finalisasi Pendaftaran',
  BACA_NIK: 'Akses Data NIK',
};

const LABEL_KOLOM_RINGKAS: Record<string, string> = {
  status: 'Status',
  status_tagihan: 'Status Tagihan',
  status_rapor: 'Status Rapor',
  status_siswa: 'Status Siswa',
  status_peminjaman: 'Status Pinjam',
  status_penempatan: 'Status Penempatan',
  sisa_tagihan: 'Sisa Tagihan',
  nominal: 'Nominal',
  nominal_bayar: 'Nominal Bayar',
  is_active: 'Status Aktif',
  is_locked: 'Terkunci',
  prioritas: 'Prioritas',
  nama_lengkap: 'Nama Lengkap',
  nama_rombel: 'Rombel',
  keputusan: 'Keputusan',
  nilai_akhir: 'Nilai Akhir',
  predikat: 'Predikat',
  status_akses: 'Akses Kartu',
};

export const TABEL_KE_INFO: Map<string, InfoTabelAudit> = (() => {
  const m = new Map<string, InfoTabelAudit>();
  for (const d of KAMUS_DOMAIN_AUDIT) {
    for (const t of d.tabel) {
      m.set(t, { domain: d.domain, labelModul: d.label, labelTabel: LABEL_TABEL_AUDIT[t] ?? t });
    }
  }
  return m;
})();

export function cariDomainAudit(kode?: string | null): InfoDomainAudit | undefined {
  if (!kode) return undefined;
  const k = kode.trim().toLowerCase();
  return KAMUS_DOMAIN_AUDIT.find((d) => d.domain === k || d.modulApp.includes(k));
}

export function modulUntukUnit(unit: string): { skema: string; termasukAppYayasan: boolean } {
  const u = unit.trim().toUpperCase();
  if (u === 'YAYASAN') return { skema: 'schema_yayasan', termasukAppYayasan: true };
  return { skema: `schema_${u.toLowerCase()}`, termasukAppYayasan: false };
}

export function ekstrakUnitJenjang(modul: string | null): string {
  if (!modul) return 'YAYASAN';
  const m = /^schema_([a-z0-9]+)$/i.exec(modul.trim());
  if (!m) return 'YAYASAN';
  const kode = m[1]!.toUpperCase();
  if (kode === 'YAYASAN') return 'YAYASAN';
  return (JENJANG_LIST as readonly string[]).includes(kode) ? (kode as Jenjang) : kode;
}

/** Pencocokan kata kunci `q` terhadap nama/label tabel di memori agar query ke DB partisi `audit_log` tidak memakai ILIKE. */
export function cariTabelDariKata(q: string): string[] {
  const k = q.trim().toLowerCase();
  if (!k) return [];
  const hasil: string[] = [];
  for (const [tabel, info] of TABEL_KE_INFO.entries()) {
    if (
      tabel.toLowerCase().includes(k)
      || info.labelTabel.toLowerCase().includes(k)
      || info.labelModul.toLowerCase().includes(k)
      || info.domain.toLowerCase().includes(k)
    ) {
      hasil.push(tabel);
    }
  }
  return hasil;
}

function sebagaiObjek(v: unknown): Record<string, unknown> | null {
  return v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : null;
}

function nilaiRingkas(k: string, v: unknown): string {
  if (v === null || v === undefined || v === '') return '-';
  if (typeof v === 'boolean') return v ? 'Ya' : 'Tidak';
  if (typeof v === 'number' && /nominal|tagihan|saldo|denda|total/i.test(k)) {
    return `Rp ${v.toLocaleString('id-ID')}`;
  }
  if (typeof v === 'string' && /^\d+(?:\.\d+)?$/.test(v) && /nominal|tagihan|saldo|denda|total/i.test(k)) {
    const n = Number(v);
    if (!Number.isNaN(n)) return `Rp ${n.toLocaleString('id-ID')}`;
  }
  const s = typeof v === 'object' ? JSON.stringify(v) : String(v);
  return s.length > 48 ? `${s.slice(0, 45)}...` : s;
}

export function ekstrakLabelTarget(
  tabelTarget: string | null,
  sebelum: unknown,
  sesudah: unknown,
  siswaMap?: ReadonlyMap<string, { nama_lengkap: string; nis: string | null }>,
): string | null {
  const objBaru = sebagaiObjek(sesudah);
  const objLama = sebagaiObjek(sebelum);
  const gabungan = { ...(objLama ?? {}), ...(objBaru ?? {}) };

  const idSiswa = typeof gabungan.id_siswa === 'string' ? gabungan.id_siswa
    : (tabelTarget === 'siswa' && typeof gabungan.id === 'string' ? gabungan.id : null);
  if (idSiswa && siswaMap?.has(idSiswa)) {
    const sw = siswaMap.get(idSiswa)!;
    return `${sw.nama_lengkap}${sw.nis ? ` (NIS ${sw.nis})` : ''}`;
  }

  for (const key of ['nama_lengkap', 'judul', 'subjek', 'nama_rombel', 'nama_mapel', 'nomor_surat', 'nama_aset', 'kode_aset', 'nama_kelas', 'kode', 'nama', 'username']) {
    const val = gabungan[key];
    if (typeof val === 'string' && val.trim()) {
      return val.trim();
    }
  }
  return null;
}

export function bangunRingkasanAudit(params: {
  aksi: string;
  modul: string | null;
  tabel_target: string | null;
  data_sebelum: unknown;
  data_sesudah: unknown;
  username: string | null;
  labelTarget: string | null;
}): string {
  const { aksi, tabel_target, data_sebelum, data_sesudah, labelTarget } = params;
  const infoTabel = tabel_target ? TABEL_KE_INFO.get(tabel_target) : undefined;
  const namaEntitas = infoTabel?.labelTabel ?? tabel_target ?? 'Data';
  const objBaru = sebagaiObjek(data_sesudah);
  const objLama = sebagaiObjek(data_sebelum);
  const kodeAksi = aksi.toUpperCase();
  const targetSuffix = labelTarget ? ` (${labelTarget})` : '';

  if (kodeAksi === 'LOGIN_BERHASIL') {
    const u = typeof objBaru?.username === 'string' ? `@${objBaru.username}` : '';
    return `Login berhasil${u ? ` untuk ${u}` : ''}`;
  }
  if (kodeAksi === 'LOGIN_GAGAL') {
    const u = typeof objBaru?.username === 'string' ? `@${objBaru.username}` : '';
    const sebab = typeof objBaru?.alasan === 'string' ? ` (${objBaru.alasan})` : '';
    return `Login gagal${u ? ` untuk ${u}` : ''}${sebab}`;
  }
  if (kodeAksi === 'INSERT_MASSAL') {
    const jml = typeof objBaru?.jumlah === 'number' ? objBaru.jumlah : null;
    return jml !== null ? `Input massal ${jml} baris pada ${namaEntitas}` : `Input massal pada ${namaEntitas}`;
  }
  if (kodeAksi === 'BULK_GENERATE') {
    const jml = typeof objBaru?.dibuat === 'number' ? objBaru.dibuat : typeof objBaru?.jumlah === 'number' ? objBaru.jumlah : null;
    return jml !== null ? `Generate massal ${jml} akun pengguna` : `Generate akun pengguna massal`;
  }
  if (kodeAksi === 'NAIK_SEMESTER') return `Menjalankan proses naik semester${targetSuffix}`;
  if (kodeAksi === 'GANTI_TAHUN_AJARAN') {
    const arah = typeof objBaru?.arah === 'string' ? ` (${objBaru.arah})` : '';
    return `Mengaktifkan tahun ajaran${targetSuffix}${arah}`;
  }
  if (kodeAksi === 'GANTI_SEMESTER') return `Mengaktifkan semester${targetSuffix}`;
  if (kodeAksi === 'OVERRIDE_PERIODE') {
    const als = typeof objBaru?.alasan === 'string' ? `: ${objBaru.alasan}` : '';
    return `Override periode input nilai${als}`;
  }
  if (kodeAksi === 'EKSPOR_RAPOR_ZIP') return `Mengekspor arsip rapor ZIP${targetSuffix}`;
  if (kodeAksi === 'KEMBALIKAN_RAPOR') return `Mengembalikan rapor untuk revisi${targetSuffix}`;
  if (kodeAksi === 'BUKA_RAPOR') return `Membuka kunci rapor${targetSuffix}`;
  if (kodeAksi === 'HAPUS_SISWA') return `Menghapus siswa${targetSuffix}`;
  if (kodeAksi === 'UBAH_STATUS_SISWA') {
    const lama = objLama?.status_siswa ? String(objLama.status_siswa) : '?';
    const baru = objBaru?.status_siswa ? String(objBaru.status_siswa) : '?';
    return `Mengubah status siswa${targetSuffix}: ${lama} → ${baru}`;
  }
  if (kodeAksi === 'NONAKTIFKAN_PEGAWAI') return `Menonaktifkan akun pegawai${targetSuffix}`;
  if (kodeAksi === 'FINALISASI') return `Finalisasi pendaftaran PPDB${targetSuffix}`;
  if (kodeAksi === 'BACA_NIK') return `Membaca data NIK${targetSuffix}`;

  if (kodeAksi === 'INSERT') return `Menambahkan ${namaEntitas}${targetSuffix}`;
  if (kodeAksi === 'DELETE') return `Menghapus ${namaEntitas}${targetSuffix}`;

  if (kodeAksi === 'UPDATE' && objLama && objBaru) {
    const kunciBerubah = Object.keys(objBaru).filter(
      (k) => k !== 'updated_at' && k !== 'versi' && k !== 'alasan' && k !== '_konteks',
    );
    const cuplikan = kunciBerubah.slice(0, 2).map((k) => {
      const labelK = LABEL_KOLOM_RINGKAS[k] ?? k.replace(/_/g, ' ');
      return `${labelK}: ${nilaiRingkas(k, objLama[k])} → ${nilaiRingkas(k, objBaru[k])}`;
    });
    const sisa = kunciBerubah.length > 2 ? ` (+${kunciBerubah.length - 2} kolom)` : '';
    return cuplikan.length > 0
      ? `Mengubah ${namaEntitas}${targetSuffix} · ${cuplikan.join(', ')}${sisa}`
      : `Mengubah ${namaEntitas}${targetSuffix}`;
  }

  return `${LABEL_AKSI_AUDIT[kodeAksi] ?? aksi} pada ${namaEntitas}${targetSuffix}`;
}
