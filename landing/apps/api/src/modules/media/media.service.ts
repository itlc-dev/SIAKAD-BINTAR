import { randomUUID } from 'node:crypto';
import { createWriteStream, unlinkSync } from 'node:fs';
import { join, basename } from 'node:path';
import { BadRequestException, Injectable, NotFoundException, PayloadTooLargeException } from '@nestjs/common';
import type { CmsUserMe, KategoriMedia, MediaItem } from '@bintar-cms/types';
import * as Busboy from 'busboy';
import type { Request } from 'express';
import { getCmsEnv } from '../../config/env';
import { PrismaService } from '../../prisma/prisma.service';
import type { MediaQueryDto } from './media.dto';

const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
const MAX_PDF_BYTES = 10 * 1024 * 1024;

function deteksiTipeMagic(buf: Buffer): { mime: string; ext: string; kategori: KategoriMedia } | null {
  if (buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
    return { mime: 'image/jpeg', ext: 'jpg', kategori: 'GAMBAR' };
  }
  if (
    buf.length >= 8 &&
    buf[0] === 0x89 &&
    buf[1] === 0x50 &&
    buf[2] === 0x4e &&
    buf[3] === 0x47 &&
    buf[4] === 0x0d &&
    buf[5] === 0x0a &&
    buf[6] === 0x1a &&
    buf[7] === 0x0a
  ) {
    return { mime: 'image/png', ext: 'png', kategori: 'GAMBAR' };
  }
  if (
    buf.length >= 12 &&
    buf.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buf.subarray(8, 12).toString('ascii') === 'WEBP'
  ) {
    return { mime: 'image/webp', ext: 'webp', kategori: 'GAMBAR' };
  }
  if (buf.length >= 5 && buf.subarray(0, 5).toString('ascii') === '%PDF-') {
    return { mime: 'application/pdf', ext: 'pdf', kategori: 'BROSUR' };
  }
  return null;
}

@Injectable()
export class MediaService {
  constructor(private readonly prisma: PrismaService) {}

  private mapRow(row: {
    id: string;
    nama_asli: string;
    nama_simpan: string;
    mime_type: string;
    ukuran_byte: number;
    kategori: string;
    url_publik: string;
    id_pengunggah: string | null;
    created_at: Date;
  }): MediaItem {
    return {
      ...row,
      kategori: row.kategori as KategoriMedia,
      created_at: row.created_at.toISOString(),
    };
  }

  async daftar(q: MediaQueryDto): Promise<{ items: MediaItem[]; total: number }> {
    const page = q.page ?? 1;
    const limit = q.limit ?? 20;
    const where: Record<string, unknown> = {};
    if (q.kategori) where.kategori = q.kategori;
    if (q.q?.trim()) {
      where.nama_asli = { contains: q.q.trim(), mode: 'insensitive' };
    }
    const [rows, total] = await Promise.all([
      this.prisma.mediaFile.findMany({
        where,
        orderBy: { created_at: 'desc' },
        skip: (page - 1) * limit,
        take: limit,
      }),
      this.prisma.mediaFile.count({ where }),
    ]);
    return { items: rows.map((r) => this.mapRow(r)), total };
  }

