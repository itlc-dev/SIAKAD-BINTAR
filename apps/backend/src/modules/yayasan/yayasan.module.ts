import { Module } from '@nestjs/common';
import { YayasanController } from './yayasan.controller';
import { YayasanService } from './yayasan.service';

@Module({
  controllers: [YayasanController],
  providers: [YayasanService],
})
export class YayasanModule {}
