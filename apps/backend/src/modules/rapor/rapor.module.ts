import { type MiddlewareConsumer, Module, type NestModule, RequestMethod } from '@nestjs/common';
import { alihkanVerifikasiHtml } from './alihkan-verifikasi.middleware';
import { PdfInternalController } from './pdf-internal.controller';
import { RaporController } from './rapor.controller';
import { RaporEksporService } from './rapor-ekspor.service';
import { RaporPdfService } from './rapor-pdf.service';
import { RaporService } from './rapor.service';
import { VerifikasiController } from './verifikasi.controller';

// StorageService, AuditService, dan QueueService berasal dari modul @Global; PrismaManager dari PrismaModule.
@Module({
  controllers: [RaporController, PdfInternalController, VerifikasiController],
  providers: [RaporService, RaporPdfService, RaporEksporService],
})
export class RaporModule implements NestModule {
  /** GAP-21: peramban yang membuka QR lama (alamat API) dialihkan ke halaman PUB-05. */
  configure(consumer: MiddlewareConsumer) {
    consumer.apply(alihkanVerifikasiHtml).forRoutes({ path: 'verifikasi/:token', method: RequestMethod.GET });
  }
}
