import { NestFactory } from '@nestjs/core';
import { AppModule } from '../app.module';
import { PublikasiService } from '../modules/publikasi/publikasi.service';

async function run() {
  const app = await NestFactory.createApplicationContext(AppModule, { logger: ['error', 'warn'] });
  try {
    const pub = app.get(PublikasiService);
    const hasil = await pub.build();
    console.log(`Publikasi statis selesai: ${hasil.jumlah_halaman} halaman dalam ${hasil.durasi_ms} ms`);
  } finally {
    await app.close();
  }
}

void run().catch((err) => {
  console.error(err);
  process.exit(1);
});
