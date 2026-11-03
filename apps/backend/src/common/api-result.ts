import { CallHandler, ExecutionContext, Injectable, NestInterceptor } from '@nestjs/common';
import type { ApiMeta, ApiResponse } from '@siakad/shared-types';
import { map, type Observable } from 'rxjs';

export class ApiResult<T> {
  constructor(readonly data: T, readonly message = 'OK', readonly meta: ApiMeta | null = null) {}
}
export const ok = <T>(data: T, message?: string) => new ApiResult(data, message);
export const paged = <T>(data: T[], page: number, limit: number, total: number) =>
  new ApiResult(data, 'OK', { page, limit, total, total_pages: Math.ceil(total / limit) });

@Injectable()
export class ResponseInterceptor implements NestInterceptor {
  intercept(_ctx: ExecutionContext, next: CallHandler): Observable<ApiResponse<unknown>> {
    return next.handle().pipe(map((r) => {
      const result = r instanceof ApiResult ? r : new ApiResult(r);
      return { success: true, message: result.message, data: result.data, meta: result.meta, errors: null };
    }));
  }
}
