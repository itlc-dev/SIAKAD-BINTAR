import type { TranskripNilaiSiswa, TranskripSemesterItem } from '@siakad/shared-types';
import { teksKeputusan } from './rapor-html';

/**
 * Generator PDF 1.4 murni (tanpa dependensi tambahan) untuk Transkrip Nilai Akademik siswa.
 *
 * Sengaja dirancang BERBEDA TOTAL dari Rapor resmi (`rapor-html.ts`):
 * - Rapor resmi: pita oranye, judul "LAPORAN HASIL BELAJAR", dua baris deskripsi capaian per mapel,
 *   ekstrakurikuler, blok tanda tangan tiga pihak + QR verifikasi + watermark logo sekolah.
 * - Transkrip Nilai: banner biru navy gelap (#13294B), label eksplisit "TRANSKRIP NILAI AKADEMIK" &
 *   "BUKAN RAPOR RESMI", kotak ringkasan statistik kumulatif biru slate, tabel ringkas nilai + predikat
 *   per semester yang sudah disetujui, tanpa tanda tangan resmi dan tanpa QR verifikasi rapor.
 */

const PAGE_W = 595.28; // A4 width (pt)
const PAGE_H = 841.89; // A4 height (pt)
const MARGIN_X = 40;
const CONTENT_W = PAGE_W - MARGIN_X * 2;
const MARGIN_BOTTOM = 46;

const LABEL_KELOMPOK: Record<string, string> = {
  UMUM: 'Umum',
  PILIHAN: 'Pilihan',
  KEJURUAN: 'Kejuruan',
  MULOK: 'Muatan Lokal',
};