  async unggahDariRequest(req: Request, actor: CmsUserMe): Promise<MediaItem> {
    const env = getCmsEnv();
    const contentType = req.headers['content-type'] ?? '';
    if (!contentType.includes('multipart/form-data')) {
      throw new BadRequestException('Permintaan harus berupa multipart/form-data');
    }

    const hasil = await new Promise<{
      namaAsli: string;
      namaSimpan: string;
      mimeType: string;
      ukuranByte: number;
      kategori: KategoriMedia;
    }>((resolve, reject) => {
      const bb = Busboy.default({
        headers: req.headers,
        limits: { files: 1, fileSize: MAX_PDF_BYTES + 1024 },
      });

      let fileDitemukan = false;
      let selesaiError: Error | null = null;

      bb.on('file', (_fieldname, stream, info) => {
        if (fileDitemukan) {
          stream.resume();
          return;
        }
        fileDitemukan = true;

        const namaAsli = basename(info.filename || 'berkas').slice(0, 200);
        let headerBuf = Buffer.alloc(0);
        let terdeteksi: { mime: string; ext: string; kategori: KategoriMedia } | null = null;
        let tmpPath = '';
        let finalName = '';
        let outStream: ReturnType<typeof createWriteStream> | null = null;
        let ukuran = 0;

        const gagalkan = (err: Error) => {
          if (selesaiError) return;
          selesaiError = err;
          stream.unpipe();
          stream.resume();
          if (outStream) outStream.destroy();
          if (tmpPath) {
            try {
              unlinkSync(tmpPath);
            } catch {
              // abaikan
            }
          }
          reject(err);
        };

        stream.on('data', (chunk: Buffer) => {
          if (selesaiError) return;
          ukuran += chunk.length;

          if (!terdeteksi) {
            headerBuf = Buffer.concat([headerBuf, chunk]);
            if (headerBuf.length < 12) return;
            terdeteksi = deteksiTipeMagic(headerBuf);
            if (!terdeteksi) {
              gagalkan(new BadRequestException('Format berkas tidak didukung. Gunakan JPEG, PNG, WebP, atau PDF.'));
              return;
            }
            const batas = terdeteksi.kategori === 'GAMBAR' ? MAX_IMAGE_BYTES : MAX_PDF_BYTES;
            if (ukuran > batas) {
              gagalkan(
                new PayloadTooLargeException(
                  terdeteksi.kategori === 'GAMBAR' ? 'Ukuran gambar maksimal 5 MB' : 'Ukuran PDF maksimal 10 MB',
                ),
              );
              return;
            }
            finalName = `${randomUUID()}.${terdeteksi.ext}`;
            tmpPath = join(env.uploadDir, finalName);
            outStream = createWriteStream(tmpPath);
            outStream.on('error', (e) => gagalkan(e));
            outStream.write(headerBuf);
            headerBuf = Buffer.alloc(0);
            return;
          }

          const batas = terdeteksi.kategori === 'GAMBAR' ? MAX_IMAGE_BYTES : MAX_PDF_BYTES;
          if (ukuran > batas) {
            gagalkan(
              new PayloadTooLargeException(
                terdeteksi.kategori === 'GAMBAR' ? 'Ukuran gambar maksimal 5 MB' : 'Ukuran PDF maksimal 10 MB',
              ),
            );
            return;
          }
          outStream?.write(chunk);
        });

        stream.on('limit', () => {
          gagalkan(new PayloadTooLargeException('Ukuran berkas melebihi batas maksimal 10 MB'));
        });

        stream.on('end', () => {
          if (selesaiError) return;
          if (!terdeteksi && headerBuf.length > 0) {
            terdeteksi = deteksiTipeMagic(headerBuf);
            if (!terdeteksi) {
              gagalkan(new BadRequestException('Format berkas tidak didukung. Gunakan JPEG, PNG, WebP, atau PDF.'));
              return;
            }
            finalName = `${randomUUID()}.${terdeteksi.ext}`;
            tmpPath = join(env.uploadDir, finalName);
            outStream = createWriteStream(tmpPath);
            outStream.write(headerBuf);
          }
          if (!terdeteksi || !outStream) {
            gagalkan(new BadRequestException('Berkas kosong atau tidak valid'));
            return;
          }
          outStream.end(() => {
            if (selesaiError) return;
            resolve({
              namaAsli,
              namaSimpan: finalName,
              mimeType: terdeteksi!.mime,
              ukuranByte: ukuran,
              kategori: terdeteksi!.kategori,
            });
          });
        });

        stream.on('error', (e) => gagalkan(e));
      });

      bb.on('finish', () => {
        if (!fileDitemukan && !selesaiError) {
          reject(new BadRequestException('Tidak ada berkas yang diunggah'));
        }
      });

      bb.on('error', (e: Error) => {
        if (!selesaiError) reject(e);
      });

      req.pipe(bb);
    });

    const created = await this.prisma.mediaFile.create({
      data: {
        nama_asli: hasil.namaAsli,
        nama_simpan: hasil.namaSimpan,
        mime_type: hasil.mimeType,
        ukuran_byte: hasil.ukuranByte,
        kategori: hasil.kategori,
        url_publik: `/uploads/${hasil.namaSimpan}`,
        id_pengunggah: actor.id,
      },
    });
    return this.mapRow(created);
  }

  async hapus(id: string): Promise<void> {
    const existing = await this.prisma.mediaFile.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException('Media tidak ditemukan');
    const env = getCmsEnv();
    const aman = basename(existing.nama_simpan);
    try {
      unlinkSync(join(env.uploadDir, aman));
    } catch {
      // jika berkas di disk sudah hilang, tetap bersihkan metadata
    }
    await this.prisma.mediaFile.delete({ where: { id } });
  }
}
