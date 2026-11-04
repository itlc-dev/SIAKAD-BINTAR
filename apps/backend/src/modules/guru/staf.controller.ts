import { Body, Controller, Delete, Get, HttpCode, Param, ParseUUIDPipe, Patch, Post, Query } from '@nestjs/common';
import { Aktor } from '../../common/decorators/aktor.decorator';
import { JenjangScope, Roles } from '../../common/guards/access';
import type { Aktor as AktorDb } from '../../prisma/tenant-prisma.service';
import { ListPegawaiQueryDto } from './guru.dto';
import { CreateStafDto, UpdateStafDto } from './staf.dto';
import { StafService } from './staf.service';

/** Route jenjang: wajib X-Jenjang dan hak akses ke jenjang itu. */
@Controller('staf')
@JenjangScope()
export class StafController {
  constructor(private readonly staf: StafService) {}

  @Roles('ADMIN_JENJANG', 'STAF_TU') @Get()
  list(@Query() q: ListPegawaiQueryDto) {
    return this.staf.list(q);
  }

  @Roles('ADMIN_JENJANG', 'STAF_TU') @Get(':id')
  get(@Param('id', ParseUUIDPipe) id: string) {
    return this.staf.get(id);
  }

  @Roles('ADMIN_JENJANG', 'STAF_TU') @Post()
  create(@Body() dto: CreateStafDto, @Aktor() aktor: AktorDb) {
    return this.staf.create(dto, aktor);
  }

  @Roles('ADMIN_JENJANG', 'STAF_TU') @Patch(':id')
  update(@Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateStafDto, @Aktor() aktor: AktorDb) {
    return this.staf.update(id, dto, aktor);
  }

  @Roles('ADMIN_JENJANG', 'STAF_TU') @Delete(':id') @HttpCode(200)
  remove(@Param('id', ParseUUIDPipe) id: string, @Aktor() aktor: AktorDb) {
    return this.staf.remove(id, aktor);
  }
}
