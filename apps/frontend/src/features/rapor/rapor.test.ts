import type { HasilAksiRapor, RaporCatatanSiswa } from '@siakad/shared-types';
import { describe, expect, it } from 'vitest';
import {
  absensiBerubah, adaLmKurang, adaNilaiBasi, BATAS_POLLING_MS, bisaDiajukan, bisaDibukaPersetujuan, bisaDisetujui, infoAntreanPersetujuan, kurangKeputusan,
  labelRaporSiswa, labelStatusTranskrip, labelTabTranskrip, modalPratinjauAktif, rupiah, semesterTerbuka, tertahanSpp, nilaiLengkap, pdfBelumSiapSetelahBatas,
  perluMemuatUlang, pesanHasilAksi, peringatanAjukan, peringatanKeputusan, peringatanKkmAjukan, periksaIsianCatatan, labelKeputusan, ringkasHitungRombel,
  ringkasStatus, ringkasTranskrip, tampilanPdf, teksKelengkapan, teksLmMapel,
} from './rapor';

const baris = (o: Partial<RaporCatatanSiswa> = {}): RaporCatatanSiswa => ({
  id_siswa: 's1', nomor_urut: 1, nama_lengkap: 'Ani', catatan_wali_kelas: null, sakit: 0, izin: 0, alpha: 0, keputusan: null,
  tingkat: 10, pilihan_keputusan: ['NAIK', 'TINGGAL'], hari_semester: 150, status_rapor: 'DRAFT', is_locked: false, mapel_total: 14, mapel_lengkap: 14, mapel_di_bawah_kkm: 0, pdf: 'BELUM', ...o,
});

describe('status dan kelengkapan', () => {
  it('ringkasStatus menghitung per status', () => {
    expect(ringkasStatus([baris(), baris({ status_rapor: 'DIAJUKAN' }), baris({ status_rapor: 'DISETUJUI' }), baris({ status_rapor: 'DISETUJUI' })])).toEqual({ DRAFT: 1, DIAJUKAN: 1, DISETUJUI: 2 });
    expect(ringkasStatus([])).toEqual({ DRAFT: 0, DIAJUKAN: 0, DISETUJUI: 0 });
  });

  it('nilai lengkap hanya bila semua mapel wajib terisi dan ada mapel wajib', () => {
    expect(nilaiLengkap(baris())).toBe(true);
    expect(nilaiLengkap(baris({ mapel_lengkap: 12 }))).toBe(false);
    expect(nilaiLengkap(baris({ mapel_total: 0, mapel_lengkap: 0 }))).toBe(false);
    expect(teksKelengkapan(baris({ mapel_lengkap: 12 }))).toBe('12/14');
  });

  it('bisa diajukan hanya DRAFT tidak terkunci; bisa disetujui hanya DIAJUKAN', () => {
    expect(bisaDiajukan(baris())).toBe(true);
    expect(bisaDiajukan(baris({ status_rapor: 'DIAJUKAN' }))).toBe(false);
    expect(bisaDiajukan(baris({ is_locked: true }))).toBe(false);
    expect(bisaDisetujui(baris({ status_rapor: 'DIAJUKAN' }))).toBe(true);
    expect(bisaDisetujui(baris())).toBe(false);
  });
});

describe('keputusan semester genap dan peringatan ajukan', () => {
  it('keputusan kosong hanya masalah di semester genap pada rapor yang masih bisa diajukan', () => {
    expect(kurangKeputusan(baris(), true)).toBe(true);
    expect(kurangKeputusan(baris(), false)).toBe(false);
    expect(kurangKeputusan(baris({ keputusan: 'NAIK' }), true)).toBe(false);
    expect(kurangKeputusan(baris({ status_rapor: 'DIAJUKAN' }), true)).toBe(false);
  });

  it('peringatan menyebut jumlah siswa bermasalah, null bila semua siap', () => {
    expect(peringatanAjukan([baris(), baris()], false)).toBeNull();
    expect(peringatanAjukan([baris({ mapel_lengkap: 11 }), baris(), baris({ mapel_lengkap: 0 })], false)).toBe('2 siswa punya nilai akhir kosong; keduanya akan ditolak saat diajukan.');
    expect(peringatanAjukan([baris({ mapel_lengkap: 11 }), baris()], true)).toContain('1 siswa punya nilai akhir kosong dan 2 siswa belum punya keputusan');
  });
});

