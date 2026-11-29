import type { Readable, Writable } from 'node:stream';

/**
 * Tabel IEEE 802.3 CRC-32 standar (polinomial terbalik 0xEDB88320).
 * Dipakai untuk aliran ZIP murni Node.js tanpa dependensi eksternal (USL-020: PDF disimpan tanpa kompresi ulang, metode STORE = 0).
 */
const TABEL_CRC32 = (() => {
  const t = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let k = 0; k < 8; k++) c = (c & 1) !== 0 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[i] = c >>> 0;
  }
  return t;
})();

/** Memperbarui nilai CRC-32 secara bertahap per potongan buffer (streaming). */
export function perbaruiCrc32(crc: number, buf: Uint8Array): number {
  let c = (crc ^ 0xffffffff) >>> 0;
  for (let i = 0; i < buf.length; i++) c = TABEL_CRC32[(c ^ buf[i]!) & 0xff]! ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

/** Waktu MS-DOS (2 byte waktu + 2 byte tanggal) untuk header ZIP standar. */
function waktuDos(tgl: Date): { jam: number; hari: number } {
  const thn = Math.min(2107, Math.max(1980, tgl.getUTCFullYear()));
  const jam = ((tgl.getUTCHours() & 0x1f) << 11) | ((tgl.getUTCMinutes() & 0x3f) << 5) | ((tgl.getUTCSeconds() >>> 1) & 0x1f);
  const hari = (((thn - 1980) & 0x7f) << 9) | (((tgl.getUTCMonth() + 1) & 0x0f) << 5) | (tgl.getUTCDate() & 0x1f);
  return { jam, hari };
}

interface CatatanEntri {
  namaBuf: Buffer;
  crc32: number;
  ukuran: number;
  offsetHeader: number;
  flags: number;
  jam: number;
  hari: number;
}

/** Menulis buffer ke stream tujuan dengan menghormati backpressure (`drain`). */
function tulisTunggu(out: Writable, buf: Buffer): Promise<void> {
  if (out.destroyed) return Promise.reject(new Error('Aliran ZIP dihentikan oleh klien'));
  if (out.write(buf)) return Promise.resolve();
  return new Promise((resolve, reject) => {
    const bersih = () => {
      out.off('drain', onDrain);
      out.off('error', onErr);
      out.off('close', onClose);
    };
    const onDrain = () => { bersih(); resolve(); };
    const onErr = (e: Error) => { bersih(); reject(e); };
    const onClose = () => { bersih(); reject(new Error('Aliran ZIP ditutup sebelum selesai')); };
    out.once('drain', onDrain);
    out.once('error', onErr);
    out.once('close', onClose);
  });
}

/**
 * Penulis ZIP streaming metode STORE (metode 0, tanpa kompresi ulang) sesuai APPNOTE 6.3.x:
 * - Tidak memakai berkas sementara di disk dan tidak menampung seluruh PDF di RAM.
 * - Memakai flag UTF-8 (bit 11 = 0x0800) dan Data Descriptor (bit 3 = 0x0008) untuk entri stream.
 * - Cocok untuk berkas PDF yang sudah terkompresi secara internal (USL-020 butir 4).
 */
export class ZipStreamWriter {
  private readonly entri: CatatanEntri[] = [];
  private offset = 0;

  constructor(private readonly out: Writable, private readonly sekarang: () => Date = () => new Date()) {}

  private async tulis(buf: Buffer): Promise<void> {
    await tulisTunggu(this.out, buf);
    this.offset += buf.length;
  }

  /** Menambahkan entri kecil dari Buffer (mis. `_MANIFEST.csv`, `_RINGKASAN.txt`). */
  async tambahBuffer(nama: string, isi: Buffer): Promise<void> {
    const namaBuf = Buffer.from(nama, 'utf8');
    const crc = perbaruiCrc32(0, isi);
    const { jam, hari } = waktuDos(this.sekarang());
    const flags = 0x0800; // UTF-8 filename
    const offsetHeader = this.offset;

    const lfh = Buffer.alloc(30);
    lfh.writeUInt32LE(0x04034b50, 0); // Local File Header signature
    lfh.writeUInt16LE(20, 4); // version needed (2.0)
    lfh.writeUInt16LE(flags, 6);
    lfh.writeUInt16LE(0, 8); // compression method: STORE
    lfh.writeUInt16LE(jam, 10);
    lfh.writeUInt16LE(hari, 12);
    lfh.writeUInt32LE(crc, 14);
    lfh.writeUInt32LE(isi.length, 18);
    lfh.writeUInt32LE(isi.length, 22);
    lfh.writeUInt16LE(namaBuf.length, 26);
    lfh.writeUInt16LE(0, 28); // extra field length

    await this.tulis(lfh);
    await this.tulis(namaBuf);
    if (isi.length > 0) await this.tulis(isi);

    this.entri.push({ namaBuf, crc32: crc, ukuran: isi.length, offsetHeader, flags, jam, hari });
  }

  /** Menambahkan entri dari Readable stream (PDF dari disk): O(1) RAM, memakai Data Descriptor (bit 3). */
  async tambahStream(nama: string, sumber: Readable): Promise<{ crc32: number; ukuran: number }> {
    const namaBuf = Buffer.from(nama, 'utf8');
    const { jam, hari } = waktuDos(this.sekarang());
    const flags = 0x0808; // UTF-8 (bit 11) + Data Descriptor (bit 3)
    const offsetHeader = this.offset;

    const lfh = Buffer.alloc(30);
    lfh.writeUInt32LE(0x04034b50, 0);
    lfh.writeUInt16LE(20, 4);
    lfh.writeUInt16LE(flags, 6);
    lfh.writeUInt16LE(0, 8); // STORE
    lfh.writeUInt16LE(jam, 10);
    lfh.writeUInt16LE(hari, 12);
    lfh.writeUInt32LE(0, 14); // CRC-32 di Data Descriptor
    lfh.writeUInt32LE(0, 18); // compressed size di Data Descriptor
    lfh.writeUInt32LE(0, 22); // uncompressed size di Data Descriptor
    lfh.writeUInt16LE(namaBuf.length, 26);
    lfh.writeUInt16LE(0, 28);

    await this.tulis(lfh);
    await this.tulis(namaBuf);

    let crc = 0;
    let ukuran = 0;
    for await (const potong of sumber) {
      const b = Buffer.isBuffer(potong) ? potong : Buffer.from(potong as Uint8Array);
      if (b.length === 0) continue;
      crc = perbaruiCrc32(crc, b);
      ukuran += b.length;
      await this.tulis(b);
    }

    const dd = Buffer.alloc(16);
    dd.writeUInt32LE(0x08074b50, 0); // Data Descriptor signature
    dd.writeUInt32LE(crc, 4);
    dd.writeUInt32LE(ukuran, 8);
    dd.writeUInt32LE(ukuran, 12);
    await this.tulis(dd);

    this.entri.push({ namaBuf, crc32: crc, ukuran, offsetHeader, flags, jam, hari });
    return { crc32: crc, ukuran };
  }

  /** Menulis Central Directory dan End of Central Directory, lalu menutup stream tujuan. */
  async selesai(): Promise<void> {
    const cdOffset = this.offset;
    for (const e of this.entri) {
      const cdh = Buffer.alloc(46);
      cdh.writeUInt32LE(0x02014b50, 0); // Central Directory File Header signature
      cdh.writeUInt16LE(20, 4); // version made by
      cdh.writeUInt16LE(20, 6); // version needed
      cdh.writeUInt16LE(e.flags, 8);
      cdh.writeUInt16LE(0, 10); // STORE
      cdh.writeUInt16LE(e.jam, 12);
      cdh.writeUInt16LE(e.hari, 14);
      cdh.writeUInt32LE(e.crc32, 16);
      cdh.writeUInt32LE(e.ukuran, 20);
      cdh.writeUInt32LE(e.ukuran, 24);
      cdh.writeUInt16LE(e.namaBuf.length, 28);
      cdh.writeUInt16LE(0, 30); // extra length
      cdh.writeUInt16LE(0, 32); // comment length
      cdh.writeUInt16LE(0, 34); // disk number start
      cdh.writeUInt16LE(0, 36); // internal attrs
      cdh.writeUInt32LE(0, 38); // external attrs
      cdh.writeUInt32LE(e.offsetHeader, 42);
      await this.tulis(cdh);
      await this.tulis(e.namaBuf);
    }
    const cdSize = this.offset - cdOffset;

    const eocd = Buffer.alloc(22);
    eocd.writeUInt32LE(0x06054b50, 0); // End of Central Directory signature
    eocd.writeUInt16LE(0, 4); // disk number
    eocd.writeUInt16LE(0, 6); // CD start disk
    eocd.writeUInt16LE(this.entri.length, 8);
    eocd.writeUInt16LE(this.entri.length, 10);
    eocd.writeUInt32LE(cdSize, 12);
    eocd.writeUInt32LE(cdOffset, 16);
    eocd.writeUInt16LE(0, 20); // comment length
    await this.tulis(eocd);
    this.out.end();
  }
}
