import { Controller, Get, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Roles } from '../../common/guards/access';
import { SKEMA_BEARER } from '../../common/swagger';
import { ListAuditLogQueryDto } from './audit.dto';
import { AuditService } from './audit.service';

/** Route yayasan (tanpa @JenjangScope): baca audit_log berpaginasi, DEVELOPER, SUPER_ADMIN, dan YAYASAN (API_AND_DB_LOGIC.md §1.2, BUG-075, PRM-01 / K-02). */
@ApiTags('audit-log')
@ApiBearerAuth(SKEMA_BEARER)
@Controller('audit-log')
export class AuditController {
  constructor(private readonly audit: AuditService) {}

  @ApiOperation({
    summary: 'Daftar audit log (paginasi)',
    description: 'SQL: schema_yayasan.audit_log (+ users). DEVELOPER, SUPER_ADMIN, dan YAYASAN, baca saja, urut terbaru dulu. Filter: modul, aksi, tabel_target, id_user, dari, sampai.',
  })
  @Roles('DEVELOPER', 'SUPER_ADMIN', 'YAYASAN')
  @Get()
  daftar(@Query() q: ListAuditLogQueryDto) {
    return this.audit.daftar(q);
  }
}
