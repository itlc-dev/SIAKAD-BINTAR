import { ArgumentsHost, Catch, ExceptionFilter, HttpException, HttpStatus, Logger } from '@nestjs/common';
import type { ApiFieldError, ApiResponse } from '@siakad/shared-types';
import type { Response } from 'express';

interface PrismaLikeError {
  name?: string;
  code?: string;
  message?: string;
  meta?: { code?: string; message?: string };
}

/** Kode RAISE dari PL/pgSQL: BT404, BT409, BT422, BT423. */
function fromDatabase(e: PrismaLikeError): { status: number; message: string } | null {
  // Dicek lewat name: tiap generated client punya class error sendiri, jadi instanceof tidak andal.
  if (!e.name?.startsWith('PrismaClient')) return null;
  const sqlState = e.meta?.code ?? e.message?.match(/\bBT\d{3}\b/)?.[0];
  if (sqlState?.startsWith('BT')) {
    const text = e.meta?.message ?? e.message?.match(/message: "([^"]+)"/)?.[1] ?? 'Permintaan ditolak';
    return { status: Number(sqlState.slice(2)), message: text.replace(/^ERROR: /, '') };
  }
  if (e.code === 'P2002') return { status: 409, message: 'Data sudah ada' };
  if (e.code === 'P2025') return { status: 404, message: 'Data tidak ditemukan' };
  return null;
}

@Catch()
export class AllExceptionsFilter implements ExceptionFilter {
  private readonly log = new Logger(AllExceptionsFilter.name);

  catch(exception: unknown, host: ArgumentsHost) {
    const res = host.switchToHttp().getResponse<Response>();
    let status: number = HttpStatus.INTERNAL_SERVER_ERROR;
    let message = 'Terjadi kesalahan pada server';
    let errors: ApiFieldError[] | null = null;

    const db = fromDatabase(exception as PrismaLikeError);
    if (db) {
      ({ status, message } = db);
    } else if (exception instanceof HttpException) {
      status = exception.getStatus();
      const body = exception.getResponse() as { message?: string | ApiFieldError[] } | string;
      const detail = typeof body === 'string' ? body : body.message;
      if (Array.isArray(detail)) {
        message = 'Validasi gagal';
        errors = detail;
      } else {
        message = detail ?? exception.message;
      }
    } else {
      this.log.error(exception); // Detail hanya di log, tidak dikirim ke klien
    }
    const payload: ApiResponse<null> = { success: false, message, data: null, meta: null, errors };
    res.status(status).json(payload);
  }
}