describe('PDF dan muat ulang otomatis', () => {
  it('tampilan PDF: kosong sebelum disetujui, diproses, atau tombol unduh', () => {
    expect(tampilanPdf({ pdf: 'BELUM' })).toEqual({ teks: '', warna: 'secondary', bisaUnduh: false });
    expect(tampilanPdf({ pdf: 'DIPROSES' })).toMatchObject({ teks: 'Sedang diproses', bisaUnduh: false });
    expect(tampilanPdf({ pdf: 'SIAP' })).toMatchObject({ teks: 'Unduh', bisaUnduh: true });
  });

  it('muat ulang selama ada PDF diproses dan belum lewat 5 menit sejak persetujuan', () => {
    const diproses = [{ pdf: 'DIPROSES' as const }];
    expect(perluMemuatUlang(diproses, null, 1000)).toBe(false); // belum ada persetujuan di sesi ini
    expect(perluMemuatUlang(diproses, 0, 60_000)).toBe(true);
    expect(perluMemuatUlang(diproses, 0, BATAS_POLLING_MS + 1)).toBe(false);
    expect(perluMemuatUlang([{ pdf: 'SIAP' as const }], 0, 1000)).toBe(false);
  });

  it('pesan "PDF belum siap" muncul hanya setelah batas dan masih ada yang diproses', () => {
    const diproses = [{ pdf: 'DIPROSES' as const }];
    expect(pdfBelumSiapSetelahBatas(diproses, 0, 1000)).toBe(false);
    expect(pdfBelumSiapSetelahBatas(diproses, 0, BATAS_POLLING_MS + 1)).toBe(true);
    expect(pdfBelumSiapSetelahBatas([{ pdf: 'SIAP' as const }], 0, BATAS_POLLING_MS + 1)).toBe(false);
  });
});

describe('pesan hasil aksi massal', () => {
  const nama = (id: string) => ({ s1: 'Ani', s2: 'Budi' } as Record<string, string>)[id];
  const hasil = (h: HasilAksiRapor['hasil']): HasilAksiRapor => ({ berhasil: h.filter((x) => x.berhasil).length, gagal: h.filter((x) => !x.berhasil).length, hasil: h });

  it('semua berhasil, sebagian, dan semua gagal', () => {
    const ok1 = { id_siswa: 's1', berhasil: true, pesan: null, status: null };
    const gagal2 = { id_siswa: 's2', berhasil: false, pesan: 'Nilai rapor belum lengkap (2 dari 14 mapel kosong)', status: 422 };
    expect(pesanHasilAksi(hasil([ok1]), 'diajukan', nama)).toEqual({ warna: 'success', teks: '1 rapor diajukan.', rincian: [] });
    expect(pesanHasilAksi(hasil([ok1, gagal2]), 'diajukan', nama)).toEqual({
      warna: 'warning', teks: '1 rapor diajukan, 1 ditolak.', rincian: ['Budi: Nilai rapor belum lengkap (2 dari 14 mapel kosong)'],
    });
    expect(pesanHasilAksi(hasil([gagal2]), 'disetujui', nama).warna).toBe('danger');
    expect(pesanHasilAksi(hasil([{ ...gagal2, id_siswa: 'tak-dikenal' }]), 'diajukan', nama).rincian[0]).toMatch(/^tak-dikenal:/);
  });

  it('ringkasan hitung semua menyebut kelengkapan, terkunci, dan alasan gagal tanpa duplikat', () => {
    expect(ringkasHitungRombel({ mapel_total: 14, mapel_diproses: 14, rapor_dihitung: 400, belum_lengkap: 8, terkunci: 0, gagal: [] }))
      .toBe('14 dari 14 mapel dihitung: 400 rapor lengkap, 8 belum lengkap.');
    expect(ringkasHitungRombel({
      mapel_total: 14, mapel_diproses: 12, rapor_dihitung: 300, belum_lengkap: 0, terkunci: 6,
      gagal: [{ id_pengampu: 'a', pesan: 'sedang dihitung', status: 409 }, { id_pengampu: 'b', pesan: 'sedang dihitung', status: 409 }],
    })).toBe('12 dari 14 mapel dihitung: 300 rapor lengkap, 0 belum lengkap, 6 dilewati karena terkunci. 2 mapel gagal: sedang dihitung.');
  });
});

