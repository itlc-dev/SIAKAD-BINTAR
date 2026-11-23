import { cpSync, existsSync, rmSync } from 'node:fs';
import { resolve } from 'node:path';

const src = resolve(import.meta.dirname, '../src/generated');
const dst = resolve(import.meta.dirname, '../dist/generated');

if (existsSync(src)) {
  rmSync(dst, { recursive: true, force: true });
  cpSync(src, dst, { recursive: true });
}
