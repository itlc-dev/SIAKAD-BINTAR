import { Body, Controller, Delete, Get, HttpCode, Param, ParseUUIDPipe, Patch, Post, Query } from '@nestjs/common';
import { Aktor } from '../../common/decorators/aktor.decorator';
import { JenjangScope, Roles } from '../../common/guards/access';
import type { Aktor as AktorDb } from '../../prisma/tenant-prisma.service';
import { CreateGuruDto, ListPegawaiQueryDto, UpdateGuruDto } from './guru.dto';
import { GuruService } from './guru.service';

/** Route jenjang: wajib X-Jenjang dan hak akses ke jenjang itu. SUPER_ADMIN lolos semua @Roles(). */
@Controller('guru')
@JenjangScope()
export class GuruController {
  constructor(private readonly guru: GuruService) {}

  @Roles('ADMIN_JENJANG', 'STAF_TU') @Get()
  list(@Query() q: ListPegawaiQueryDto) {
    return this.guru.list(q);
  }

  @Roles('ADMIN_JENJANG', 'STAF_TU') @Get(':id')
  get(@Param('id', ParseUUIDPipe) id: string) {
    return this.guru.get(id);
  }

  @Roles('ADMIN_JENJANG', 'STAF_TU') @Post()
  create(@Body() dto: CreateGuruDto, @Aktor() aktor: AktorDb) {
    return this.guru.create(dto, aktor);
  }

  @Roles('ADMIN_JENJANG', 'STAF_TU') @Patch(':id')
  update(@Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateGuruDto, @Aktor() aktor: AktorDb) {
    return this.guru.update(id, dto, aktor);
  }

  @Roles('ADMIN_JENJANG', 'STAF_TU') @Delete(':id') @HttpCode(200)
  remove(@Param('id', ParseUUIDPipe) id: string, @Aktor() aktor: AktorDb) {
    return this.guru.remove(id, aktor);
  }
}
