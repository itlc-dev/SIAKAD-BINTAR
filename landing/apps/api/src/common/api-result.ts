import { CallHandler, ExecutionContext, Injectable, NestInterceptor, StreamableFile } from '@nestjs/common';
import type { ApiMeta, ApiResponse } from '@bintar-cms/types';
import { map, type Observable } from 'rxjs';

export class ApiResult<T> {
  constructor(
    readonly data: T,
    readonly message = 'OK',
    readonly meta: ApiMeta | null = null,
  ) {}
}

export const ok = <T>(data: T, message = 'OK') => new ApiResult(data, message);

export const paged = <T>(data: T[], page: number, limit: number, total: number) =>
  new ApiResult(data, 'OK', {
    page,
    limit,
    total,
    total_pages: Math.max(1, Math.ceil(total / limit)),
  });

@Injectable()
export class ResponseInterceptor implements NestInterceptor {
  intercept(_ctx: ExecutionContext, next: CallHandler): Observable<ApiResponse<unknown> | StreamableFile> {
    return next.handle().pipe(
      map((r) => {
        if (r instanceof StreamableFile) return r;
        const result = r instanceof ApiResult ? r : new ApiResult(r);
        return {
          success: true,
          message: result.message,
          data: result.data,
          meta: result.meta,
          errors: null,
        };
      }),
    );
  }
}
