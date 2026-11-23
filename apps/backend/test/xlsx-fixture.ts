import { deflateRawSync } from 'node:zlib';

/**
 * Pembuat berkas .xlsx sintetis untuk uji (tanpa data siswa asli). Hanya memuat bagian yang dibaca `xlsx-reader.ts`:
 * [Content_Types].xml, xl/workbook.xml, xl/_rels/workbook.xml.rels, xl/sharedStrings.xml, dan lembar kerja.
 */
export type SelUji = string | number | null;
export interface OpsiXlsx {
  /** Nomor baris Excel untuk baris pertama (bawaan 1). */
  barisAwal?: number;
  /** Simpan teks sebagai inlineStr, bukan sharedStrings. */
  inline?: boolean;
  /** Lembar kerja pertama disembunyikan; lembar kedua berisi data yang sama. */
  lembarPertamaTersembunyi?: boolean;
}

const tabelCrc = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();

function crc32(buf: Buffer): number {
  let c = 0xffffffff;
  for (const b of buf) c = tabelCrc[(c ^ b) & 0xff]! ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

/** ZIP minimal. `ukuranAsliPalsu` meniru berkas yang mengumumkan ukuran lebih kecil dari isi sebenarnya (zip bomb). */
export function buatZip(entri: Record<string, string | Buffer>, opsi: { simpan?: boolean; ukuranAsliPalsu?: number } = {}): Buffer {
  const lokal: Buffer[] = [];
  const pusat: Buffer[] = [];
  let offset = 0;
  for (const [nama, isi] of Object.entries(entri)) {
    const data = Buffer.isBuffer(isi) ? isi : Buffer.from(isi, 'utf8');
    const kompres = opsi.simpan ? data : deflateRawSync(data);
    const metode = opsi.simpan ? 0 : 8;
    const namaBuf = Buffer.from(nama, 'utf8');
    const crc = crc32(data);
    const ukuranAsli = opsi.ukuranAsliPalsu ?? data.length;

    const lh = Buffer.alloc(30);
    lh.writeUInt32LE(0x04034b50, 0); lh.writeUInt16LE(20, 4); lh.writeUInt16LE(0, 6); lh.writeUInt16LE(metode, 8);
    lh.writeUInt32LE(crc, 14); lh.writeUInt32LE(kompres.length, 18); lh.writeUInt32LE(ukuranAsli, 22); lh.writeUInt16LE(namaBuf.length, 26);
    lokal.push(lh, namaBuf, kompres);

    const ch = Buffer.alloc(46);
    ch.writeUInt32LE(0x02014b50, 0); ch.writeUInt16LE(20, 4); ch.writeUInt16LE(20, 6); ch.writeUInt16LE(metode, 10);
    ch.writeUInt32LE(crc, 16); ch.writeUInt32LE(kompres.length, 20); ch.writeUInt32LE(ukuranAsli, 24); ch.writeUInt16LE(namaBuf.length, 28);
    ch.writeUInt32LE(offset, 42);
    pusat.push(ch, namaBuf);
    offset += 30 + namaBuf.length + kompres.length;
  }
  const daftar = Buffer.concat(pusat);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0); eocd.writeUInt16LE(pusat.length / 2, 8); eocd.writeUInt16LE(pusat.length / 2, 10);
  eocd.writeUInt32LE(daftar.length, 12); eocd.writeUInt32LE(offset, 16);
  return Buffer.concat([...lokal, daftar, eocd]);
}

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

function huruf(kolom: number): string {
  let n = kolom + 1;
  let r = '';
  while (n > 0) { r = String.fromCharCode(65 + ((n - 1) % 26)) + r; n = Math.floor((n - 1) / 26); }
  return r;
}

export function buatXlsx(baris: SelUji[][], opsi: OpsiXlsx = {}): Buffer {
  const awal = opsi.barisAwal ?? 1;
  const bersama: string[] = [];
  const idBersama = (t: string) => { let i = bersama.indexOf(t); if (i < 0) { i = bersama.length; bersama.push(t); } return i; };
  const rows = baris.map((b, i) => {
    const sel = b.map((v, c) => {
      if (v === null || v === '') return '';
      const ref = `${huruf(c)}${awal + i}`;
      if (typeof v === 'number') return `<c r="${ref}"><v>${v}</v></c>`;
      return opsi.inline
        ? `<c r="${ref}" t="inlineStr"><is><t xml:space="preserve">${esc(v)}</t></is></c>`
        : `<c r="${ref}" t="s"><v>${idBersama(v)}</v></c>`;
    }).join('');
    return sel ? `<row r="${awal + i}">${sel}</row>` : `<row r="${awal + i}"/>`;
  }).join('');
  const lembar = `<?xml version="1.0" encoding="UTF-8"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>${rows}</sheetData></worksheet>`;
  const teks = `<?xml version="1.0" encoding="UTF-8"?><sst xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" count="${bersama.length}" uniqueCount="${bersama.length}">${
    bersama.map((t) => `<si><t xml:space="preserve">${esc(t)}</t></si>`).join('')}</sst>`;

  const dua = opsi.lembarPertamaTersembunyi === true;
  const sheets = dua
    ? '<sheet name="Rahasia" sheetId="1" state="hidden" r:id="rId1"/><sheet name="Daftar Peserta Didik" sheetId="2" r:id="rId2"/>'
    : '<sheet name="Daftar Peserta Didik" sheetId="1" r:id="rId1"/>';
  const rels = dua
    ? '<Relationship Id="rId1" Type="x" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="x" Target="worksheets/sheet2.xml"/>'
    : '<Relationship Id="rId1" Type="x" Target="worksheets/sheet1.xml"/>';
  const kosong = '<?xml version="1.0"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData><row r="1"><c r="A1" t="inlineStr"><is><t>bukan data</t></is></c></row></sheetData></worksheet>';
  return buatZip({
    '[Content_Types].xml': '<?xml version="1.0"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"/>',
    'xl/workbook.xml': `<?xml version="1.0"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>${sheets}</sheets></workbook>`,
    'xl/_rels/workbook.xml.rels': `<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${rels}</Relationships>`,
    ...(opsi.inline ? {} : { 'xl/sharedStrings.xml': teks }),
    'xl/worksheets/sheet1.xml': dua ? kosong : lembar,
    ...(dua ? { 'xl/worksheets/sheet2.xml': lembar } : {}),
  });
}
