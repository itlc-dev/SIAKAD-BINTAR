import { Global, Module } from '@nestjs/common';
import { BERKAS_STORE, bacaKonfigR2, R2Store } from './berkas-store';
import { StorageService } from './storage.service';

@Global()
@Module({
  providers: [
    // Null bila R2_* belum diisi (menunggu akun R2, F0-09): aplikasi tetap hidup, unggah dijawab 503.
    { provide: BERKAS_STORE, useFactory: () => { const cfg = bacaKonfigR2(process.env); return cfg ? new R2Store(cfg) : null; } },
    StorageService,
  ],
  exports: [StorageService],
})
export class StorageModule {}
