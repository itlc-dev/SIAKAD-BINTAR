import { HttpException } from '@nestjs/common';
import type { HasilAksiRapor, HasilAksiRaporSiswa } from '@siakad/shared-types';

/**
 * Memetakan galat fungsi SQL (`RAISE EXCEPTION ... USING ERRCODE = 'BT4xx'`) yang dilempar Prisma menjadi status dan pesan, untuk aksi
 * massal (ajukan, kembalikan, setujui) yang harus melanjutkan ke siswa berikutnya alih-alih menghentikan seluruh permintaan.
 * Aturan sama dengan AllExceptionsFilter (CLAUDE.md §3.1). Galat yang tidak dikenali mengembalikan null: pemanggil melemparnya lagi.
 */
interface GalatPrismaLike {
  name?: string;
  code?: string;
  message?: string;
  meta?: { code?: string; message?: string };
}

export interface GalatDbDipetakan {
  status: number;
  pesan: string;
}

export function petakanGalatDb(e: unknown): GalatDbDipetakan | null {
  const x = e as GalatPrismaLike | null;
  if (!x || typeof x !== 'object') return null;
  // HttpException Nest membawa status sendiri; hanya galat Prisma yang dipetakan di sini.
  if (!x.name?.startsWith('PrismaClient')) return null;
  const sqlState = x.meta?.code ?? x.message?.match(/\bBT\d{3}\b/)?.[0];
  if (sqlState?.startsWith('BT')) {
    const teks = x.meta?.message ?? x.message?.match(/message: "([^"]+)"/)?.[1] ?? 'Permintaan ditolak';
    return { status: Number(sqlState.slice(2)), pesan: teks.replace(/^ERROR: /, '') };
  }
  if (sqlState === '42501') return { status: 403, pesan: 'Anda tidak berhak melakukan ini' };
  return null;
}

/**
 * Menjalankan `aksi` per siswa, masing-masing dalam transaksinya sendiri (pemanggil membuka transaksi di dalam `aksi`). Galat database
 * terpetakan (BT4xx, 42501) dan HttpException dicatat sebagai hasil gagal siswa itu; galat lain (koneksi putus, bug) dilempar karena
 * bukan kesalahan data siswa. Id ganda dalam satu permintaan diproses sekali.
 */
export async function jalankanPerSiswa(idSiswa: string[], aksi: (id: string) => Promise<void>): Promise<HasilAksiRapor> {
  const hasil: HasilAksiRaporSiswa[] = [];
  for (const id of new Set(idSiswa)) {
    try {
      await aksi(id);
      hasil.push({ id_siswa: id, berhasil: true, pesan: null, status: null });
    } catch (e) {
      if (e instanceof HttpException) {
        hasil.push({ id_siswa: id, berhasil: false, pesan: e.message, status: e.getStatus() });
        continue;
      }
      const g = petakanGalatDb(e);
      if (!g) throw e;
      hasil.push({ id_siswa: id, berhasil: false, pesan: g.pesan, status: g.status });
    }
  }
  const berhasil = hasil.filter((h) => h.berhasil).length;
  return { berhasil, gagal: hasil.length - berhasil, hasil };
}
