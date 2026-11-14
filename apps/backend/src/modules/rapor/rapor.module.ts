import { Module } from '@nestjs/common';
import { PdfInternalController } from './pdf-internal.controller';
import { RaporController } from './rapor.controller';
import { RaporPdfService } from './rapor-pdf.service';
import { RaporService } from './rapor.service';
import { VerifikasiController } from './verifikasi.controller';

// StorageService dan QueueService berasal dari modul @Global (StorageModule, QueueModule); PrismaManager dari PrismaModule.
@Module({ controllers: [RaporController, PdfInternalController, VerifikasiController], providers: [RaporService, RaporPdfService] })
export class RaporModule {}
