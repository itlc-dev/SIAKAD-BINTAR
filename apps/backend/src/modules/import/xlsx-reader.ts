import { inflateRawSync } from 'node:zlib';

/**
 * Pembaca .xlsx minimal untuk impor Dapodik, hanya memakai `node:zlib` (library baru butuh ACC, CLAUDE.md §4). Mendukung satu hal:
 * membaca sel-sel lembar kerja PERTAMA yang tidak tersembunyi menjadi teks. Tidak mengevaluasi rumus, tidak membaca gaya, tidak
 * mendukung ZIP64, berkas terenkripsi, atau .xls lama; semuanya ditolak dengan `XlsxError` yang pesannya bisa dibaca operator.
 *
 * Berkas masuk dari pengguna yang sudah login, tetapi tetap tidak dipercaya: ukuran hasil dekompresi dibatasi (anti zip bomb),
 * jumlah entri, baris, dan kolom dibatasi, dan XML hanya dibaca dengan pola terbatas (tanpa resolusi entitas eksternal).
 */
export class XlsxError extends Error {}

export interface BarisXlsx {
  /** Nomor baris di Excel (baris pertama = 1), supaya operator menemukan baris yang bergalat. */
  no: number;
  /** Isi sel per kolom (indeks 0 = kolom A). Sel kosong = ''. */
  sel: string[];
  /** Indeks kolom yang bertipe angka di berkas (bukan teks). Dipakai untuk memulihkan nol di depan NISN yang hilang. */
  angka: Set<number>;
}

export const MAKS_BYTE_TERDEKOMPRESI = 80 * 1024 * 1024;
export const MAKS_ENTRI_ZIP = 500;
export const MAKS_BARIS_XLSX = 50_000;
export const MAKS_KOLOM_XLSX = 200;

// ─── ZIP ─────────────────────────────────────────────────────────────────────────────────────────────────────────────
interface EntriZip {
  metode: number;
  ukuranTerkompresi: number;
  ukuranAsli: number;
  offsetLokal: number;
}

function bacaDaftarZip(buf: Buffer): Map<string, EntriZip> {
  // End Of Central Directory: 22 byte + komentar maksimum 65535 byte, dicari dari belakang.
  const awal = Math.max(0, buf.length - 22 - 0xffff);
  let eocd = -1;
  for (let i = buf.length - 22; i >= awal; i--) {
    if (buf.readUInt32LE(i) === 0x06054b50) { eocd = i; break; }
  }
  if (eocd < 0) throw new XlsxError('Berkas bukan .xlsx yang sah (struktur ZIP tidak ditemukan). Unduh ulang dari Dapodik.');
  const jumlah = buf.readUInt16LE(eocd + 10);
  const offsetDaftar = buf.readUInt32LE(eocd + 16);
  if (jumlah === 0xffff || offsetDaftar === 0xffffffff) throw new XlsxError('Berkas ZIP64 tidak didukung');
  if (jumlah > MAKS_ENTRI_ZIP) throw new XlsxError('Berkas .xlsx memuat terlalu banyak bagian');

  const hasil = new Map<string, EntriZip>();
  let p = offsetDaftar;
  for (let i = 0; i < jumlah; i++) {
    if (p + 46 > buf.length || buf.readUInt32LE(p) !== 0x02014b50) throw new XlsxError('Daftar isi ZIP rusak');
    const bendera = buf.readUInt16LE(p + 8);
    const metode = buf.readUInt16LE(p + 10);
    const ukuranTerkompresi = buf.readUInt32LE(p + 20);
    const ukuranAsli = buf.readUInt32LE(p + 24);
    const panjangNama = buf.readUInt16LE(p + 28);
    const panjangExtra = buf.readUInt16LE(p + 30);
    const panjangKomentar = buf.readUInt16LE(p + 32);
    const offsetLokal = buf.readUInt32LE(p + 42);
    if (bendera & 1) throw new XlsxError('Berkas .xlsx terenkripsi (berkata sandi) tidak bisa dibaca');
    if (ukuranTerkompresi === 0xffffffff || ukuranAsli === 0xffffffff) throw new XlsxError('Berkas ZIP64 tidak didukung');
    const nama = buf.toString('utf8', p + 46, p + 46 + panjangNama);
    hasil.set(nama, { metode, ukuranTerkompresi, ukuranAsli, offsetLokal });
    p += 46 + panjangNama + panjangExtra + panjangKomentar;
  }
  return hasil;
}

