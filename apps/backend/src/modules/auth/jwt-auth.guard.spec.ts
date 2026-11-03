import { UnauthorizedException, type ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { JwtAuthGuard } from './jwt-auth.guard';

const ctx = {
  getHandler: () => function handler() {},
  getClass: () => class Kelas {},
} as unknown as ExecutionContext;

describe('JwtAuthGuard (kerangka fail-closed)', () => {
  it('meloloskan route @Public()', () => {
    const reflector = { getAllAndOverride: () => true } as unknown as Reflector;
    expect(new JwtAuthGuard(reflector).canActivate(ctx)).toBe(true);
  });

  it('menolak route lain selama AuthModule belum ada', () => {
    const reflector = { getAllAndOverride: () => undefined } as unknown as Reflector;
    expect(() => new JwtAuthGuard(reflector).canActivate(ctx)).toThrow(UnauthorizedException);
  });
});
