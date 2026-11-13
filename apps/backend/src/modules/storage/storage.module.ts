import { Global, Module } from '@nestjs/common';
import { BERKAS_STORE, bacaKonfigDisk, bacaKonfigR2, DiskStore, R2Store } from './berkas-store';
import { StorageService } from './storage.service';

@Global()
@Module({
  providers: [
    // USL-018: BERKAS_DIR terisi = disk VPS 2. Bila kosong, R2 (R2_*) bila ada; keduanya kosong = null: aplikasi tetap hidup,
    // unggah dijawab 503.
    {
      provide: BERKAS_STORE,
      useFactory: () => {
        const dir = bacaKonfigDisk(process.env);
        if (dir) return new DiskStore(dir);
        const cfg = bacaKonfigR2(process.env);
        return cfg ? new R2Store(cfg) : null;
      },
    },
    StorageService,
  ],
  exports: [StorageService],
})
export class StorageModule {}