describe('label SO-02', () => {
  it('belum disahkan, disiapkan, dan tersedia', () => {
    expect(labelRaporSiswa('DRAFT', 'BELUM').teks).toBe('Rapor belum tersedia.');
    expect(labelRaporSiswa('DIAJUKAN', 'BELUM').teks).toBe('Rapor belum tersedia.');
    expect(labelRaporSiswa('DISETUJUI', 'DIPROSES').teks).toContain('sedang disiapkan');
    expect(labelRaporSiswa('DISETUJUI', 'SIAP')).toEqual({ teks: 'Rapor tersedia', warna: 'success' });
  });

  it('Transkrip Nilai hanya menghitung semester DISETUJUI dan memberi label status yang jelas', () => {
    expect(labelStatusTranskrip('DISETUJUI')).toEqual({ teks: 'Disetujui · Nilai tersedia', warna: 'success' });
    expect(labelStatusTranskrip('DISETUJUI', false)).toEqual({ teks: 'Disetujui · Tertahan SPP belum lunas', warna: 'warning' });
    expect(labelStatusTranskrip('DRAFT').warna).toBe('secondary');
    const mp = (n: number) => ({
      id_mata_pelajaran: String(n), nama_mapel: `Mapel ${n}`, kelompok_mapel: 'UMUM', urutan_rapor: n,
      jenis_kurikulum: 'MERDEKA' as const, nilai_akhir_angka: n, predikat: 'A', deskripsi_capaian: null,
    });
    expect(ringkasTranskrip([
      { status_rapor: 'DISETUJUI', spp_lunas: true, mapel: [mp(90), mp(80)] },
      { status_rapor: 'DRAFT', spp_lunas: true, mapel: [mp(50)] },
      { status_rapor: 'DISETUJUI', spp_lunas: false, mapel: [mp(10)] }, // tertahan SPP: tidak ikut dihitung
    ])).toEqual({ semesterDisetujui: 1, totalMapel: 2, rataKumulatif: 85 });
    expect(ringkasTranskrip([{ status_rapor: 'DRAFT', spp_lunas: true, mapel: [] }])).toEqual({ semesterDisetujui: 0, totalMapel: 0, rataKumulatif: null });
  });

  it('labelTabTranskrip: Disetujui, SPP belum lunas, atau Belum', () => {
    expect(labelTabTranskrip({ status_rapor: 'DISETUJUI', spp_lunas: true })).toEqual({ teks: 'Disetujui', warna: 'success' });
    expect(labelTabTranskrip({ status_rapor: 'DISETUJUI', spp_lunas: false })).toEqual({ teks: 'SPP belum lunas', warna: 'warning' });
    expect(labelTabTranskrip({ status_rapor: 'DIAJUKAN', spp_lunas: true })).toEqual({ teks: 'Belum', warna: 'secondary' });
    // Belum disetujui tetap "Belum" walau SPP menunggak: alasan yang tampil adalah persetujuan, bukan SPP.
    expect(labelTabTranskrip({ status_rapor: 'DRAFT', spp_lunas: false })).toEqual({ teks: 'Belum', warna: 'secondary' });
  });

  it('semesterTerbuka dan tertahanSpp: nilai dibuka hanya bila DISETUJUI dan SPP lunas', () => {
    expect(semesterTerbuka({ status_rapor: 'DISETUJUI', spp_lunas: true })).toBe(true);
    expect(semesterTerbuka({ status_rapor: 'DISETUJUI', spp_lunas: false })).toBe(false);
    expect(semesterTerbuka({ status_rapor: 'DRAFT', spp_lunas: true })).toBe(false);
    expect(tertahanSpp({ status_rapor: 'DISETUJUI', spp_lunas: false })).toBe(true);
    expect(tertahanSpp({ status_rapor: 'DISETUJUI', spp_lunas: true })).toBe(false);
    expect(tertahanSpp({ status_rapor: 'DRAFT', spp_lunas: false })).toBe(false); // belum disetujui: alasannya persetujuan, bukan SPP
    expect(rupiah(150000)).toMatch(/^Rp 150[.,s]?000$/);
  });
});

