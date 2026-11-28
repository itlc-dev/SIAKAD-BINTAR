import { PassThrough, type Readable } from 'node:stream';

/**
 * Penulis ZIP streaming murni Node.js (tanpa paket eksternal; KEP-18) menggunakan Method 0 (STORE) + CRC32 IEEE 802.3 +
 * Data Descriptor (0x08074b50) + flag UTF-8 (0x0808). Karena berkas PDF sudah terkompresi secara internal, Method 0 mengalirkan
 * chunk demi chunk dengan memori O(1) dan beban CPU minimal.
 */

const SIG_LOCAL_HEADER = 0x04034b50;
const SIG_DATA_DESCRIPTOR = 0x08074b50;
const SIG_CENTRAL_DIR = 0x02014b50;
const SIG_EOCD = 0x06054b50;

/** Bit 3 (0x0008): ukuran & CRC di Data Descriptor; Bit 11 (0x0800): nama berkas UTF-8. */
const FLAG_DATA_DESCRIPTOR_UTF8 = 0x0808;
const VERSION_NEEDED = 20; // ZIP 2.0
const VERSION_MADE_BY = (3 << 8) | 20; // Unix + ZIP 2.0
const METHOD_STORE = 0;
const ATTR_REGULAR_FILE = (0o100644 << 16) >>> 0;
const MAKS_UINT32 = 0xffffffff;
const MAKS_UINT16 = 0xffff;
const ZONA_WIB_MS = 7 * 60 * 60 * 1000;

/** Tabel lookup CRC-32 IEEE 802.3 (polinomial refleksi 0xEDB88320). */
const CRC32_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let k = 0; k < 8; k++) {
      c = (c & 1) !== 0 ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
    }
    table[i] = c >>> 0;
  }
  return table;
})();

export function crc32Init(): number {
  return 0xffffffff;
}

export function crc32Update(crc: number, buf: Uint8Array): number {
  let c = crc >>> 0;
  for (let i = 0; i < buf.length; i++) {
    c = (c >>> 8) ^ CRC32_TABLE[(c ^ buf[i]!) & 0xff]!;
  }
  return c >>> 0;
}

export function crc32Final(crc: number): number {
  return ((crc >>> 0) ^ 0xffffffff) >>> 0;
}

export function hitungCrc32(buf: Uint8Array): number {
  return crc32Final(crc32Update(crc32Init(), buf));
}

/** Konversi waktu ke format DOS (tanggal & jam WIB agar konsisten di Indonesia). */
export function waktuDos(date: Date): { dosTime: number; dosDate: number } {
  const wib = new Date(date.getTime() + ZONA_WIB_MS);
  const tahun = Math.min(2107, Math.max(1980, wib.getUTCFullYear()));
  const bulan = wib.getUTCMonth() + 1;
  const hari = wib.getUTCDate();
  const jam = wib.getUTCHours();
  const menit = wib.getUTCMinutes();
  const detik = wib.getUTCSeconds();
  const dosTime = ((jam & 0x1f) << 11) | ((menit & 0x3f) << 5) | ((detik >> 1) & 0x1f);
  const dosDate = (((tahun - 1980) & 0x7f) << 9) | ((bulan & 0x0f) << 5) | (hari & 0x1f);
  return { dosTime, dosDate };
}

/** Menormalkan nama entri ZIP: garis miring depan, tanpa awalan `/`, tanpa segmen traversal `..`. */
export function normalisasiNamaEntriZip(nama: string): string {
  const segmen = nama
    .replace(/\\/g, '/')
    .split('/')
    .map((s) => s.trim())
    .filter((s) => s.length > 0 && s !== '.' && s !== '..');
  if (segmen.length === 0) throw new Error('Nama entri ZIP tidak boleh kosong');
  return segmen.join('/');
}

export interface ZipEntryMeta {
  name: string;
  crc32: number;
  size: number;
  offset: number;
  dosTime: number;
  dosDate: number;
}

interface InternalEntry extends ZipEntryMeta {
  nameBuf: Buffer;
}