function ambilEntri(buf: Buffer, daftar: Map<string, EntriZip>, nama: string): Buffer | null {
  const e = daftar.get(nama);
  if (!e) return null;
  if (e.ukuranAsli > MAKS_BYTE_TERDEKOMPRESI) throw new XlsxError('Isi berkas .xlsx terlalu besar setelah dibuka');
  const p = e.offsetLokal;
  if (p + 30 > buf.length || buf.readUInt32LE(p) !== 0x04034b50) throw new XlsxError('Bagian ZIP rusak');
  const mulai = p + 30 + buf.readUInt16LE(p + 26) + buf.readUInt16LE(p + 28);
  const data = buf.subarray(mulai, mulai + e.ukuranTerkompresi);
  if (data.length !== e.ukuranTerkompresi) throw new XlsxError('Bagian ZIP terpotong');
  if (e.metode === 0) return data;
  if (e.metode !== 8) throw new XlsxError(`Metode kompresi ZIP ${e.metode} tidak didukung`);
  try {
    // maxOutputLength menghentikan dekompresi bila isinya jauh melebihi ukuran yang diumumkan (zip bomb).
    return inflateRawSync(data, { maxOutputLength: Math.min(MAKS_BYTE_TERDEKOMPRESI, e.ukuranAsli + 1024) });
  } catch {
    throw new XlsxError('Bagian berkas .xlsx rusak atau terlalu besar setelah dibuka');
  }
}

// ─── XML ─────────────────────────────────────────────────────────────────────────────────────────────────────────────
const ENTITAS: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };

function bukaEntitas(s: string): string {
  return s.replace(/&(#x[0-9a-fA-F]+|#[0-9]+|[a-z]+);/g, (utuh, k: string) => {
    if (k[0] === '#') {
      const kode = k[1] === 'x' ? parseInt(k.slice(2), 16) : parseInt(k.slice(1), 10);
      return Number.isFinite(kode) && kode > 0 && kode <= 0x10ffff ? String.fromCodePoint(kode) : '';
    }
    return ENTITAS[k] ?? utuh;
  });
}

/** Gabungan semua `<t>` di dalam potongan XML (teks kaya = beberapa `<r><t>`), tanpa teks pelafalan (`<rPh>`). */
function teksDari(xml: string): string {
  const bersih = xml.replace(/<rPh\b[\s\S]*?<\/rPh>/g, '');
  let hasil = '';
  for (const m of bersih.matchAll(/<t\b[^>]*?(?:\/>|>([\s\S]*?)<\/t>)/g)) hasil += m[1] ?? '';
  return bukaEntitas(hasil);
}

function atribut(tag: string, nama: string): string | null {
  const m = tag.match(new RegExp(`\\b${nama}="([^"]*)"`));
  return m ? bukaEntitas(m[1]!) : null;
}

function indeksKolom(ref: string): number {
  const huruf = ref.match(/^[A-Z]+/)?.[0];
  if (!huruf) return -1;
  let n = 0;
  for (const ch of huruf) n = n * 26 + (ch.charCodeAt(0) - 64);
  return n - 1;
}

function bacaTeksBersama(xml: string | null): string[] {
  if (!xml) return [];
  const hasil: string[] = [];
  for (const m of xml.matchAll(/<si\b[^>]*?(?:\/>|>([\s\S]*?)<\/si>)/g)) hasil.push(teksDari(m[1] ?? ''));
  return hasil;
}

