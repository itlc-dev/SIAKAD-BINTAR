import { Body, Controller, Delete, Get, HttpCode, Param, ParseUUIDPipe, Patch, Post, Put, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { CurrentUser, Roles, type AuthUser } from '../../common/guards/access';
import { ApiEnvelope, SKEMA_BEARER } from '../../common/swagger';
import { CreateUserDto, ListUsersQueryDto, SetUserRolesDto, UpdateUserDto } from './user.dto';
import { UserService } from './user.service';
import { RoleRefDoc, UnitJenjangRingkasDoc, UserRingkasDoc } from './user.swagger';

/** Route yayasan (tanpa X-Jenjang). SUPER_ADMIN lolos semua @Roles(); ADMIN_JENJANG dibatasi ke jenjangnya di UserService. */
@ApiTags('users')
@ApiBearerAuth(SKEMA_BEARER)
@Controller('users')
export class UserController {
  constructor(private readonly users: UserService) {}

  @ApiOperation({
    summary: 'Daftar user (paginasi)',
    description: 'SQL: users, user_roles, user_jenjang_access. SUPER_ADMIN melihat semua; ADMIN_JENJANG hanya user jenjangnya.',
  })
  @ApiEnvelope({ data: [UserRingkasDoc], paged: true })
  @Roles('ADMIN_JENJANG') @Get()
  list(@Query() q: ListUsersQueryDto, @CurrentUser() actor: AuthUser) {
    return this.users.list(q, actor);
  }

  @ApiOperation({
    summary: 'Buat user',
    description: 'SQL: users (unik username dan email di antara baris yang belum dihapus, 409 bila bentrok). Kata sandi disimpan sebagai hash bcrypt.',
  })
  @ApiEnvelope({ data: UserRingkasDoc, description: 'User dibuat' })
  @Roles('ADMIN_JENJANG') @Post()
  create(@Body() dto: CreateUserDto, @CurrentUser() actor: AuthUser) {
    return this.users.create(dto, actor);
  }

  @ApiOperation({
    summary: 'Ubah profil user',
    description: 'SQL: users. ADMIN_JENJANG hanya untuk user jenjangnya.',
  })
  @ApiEnvelope({ data: UserRingkasDoc })
  @Roles('ADMIN_JENJANG') @Patch(':id')
  update(@Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateUserDto, @CurrentUser() actor: AuthUser) {
    return this.users.update(id, dto, actor);
  }

  @ApiOperation({
    summary: 'Hapus user (soft delete)',
    description: 'SQL: users (deleted_at), refresh_tokens (semua sesi dicabut).',
  })
  @ApiEnvelope({ description: 'User dihapus' })
  @Roles('ADMIN_JENJANG') @Delete(':id') @HttpCode(200)
  remove(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() actor: AuthUser) {
    return this.users.remove(id, actor);
  }

  @ApiOperation({
    summary: 'Ganti seluruh role user',
    description: 'SQL: user_roles, user_jenjang_access. Hanya SUPER_ADMIN. id_unit_jenjang null = role global.',
  })
  @ApiEnvelope({ data: UserRingkasDoc, description: 'Role diperbarui' })
  @Roles('SUPER_ADMIN') @Put(':id/roles')
  setRoles(@Param('id', ParseUUIDPipe) id: string, @Body() dto: SetUserRolesDto, @CurrentUser() actor: AuthUser) {
    return this.users.setRoles(id, dto, actor);
  }
}

/** Referensi untuk form "Kelola role" (USL-025, BUG-006). Route yayasan, hanya SUPER_ADMIN seperti `PUT /users/:id/roles`. */
@ApiTags('roles')
@ApiBearerAuth(SKEMA_BEARER)
@Controller('roles')
export class RoleController {
  constructor(private readonly users: UserService) {}

  @ApiOperation({ summary: 'Daftar role', description: 'SQL: roles. Sumber id_role untuk PUT /users/:id/roles, urut level_hierarki tertinggi dulu.' })
  @ApiEnvelope({ data: [RoleRefDoc] })
  @Roles('SUPER_ADMIN') @Get()
  list() {
    return this.users.daftarRole();
  }
}

@ApiTags('unit-jenjang')
@ApiBearerAuth(SKEMA_BEARER)
@Controller('unit-jenjang')
export class UnitJenjangController {
  constructor(private readonly users: UserService) {}

  @ApiOperation({ summary: 'Daftar unit jenjang', description: 'SQL: unit_jenjang. Sumber id_unit_jenjang untuk PUT /users/:id/roles, urut SD, SMP, MTS, SMA, SMK.' })
  @ApiEnvelope({ data: [UnitJenjangRingkasDoc] })
  @Roles('SUPER_ADMIN') @Get()
  list() {
    return this.users.daftarUnitJenjang();
  }
}
