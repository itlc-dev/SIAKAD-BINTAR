// tsc hanya mengompilasi .ts, sedangkan Prisma client (engine .node/.wasm + .js) di src/generated/
// adalah hasil `pnpm prisma:generate`, bukan sumber TypeScript. Disalin manual ke dist/ setelah build.
import { cpSync, existsSync } from 'node:fs';

const pairs = [
  ['src/generated/yayasan', 'dist/generated/yayasan'],
  ['src/generated/jenjang', 'dist/generated/jenjang'],
];

for (const [from, to] of pairs) {
  if (!existsSync(from)) {
    console.error(`Lewati ${from}: belum di-generate. Jalankan "pnpm prisma:generate" dulu.`);
    continue;
  }
  cpSync(from, to, { recursive: true });
  console.log(`disalin ${from} -> ${to}`);
}
