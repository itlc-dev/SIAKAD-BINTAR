import { ArgumentsHost, Catch, ExceptionFilter, HttpException, HttpStatus, Logger } from '@nestjs/common';
import { KODE_GALAT_LIST, type ApiFieldError, type ApiResponse, type KodeGalat } from '@siakad/shared-types';
import type { Response } from 'express';

interface PrismaLikeError {
  name?: string;
  code?: string;
  message?: string;
  meta?: { code?: string; message?: string };
}

export interface GalatDatabase {
  status: number;
  message: string;
  /** Dicatat level error: tanda service lupa memeriksa kepemilikan atau hak (`42501`). */
  alarm?: boolean;
}

/**
 * SQLSTATE dari galat Prisma. Raw SQL (`P2010`) membawanya di `meta.code`; galat yang tidak dikenali Prisma
 * (`PrismaClientUnknownRequestError`) hanya di pesan, berbentuk `code: "23514"`. Kode RAISE PL/pgSQL `BTxxx` dicari di pesan.
 */
function sqlStateDari(e: PrismaLikeError): string | undefined {
  return e.meta?.code ?? e.message?.match(/\bBT\d{3}\b/)?.[0] ?? e.message?.match(/\bcode: "([0-9A-Z]{5})"/)?.[1];
}

/**
 * Memetakan galat database ke HTTP sesuai `CLAUDE.md` §3.1 dan `API_AND_DB_LOGIC.md` §1.1 (BUG-020).
 * Kode RAISE dari PL/pgSQL: BT403, BT404, BT409, BT422, BT423. Mengembalikan `null` bila bukan galat database yang dikenal,
 * sehingga filter menjawab 500 dan mencatat detailnya di log.
 */
export function fromDatabase(e: PrismaLikeError): GalatDatabase | null {
  // Dicek lewat name: tiap generated client punya class error sendiri, jadi instanceof tidak andal.
  if (!e?.name?.startsWith('PrismaClient')) return null;
  const sqlState = sqlStateDari(e);
  const detail = e.meta?.message ?? e.message ?? '';
  if (sqlState?.startsWith('BT')) {
    const text = e.meta?.message ?? e.message?.match(/message: "([^"]+)"/)?.[1] ?? 'Permintaan ditolak';
    return { status: Number(sqlState.slice(2)), message: text.replace(/^ERROR: /, '') };
  }
  if (sqlState === '23P01') return { status: 409, message: 'Rentang bertabrakan dengan data yang sudah ada' };
  if (sqlState === '23514') {
    return { status: 422, message: `Data tidak memenuhi aturan: ${detail.match(/constraint "([^"]+)"/)?.[1] ?? 'CHECK'}` };
  }
  // Kolom wajib dikirim NULL (mis. PATCH dengan `null` pada kolom NOT NULL): klien yang salah, bukan server error (BUG-029).
  // Prisma biasanya menolaknya lebih dulu di sisi klien (`PrismaClientValidationError: Argument `x` must not be null`),
  // sebelum database sempat menjawab 23502; keduanya dipetakan sama.
  const argNull = e.name === 'PrismaClientValidationError' ? detail.match(/Argument `([^`]+)` must not be null/)?.[1] : undefined;
  if (argNull) return { status: 422, message: `Field ${argNull} wajib diisi` };
  if (sqlState === '23502' || e.code === 'P2011') {
    const kolom = detail.match(/column "([^"]+)"/)?.[1];
    return { status: 422, message: kolom ? `Field ${kolom} wajib diisi` : 'Ada field wajib yang kosong' };
  }
  // Privilese kolom ditolak: tanda service lupa memeriksa kepemilikan, jadi dicatat level error.
  if (sqlState === '42501' || detail.includes('row-level security')) {
    return { status: 403, message: 'Anda tidak berhak mengubah data ini', alarm: true };
  }
  // Sampai di sini berarti denganRetry sudah habis.
  if (e.code === 'P2034' || sqlState === '40001' || sqlState === '40P01') {
    return { status: 409, message: 'Data sedang diproses pengguna lain, silakan coba lagi' };
  }
  if (sqlState === '55P03') {
    return { status: 409, message: 'Data sedang dikunci pengguna lain, silakan coba lagi' };
  }
  if (sqlState === '57014') return { status: 503, message: 'Permintaan terlalu lama, coba lagi' };
  if (e.code === 'P2002' || sqlState === '23505') return { status: 409, message: 'Data sudah ada' };
  if (e.code === 'P2003' || sqlState === '23503') return { status: 409, message: 'Data masih dipakai data lain' };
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
    let kode: KodeGalat | undefined;

    const db = fromDatabase(exception as PrismaLikeError);
    if (db) {
      ({ status, message } = db);
      if (db.alarm) this.log.error(exception);
    } else if (exception instanceof HttpException) {
      status = exception.getStatus();
      const body = exception.getResponse() as { message?: string | ApiFieldError[]; kode?: string; errors?: ApiFieldError[] } | string;
      const detail = typeof body === 'string' ? body : body.message;
      // Kode mesin (Tahap 2): hanya nilai dari KODE_GALAT_LIST yang diteruskan ke klien.
      if (typeof body !== 'string' && KODE_GALAT_LIST.includes(body.kode as KodeGalat)) kode = body.kode as KodeGalat;
      if (Array.isArray(detail)) {
        message = 'Validasi gagal';
        errors = detail;
      } else {
        message = detail ?? exception.message;
        // Galat per sel dengan pesan sendiri, mis. 409 grid nilai: `new ConflictException({ message, errors })` (API §6.3).
        if (typeof body !== 'string' && Array.isArray(body.errors)) errors = body.errors;
      }
    } else {
      this.log.error(exception); // Detail hanya di log, tidak dikirim ke klien
    }
    const payload: ApiResponse<null> = { success: false, message, data: null, meta: null, errors, ...(kode ? { kode } : {}) };
    res.status(status).json(payload);
  }
}