async function tulisKeStream(stream: PassThrough, chunk: Buffer): Promise<void> {
  if (stream.destroyed || stream.writableEnded) {
    throw new Error('Aliran ZIP sudah ditutup sebelum selesai');
  }
  if (!stream.write(chunk)) {
    await new Promise<void>((resolve, reject) => {
      const selesai = () => {
        bersih();
        resolve();
      };
      const batal = (err?: Error) => {
        bersih();
        reject(err ?? new Error('Aliran ZIP ditutup sebelum selesai'));
      };
      const bersih = () => {
        stream.off('drain', selesai);
        stream.off('close', batal);
        stream.off('error', batal);
      };
      stream.once('drain', selesai);
      stream.once('close', batal);
      stream.once('error', batal);
    });
  }
}

function bangunLocalHeader(nameBuf: Buffer, dosTime: number, dosDate: number): Buffer {
  const header = Buffer.alloc(30 + nameBuf.length);
  header.writeUInt32LE(SIG_LOCAL_HEADER, 0);
  header.writeUInt16LE(VERSION_NEEDED, 4);
  header.writeUInt16LE(FLAG_DATA_DESCRIPTOR_UTF8, 6);
  header.writeUInt16LE(METHOD_STORE, 8);
  header.writeUInt16LE(dosTime, 10);
  header.writeUInt16LE(dosDate, 12);
  header.writeUInt32LE(0, 14); // CRC-32 ditulis di Data Descriptor
  header.writeUInt32LE(0, 18); // Compressed size ditulis di Data Descriptor
  header.writeUInt32LE(0, 22); // Uncompressed size ditulis di Data Descriptor
  header.writeUInt16LE(nameBuf.length, 26);
  header.writeUInt16LE(0, 28); // Extra field length
  nameBuf.copy(header, 30);
  return header;
}

function bangunDataDescriptor(crc32: number, size: number): Buffer {
  const dd = Buffer.alloc(16);
  dd.writeUInt32LE(SIG_DATA_DESCRIPTOR, 0);
  dd.writeUInt32LE(crc32 >>> 0, 4);
  dd.writeUInt32LE(size >>> 0, 8);
  dd.writeUInt32LE(size >>> 0, 12);
  return dd;
}

function bangunCentralHeader(e: InternalEntry): Buffer {
  const cd = Buffer.alloc(46 + e.nameBuf.length);
  cd.writeUInt32LE(SIG_CENTRAL_DIR, 0);
  cd.writeUInt16LE(VERSION_MADE_BY, 4);
  cd.writeUInt16LE(VERSION_NEEDED, 6);
  cd.writeUInt16LE(FLAG_DATA_DESCRIPTOR_UTF8, 8);
  cd.writeUInt16LE(METHOD_STORE, 10);
  cd.writeUInt16LE(e.dosTime, 12);
  cd.writeUInt16LE(e.dosDate, 14);
  cd.writeUInt32LE(e.crc32 >>> 0, 16);
  cd.writeUInt32LE(e.size >>> 0, 20);
  cd.writeUInt32LE(e.size >>> 0, 24);
  cd.writeUInt16LE(e.nameBuf.length, 28);
  cd.writeUInt16LE(0, 30); // Extra field length
  cd.writeUInt16LE(0, 32); // File comment length
  cd.writeUInt16LE(0, 34); // Disk number start
  cd.writeUInt16LE(0, 36); // Internal file attributes
  cd.writeUInt32LE(ATTR_REGULAR_FILE, 38);
  cd.writeUInt32LE(e.offset >>> 0, 42);
  e.nameBuf.copy(cd, 46);
  return cd;
}

function bangunEocd(count: number, cdSize: number, cdOffset: number): Buffer {
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(SIG_EOCD, 0);
  eocd.writeUInt16LE(0, 4); // Disk number
  eocd.writeUInt16LE(0, 6); // Disk where CD starts
  eocd.writeUInt16LE(count, 8);
  eocd.writeUInt16LE(count, 10);
  eocd.writeUInt32LE(cdSize >>> 0, 12);
  eocd.writeUInt32LE(cdOffset >>> 0, 16);
  eocd.writeUInt16LE(0, 20); // Comment length
  return eocd;
}

export class ZipStreamWriter {
  readonly stream = new PassThrough();
  private readonly entries: InternalEntry[] = [];
  private offset = 0;
  private finalized = false;

  private cekBisaTulis(): void {
    if (this.finalized) throw new Error('ZIP sudah difinalisasi');
    if (this.entries.length >= MAKS_UINT16) throw new Error('Jumlah entri ZIP melebihi batas standar 65535');
  }

  private tambahOffset(bytes: number): void {
    this.offset += bytes;
    if (this.offset > MAKS_UINT32) throw new Error('Ukuran arsip ZIP melebihi batas standar 4 GB');
  }

