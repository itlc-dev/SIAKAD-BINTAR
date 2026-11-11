import { Module } from '@nestjs/common';
import { ArsipController } from './arsip.controller';
import { ArsipService } from './arsip.service';

// StorageService berasal dari StorageModule (global, L1).
@Module({ controllers: [ArsipController], providers: [ArsipService] })
export class ArsipModule {}
