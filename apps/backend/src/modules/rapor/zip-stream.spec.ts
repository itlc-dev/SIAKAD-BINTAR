import { PassThrough, Readable } from 'node:stream';
import { perbaruiCrc32, ZipStreamWriter } from './zip-stream';

/** Pengurai minimal Central Directory & payload ZIP (metode STORE) untuk memverifikasi keabsahan biner hasil ZipStreamWriter. */
function uraiZipStore(buf: Buffer): Map<string, { isi: Buffer; crc32: number; flags: number; metode: number }> {
  // Cari End of Central Directory (signature 0x06054b50) dari belakang.
  let eocdPos = -1;
  for (let i = buf.length - 22; i >= 0; i--) {
    if (buf.readUInt32LE(i) === 0x06054b50) {
      eocdPos = i;
      break;
    }
  }
  if (eocdPos < 0) throw new Error('EOCD tidak ditemukan');
  const jumlah = buf.readUInt16LE(eocdPos + 10);
  const cdOffset = buf.readUInt32LE(eocdPos + 16);

  const hasil = new Map<string, { isi: Buffer; crc32: number; flags: number; metode: number }>();
  let pos = cdOffset;
  for (let i = 0; i < jumlah; i++) {
    expect(buf.readUInt32LE(pos)).toBe(0x02014b50);
    const flags = buf.readUInt16LE(pos + 8);
    const metode = buf.readUInt16LE(pos + 10);
    const crc32 = buf.readUInt32LE(pos + 16);
    const compSize = buf.readUInt32LE(pos + 20);
    const uncompSize = buf.readUInt32LE(pos + 24);
    const nameLen = buf.readUInt16LE(pos + 28);
    const extraLen = buf.readUInt16LE(pos + 30);
    const commentLen = buf.readUInt16LE(pos + 32);
    const lfhOffset = buf.readUInt32LE(pos + 42);
    const nama = buf.subarray(pos + 46, pos + 46 + nameLen).toString('utf8');
    expect(compSize).toBe(uncompSize);

    expect(buf.readUInt32LE(lfhOffset)).toBe(0x04034b50);
    const lfhNameLen = buf.readUInt16LE(lfhOffset + 26);
    const lfhExtraLen = buf.readUInt16LE(lfhOffset + 28);
    const dataStart = lfhOffset + 30 + lfhNameLen + lfhExtraLen;
    const isi = buf.subarray(dataStart, dataStart + uncompSize);
    expect(perbaruiCrc32(0, isi)).toBe(crc32);

    if ((flags & 0x0008) !== 0) {
      // Data Descriptor langsung sesudah data.
      const ddStart = dataStart + uncompSize;
      expect(buf.readUInt32LE(ddStart)).toBe(0x08074b50);
      expect(buf.readUInt32LE(ddStart + 4)).toBe(crc32);
      expect(buf.readUInt32LE(ddStart + 8)).toBe(uncompSize);
      expect(buf.readUInt32LE(ddStart + 12)).toBe(uncompSize);
    }

    hasil.set(nama, { isi, crc32, flags, metode });
    pos += 46 + nameLen + extraLen + commentLen;
  }
  return hasil;
}

describe('ZipStreamWriter (USL-020)', () => {
  it('CRC-32 cocok dengan vektor standar IEEE 802.3 ("123456789" -> 0xcbf43926)', () => {
    expect(perbaruiCrc32(0, Buffer.from('123456789'))).toBe(0xcbf43926);
    const bertahap = perbaruiCrc32(perbaruiCrc32(0, Buffer.from('1234')), Buffer.from('56789'));
    expect(bertahap).toBe(0xcbf43926);
  });

  it('menghasilkan berkas ZIP STORE valid dari campuran buffer dan stream multi-potongan dengan nama UTF-8', async () => {
    const out = new PassThrough();
    const potongan: Buffer[] = [];
    out.on('data', (c: Buffer) => potongan.push(c));
    const selesaiBaca = new Promise<Buffer>((resolve, reject) => {
      out.on('end', () => resolve(Buffer.concat(potongan)));
      out.on('error', reject);
    });

    const zip = new ZipStreamWriter(out, () => new Date('2026-11-28T10:30:00Z'));
    const isiManifest = Buffer.from('NISN,Nama\r\n9910000001,Citra Pratama\r\n', 'utf8');
    const isiPdf = Buffer.from('%PDF-1.4\n%rapor-contoh-isi-pdf\n%%EOF\n', 'utf8');

    await zip.tambahBuffer('SMP_2026-2027/_MANIFEST.csv', isiManifest);
    const meta = await zip.tambahStream(
      'SMP_2026-2027/Kelas 7/7-A/9910000001_Citra Pratama.pdf',
      Readable.from([isiPdf.subarray(0, 10), isiPdf.subarray(10, 22), isiPdf.subarray(22)]),
    );
    await zip.selesai();

    expect(meta.ukuran).toBe(isiPdf.length);
    const buf = await selesaiBaca;
    const entri = uraiZipStore(buf);

    expect([...entri.keys()]).toEqual([
      'SMP_2026-2027/_MANIFEST.csv',
      'SMP_2026-2027/Kelas 7/7-A/9910000001_Citra Pratama.pdf',
    ]);
    expect(entri.get('SMP_2026-2027/_MANIFEST.csv')?.isi.toString('utf8')).toBe(isiManifest.toString('utf8'));
    expect(entri.get('SMP_2026-2027/Kelas 7/7-A/9910000001_Citra Pratama.pdf')?.isi.equals(isiPdf)).toBe(true);
    expect(entri.get('SMP_2026-2027/Kelas 7/7-A/9910000001_Citra Pratama.pdf')?.metode).toBe(0);
  });
});
