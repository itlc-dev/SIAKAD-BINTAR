import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
  SetMetadata,
  UnauthorizedException,
  createParamDecorator,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { CmsRole, CmsUserMe, JenjangSlug } from '@bintar-cms/types';
import type { Request } from 'express';
import * as jwt from 'jsonwebtoken';

export const IS_PUBLIC_KEY = 'cms_is_public';
export const ROLES_KEY = 'cms_roles';

export const Public = () => SetMetadata(IS_PUBLIC_KEY, true);
export const Roles = (...roles: CmsRole[]) => SetMetadata(ROLES_KEY, roles);

export interface RequestWithUser extends Request {
  cmsUser?: CmsUserMe;
}

export const CurrentUser = createParamDecorator((_data: unknown, ctx: ExecutionContext): CmsUserMe => {
  const req = ctx.switchToHttp().getRequest<RequestWithUser>();
  if (!req.cmsUser) throw new UnauthorizedException('Sesi tidak ditemukan');
  return req.cmsUser;
});

@Injectable()
export class JwtAuthGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(ctx: ExecutionContext): boolean {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [ctx.getHandler(), ctx.getClass()]);
    if (isPublic) return true;

    const req = ctx.switchToHttp().getRequest<RequestWithUser>();
    const authHeader = req.headers.authorization;
    if (!authHeader?.startsWith('Bearer ')) {
      throw new UnauthorizedException('Token autentikasi wajib disertakan');
    }
    const token = authHeader.slice(7).trim();
    const secret = process.env.CMS_JWT_SECRET;
    if (!secret) throw new UnauthorizedException('Konfigurasi token tidak tersedia');

    try {
      const payload = jwt.verify(token, secret) as {
        sub: string;
        username: string;
        email: string;
        nama_lengkap: string;
        role: CmsRole;
        jenjang_slug: JenjangSlug | null;
        aktif: boolean;
      };
      req.cmsUser = {
        id: payload.sub,
        username: payload.username,
        email: payload.email,
        nama_lengkap: payload.nama_lengkap,
        role: payload.role,
        jenjang_slug: payload.jenjang_slug ?? null,
        aktif: payload.aktif,
      };
      return true;
    } catch {
      throw new UnauthorizedException('Sesi berakhir atau token tidak valid');
    }
  }
}

@Injectable()
export class RolesGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(ctx: ExecutionContext): boolean {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [ctx.getHandler(), ctx.getClass()]);
    if (isPublic) return true;

    const roles = this.reflector.getAllAndOverride<CmsRole[] | undefined>(ROLES_KEY, [
      ctx.getHandler(),
      ctx.getClass(),
    ]);
    // Fail-closed: route tanpa @Roles() atau @Public() otomatis ditolak.
    if (!roles || roles.length === 0) {
      throw new ForbiddenException('Akses tidak dikonfigurasi');
    }
    const req = ctx.switchToHttp().getRequest<RequestWithUser>();
    if (!req.cmsUser || !req.cmsUser.aktif) {
      throw new ForbiddenException('Akun tidak aktif');
    }
    if (!roles.includes(req.cmsUser.role)) {
      throw new ForbiddenException('Peran Anda tidak diizinkan mengakses fitur ini');
    }
    return true;
  }
}
