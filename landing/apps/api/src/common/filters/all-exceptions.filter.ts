import { ArgumentsHost, Catch, ExceptionFilter, HttpException, HttpStatus, Logger } from '@nestjs/common';
import type { ApiFieldError, ApiResponse } from '@bintar-cms/types';
import type { Response } from 'express';

interface PrismaLikeError {
  name?: string;
  code?: string;
  message?: string;
}

function mapPrismaError(err: PrismaLikeError): { status: number; message: string } | null {
  if (!err?.name?.startsWith('PrismaClient')) return null;
  if (err.code === 'P2002') return { status: 409, message: 'Data sudah ada atau duplikat' };
  if (err.code === 'P2003') return { status: 409, message: 'Data masih digunakan oleh entri lain' };
  if (err.code === 'P2025') return { status: 404, message: 'Data tidak ditemukan' };
  if (err.code === 'P2011') return { status: 422, message: 'Field wajib tidak boleh kosong' };
  return null;
}

@Catch()
export class AllExceptionsFilter implements ExceptionFilter {
  private readonly log = new Logger(AllExceptionsFilter.name);

  catch(exception: unknown, host: ArgumentsHost): void {
    const res = host.switchToHttp().getResponse<Response>();
    let status: number = HttpStatus.INTERNAL_SERVER_ERROR;
    let message = 'Terjadi kesalahan pada server';
    let errors: ApiFieldError[] | null = null;

    const db = mapPrismaError(exception as PrismaLikeError);
    if (db) {
      ({ status, message } = db);
    } else if (exception instanceof HttpException) {
      status = exception.getStatus();
      const body = exception.getResponse() as { message?: string | ApiFieldError[]; errors?: ApiFieldError[] } | string;
      const detail = typeof body === 'string' ? body : body.message;
      if (Array.isArray(detail)) {
        message = 'Validasi gagal';
        errors = detail;
      } else {
        message = detail ?? exception.message;
        if (typeof body !== 'string' && Array.isArray(body.errors)) errors = body.errors;
      }
    } else {
      this.log.error(exception);
    }

    const payload: ApiResponse<null> = {
      success: false,
      message,
      data: null,
      meta: null,
      errors,
    };
    res.status(status).json(payload);
  }
}