/** Normalisasi teks ke subset WinAnsi aman agar panjang byte dan rendering font standar Helvetica selalu konsisten. */
function bersihTeks(s: string): string {
  return s
    .replace(/[\r\n\t]+/g, ' ')
    .replace(/[–—]/g, '-')
    .replace(/[‘’]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/•/g, '-')
    .replace(/[^\x20-\x7E\xA0-\xFF]/g, ' ')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

function pdfStr(s: string): string {
  return `(${bersihTeks(s).replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)')})`;
}

/** Perkiraan lebar teks Helvetica (pt) yang konservatif untuk pemotongan/pembungkusan kolom tabel. */
function lebarTeks(s: string, ukuran: number, tebal = false): number {
  const faktor = tebal ? 0.56 : 0.52;
  return bersihTeks(s).length * ukuran * faktor;
}

function potongTeks(s: string, maksLebar: number, ukuran: number, tebal = false): string {
  const t = bersihTeks(s);
  if (lebarTeks(t, ukuran, tebal) <= maksLebar) return t;
  const maksKarakter = Math.max(4, Math.floor(maksLebar / (ukuran * (tebal ? 0.56 : 0.52))) - 3);
  return `${t.slice(0, maksKarakter).trimEnd()}...`;
}

function bungkusTeks(s: string, maksLebar: number, ukuran: number, maksBaris = 3): string[] {
  const kata = bersihTeks(s).split(' ').filter(Boolean);
  if (kata.length === 0) return ['-'];
  const baris: string[] = [];
  let kini = '';
  for (const w of kata) {
    const calon = kini ? `${kini} ${w}` : w;
    if (lebarTeks(calon, ukuran) <= maksLebar) {
      kini = calon;
    } else {
      if (kini) baris.push(kini);
      kini = w;
      if (baris.length === maksBaris - 1) break;
    }
  }
  if (kini && baris.length < maksBaris) baris.push(potongTeks(kini, maksLebar, ukuran));
  return baris;
}

const fmt = (n: number) => n.toFixed(2);
const rgb = (r: number, g: number, b: number) => `${(r / 255).toFixed(3)} ${(g / 255).toFixed(3)} ${(b / 255).toFixed(3)}`;

interface HalamanKanvas {
  ops: string[];
  y: number;
}

class PenulisPdf {
  readonly halaman: HalamanKanvas[] = [];
  private kini!: HalamanKanvas;

  constructor() {
    this.halamanBaru();
  }

  halamanBaru() {
    this.kini = { ops: [], y: PAGE_H - 36 };
    this.halaman.push(this.kini);
  }

  get y(): number {
    return this.kini.y;
  }

  set y(val: number) {
    this.kini.y = val;
  }

  pastikanRuang(butuh: number) {
    if (this.kini.y - butuh < MARGIN_BOTTOM) this.halamanBaru();
  }

  kotak(x: number, yAtas: number, w: number, h: number, isiRgb?: [number, number, number], garisRgb?: [number, number, number], tebalGaris = 0.6) {
    const yBawah = yAtas - h;
    this.kini.ops.push('q');
    if (isiRgb) this.kini.ops.push(`${rgb(...isiRgb)} rg`);
    if (garisRgb) this.kini.ops.push(`${rgb(...garisRgb)} RG ${fmt(tebalGaris)} w`);
    this.kini.ops.push(`${fmt(x)} ${fmt(yBawah)} ${fmt(w)} ${fmt(h)} re ${isiRgb && garisRgb ? 'B' : isiRgb ? 'f' : 'S'}`);
    this.kini.ops.push('Q');
  }

  garis(x1: number, y1: number, x2: number, y2: number, warnaRgb: [number, number, number], tebal = 0.6) {
    this.kini.ops.push(`q ${rgb(...warnaRgb)} RG ${fmt(tebal)} w ${fmt(x1)} ${fmt(y1)} m ${fmt(x2)} ${fmt(y2)} l S Q`);
  }

  teks(
    s: string,
    x: number,
    yBaseline: number,
    ukuran: number,
    opsi: { tebal?: boolean; warna?: [number, number, number]; rata?: 'kiri' | 'kanan' | 'tengah'; lebarKotak?: number } = {},
  ) {
    const { tebal = false, warna = [26, 32, 44], rata = 'kiri', lebarKotak } = opsi;
    const t = bersihTeks(s);
    let tx = x;
    if (rata === 'kanan' && lebarKotak !== undefined) tx = x + lebarKotak - lebarTeks(t, ukuran, tebal);
    else if (rata === 'tengah' && lebarKotak !== undefined) tx = x + Math.max(0, (lebarKotak - lebarTeks(t, ukuran, tebal)) / 2);
    const font = tebal ? '/F2' : '/F1';
    this.kini.ops.push(`BT ${font} ${fmt(ukuran)} Tf ${rgb(...warna)} rg 1 0 0 1 ${fmt(tx)} ${fmt(yBaseline)} Tm ${pdfStr(t)} Tj ET`);
  }

  rakitBuffer(teksFooterKiri: string): Buffer {
    const total = this.halaman.length;
    for (let i = 0; i < total; i++) {
      const h = this.halaman[i]!;
      const yLine = 32;
      h.ops.push(`q ${rgb(203, 213, 224)} RG 0.6 w ${fmt(MARGIN_X)} ${fmt(yLine)} m ${fmt(PAGE_W - MARGIN_X)} ${fmt(yLine)} l S Q`);
      const kiri = bersihTeks(teksFooterKiri);
      const kanan = `Halaman ${i + 1} / ${total}`;
      h.ops.push(`BT /F1 7.50 Tf ${rgb(100, 116, 139)} rg 1 0 0 1 ${fmt(MARGIN_X)} 20.00 Tm ${pdfStr(kiri)} Tj ET`);
      const xKanan = PAGE_W - MARGIN_X - lebarTeks(kanan, 7.5);
      h.ops.push(`BT /F1 7.50 Tf ${rgb(100, 116, 139)} rg 1 0 0 1 ${fmt(xKanan)} 20.00 Tm ${pdfStr(kanan)} Tj ET`);
    }

    // Objek: 1 = Catalog, 2 = Pages, 3 = Font F1 (Helvetica), 4 = Font F2 (Helvetica-Bold), lalu (Page, Stream) per halaman.
    const objek: string[] = [];
    const pageIds: number[] = [];
    for (let i = 0; i < total; i++) pageIds.push(5 + i * 2);

    objek.push('1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n');
    objek.push(`2 0 obj\n<< /Type /Pages /Kids [${pageIds.map((id) => `${id} 0 R`).join(' ')}] /Count ${total} >>\nendobj\n`);
    objek.push('3 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>\nendobj\n');
    objek.push('4 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>\nendobj\n');

    for (let i = 0; i < total; i++) {
      const pageId = 5 + i * 2;
      const streamId = pageId + 1;
      const stream = this.halaman[i]!.ops.join('\n');
      const len = Buffer.byteLength(stream, 'latin1');
      objek.push(
        `${pageId} 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${fmt(PAGE_W)} ${fmt(PAGE_H)}] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ${streamId} 0 R >>\nendobj\n`,
      );
      objek.push(`${streamId} 0 obj\n<< /Length ${len} >>\nstream\n${stream}\nendstream\nendobj\n`);
    }

    const bagian: Buffer[] = [Buffer.from('%PDF-1.4\n%\xE2\xE3\xCF\xD3\n', 'latin1')];
    let offset = bagian[0]!.length;
    const offsets: number[] = [0];
    for (const o of objek) {
      offsets.push(offset);
      const b = Buffer.from(o, 'latin1');
      bagian.push(b);
      offset += b.length;
    }

    const xrefStart = offset;
    const xrefLines = [`xref\n0 ${offsets.length}\n0000000000 65535 f \n`];
    for (let i = 1; i < offsets.length; i++) {
      xrefLines.push(`${String(offsets[i]).padStart(10, '0')} 00000 n \n`);
    }
    const trailer = `trailer\n<< /Size ${offsets.length} /Root 1 0 R >>\nstartxref\n${xrefStart}\n%%EOF\n`;
    bagian.push(Buffer.from(xrefLines.join('') + trailer, 'latin1'));
    return Buffer.concat(bagian);
  }
}

function rataKumulatif(semesters: readonly TranskripSemesterItem[]): { jumlahMapel: number; rata: number | null } {
  const nilai: number[] = [];
  for (const s of semesters) {
    for (const m of s.mapel) {
      if (m.nilai_akhir_angka !== null) nilai.push(m.nilai_akhir_angka);
    }
  }
  if (nilai.length === 0) return { jumlahMapel: 0, rata: null };
  const sum = nilai.reduce((a, b) => a + b, 0);
  return { jumlahMapel: nilai.length, rata: Math.round((sum / nilai.length) * 100) / 100 };
}

/**
 * Merakit dokumen PDF Transkrip Nilai Akademik dari data semester yang sudah disetujui.
 * Tanpa QR dan tanpa blok tanda tangan resmi agar berbeda tegas dengan Rapor resmi.
 */
export function bangunPdfTranskrip(data: TranskripNilaiSiswa, dicetakPada = new Date()): Buffer {
  const pdf = new PenulisPdf();
  const semDisetujui = data.semester.filter((s) => s.status_rapor === 'DISETUJUI');
  const ringkas = rataKumulatif(semDisetujui);
  const tanggalCetak = dicetakPada.toLocaleDateString('id-ID', {
    day: '2-digit',
    month: 'long',
    year: 'numeric',
    timeZone: 'Asia/Jakarta',
  });

  // ── 1. Banner Header Navy (berbeda total dari kop rapor resmi) ──
  const bannerH = 66;
  pdf.kotak(MARGIN_X, pdf.y, CONTENT_W, bannerH, [19, 41, 75]);
  pdf.kotak(MARGIN_X, pdf.y - bannerH + 4, CONTENT_W, 4, [56, 161, 219]);
  pdf.teks('TRANSKRIP NILAI AKADEMIK', MARGIN_X + 14, pdf.y - 24, 15, { tebal: true, warna: [255, 255, 255] });
  pdf.teks(data.sekolah.toUpperCase(), MARGIN_X + 14, pdf.y - 40, 8.5, { warna: [203, 213, 224] });
  if (data.alamat) pdf.teks(data.alamat, MARGIN_X + 14, pdf.y - 52, 7.5, { warna: [160, 174, 192] });

  // Lencana tegas di kanan banner: BUKAN RAPOR RESMI
  pdf.kotak(PAGE_W - MARGIN_X - 122, pdf.y - 14, 110, 18, [36, 72, 122], [144, 205, 244], 0.7);
  pdf.teks('BUKAN RAPOR RESMI', PAGE_W - MARGIN_X - 122, pdf.y - 26, 7.5, { tebal: true, warna: [224, 242, 254], rata: 'tengah', lebarKotak: 110 });
  pdf.y -= bannerH + 10;

  // ── 2. Pita Catatan Informasi ──
  const pitaH = 22;
  pdf.kotak(MARGIN_X, pdf.y, CONTENT_W, pitaH, [254, 252, 232], [234, 179, 8], 0.5);
  pdf.kotak(MARGIN_X, pdf.y, 3.5, pitaH, [217, 119, 6]);
  pdf.teks(
    'Dokumen ini merupakan ringkasan nilai akademik untuk informasi siswa dan bukan pengganti Rapor resmi sekolah.',
    MARGIN_X + 10,
    pdf.y - 14,
    7.8,
    { warna: [120, 53, 15] },
  );
  pdf.y -= pitaH + 10;

  // ── 3. Kartu Identitas Siswa & Statistik Kumulatif ──
  const kartuH = 66;
  const kiriW = CONTENT_W * 0.62;
  const kananX = MARGIN_X + kiriW + 8;
  const kananW = CONTENT_W - kiriW - 8;

  pdf.kotak(MARGIN_X, pdf.y, kiriW, kartuH, [248, 250, 252], [203, 213, 224], 0.6);
  pdf.teks('IDENTITAS PESERTA DIDIK', MARGIN_X + 10, pdf.y - 13, 7.5, { tebal: true, warna: [43, 84, 126] });
  const nisNisn = [data.siswa.nis, data.siswa.nisn].filter(Boolean).join(' / ') || '-';
  pdf.teks('Nama Lengkap', MARGIN_X + 10, pdf.y - 27, 8.2, { warna: [100, 116, 139] });
  pdf.teks(`: ${potongTeks(data.siswa.nama_lengkap, kiriW - 95, 8.5, true)}`, MARGIN_X + 82, pdf.y - 27, 8.5, { tebal: true });
  pdf.teks('NIS / NISN', MARGIN_X + 10, pdf.y - 40, 8.2, { warna: [100, 116, 139] });
  pdf.teks(`: ${nisNisn}`, MARGIN_X + 82, pdf.y - 40, 8.2);
  pdf.teks('Unit Jenjang', MARGIN_X + 10, pdf.y - 53, 8.2, { warna: [100, 116, 139] });
  pdf.teks(`: ${data.jenjang}`, MARGIN_X + 82, pdf.y - 53, 8.2);

  pdf.kotak(kananX, pdf.y, kananW, kartuH, [238, 244, 250], [147, 197, 253], 0.6);
  pdf.teks('RINGKASAN AKADEMIK', kananX + 10, pdf.y - 13, 7.5, { tebal: true, warna: [30, 58, 95] });
  pdf.teks('Rata-Rata Kumulatif', kananX + 10, pdf.y - 26, 7.8, { warna: [71, 85, 105] });
  pdf.teks(ringkas.rata !== null ? ringkas.rata.toFixed(2) : '-', kananX + 10, pdf.y - 45, 17, { tebal: true, warna: [19, 41, 75] });
  pdf.teks(`${semDisetujui.length} semester · ${ringkas.jumlahMapel} nilai mapel`, kananX + 10, pdf.y - 58, 7.5, { warna: [71, 85, 105] });

  pdf.y -= kartuH + 14;

  // ── 4. Rincian Per Semester Disetujui ──
  const kolNo = 28;
  const kolKel = 82;
  const kolNilai = 52;
  const kolPred = 56;
  const kolMapel = CONTENT_W - kolNo - kolKel - kolNilai - kolPred;

  const kolK13Kkm = 34;
  const kolK13P = 48;
  const kolK13K = 48;
  const kolK13Akhir = 46;
  const kolK13Pred = 44;
  const kolK13Mapel = CONTENT_W - kolNo - kolK13Kkm - kolK13P - kolK13K - kolK13Akhir - kolK13Pred;

  const gambarHeaderTabel = (adalahK13: boolean) => {
    const h = 18;
    pdf.kotak(MARGIN_X, pdf.y, CONTENT_W, h, [226, 232, 240], [148, 163, 184], 0.5);
    let x = MARGIN_X;
    pdf.teks('No', x, pdf.y - 12, 8, { tebal: true, rata: 'tengah', lebarKotak: kolNo, warna: [30, 41, 59] });
    x += kolNo;
    if (adalahK13) {
      pdf.teks('Mata Pelajaran', x + 5, pdf.y - 12, 8, { tebal: true, warna: [30, 41, 59] });
      x += kolK13Mapel;
      pdf.teks('KKM', x, pdf.y - 12, 7.8, { tebal: true, rata: 'tengah', lebarKotak: kolK13Kkm, warna: [30, 41, 59] });
      x += kolK13Kkm;
      pdf.teks('Peng. (P)', x, pdf.y - 12, 7.8, { tebal: true, rata: 'tengah', lebarKotak: kolK13P, warna: [30, 41, 59] });
      x += kolK13P;
      pdf.teks('Ket. (K)', x, pdf.y - 12, 7.8, { tebal: true, rata: 'tengah', lebarKotak: kolK13K, warna: [30, 41, 59] });
      x += kolK13K;
      pdf.teks('Akhir', x, pdf.y - 12, 7.8, { tebal: true, rata: 'tengah', lebarKotak: kolK13Akhir, warna: [30, 41, 59] });
      x += kolK13Akhir;
      pdf.teks('Pred.', x, pdf.y - 12, 7.8, { tebal: true, rata: 'tengah', lebarKotak: kolK13Pred, warna: [30, 41, 59] });
    } else {
      pdf.teks('Mata Pelajaran', x + 5, pdf.y - 12, 8, { tebal: true, warna: [30, 41, 59] });
      x += kolMapel;
      pdf.teks('Kelompok', x + 5, pdf.y - 12, 8, { tebal: true, warna: [30, 41, 59] });
      x += kolKel;
      pdf.teks('Nilai', x, pdf.y - 12, 8, { tebal: true, rata: 'tengah', lebarKotak: kolNilai, warna: [30, 41, 59] });
      x += kolNilai;
      pdf.teks('Predikat', x, pdf.y - 12, 8, { tebal: true, rata: 'tengah', lebarKotak: kolPred, warna: [30, 41, 59] });
    }
    pdf.y -= h;
  };

  const fmtNilai = (n: number | null | undefined, p?: string | null) => {
    if (n === null || n === undefined) return '-';
    return p ? `${Math.round(n)} (${p})` : String(Math.round(n));
  };

  for (const sem of semDisetujui) {
    pdf.pastikanRuang(72);
    const adalahK13 = sem.mapel.some((m) => m.jenis_kurikulum === 'K13');

    // Strip judul semester (biru slate gelap)
    const stripH = 22;
    pdf.kotak(MARGIN_X, pdf.y, CONTENT_W, stripH, [30, 58, 95]);
    const labelKur = adalahK13 ? ' · Kurikulum 2013' : (sem.fase ? ` (Fase ${sem.fase})` : '');
    const labelSem = `${sem.kode_tahun_ajaran} - ${sem.nama_semester}  |  Rombel ${sem.nama_rombel}${labelKur}`;
    pdf.teks(potongTeks(labelSem, CONTENT_W - 115, 8.5, true), MARGIN_X + 8, pdf.y - 14, 8.5, { tebal: true, warna: [255, 255, 255] });
    const teksRata = sem.rata_rata !== null ? `Rata-rata: ${sem.rata_rata.toFixed(2)}` : 'Rata-rata: -';
    pdf.teks(teksRata, PAGE_W - MARGIN_X - 108, pdf.y - 14, 8.2, { tebal: true, warna: [186, 230, 253], rata: 'kanan', lebarKotak: 100 });
    pdf.y -= stripH;

    gambarHeaderTabel(adalahK13);

    if (sem.mapel.length === 0) {
      const rowH = 18;
      pdf.kotak(MARGIN_X, pdf.y, CONTENT_W, rowH, [255, 255, 255], [203, 213, 224], 0.4);
      pdf.teks('Belum ada data nilai mata pelajaran.', MARGIN_X, pdf.y - 12, 8, { rata: 'tengah', lebarKotak: CONTENT_W, warna: [100, 116, 139] });
      pdf.y -= rowH;
    } else {
      for (let idx = 0; idx < sem.mapel.length; idx++) {
        const m = sem.mapel[idx]!;
        const rowH = 17;
        if (pdf.y - rowH < MARGIN_BOTTOM) {
          pdf.halamanBaru();
          pdf.teks(`${sem.kode_tahun_ajaran} - ${sem.nama_semester} (lanjutan)`, MARGIN_X, pdf.y - 10, 8, { tebal: true, warna: [30, 58, 95] });
          pdf.y -= 16;
          gambarHeaderTabel(adalahK13);
        }
        const latar: [number, number, number] = idx % 2 === 1 ? [248, 250, 252] : [255, 255, 255];
        pdf.kotak(MARGIN_X, pdf.y, CONTENT_W, rowH, latar, [203, 213, 224], 0.4);
        let x = MARGIN_X;
        pdf.teks(String(idx + 1), x, pdf.y - 11.5, 8, { rata: 'tengah', lebarKotak: kolNo, warna: [71, 85, 105] });
        x += kolNo;
        const nilaiTxt = m.nilai_akhir_angka === null ? '-' : String(Math.round(m.nilai_akhir_angka));
        if (adalahK13) {
          pdf.teks(potongTeks(m.nama_mapel, kolK13Mapel - 10, 8), x + 5, pdf.y - 11.5, 8);
          x += kolK13Mapel;
          pdf.teks(m.kkm === null || m.kkm === undefined ? '-' : String(Math.round(m.kkm)), x, pdf.y - 11.5, 7.8, { rata: 'tengah', lebarKotak: kolK13Kkm, warna: [71, 85, 105] });
          x += kolK13Kkm;
          pdf.teks(fmtNilai(m.nilai_pengetahuan, m.predikat_pengetahuan), x, pdf.y - 11.5, 7.8, { rata: 'tengah', lebarKotak: kolK13P, warna: [30, 41, 59] });
          x += kolK13P;
          pdf.teks(fmtNilai(m.nilai_keterampilan, m.predikat_keterampilan), x, pdf.y - 11.5, 7.8, { rata: 'tengah', lebarKotak: kolK13K, warna: [30, 41, 59] });
          x += kolK13K;
          pdf.teks(nilaiTxt, x, pdf.y - 11.5, 8.2, { tebal: true, rata: 'tengah', lebarKotak: kolK13Akhir, warna: [19, 41, 75] });
          x += kolK13Akhir;
          pdf.teks(m.predikat ?? '-', x, pdf.y - 11.5, 8, { tebal: true, rata: 'tengah', lebarKotak: kolK13Pred, warna: [43, 84, 126] });
        } else {
          pdf.teks(potongTeks(m.nama_mapel, kolMapel - 10, 8), x + 5, pdf.y - 11.5, 8);
          x += kolMapel;
          const kel = m.kelompok_mapel ? (LABEL_KELOMPOK[m.kelompok_mapel] ?? m.kelompok_mapel) : '-';
          pdf.teks(potongTeks(kel, kolKel - 8, 7.6), x + 5, pdf.y - 11.5, 7.6, { warna: [71, 85, 105] });
          x += kolKel;
          pdf.teks(nilaiTxt, x, pdf.y - 11.5, 8.2, { tebal: true, rata: 'tengah', lebarKotak: kolNilai, warna: [19, 41, 75] });
          x += kolNilai;
          pdf.teks(m.predikat ?? '-', x, pdf.y - 11.5, 8, { tebal: true, rata: 'tengah', lebarKotak: kolPred, warna: [43, 84, 126] });
        }
        pdf.y -= rowH;
      }
    }

    // Ringkasan kehadiran, sikap K13 (bila ada), keputusan, dan catatan wali kelas per semester
    const barisSikap = sem.sikap_k13
      ? bungkusTeks(
          `Sikap K13: Spiritual ${sem.sikap_k13.predikat_spiritual ?? '-'}${sem.sikap_k13.deskripsi_spiritual ? ` (${sem.sikap_k13.deskripsi_spiritual})` : ''} · Sosial ${sem.sikap_k13.predikat_sosial ?? '-'}${sem.sikap_k13.deskripsi_sosial ? ` (${sem.sikap_k13.deskripsi_sosial})` : ''}`,
          CONTENT_W - 16,
          7.5,
          2,
        )
      : [];
    const barisCatatan = sem.catatan_wali_kelas ? bungkusTeks(`Catatan Wali Kelas: ${sem.catatan_wali_kelas}`, CONTENT_W - 16, 7.6, 2) : [];
    const ekstraBaris = [...barisSikap, ...barisCatatan];
    const ringkasanH = 19 + ekstraBaris.length * 10;
    pdf.pastikanRuang(ringkasanH + 8);
    pdf.kotak(MARGIN_X, pdf.y, CONTENT_W, ringkasanH, [241, 245, 249], [203, 213, 224], 0.4);
    const hadir = `Kehadiran: Sakit ${sem.sakit ?? 0} hari · Izin ${sem.izin ?? 0} hari · Tanpa Keterangan ${sem.alpha ?? 0} hari`;
    pdf.teks(hadir, MARGIN_X + 8, pdf.y - 12, 7.6, { warna: [51, 65, 85] });
    if (sem.keputusan) {
      const tingkatNum = sem.tingkat && /^\d+$/.test(sem.tingkat) ? Number(sem.tingkat) : null;
      const kep = `Keputusan: ${teksKeputusan(sem.keputusan, data.jenjang, tingkatNum)}`;
      pdf.teks(kep, PAGE_W - MARGIN_X - 188, pdf.y - 12, 7.6, { tebal: true, warna: [19, 41, 75], rata: 'kanan', lebarKotak: 180 });
    }
    for (let i = 0; i < ekstraBaris.length; i++) {
      pdf.teks(ekstraBaris[i]!, MARGIN_X + 8, pdf.y - 23 - i * 10, 7.5, { warna: [71, 85, 105] });
    }
    pdf.y -= ringkasanH + 14;
  }

  return pdf.rakitBuffer(`SIAKAD Bina Taruna · Transkrip Nilai Akademik (Bukan Rapor Resmi) · Dicetak ${tanggalCetak}`);
}
