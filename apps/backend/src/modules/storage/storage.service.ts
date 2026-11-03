import { Injectable, NotImplementedException } from '@nestjs/common';
import type { Jenjang } from '@siakad/shared-types';
import type { Request } from 'express';
import type { Prisma as JenjangPrisma } from '../../generated/jenjang';

/**
 * ANTARMUKA FINAL, ISI MENYUSUL (LP-07). Signature mengikuti API_AND_DB_LOGIC.md §4.1. Modul fitur boleh
 * menulis kode terhadap kelas ini sekarang. Implementasi R2 (S3Client, busboy, file-type) dibuat Yosua di H5.
 */
@Injectable()
export class StorageService {
  /** Terima `jenjang` sebagai argumen: event stream busboy dapat keluar dari konteks AsyncLocalStorage. */
  upload(_req: Request, _jenjang: Jenjang | 'YAYASAN', _modul: string): Promise<{ id: string }> {
    throw new NotImplementedException('StorageService belum diimplementasikan (H5)');
  }

  /** Dipanggil di dalam `$transaction` client jenjang agar atomik dengan record pemilik. */
  attachStorage(_tx: JenjangPrisma.TransactionClient, _id: string, _modul: string, _idRecord: string): Promise<void> {
    throw new NotImplementedException('StorageService belum diimplementasikan (H5)');
  }

  /** Job scheduler 02:00 WIB. Mengembalikan jumlah objek yang dihapus. */
  garbageCollect(): Promise<number> {
    throw new NotImplementedException('StorageService belum diimplementasikan (H5)');
  }
}
