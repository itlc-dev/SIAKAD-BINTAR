import { Body, Controller, Delete, Get, HttpCode, Param, ParseUUIDPipe, Patch, Post, Put, Query } from '@nestjs/common';
import { CurrentUser, Roles, type AuthUser } from '../../common/guards/access';
import { CreateUserDto, ListUsersQueryDto, SetUserRolesDto, UpdateUserDto } from './user.dto';
import { UserService } from './user.service';

/** Route yayasan (tanpa X-Jenjang). SUPER_ADMIN lolos semua @Roles(); ADMIN_JENJANG dibatasi ke jenjangnya di UserService. */
@Controller('users')
export class UserController {
  constructor(private readonly users: UserService) {}

  @Roles('ADMIN_JENJANG') @Get()
  list(@Query() q: ListUsersQueryDto, @CurrentUser() actor: AuthUser) {
    return this.users.list(q, actor);
  }

  @Roles('ADMIN_JENJANG') @Post()
  create(@Body() dto: CreateUserDto, @CurrentUser() actor: AuthUser) {
    return this.users.create(dto, actor);
  }

  @Roles('ADMIN_JENJANG') @Patch(':id')
  update(@Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateUserDto, @CurrentUser() actor: AuthUser) {
    return this.users.update(id, dto, actor);
  }

  @Roles('ADMIN_JENJANG') @Delete(':id') @HttpCode(200)
  remove(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() actor: AuthUser) {
    return this.users.remove(id, actor);
  }

  @Roles('SUPER_ADMIN') @Put(':id/roles')
  setRoles(@Param('id', ParseUUIDPipe) id: string, @Body() dto: SetUserRolesDto, @CurrentUser() actor: AuthUser) {
    return this.users.setRoles(id, dto, actor);
  }
}