/** Jalur berkas lembar kerja pertama yang tidak tersembunyi, dari workbook.xml dan relasinya. */
function jalurLembarPertama(workbook: string, relasi: string | null): string {
  let rid: string | null = null;
  for (const m of workbook.matchAll(/<sheet\b[^>]*?\/>/g)) {
    if (atribut(m[0], 'state') && atribut(m[0], 'state') !== 'visible') continue;
    rid = atribut(m[0], 'r:id');
    if (rid) break;
  }
  if (rid && relasi) {
    for (const m of relasi.matchAll(/<Relationship\b[^>]*?\/>/g)) {
      if (atribut(m[0], 'Id') !== rid) continue;
      const target = atribut(m[0], 'Target');
      if (target) return target.startsWith('/') ? target.slice(1) : `xl/${target.replace(/^\.?\//, '')}`;
    }
  }
  return 'xl/worksheets/sheet1.xml';
}

/** Membaca lembar kerja pertama. Baris tanpa sel berisi dibuang. */
export function bacaXlsx(buf: Buffer): BarisXlsx[] {
  if (buf.length < 22) throw new XlsxError('Berkas kosong atau bukan .xlsx');
  if (buf.readUInt32LE(0) !== 0x04034b50) {
    throw new XlsxError('Berkas bukan .xlsx. Gunakan hasil "Unduh Excel" Dapodik (berekstensi .xlsx, bukan .xls).');
  }
  const daftar = bacaDaftarZip(buf);
  const teks = (nama: string) => ambilEntri(buf, daftar, nama)?.toString('utf8') ?? null;

  const workbook = teks('xl/workbook.xml');
  if (!workbook) throw new XlsxError('Berkas .xlsx tidak memuat buku kerja (workbook.xml)');
  const jalur = jalurLembarPertama(workbook, teks('xl/_rels/workbook.xml.rels'));
  const lembar = teks(jalur);
  if (!lembar) throw new XlsxError('Lembar kerja pertama tidak ditemukan di dalam berkas');
  const bersama = bacaTeksBersama(teks('xl/sharedStrings.xml'));

  const hasil: BarisXlsx[] = [];
  for (const rowM of lembar.matchAll(/<row\b([^>]*?)(?:\/>|>([\s\S]*?)<\/row>)/g)) {
    if (hasil.length >= MAKS_BARIS_XLSX) throw new XlsxError(`Lembar kerja melebihi ${MAKS_BARIS_XLSX.toLocaleString('id-ID')} baris`);
    const isi = rowM[2];
    if (!isi) continue;
    const noAtribut = atribut(rowM[1] ?? '', 'r');
    const sel: string[] = [];
    const angka = new Set<number>();
    let kolomBerikut = 0;
    for (const c of isi.matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
      const ref = atribut(c[1] ?? '', 'r');
      const kolom = ref ? indeksKolom(ref) : kolomBerikut;
      kolomBerikut = kolom + 1;
      if (kolom < 0 || kolom >= MAKS_KOLOM_XLSX) continue;
      const tipe = atribut(c[1] ?? '', 't');
      const dalam = c[2] ?? '';
      let nilai = '';
      if (tipe === 'inlineStr') {
        nilai = teksDari(dalam);
      } else {
        const v = dalam.match(/<v>([\s\S]*?)<\/v>/)?.[1];
        if (v !== undefined) {
          if (tipe === 's') nilai = bersama[Number(v)] ?? '';
          else if (tipe === 'e') nilai = '';
          else nilai = bukaEntitas(v);
          if (tipe === null || tipe === 'n') angka.add(kolom);
        }
      }
      if (nilai !== '') {
        while (sel.length <= kolom) sel.push('');
        sel[kolom] = nilai;
      }
    }
    if (sel.length === 0) continue;
    hasil.push({ no: noAtribut ? Number(noAtribut) : (hasil.at(-1)?.no ?? 0) + 1, sel, angka });
  }
  if (hasil.length === 0) throw new XlsxError('Lembar kerja pertama kosong');
  return hasil;
}
