import { Controller, Headers, HttpCode, Param, ParseUUIDPipe, Put, Req, ServiceUnavailableException, UnauthorizedException } from '@nestjs/common';
import { ApiExcludeController } from '@nestjs/swagger';
import type { Request } from 'express';
import { timingSafeEqual } from 'node:crypto';
import { Public } from '../../common/guards/access';
import { RaporPdfService } from './rapor-pdf.service';

/** Membandingkan token tanpa membocorkan panjang atau isi lewat waktu respons. */
export function tokenInternalSah(diterima: string | undefined, harapan: string | undefined): boolean {
  if (!harapan || !diterima) return false;
  const a = Buffer.from(diterima);
  const b = Buffer.from(harapan);
  return a.length === b.length && timingSafeEqual(a, b);
}

/**
 * Endpoint internal untuk pdf-worker (USL-018 dampak 2): worker tanpa akses DB mengirim PDF hasil render ke sini. Bukan bagian API publik
 * dan tidak muncul di Swagger. Bukan route jenjang (tanpa JWT dan X-Jenjang): satu-satunya pengaman adalah token bersama
 * `PDF_WORKER_TOKEN` di header `X-Internal-Token`, dan objek tujuan harus PENDING (id_storage hanya diketahui backend dan antrean).
 * Tanpa token terkonfigurasi, endpoint menjawab 503 (aman bawaan: tertutup).
 */
@ApiExcludeController()
@Controller('internal/pdf')
export class PdfInternalController {
  constructor(private readonly pdf: RaporPdfService) {}

  @Public()
  @Put(':id_storage')
  @HttpCode(200)
  terima(@Param('id_storage', ParseUUIDPipe) idStorage: string, @Headers('x-internal-token') token: string | undefined, @Req() req: Request) {
    const harapan = process.env.PDF_WORKER_TOKEN?.trim();
    if (!harapan) throw new ServiceUnavailableException('PDF_WORKER_TOKEN belum diisi: penerimaan PDF dari worker ditutup');
    if (!tokenInternalSah(token, harapan)) throw new UnauthorizedException('Token internal tidak sah');
    return this.pdf.terimaPdf(idStorage, req);
  }
}