describe('peringatan keputusan dan buka persetujuan', () => {
  it('bisaDibukaPersetujuan hanya untuk status DISETUJUI', () => {
    expect(bisaDibukaPersetujuan(baris({ status_rapor: 'DRAFT' }))).toBe(false);
    expect(bisaDibukaPersetujuan(baris({ status_rapor: 'DIAJUKAN' }))).toBe(false);
    expect(bisaDibukaPersetujuan(baris({ status_rapor: 'DISETUJUI' }))).toBe(true);
  });

  it('peringatanKeputusan muncul untuk NAIK/LULUS bila nilai kosong atau di bawah KKM, tidak untuk TINGGAL', () => {
    expect(peringatanKeputusan(baris({ mapel_lengkap: 12, mapel_di_bawah_kkm: 2 }), 'NAIK'))
      .toBe('Perhatian: 2 mapel belum punya nilai akhir dan 2 mapel di bawah KKM.');
    expect(peringatanKeputusan(baris({ mapel_di_bawah_kkm: 1 }), 'LULUS'))
      .toBe('Perhatian: 1 mapel di bawah KKM.');
    expect(peringatanKeputusan(baris({ mapel_lengkap: 10, mapel_di_bawah_kkm: 3 }), 'TINGGAL')).toBeNull();
    expect(peringatanKeputusan(baris({ mapel_lengkap: 10, mapel_di_bawah_kkm: 3 }), null)).toBeNull();
    expect(peringatanKeputusan(baris(), 'NAIK')).toBeNull();
  });

  it('peringatanKkmAjukan menghitung siswa NAIK/LULUS yang punya nilai di bawah KKM', () => {
    expect(peringatanKkmAjukan([baris({ keputusan: 'NAIK', mapel_di_bawah_kkm: 2 }), baris({ keputusan: 'TINGGAL', mapel_di_bawah_kkm: 3 })]))
      .toBe('1 siswa berkeputusan NAIK/LULUS punya nilai di bawah KKM.');
    expect(peringatanKkmAjukan([baris({ keputusan: 'NAIK' })])).toBeNull();
  });

  it('BUG-052, BUG-056, BUG-057: deteksi nilai basi, LM belum penuh, dan perubahan rekap absensi', () => {
    expect(adaNilaiBasi(baris())).toBe(false);
    expect(adaNilaiBasi(baris({ mapel_basi: 2 }))).toBe(true);
    expect(peringatanAjukan([baris({ mapel_basi: 1 })], false)).toContain('belum dihitung ulang');

    expect(adaLmKurang(baris({ mapel_lm_kurang: 1 }))).toBe(true);
    expect(teksLmMapel({ jenis_kurikulum: 'MERDEKA', jumlah_lm: 1, total_lm_terdaftar: 3 })).toEqual({ teks: '1/3 LM', kurang: true });
    expect(teksLmMapel({ jenis_kurikulum: 'MERDEKA', jumlah_lm: 3, total_lm_terdaftar: 3 })).toEqual({ teks: '3/3 LM', kurang: false });
    expect(teksLmMapel({ jenis_kurikulum: 'K13', jumlah_lm: null, total_lm_terdaftar: null })).toBeNull();

    expect(absensiBerubah(baris({ sakit: 1, rekap_sakit: 2, rekap_izin: 0, rekap_alpha: 0 }))).toBe(true);
    expect(absensiBerubah(baris({ sakit: 2, rekap_sakit: 2, rekap_izin: 0, rekap_alpha: 0 }))).toBe(false);
    expect(absensiBerubah(baris({ status_rapor: 'DIAJUKAN', sakit: 1, rekap_sakit: 2 }))).toBe(false);
  });
});

