import { DeleteObjectsCommand, S3Client } from '@aws-sdk/client-s3';
import { Upload } from '@aws-sdk/lib-storage';
import type { Readable } from 'node:stream';

/** Tempat objek berkas disimpan. Satu-satunya implementasi produksi adalah R2 (`R2Store`); tes memakai tiruan. */
export interface BerkasStore {
  readonly bucket: string;
  /** Mengalirkan `body` ke objek `key`. Melempar galat bila aliran gagal (termasuk galat yang dilempar aliran itu sendiri). */
  simpan(key: string, body: Readable, mime: string): Promise<void>;
  hapus(keys: string[]): Promise<void>;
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

/** Null bila R2 belum dikonfigurasi. Menunggu akun R2 (F0-09), aplikasi tetap hidup dan unggah dijawab 503. */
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
}
