import { HttpException, type ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { FITUR_DIKUNCI, FiturDikunciGuard } from './fitur-dikunci.guard';

const ctx = {
  getHandler: () => function handler() {},
  getClass: () => class Kelas {},
} as unknown as ExecutionContext;
const reflector = (dikunci: boolean | undefined) =>
  ({ getAllAndOverride: (k: string) => (k === FITUR_DIKUNCI ? dikunci : undefined) }) as unknown as Reflector;

describe('FiturDikunciGuard (F3-14)', () => {
  it('meloloskan route biasa', () => {
    expect(new FiturDikunciGuard(reflector(undefined)).canActivate(ctx)).toBe(true);
  });

  it('menolak route @FiturDikunci() dengan 503 FITUR_DALAM_PENGEMBANGAN', () => {
    const e = (() => { try { new FiturDikunciGuard(reflector(true)).canActivate(ctx); } catch (x) { return x; } })() as HttpException;
    expect(e).toBeInstanceOf(HttpException);
    expect(e.getStatus()).toBe(503);
    expect(e.getResponse()).toEqual({ message: 'Fitur ini sedang dalam pengembangan', kode: 'FITUR_DALAM_PENGEMBANGAN' });
  });
});
