import { DeleteObjectsCommand, GetObjectCommand, S3Client } from '@aws-sdk/client-s3';
import { Upload } from '@aws-sdk/lib-storage';
import { createReadStream, createWriteStream } from 'node:fs';
import { mkdir, rename, rm, stat } from 'node:fs/promises';
import { dirname, resolve, sep } from 'node:path';
import type { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';

/**
 * Tempat objek berkas disimpan. Implementasi: `DiskStore` (disk VPS 2, USL-018, dipilih bila `BERKAS_DIR` terisi) dan `R2Store`
 * (cadangan bila `R2_*` terisi); tes memakai tiruan.
 */
export interface BerkasStore {
  readonly bucket: string;
  /** Mengalirkan `body` ke objek `key`. Melempar galat bila aliran gagal (termasuk galat yang dilempar aliran itu sendiri). */
  simpan(key: string, body: Readable, mime: string): Promise<void>;
  hapus(keys: string[]): Promise<void>;
  /** Membuka objek `key` untuk dibaca. Melempar `BerkasHilangError` bila objek tidak ada. */
  baca(key: string): Promise<Readable>;
}

/** Objek ada di `storage_objects` tetapi tidak ada di penyimpanan. */
export class BerkasHilangError extends Error {
  constructor(key: string) {
    super(`Objek berkas tidak ditemukan di penyimpanan: ${key}`);
    this.name = 'BerkasHilangError';
  }
}

export const BERKAS_STORE = Symbol('BERKAS_STORE');

export interface KonfigR2 {
  accountId: string;
  accessKeyId: string;
  secretAccessKey: string;
  bucket: string;
  /** Mengganti alamat bawaan R2. Dipakai untuk uji dengan penyimpanan kompatibel S3 (mis. MinIO); kosong di produksi. */
  endpoint?: string;
}

/** Null bila R2 belum dikonfigurasi (cadangan USL-018; disk memakai BERKAS_DIR). Aplikasi tetap hidup dan unggah dijawab 503. */
export function bacaKonfigR2(env: NodeJS.ProcessEnv): KonfigR2 | null {
  const accountId = env.R2_ACCOUNT_ID?.trim();
  const accessKeyId = env.R2_ACCESS_KEY_ID?.trim();
  const secretAccessKey = env.R2_SECRET_ACCESS_KEY?.trim();
  const bucket = env.R2_BUCKET_NAME?.trim();
  if (!accountId || !accessKeyId || !secretAccessKey || !bucket) return null;
  return { accountId, accessKeyId, secretAccessKey, bucket, endpoint: env.R2_ENDPOINT?.trim() || undefined };
}

export class R2Store implements BerkasStore {
  readonly bucket: string;
  private readonly s3: S3Client;

  constructor(cfg: KonfigR2) {
    this.bucket = cfg.bucket;
    this.s3 = new S3Client({
      region: 'auto',
      endpoint: cfg.endpoint ?? `https://${cfg.accountId}.r2.cloudflarestorage.com`,
      // R2 memakai alamat virtual-host; penyimpanan lokal kompatibel S3 membutuhkan alamat berbasis path.
      forcePathStyle: !!cfg.endpoint,
      credentials: { accessKeyId: cfg.accessKeyId, secretAccessKey: cfg.secretAccessKey },
      // Checksum bawaan AWS SDK v3 belum didukung penuh oleh R2.
      requestChecksumCalculation: 'WHEN_REQUIRED',
      responseChecksumValidation: 'WHEN_REQUIRED',
    });
  }

  async simpan(key: string, body: Readable, mime: string): Promise<void> {
    await new Upload({
      client: this.s3,
      params: { Bucket: this.bucket, Key: key, Body: body, ContentType: mime },
      queueSize: 2,
      partSize: 5 * 1024 * 1024,
      leavePartsOnError: false,
    }).done();
  }

  async hapus(keys: string[]): Promise<void> {
    if (!keys.length) return;
    const hasil = await this.s3.send(new DeleteObjectsCommand({ Bucket: this.bucket, Delete: { Objects: keys.map((Key) => ({ Key })), Quiet: true } }));
    if (hasil.Errors?.length) throw new Error(`R2 gagal menghapus ${hasil.Errors.length} objek: ${hasil.Errors[0]?.Message ?? ''}`);
  }

  async baca(key: string): Promise<Readable> {
    try {
      const hasil = await this.s3.send(new GetObjectCommand({ Bucket: this.bucket, Key: key }));
      return hasil.Body as Readable;
    } catch (err) {
      if ((err as { name?: string }).name === 'NoSuchKey') throw new BerkasHilangError(key);
      throw err;
    }
  }
}

/** Folder berkas di disk (USL-018). Kosong = belum dikonfigurasi. Path relatif dihitung dari direktori kerja proses. */
export function bacaKonfigDisk(env: NodeJS.ProcessEnv): string | null {
  const dir = env.BERKAS_DIR?.trim();
  return dir ? resolve(dir) : null;
}

/**
 * Berkas aplikasi di disk VPS 2 (USL-018). Kunci objek sama dengan kunci R2 (`<jenjang>/<modul>/<tahun>/<uuid>`), menjadi path di bawah
 * `dir`. Penulisan atomik: ke berkas sementara `<kunci>.tmp-<pid>`, lalu `rename`, jadi pembaca tidak pernah melihat berkas setengah jadi
 * dan unggahan gagal tidak meninggalkan objek utuh. Kunci dijaga dari path traversal.
 */
export class DiskStore implements BerkasStore {
  readonly bucket = 'disk';
  private readonly dir: string;

  constructor(dir: string) {
    this.dir = resolve(dir);
  }

  private lokasi(key: string): string {
    const p = resolve(this.dir, key);
    if (p !== this.dir && !p.startsWith(this.dir + sep)) throw new Error(`Kunci berkas di luar folder penyimpanan: ${key}`);
    return p;
  }

  async simpan(key: string, body: Readable, _mime: string): Promise<void> {
    const tujuan = this.lokasi(key);
    const sementara = `${tujuan}.tmp-${process.pid}`;
    await mkdir(dirname(tujuan), { recursive: true });
    try {
      await pipeline(body, createWriteStream(sementara, { flags: 'wx' }));
      await rename(sementara, tujuan);
    } catch (err) {
      await rm(sementara, { force: true });
      throw err;
    }
  }

  async hapus(keys: string[]): Promise<void> {
    for (const k of keys) await rm(this.lokasi(k), { force: true });
  }

  async baca(key: string): Promise<Readable> {
    const p = this.lokasi(key);
    try {
      if (!(await stat(p)).isFile()) throw new BerkasHilangError(key);
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code === 'ENOENT') throw new BerkasHilangError(key);
      throw err;
    }
    return createReadStream(p);
  }
}