  /** Menulis satu entri dari `Readable` secara streaming (memori O(1)) dengan Method 0 + Data Descriptor. */
  async addStream(rawName: string, source: Readable, modDate = new Date()): Promise<ZipEntryMeta> {
    this.cekBisaTulis();
    const name = normalisasiNamaEntriZip(rawName);
    const nameBuf = Buffer.from(name, 'utf8');
    if (nameBuf.length > MAKS_UINT16) throw new Error('Nama entri ZIP terlalu panjang');
    const { dosTime, dosDate } = waktuDos(modDate);
    const entryOffset = this.offset;

    const localHeader = bangunLocalHeader(nameBuf, dosTime, dosDate);
    await tulisKeStream(this.stream, localHeader);
    this.tambahOffset(localHeader.length);

    let crc = crc32Init();
    let size = 0;
    try {
      for await (const raw of source) {
        const chunk = Buffer.isBuffer(raw) ? raw : Buffer.from(raw as Uint8Array | string);
        if (chunk.length === 0) continue;
        crc = crc32Update(crc, chunk);
        size += chunk.length;
        if (size > MAKS_UINT32) throw new Error('Ukuran satu berkas melebihi batas ZIP 4 GB');
        await tulisKeStream(this.stream, chunk);
        this.tambahOffset(chunk.length);
      }
    } catch (err) {
      if (!source.destroyed) source.destroy();
      throw err;
    }

    const finalCrc = crc32Final(crc);
    const dd = bangunDataDescriptor(finalCrc, size);
    await tulisKeStream(this.stream, dd);
    this.tambahOffset(dd.length);

    const entry: InternalEntry = { name, nameBuf, crc32: finalCrc, size, offset: entryOffset, dosTime, dosDate };
    this.entries.push(entry);
    return { name, crc32: finalCrc, size, offset: entryOffset, dosTime, dosDate };
  }

  /** Menulis satu entri dari `Buffer` atau string UTF-8 (mis. `manifest.txt`). */
  async addBuffer(rawName: string, data: Buffer | string, modDate = new Date()): Promise<ZipEntryMeta> {
    this.cekBisaTulis();
    const name = normalisasiNamaEntriZip(rawName);
    const nameBuf = Buffer.from(name, 'utf8');
    if (nameBuf.length > MAKS_UINT16) throw new Error('Nama entri ZIP terlalu panjang');
    const buf = Buffer.isBuffer(data) ? data : Buffer.from(data, 'utf8');
    if (buf.length > MAKS_UINT32) throw new Error('Ukuran satu berkas melebihi batas ZIP 4 GB');
    const { dosTime, dosDate } = waktuDos(modDate);
    const entryOffset = this.offset;

    const localHeader = bangunLocalHeader(nameBuf, dosTime, dosDate);
    await tulisKeStream(this.stream, localHeader);
    this.tambahOffset(localHeader.length);

    const finalCrc = hitungCrc32(buf);
    if (buf.length > 0) {
      await tulisKeStream(this.stream, buf);
      this.tambahOffset(buf.length);
    }

    const dd = bangunDataDescriptor(finalCrc, buf.length);
    await tulisKeStream(this.stream, dd);
    this.tambahOffset(dd.length);

    const entry: InternalEntry = { name, nameBuf, crc32: finalCrc, size: buf.length, offset: entryOffset, dosTime, dosDate };
    this.entries.push(entry);
    return { name, crc32: finalCrc, size: buf.length, offset: entryOffset, dosTime, dosDate };
  }

  /** Menulis Central Directory dan End of Central Directory, lalu menutup stream output. */
  async finalize(): Promise<void> {
    if (this.finalized) return;
    this.finalized = true;
    const cdOffset = this.offset;
    let cdSize = 0;

    for (const e of this.entries) {
      const cd = bangunCentralHeader(e);
      await tulisKeStream(this.stream, cd);
      cdSize += cd.length;
      this.tambahOffset(cd.length);
    }

    const eocd = bangunEocd(this.entries.length, cdSize, cdOffset);
    await tulisKeStream(this.stream, eocd);
    this.tambahOffset(eocd.length);
    this.stream.end();
  }

  /** Membatalkan aliran dengan galat bila terjadi kegagalan fatal sebelum selesai. */
  abort(err: Error): void {
    if (!this.stream.destroyed) this.stream.destroy(err);
  }
}
