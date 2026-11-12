import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { RoleController, UnitJenjangController, UserController } from './user.controller';
import { UserService } from './user.service';

@Module({ imports: [AuthModule], controllers: [UserController, RoleController, UnitJenjangController], providers: [UserService] })
export class UserModule {}
