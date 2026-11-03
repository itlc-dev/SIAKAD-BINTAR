import { AsyncLocalStorage } from 'node:async_hooks';
import type { Jenjang } from '@siakad/shared-types';

/** `verified` hanya bernilai true setelah JenjangScopeGuard memeriksa hak akses user. */
export const tenantStorage = new AsyncLocalStorage<{ jenjang: Jenjang; verified: boolean }>();