describe('keputusan dan kehadiran (ACC-2)', () => {
  it('label keputusan sama dengan kalimat PDF', () => {
    expect(labelKeputusan('NAIK', 10)).toBe('Naik ke kelas 11');
    expect(labelKeputusan('TINGGAL', 10)).toBe('Tinggal di kelas 10');
    expect(labelKeputusan('LULUS', 12)).toBe('Lulus');
  });
  it('keputusan di luar pilihan sah ditolak; kosong selalu boleh', () => {
    const b = baris();
    expect(periksaIsianCatatan(b, { sakit: 0, izin: 0, alpha: 0, keputusan: 'NAIK' })).toEqual([]);
    expect(periksaIsianCatatan(b, { sakit: 0, izin: 0, alpha: 0, keputusan: '' })).toEqual([]);
    expect(periksaIsianCatatan(b, { sakit: 0, izin: 0, alpha: 0, keputusan: 'LULUS' })[0]).toContain('Naik ke kelas 11 atau Tinggal di kelas 10');
    const akhir = baris({ tingkat: 12, pilihan_keputusan: ['LULUS', 'TINGGAL'] });
    expect(periksaIsianCatatan(akhir, { sakit: 0, izin: 0, alpha: 0, keputusan: 'NAIK' })[0]).toContain('Lulus atau Tinggal di kelas 12');
    const ganjil = baris({ pilihan_keputusan: [] });
    expect(periksaIsianCatatan(ganjil, { sakit: 0, izin: 0, alpha: 0, keputusan: 'NAIK' })[0]).toContain('hanya diisi pada semester Genap');
  });
  it('jumlah ketidakhadiran tidak melebihi hari semester', () => {
    const b = baris({ hari_semester: 100 });
    expect(periksaIsianCatatan(b, { sakit: 40, izin: 30, alpha: 30, keputusan: '' })).toEqual([]);
    expect(periksaIsianCatatan(b, { sakit: 40, izin: 30, alpha: 31, keputusan: '' })[0]).toContain('melebihi jumlah hari semester (100 hari)');
  });
});

describe('panduan antrean dan penumpukan modal Persetujuan Rapor', () => {
  it('infoAntreanPersetujuan tampil hanya saat DIAJUKAN kosong dan ada DISETUJUI, dibedakan berdasar hak buka', () => {
    expect(infoAntreanPersetujuan(1, 5, true)).toBeNull();
    expect(infoAntreanPersetujuan(0, 0, true)).toBeNull();
    expect(infoAntreanPersetujuan(0, 5, true)).toContain('Buka ke Draft');
    expect(infoAntreanPersetujuan(0, 5, false)).toContain('Admin Jenjang');
  });

  it('modalPratinjauAktif menutup sementara Pratinjau saat modal Kembalikan atau Buka terbuka', () => {
    expect(modalPratinjauAktif(true, false, false)).toBe(true);
    expect(modalPratinjauAktif(true, true, false)).toBe(false);
    expect(modalPratinjauAktif(true, false, true)).toBe(false);
    expect(modalPratinjauAktif(false, false, false)).toBe(false);
  });
});
