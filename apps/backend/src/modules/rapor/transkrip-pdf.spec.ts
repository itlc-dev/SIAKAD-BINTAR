import type { TranskripNilaiSiswa } from '@siakad/shared-types';
import { bangunPdfTranskrip } from './transkrip-pdf';

const contoh = (jumlahMapel = 3): TranskripNilaiSiswa => ({
  sekolah: 'SMP Swasta Bina Taruna Medan',
  jenjang: 'SMP',
  alamat: 'Jl. Marelan Raya III No. 100',
  siswa: { id: 's-1', nama_lengkap: 'Ani Budi', nis: '2026001', nisn: '0012345678' },
  semester: [
    {
      id_semester: 'sem-1',
      kode_tahun_ajaran: '2026/2027',
      nama_tahun_ajaran: 'Tahun Ajaran 2026/2027',
      semester_ke: 1,
      nama_semester: 'Semester Ganjil',
      nama_rombel: '7-A',
      tingkat: '7',
      fase: 'D',
      status_rapor: 'DISETUJUI',
      spp_lunas: true,
      sisa_spp: 0,
      mapel: Array.from({ length: jumlahMapel }, (_, i) => ({
        id_mata_pelajaran: `mp-${i + 1}`,
        nama_mapel: `Mata Pelajaran ${i + 1}`,
        kelompok_mapel: i % 2 === 0 ? 'UMUM' : 'PILIHAN',
        urutan_rapor: i + 1,
        jenis_kurikulum: 'MERDEKA' as const,
        nilai_akhir_angka: 80 + (i % 15),
        predikat: 'A',
        deskripsi_capaian: 'Sangat baik',
      })),
      rata_rata: 86.5,
      sakit: 1,
      izin: 0,
      alpha: 0,
      catatan_wali_kelas: 'Pertahankan prestasi belajar.',
      keputusan: 'NAIK',
    },
  ],
});

describe('bangunPdfTranskrip', () => {
  it('menghasilkan PDF 1.4 valid dengan identitas transkrip dan berbeda tegas dari rapor resmi', () => {
    const buf = bangunPdfTranskrip(contoh(3), new Date('2026-11-28T05:00:00Z'));
    const teks = buf.toString('latin1');
    expect(teks.startsWith('%PDF-1.4')).toBe(true);
    expect(teks).toContain('xref');
    expect(teks.trimEnd().endsWith('%%EOF')).toBe(true);
    expect(teks).toContain('TRANSKRIP NILAI AKADEMIK');
    expect(teks).toContain('BUKAN RAPOR RESMI');
    expect(teks).toContain('Ani Budi');
    expect(teks).toContain('Mata Pelajaran 1');
    expect(teks).toContain('Naik ke kelas 8');
    // Tidak memuat elemen rapor resmi (judul rapor, QR verifikasi, tanda tangan kepala sekolah)
    expect(teks).not.toContain('Laporan Hasil Belajar');
    expect(teks).not.toContain('Ditandatangani digital');
  });

  it('memecah daftar mapel panjang ke beberapa halaman dengan nomor halaman akurat', () => {
    const buf = bangunPdfTranskrip(contoh(45), new Date('2026-11-28T05:00:00Z'));
    const teks = buf.toString('latin1');
    expect(teks).toContain('/Count 2');
    expect(teks).toContain('Halaman 1 / 2');
    expect(teks).toContain('Halaman 2 / 2');
  });

  it('semester Kurikulum 2013 menampilkan kolom KKM, P, K, Akhir dan ringkasan Sikap K13', () => {
    const data = contoh(1);
    data.jenjang = 'SMA';
    data.semester[0]!.tingkat = '11';
    data.semester[0]!.nama_rombel = '11-A';
    data.semester[0]!.sikap_k13 = {
      predikat_spiritual: 'SB',
      deskripsi_spiritual: 'Taat beribadah.',
      predikat_sosial: 'B',
      deskripsi_sosial: 'Disiplin.',
    };
    data.semester[0]!.mapel = [{
      id_mata_pelajaran: 'mp-1',
      nama_mapel: 'Matematika',
      kelompok_mapel: 'UMUM',
      urutan_rapor: 1,
      jenis_kurikulum: 'K13',
      nilai_akhir_angka: 84.13,
      predikat: 'B',
      deskripsi_capaian: null,
      kkm: 75,
      nilai_pengetahuan: 83.5,
      predikat_pengetahuan: 'B',
      deskripsi_pengetahuan: 'Baik.',
      nilai_keterampilan: 84.75,
      predikat_keterampilan: 'B',
      deskripsi_keterampilan: 'Terampil.',
    }];
    const buf = bangunPdfTranskrip(data, new Date('2026-11-28T05:00:00Z'));
    const teks = buf.toString('latin1');
    expect(teks.startsWith('%PDF-1.4')).toBe(true);
    expect(teks).toContain('Kurikulum 2013');
    expect(teks).toContain('KKM');
    expect(teks).toContain('Sikap K13');
    expect(teks).toContain('Spiritual SB');
    expect(teks).toContain('Sosial B');
  });
});
