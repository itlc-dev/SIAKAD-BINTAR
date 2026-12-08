import { describe, expect, it } from 'vitest';
import { HALAMAN } from './halaman';
import { jejakRoute, kodeMenuAktif, nextCocokRoute, routeDikunci, ROUTES } from './routes.config';

describe('konfigurasi route', () => {
  const nonPublik = ROUTES.filter((r) => r.portal !== 'publik');

  it('kode dan path unik', () => {
    expect(new Set(ROUTES.map((r) => r.kode)).size).toBe(ROUTES.length);
    expect(new Set(ROUTES.map((r) => r.path)).size).toBe(ROUTES.length);
  });

  it('fail-closed: setiap route non-publik mendeklarasikan roles', () => {
    for (const r of nonPublik) expect(r.roles?.length, `${r.kode} tanpa roles`).toBeGreaterThan(0);
  });

  it('setiap halaman terdaftar punya route (tidak ada halaman yatim)', () => {
    const kode = new Set(ROUTES.map((r) => r.kode));
    for (const k of Object.keys(HALAMAN)) expect(kode.has(k), `${k} ada di HALAMAN tetapi tidak di ROUTES`).toBe(true);
  });

  it('BUG-019: route tanpa menu punya judul dan induk bermenu (breadcrumb tidak memakai kode halaman)', () => {
    for (const r of ROUTES.filter((x) => x.portal !== 'publik' && !x.menu)) {
      expect(r.judul, `${r.kode} tanpa judul`).toBeTruthy();
      const induk = ROUTES.find((x) => x.kode === r.induk);
      expect(induk?.menu, `${r.kode} tanpa induk bermenu`).toBeDefined();
      expect(induk?.portal).toBe(r.portal);
    }
  });

  it('BUG-019: jejak dan menu aktif', () => {
    const ubah = ROUTES.find((r) => r.kode === 'ADM-06U')!;
    expect(jejakRoute(ubah)).toEqual(['Beranda', 'Data Master', 'Siswa', 'Ubah Siswa']);
    expect(kodeMenuAktif(ubah)).toBe('ADM-05');
    const staf = ROUTES.find((r) => r.kode === 'ADM-08S')!;
    expect(kodeMenuAktif(staf)).toBe('ADM-08');
    const daftar = ROUTES.find((r) => r.kode === 'ADM-05')!;
    expect(jejakRoute(daftar)).toEqual(['Beranda', 'Data Master', 'Siswa']);
    for (const r of ROUTES) expect(jejakRoute(r).join('/')).not.toMatch(/(ADM|PUB)-\d/);
  });

  it('BUG-016: next ber-parameter dan ber-query dicocokkan dengan pola route', () => {
    const admin = ROUTES.filter((r) => r.portal === 'admin');
    expect(nextCocokRoute('/admin/siswa', admin)).toBe(true);
    expect(nextCocokRoute('/admin/siswa/0b1d6c0e-1111-4222-8333-444455556666', admin)).toBe(true);
    expect(nextCocokRoute('/admin/siswa/abc/ubah?tab=ortu#x', admin)).toBe(true);
    expect(nextCocokRoute('/admin/rombel/abc?semester=s1', admin)).toBe(true);
  });

  it('BUG-016: next yang tidak terdaftar atau bukan path internal ditolak', () => {
    const admin = ROUTES.filter((r) => r.portal === 'admin');
    expect(nextCocokRoute('/admin/tidak-ada', admin)).toBe(false);
    expect(nextCocokRoute('/admin/siswa/a/b/c', admin)).toBe(false);
    expect(nextCocokRoute('https://contoh.test/admin/siswa', admin)).toBe(false);
    expect(nextCocokRoute('//contoh.test/admin/siswa', admin)).toBe(false);
    expect(nextCocokRoute('/\\contoh.test', admin)).toBe(false);
    expect(nextCocokRoute('', admin)).toBe(false);
  });

  it('route yang punya menu juga punya halaman (menu tidak mengarah ke 404)', () => {
    for (const r of ROUTES.filter((x) => x.menu)) expect(HALAMAN[r.kode], `${r.kode} bermenu tanpa halaman`).toBeDefined();
  });

  it('F3-15: route dikunci bermenu, berhalaman, dan dikenali dari path; route MVP tidak dikunci', () => {
    const dikunci = ROUTES.filter((r) => r.dikunci);
    expect(dikunci.length).toBeGreaterThan(0);
    for (const r of dikunci) {
      expect(r.menu, `${r.kode} dikunci tanpa menu`).toBeDefined();
      expect(HALAMAN[r.kode], `${r.kode} dikunci tanpa halaman`).toBeDefined();
    }
    expect(routeDikunci('/admin/presensi-guru')?.kode).toBe('R2'); // Presensi Guru (Gelombang 4 · N13) masih terkunci
    expect(routeDikunci('/admin/mapel')).toBeUndefined();
  });

  it('Gelombang 2 · N7 (R6): ADM-28 Surat Digital dan SO-08 Surat Saya aktif tanpa kunci dengan halamannya', () => {
    for (const kode of ['ADM-28', 'SO-08']) {
      const r = ROUTES.find((x) => x.kode === kode)!;
      expect(r.dikunci, `${kode} masih dikunci`).toBeUndefined();
      expect(HALAMAN[kode], `${kode} tanpa halaman`).toBeDefined();
    }
    expect(routeDikunci('/admin/surat')).toBeUndefined();
    expect(routeDikunci('/surat')).toBeUndefined();
  });

  it('Gelombang 2 · N6 (R6): ADM-49 Mutasi Siswa dapat dibaca KS/WKS/BK/wali kelas, dicatat hanya AJ dan TU lewat halaman', () => {
    const r = ROUTES.find((x) => x.kode === 'ADM-49')!;
    expect(r.dikunci).toBeUndefined();
    expect(r.path).toBe('/admin/mutasi-siswa');
    expect(r.roles).toEqual(expect.arrayContaining(['ADMIN_JENJANG', 'STAF_TU', 'KEPALA_SEKOLAH', 'WAKIL_KEPALA_SEKOLAH', 'GURU_BK', 'WALI_KELAS']));
    expect(r.roles).not.toContain('GURU');
    expect(HALAMAN['ADM-49']).toBeDefined();
  });

  it('Gelombang 2 · N12: Prestasi Siswa aktif tanpa kunci untuk staf dan guru, Prestasi Saya untuk siswa', () => {
    const admin = ROUTES.find((x) => x.kode === 'PRESTASI')!;
    const siswa = ROUTES.find((x) => x.kode === 'SO-15')!;
    expect(admin.dikunci).toBeUndefined();
    expect(admin.roles).toEqual(expect.arrayContaining(['ADMIN_JENJANG', 'STAF_TU', 'WALI_KELAS', 'GURU_BK', 'GURU', 'KEPALA_SEKOLAH']));
    expect(siswa.roles).toEqual(['SISWA']);
    expect(routeDikunci('/admin/prestasi')).toBeUndefined();
    expect(HALAMAN.PRESTASI).toBeDefined();
    expect(HALAMAN['SO-15']).toBeDefined();
  });

  it('Gelombang 3 · S1: ADM-35 Periode PPDB dan ADM-36 Pendaftar PPDB aktif tanpa kunci khusus admin unit', () => {
    for (const kode of ['ADM-35', 'ADM-36']) {
      const r = ROUTES.find((x) => x.kode === kode)!;
      expect(r.dikunci, `${kode} masih dikunci`).toBeUndefined();
      expect(r.roles).toEqual(['ADMIN_JENJANG']);
      expect(r.menu?.grup).toBe('PPDB');
      expect(HALAMAN[kode]).toBeDefined();
    }
    expect(routeDikunci('/admin/ppdb')).toBeUndefined();
    expect(routeDikunci('/admin/ppdb/periode')).toBeUndefined();
  });

  it('Gelombang 3 · S2: ADM-31, ADM-32, SO-07 aktif tanpa kunci dan portal perpustakaan punya menu per peran', () => {
    for (const kode of ['ADM-31', 'ADM-32', 'SO-07']) {
      const rd = ROUTES.find((x) => x.kode === kode)!;
      expect(rd.dikunci, `${kode} masih dikunci`).toBeUndefined();
      expect(HALAMAN[kode], `${kode} tanpa halaman`).toBeDefined();
    }
    const portal = ROUTES.filter((x) => x.portal === 'perpustakaan');
    expect(portal.map((x) => x.kode)).toEqual(['PERP-01', 'PERP-02', 'PERP-03', 'PERP-04', 'PERP-05']);
    for (const x of portal) expect(HALAMAN[x.kode], `${x.kode} tanpa halaman`).toBeDefined();
    // Katalog terbuka bagi semua peran sekolah; pinjaman saya tanpa PUSTAKAWAN; koleksi dan sirkulasi hanya petugas.
    expect(ROUTES.find((x) => x.kode === 'PERP-02')!.roles).toContain('SISWA');
    const perp03 = ROUTES.find((x) => x.kode === 'PERP-03')!;
    expect(perp03.roles).not.toContain('PUSTAKAWAN');
    expect(perp03.roles).toContain('SISWA');
    expect(perp03.roles).toContain('GURU');
    for (const kode of ['PERP-04', 'PERP-05']) {
      expect(ROUTES.find((x) => x.kode === kode)!.roles).toEqual(['PUSTAKAWAN', 'STAF_TU', 'ADMIN_JENJANG']);
    }
    expect(ROUTES.find((x) => x.kode === 'PERP-01')!.roles).not.toContain('SISWA');
  });

  it('BUG-074 / K-05: halaman Staf Kasir hanya untuk BENDAHARA (bukan ADMIN_JENJANG)', () => {
    const ksr = ROUTES.find((r) => r.kode === 'KSR-10')!;
    const adm = ROUTES.find((r) => r.kode === 'KSR-10A')!;
    expect(ksr.roles).toEqual(['BENDAHARA']);
    expect(adm.roles).toEqual(['BENDAHARA']);
    expect(HALAMAN['KSR-10']).toBeDefined();
    expect(HALAMAN['KSR-10A']).toBeDefined();
  });

  it('PRM-03 / K-04: STAF_TU boleh melihat Daftar Tagihan (KSR-06A) tetapi tidak mengakses halaman transaksi/tulis keuangan', () => {
    const tagihan = ROUTES.find((r) => r.kode === 'KSR-06A')!;
    expect(tagihan.roles).toContain('STAF_TU');
    for (const kode of ['KSR-01', 'KSR-02', 'KSR-03', 'KSR-04', 'KSR-04A', 'KSR-05', 'KSR-05A', 'KSR-10', 'KSR-10A']) {
      expect(ROUTES.find((r) => r.kode === kode)?.roles, `${kode} tidak boleh memuat STAF_TU`).not.toContain('STAF_TU');
    }
  });

  it('PRM-01 / K-02 & PRM-09 / K-03: Audit Log untuk DEVELOPER+SA(+YAYASAN di portal yayasan), Bulk Generate hanya DEVELOPER', () => {
    expect(ROUTES.find((r) => r.kode === 'YAY-06')?.roles).toEqual(['DEVELOPER', 'SUPER_ADMIN', 'YAYASAN']);
    expect(ROUTES.find((r) => r.kode === 'ADM-56')?.roles).toEqual(['DEVELOPER', 'SUPER_ADMIN']);
    expect(ROUTES.find((r) => r.kode === 'YAY-07')?.roles).toEqual(['DEVELOPER']);
    expect(ROUTES.find((r) => r.kode === 'ADM-57')?.roles).toEqual(['DEVELOPER']);
    for (const kode of ['YAY-06', 'YAY-07', 'ADM-56', 'ADM-57']) {
      expect(HALAMAN[kode], `${kode} wajib terdaftar di HALAMAN`).toBeDefined();
    }
  });

  it('SO-01 beranda portal siswa-ortu ada paling depan dan ORANG_TUA dapat mengakses menu utama portal', () => {
    const so = ROUTES.filter((r) => r.portal === 'siswa-ortu');
    expect(so[0]?.kode).toBe('SO-01');
    expect(so[0]?.path).toBe('/beranda');
    expect(HALAMAN['SO-01']).toBeDefined();
    for (const kode of ['SO-01', 'SO-02', 'SO-03', 'SO-04', 'SO-05', 'SO-06', 'SO-08', 'SO-10', 'SO-11', 'SO-12', 'SO-13']) {
      const r = ROUTES.find((x) => x.kode === kode)!;
      expect(r.roles).toContain('ORANG_TUA');
      expect(r.roles).toContain('SISWA');
    }
  });

  it('SO-02 portal siswa & orang tua menggunakan rute /transkrip-nilai dengan label Transkrip Nilai', () => {
    const so02 = ROUTES.find((r) => r.kode === 'SO-02')!;
    expect(so02.path).toBe('/transkrip-nilai');
    expect(so02.menu?.label).toBe('Transkrip Nilai');
    expect(so02.roles).toEqual(['SISWA', 'ORANG_TUA']);
    expect(HALAMAN['SO-02']).toBeDefined();
  });

  it('Gelombang 1 · N1 (R9): ADM-30 Arsip Dokumen aktif tanpa kunci untuk AJ, TU, dan KS', () => {
    const arsip = ROUTES.find((r) => r.kode === 'ADM-30')!;
    expect(arsip.path).toBe('/admin/arsip');
    expect(arsip.dikunci).toBeUndefined();
    expect(routeDikunci('/admin/arsip')).toBeUndefined();
    expect(arsip.roles).toEqual(['ADMIN_JENJANG', 'STAF_TU', 'KEPALA_SEKOLAH']);
    expect(HALAMAN['ADM-30']).toBeDefined();
  });

  it('Gelombang 1 · N2: ADM-34 Inventaris Aset & ADM-34D Detail Aset aktif tanpa kunci', () => {
    const aset = ROUTES.find((r) => r.kode === 'ADM-34')!;
    const detail = ROUTES.find((r) => r.kode === 'ADM-34D')!;
    expect(aset.path).toBe('/admin/inventaris');
    expect(aset.dikunci).toBeUndefined();
    expect(routeDikunci('/admin/inventaris')).toBeUndefined();
    expect(aset.roles).toEqual(['STAF_TU', 'ADMIN_JENJANG', 'KEPALA_SEKOLAH']);
    expect(detail.path).toBe('/admin/inventaris/:id');
    expect(detail.induk).toBe('ADM-34');
    expect(jejakRoute(detail)).toEqual(['Beranda', 'Sarana', 'Aset', 'Detail Aset']);
    expect(HALAMAN['ADM-34']).toBeDefined();
    expect(HALAMAN['ADM-34D']).toBeDefined();
  });

  it('Gelombang 1 · N5 (R14): YAY-01 Dasbor Yayasan & YAY-05 Keuangan Yayasan aktif di portal yayasan sebelum YAY-06', () => {
    const idx01 = ROUTES.findIndex((r) => r.kode === 'YAY-01');
    const idx05 = ROUTES.findIndex((r) => r.kode === 'YAY-05');
    const idx06 = ROUTES.findIndex((r) => r.kode === 'YAY-06');
    expect(idx01).toBeGreaterThanOrEqual(0);
    expect(idx01).toBeLessThan(idx06);
    expect(idx05).toBeLessThan(idx06);
    for (const kode of ['YAY-01', 'YAY-05']) {
      const r = ROUTES.find((x) => x.kode === kode)!;
      expect(r.portal).toBe('yayasan');
      expect(r.dikunci).toBeUndefined();
      expect(r.roles).toEqual(['YAYASAN', 'SUPER_ADMIN']);
      expect(HALAMAN[kode]).toBeDefined();
    }
    const yay03 = ROUTES.find((x) => x.kode === 'YAY-03')!;
    expect(yay03.path).toBe('/yayasan/users');
    expect(yay03.portal).toBe('yayasan');
    expect(yay03.roles).toEqual(['SUPER_ADMIN']);
    expect(HALAMAN['YAY-03']).toBeDefined();
    expect(routeDikunci('/yayasan/dasbor')).toBeUndefined();
    expect(routeDikunci('/yayasan/keuangan')).toBeUndefined();
  });

  it('Gelombang 1 · N3 (R5): KSR-07A Laporan Keuangan Unit aktif tanpa kunci untuk BND, KS, dan AJ', () => {
    const r = ROUTES.find((x) => x.kode === 'KSR-07A')!;
    expect(r.path).toBe('/admin/keuangan/laporan');
    expect(r.portal).toBe('admin');
    expect(r.dikunci).toBeUndefined();
    expect(routeDikunci('/admin/keuangan/laporan')).toBeUndefined();
    expect(r.roles).toEqual(['BENDAHARA', 'KEPALA_SEKOLAH', 'ADMIN_JENJANG']);
    expect(HALAMAN['KSR-07A']).toBeDefined();
  });

  it('Gelombang 1 · N4 (R4 / F5-17): ADM-53 Ekspor Rapor ZIP aktif tanpa kunci untuk ADMIN_JENJANG', () => {
    const r = ROUTES.find((x) => x.kode === 'ADM-53')!;
    expect(r.path).toBe('/admin/rapor/ekspor');
    expect(r.portal).toBe('admin');
    expect(r.dikunci).toBeUndefined();
    expect(routeDikunci('/admin/rapor/ekspor')).toBeUndefined();
    expect(r.roles).toEqual(['ADMIN_JENJANG']);
    expect(HALAMAN['ADM-53']).toBeDefined();
  });

  it('K13 & Bobot Nilai (R3/R4): ADM-17 Bobot Nilai & KKM aktif tanpa kunci untuk AJ, WK, dan KS', () => {
    const r = ROUTES.find((x) => x.kode === 'ADM-17')!;
    expect(r.path).toBe('/admin/bobot-nilai');
    expect(r.portal).toBe('admin');
    expect(r.dikunci).toBeUndefined();
    expect(routeDikunci('/admin/bobot-nilai')).toBeUndefined();
    expect(r.roles).toEqual(['ADMIN_JENJANG', 'WAKIL_KEPALA_SEKOLAH', 'KEPALA_SEKOLAH']);
    expect(HALAMAN['ADM-17']).toBeDefined();
  });

  it('Pengaduan Yayasan (N8): YAY-10 /yayasan/pengaduan aktif di portal yayasan untuk YAYASAN dan SUPER_ADMIN', () => {
    const r = ROUTES.find((x) => x.kode === 'YAY-10')!;
    expect(r).toBeDefined();
    expect(r.path).toBe('/yayasan/pengaduan');
    expect(r.portal).toBe('yayasan');
    expect(r.roles).toEqual(['YAYASAN', 'SUPER_ADMIN']);
    expect(r.dikunci).toBeUndefined();
    expect(routeDikunci('/yayasan/pengaduan')).toBeUndefined();
    expect(HALAMAN['YAY-10']).toBeDefined();
    expect(jejakRoute(r)).toEqual(['Beranda', 'Yayasan', 'Pengaduan']);
  });
});
