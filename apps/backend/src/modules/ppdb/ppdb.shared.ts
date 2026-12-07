import { BadRequestException, HttpException, HttpStatus, ServiceUnavailableException } from '@nestjs/common';
import type { PersyaratanPpdb } from '@siakad/shared-types';
import type { Prisma } from '../../generated/yayasan';
import type { PrismaManager } from '../../prisma/prisma-manager.service';
import type { Aktor } from '../../prisma/tenant-prisma.service';

export type TxYayasan = Prisma.TransactionClient;

/** `YYYY-MM-DD` menjadi `Date` tengah malam UTC (kolom DATE tidak bergeser zona waktu). Null bila tidak ada di kalender. */
export function parseTanggal(s: string): Date | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
  if (!m) return null;
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const dt = new Date(Date.UTC(y, mo - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === mo - 1 && dt.getUTCDate() === d ? dt : null;
}

export const keTanggal = (d: Date): string => d.toISOString().slice(0, 10);

/** Tanggal kalender hari ini di WIB (UTC+7) sebagai `Date` tengah malam UTC. Periode dibuka berdasarkan hari WIB, bukan UTC. */
export function hariIniWib(sekarang: number = Date.now()): Date {
  return parseTanggal(keTanggal(new Date(sekarang + 7 * 3600_000)))!;
}

/** Galat unik Prisma (P2002) dari model, atau 23505 dari raw SQL (P2010). */
export function bentrokUnik(e: unknown): boolean {
  const x = e as { code?: string; meta?: { code?: string } };
  return x?.code === 'P2002' || (x?.code === 'P2010' && x.meta?.code === '23505');
}

/** `ppdb_periode.persyaratan` adalah JSONB bebas di database; pembacaan defensif supaya baris dari jalur lain tidak merusak respons. */
export function bacaPersyaratan(json: unknown): PersyaratanPpdb[] {
  if (!Array.isArray(json)) return [];
  return json.flatMap((x): PersyaratanPpdb[] => {
    const o = x as Partial<PersyaratanPpdb> | null;
    return o && typeof o.jenis_berkas === 'string' && typeof o.nama === 'string'
      ? [{ jenis_berkas: o.jenis_berkas, nama: o.nama, wajib: o.wajib === true }]
      : [];
  });
}

export function pastikanJenisUnik(daftar: { jenis_berkas: string }[]): void {
  const jenis = daftar.map((p) => p.jenis_berkas);
  if (new Set(jenis).size !== jenis.length) throw new BadRequestException('jenis_berkas pada persyaratan tidak boleh kembar');
}

/** Kunci NIK (D29) hanya dari environment server. Tanpa keduanya, NIK tidak boleh diproses sama sekali. */
export function kunciNik(env: NodeJS.ProcessEnv = process.env): { enkripsi: string; hmac: string } {
  const enkripsi = env.NIK_ENCRYPTION_KEY?.trim();
  const hmac = env.NIK_HMAC_KEY?.trim();
  if (!enkripsi || !hmac) throw new ServiceUnavailableException('Penyimpanan NIK belum dikonfigurasi (NIK_ENCRYPTION_KEY, NIK_HMAC_KEY)');
  return { enkripsi, hmac };
}

export function terlaluBanyak(): HttpException {
  return new HttpException('Terlalu banyak percobaan. Coba lagi beberapa saat lagi', HttpStatus.TOO_MANY_REQUESTS);
}

/**
 * Transaksi client yayasan dengan identitas aktor (`app.actor_*`, lokal transaksi) agar trigger audit dan fungsi SQL
 * membaca aktor yang benar. `TenantPrisma.transaksi` hanya untuk client jenjang. Tanpa aktor = pendaftar publik.
 */
export function transaksiYayasan<T>(prisma: PrismaManager, aktor: Aktor | null, fn: (tx: TxYayasan) => Promise<T>): Promise<T> {
  return prisma.yayasan.$transaction(async (tx) => {
    if (aktor) {
      await tx.$executeRaw`SELECT set_config('app.actor_id', ${aktor.id}, true),
                                  set_config('app.actor_roles', ${aktor.roles.join(',')}, true),
                                  set_config('app.actor_ip', ${aktor.ip ?? ''}, true)`;
    }
    return fn(tx);
  }, { maxWait: 10_000 });
}
