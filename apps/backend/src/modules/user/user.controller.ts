import { Body, Controller, Delete, Get, HttpCode, Param, ParseUUIDPipe, Patch, Post, Put, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { CurrentUser, Roles, type AuthUser } from '../../common/guards/access';
import { ApiEnvelope, SKEMA_BEARER } from '../../common/swagger';
import { BulkGenerateUsersDto, CreateUserDto, ListUsersQueryDto, ResetSandiDto, SetUserRolesDto, UpdateUserDto } from './user.dto';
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
    description: 'SQL: users, user_roles, user_jenjang_access. DEVELOPER dan SUPER_ADMIN melihat semua; ADMIN_JENJANG hanya user jenjangnya.',
  })
  @ApiEnvelope({ data: [UserRingkasDoc], paged: true })
  @Roles('ADMIN_JENJANG', 'DEVELOPER') @Get()
  list(@Query() q: ListUsersQueryDto, @CurrentUser() actor: AuthUser) {
    return this.users.list(q, actor);
  }

  @ApiOperation({
    summary: 'Bulk generate akun dan sandi awal (khusus DEVELOPER)',
    description: 'SQL: users, user_roles, user_jenjang_access, siswa, guru, staf, orang_tua, audit_log. PRM-09 / K-03. Hanya DEVELOPER (SUPER_ADMIN ditolak 403). SISWA/GURU: sandi awal tanggal lahir ddMMyyyy (belum aktif); ORTU: username ortu.<NISN> dengan sandi_bersama (langsung aktif).',
  })
  @Roles('DEVELOPER') @Post('bulk-generate') @HttpCode(200)
  bulkGenerate(@Body() dto: BulkGenerateUsersDto, @CurrentUser() actor: AuthUser) {
    return this.users.bulkGenerate(dto, actor);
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
    summary: 'Reset sandi ke sandi awal (lupa sandi)',
    description: 'SQL: users (password_hash, activated_at), refresh_tokens, riwayat_reset_sandi. T2-05, USL-012. Sandi kembali ke tanggal lahir '
      + 'ddMMyyyy, akun wajib ganti sandi, sesi dicabut. SA semua akun; AJ hanya akun jenjangnya yang bukan admin. Diri sendiri 403; '
      + 'LAINNYA tanpa catatan 422; akun orang tua atau tanpa tanggal lahir 422.',
  })
  @ApiEnvelope({ description: 'Sandi direset' })
  @Roles('ADMIN_JENJANG') @Post(':id/reset-sandi') @HttpCode(200)
  resetSandi(@Param('id', ParseUUIDPipe) id: string, @Body() dto: ResetSandiDto, @CurrentUser() actor: AuthUser) {
    return this.users.resetSandi(id, dto, actor);
  }

  @ApiOperation({ summary: 'Riwayat reset sandi', description: 'SQL: riwayat_reset_sandi, users. Hak sama dengan reset. Sandi tidak pernah dicatat.' })
  @ApiEnvelope({ description: 'Riwayat reset, terbaru dulu (maks 50)' })
  @Roles('ADMIN_JENJANG') @Get(':id/riwayat-reset')
  riwayatReset(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() actor: AuthUser) {
    return this.users.riwayatReset(id, actor);
  }

  @ApiOperation({
    summary: 'Atur role user',
    description: 'SQL: user_roles, user_jenjang_access. SUPER_ADMIN mengatur seluruh role (id_unit_jenjang null = role global); ADMIN_JENJANG hanya role operasional pada jenjang wewenangnya (non-global, non-keuangan).',
  })
  @ApiEnvelope({ data: UserRingkasDoc, description: 'Role diperbarui' })
  @Roles('ADMIN_JENJANG') @Put(':id/roles')
  setRoles(@Param('id', ParseUUIDPipe) id: string, @Body() dto: SetUserRolesDto, @CurrentUser() actor: AuthUser) {
    return this.users.setRoles(id, dto, actor);
  }
}

/** Referensi untuk form "Kelola role" & "Tambah user" (USL-025, BUG-006). SUPER_ADMIN melihat penuh; ADMIN_JENJANG tersaring sesuai wewenang. */
@ApiTags('roles')
@ApiBearerAuth(SKEMA_BEARER)
@Controller('roles')
export class RoleController {
  constructor(private readonly users: UserService) {}

  @ApiOperation({ summary: 'Daftar role', description: 'SQL: roles. Sumber id_role untuk POST /users dan PUT /users/:id/roles, urut level_hierarki tertinggi dulu.' })
  @ApiEnvelope({ data: [RoleRefDoc] })
  @Roles('ADMIN_JENJANG') @Get()
  list(@CurrentUser() actor: AuthUser) {
    return this.users.daftarRole(actor);
  }
}

@ApiTags('unit-jenjang')
@ApiBearerAuth(SKEMA_BEARER)
@Controller('unit-jenjang')
export class UnitJenjangController {
  constructor(private readonly users: UserService) {}

  @ApiOperation({ summary: 'Daftar unit jenjang', description: 'SQL: unit_jenjang. Sumber id_unit_jenjang untuk POST /users dan PUT /users/:id/roles, urut SD, SMP, MTS, SMA, SMKTR, SMKBM, DEMO.' })
  @ApiEnvelope({ data: [UnitJenjangRingkasDoc] })
  @Roles('ADMIN_JENJANG') @Get()
  list(@CurrentUser() actor: AuthUser) {
    return this.users.daftarUnitJenjang(actor);
  }
}
