import { Readable } from 'node:stream';
import { hitungCrc32, normalisasiNamaEntriZip, ZipStreamWriter } from './zip-stream';

interface ParsedEntry {
  name: string;
  flags: number;
  method: number;
  crc32: number;
  compressedSize: number;
  uncompressedSize: number;
  localOffset: number;
  data: Buffer;
}

/** Parser ZIP independen untuk memverifikasi seluruh struktur biner (EOCD, Central Directory, Local Header, Data Descriptor, CRC32). */
function parseZip(buf: Buffer): { entries: ParsedEntry[]; eocdCount: number; cdOffset: number; cdSize: number } {
  // Cari EOCD signature (0x06054b50) dari akhir berkas.
  let eocdPos = -1;
  for (let i = buf.length - 22; i >= 0; i--) {
    if (buf.readUInt32LE(i) === 0x06054b50) {
      eocdPos = i;
      break;
    }
  }
  expect(eocdPos).toBeGreaterThanOrEqual(0);
  const diskEntries = buf.readUInt16LE(eocdPos + 8);
  const totalEntries = buf.readUInt16LE(eocdPos + 10);
  const cdSize = buf.readUInt32LE(eocdPos + 12);
  const cdOffset = buf.readUInt32LE(eocdPos + 16);
  expect(diskEntries).toBe(totalEntries);
  expect(cdOffset + cdSize).toBe(eocdPos);

  const entries: ParsedEntry[] = [];
  let pos = cdOffset;
  for (let i = 0; i < totalEntries; i++) {
    expect(buf.readUInt32LE(pos)).toBe(0x02014b50);
    const flags = buf.readUInt16LE(pos + 8);
    const method = buf.readUInt16LE(pos + 10);
    const crc32 = buf.readUInt32LE(pos + 16);
    const compressedSize = buf.readUInt32LE(pos + 20);
    const uncompressedSize = buf.readUInt32LE(pos + 24);
    const nameLen = buf.readUInt16LE(pos + 28);
    const extraLen = buf.readUInt16LE(pos + 30);
    const commentLen = buf.readUInt16LE(pos + 32);
    const localOffset = buf.readUInt32LE(pos + 42);
    const name = buf.subarray(pos + 46, pos + 46 + nameLen).toString('utf8');
    pos += 46 + nameLen + extraLen + commentLen;

    // Verifikasi Local File Header pada offset yang ditunjuk Central Directory.
    expect(buf.readUInt32LE(localOffset)).toBe(0x04034b50);
    expect(buf.readUInt16LE(localOffset + 6)).toBe(flags);
    expect(buf.readUInt16LE(localOffset + 8)).toBe(method);
    const localNameLen = buf.readUInt16LE(localOffset + 26);
    const localExtraLen = buf.readUInt16LE(localOffset + 28);
    const localName = buf.subarray(localOffset + 30, localOffset + 30 + localNameLen).toString('utf8');
    expect(localName).toBe(name);

    const dataStart = localOffset + 30 + localNameLen + localExtraLen;
    const data = buf.subarray(dataStart, dataStart + compressedSize);

    // Verifikasi Data Descriptor tepat setelah data bila bit 3 aktif.
    if ((flags & 0x0008) !== 0) {
      const ddStart = dataStart + compressedSize;
      expect(buf.readUInt32LE(ddStart)).toBe(0x08074b50);
      expect(buf.readUInt32LE(ddStart + 4)).toBe(crc32);
      expect(buf.readUInt32LE(ddStart + 8)).toBe(compressedSize);
      expect(buf.readUInt32LE(ddStart + 12)).toBe(uncompressedSize);
    }

    // Hitung ulang CRC32 dari isi aktual.
    expect(hitungCrc32(data)).toBe(crc32);
    entries.push({ name, flags, method, crc32, compressedSize, uncompressedSize, localOffset, data });
  }
  expect(pos).toBe(cdOffset + cdSize);
  return { entries, eocdCount: totalEntries, cdOffset, cdSize };
}

