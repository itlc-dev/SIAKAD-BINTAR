import { BadRequestException, Injectable, NestMiddleware } from '@nestjs/common';
import type { NextFunction, Request, Response } from 'express';
import { JENJANG_LIST, type Jenjang } from '@siakad/shared-types';
import { tenantStorage } from '../../prisma/tenant.context';

/** Hanya memvalidasi format. Hak akses ke jenjang diperiksa JenjangScopeGuard. */
@Injectable()
export class JenjangMiddleware implements NestMiddleware {
  use(req: Request, _res: Response, next: NextFunction) {
    const header = req.header('x-jenjang');
    if (!header) return next();
    if (!JENJANG_LIST.includes(header as Jenjang)) {
      throw new BadRequestException('Header X-Jenjang tidak valid');
    }
    tenantStorage.run({ jenjang: header as Jenjang, verified: false }, next);
  }
}