async function kumpulkan(stream: Readable): Promise<Buffer> {
  const chunks: Buffer[] = [];
  for await (const c of stream) chunks.push(Buffer.isBuffer(c) ? c : Buffer.from(c as Uint8Array));
  return Buffer.concat(chunks);
}

describe('zip-stream (pure Node Method 0 STORE)', () => {
  it('CRC32 IEEE 802.3 cocok dengan vektor uji kanonik "123456789" = 0xCBF43926', () => {
    expect(hitungCrc32(Buffer.from('123456789', 'ascii'))).toBe(0xcbf43926);
    expect(hitungCrc32(Buffer.alloc(0))).toBe(0x00000000);
  });

  it('normalisasiNamaEntriZip mensterilkan backslash, awalan slash, dan segmen traversal', () => {
    expect(normalisasiNamaEntriZip('/7-A\\2026001_Ani.pdf')).toBe('7-A/2026001_Ani.pdf');
    expect(normalisasiNamaEntriZip('../rahasia/./7-A/file.pdf')).toBe('rahasia/7-A/file.pdf');
    expect(() => normalisasiNamaEntriZip('/../')).toThrow();
  });

  it('menghasilkan arsip ZIP valid dari stream multi-chunk, buffer UTF-8, dan berkas kosong', async () => {
    const zip = new ZipStreamWriter();
    const pdfA = Buffer.concat([Buffer.from('%PDF-1.4\n'), Buffer.alloc(40_000, 0xab), Buffer.from('\n%%EOF')]);
    const pdfB = Buffer.from('%PDF-1.4\nRapor Budi Santoso — Kelas 7-B\n%%EOF', 'utf8');
    const manifest = 'Daftar Ekspor Rapor\n- 7-A/2026001_Ani_Lestari.pdf\n';

    const hasilPromise = kumpulkan(zip.stream);

    // Alirkan pdfA dalam banyak potongan kecil agar jalur incremental CRC32 dan streaming teruji.
    const potongan: Buffer[] = [];
    for (let i = 0; i < pdfA.length; i += 4096) potongan.push(pdfA.subarray(i, i + 4096));
    const metaA = await zip.addStream('7-A/2026001_Ani_Lestari.pdf', Readable.from(potongan));
    const metaB = await zip.addStream('7-B/2026002_Budi_Santoso_É.pdf', Readable.from([pdfB]));
    const metaKosong = await zip.addBuffer('catatan-kosong.txt', Buffer.alloc(0));
    const metaManifest = await zip.addBuffer('manifest.txt', manifest);
    await zip.finalize();

    const rawZip = await hasilPromise;
    const parsed = parseZip(rawZip);

    expect(parsed.eocdCount).toBe(4);
    expect(parsed.entries.map((e) => e.name)).toEqual([
      '7-A/2026001_Ani_Lestari.pdf',
      '7-B/2026002_Budi_Santoso_É.pdf',
      'catatan-kosong.txt',
      'manifest.txt',
    ]);

    for (const e of parsed.entries) {
      expect(e.method).toBe(0); // STORE
      expect(e.flags).toBe(0x0808); // Data Descriptor + UTF-8
      expect(e.compressedSize).toBe(e.uncompressedSize);
    }

    expect(parsed.entries[0]!.data.equals(pdfA)).toBe(true);
    expect(parsed.entries[0]!.crc32).toBe(metaA.crc32);
    expect(parsed.entries[1]!.data.equals(pdfB)).toBe(true);
    expect(parsed.entries[1]!.crc32).toBe(metaB.crc32);
    expect(parsed.entries[2]!.data.length).toBe(0);
    expect(parsed.entries[2]!.crc32).toBe(metaKosong.crc32);
    expect(parsed.entries[3]!.data.toString('utf8')).toBe(manifest);
    expect(parsed.entries[3]!.crc32).toBe(metaManifest.crc32);
  });

  it('menghasilkan ZIP kosong valid bila finalize dipanggil tanpa entri', async () => {
    const zip = new ZipStreamWriter();
    const hasilPromise = kumpulkan(zip.stream);
    await zip.finalize();
    const parsed = parseZip(await hasilPromise);
    expect(parsed.eocdCount).toBe(0);
    expect(parsed.entries).toEqual([]);
  });
});
