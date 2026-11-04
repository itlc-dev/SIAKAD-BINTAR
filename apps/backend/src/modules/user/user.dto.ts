import { Type } from 'class-transformer';
import { ArrayMaxSize, IsArray, IsBoolean, IsEmail, IsIn, IsInt, IsOptional, IsString, IsUUID, Matches, Max, MaxLength, Min, MinLength, ValidateNested } from 'class-validator';
import { JENJANG_LIST, ROLE_LIST, type Jenjang, type Role } from '@siakad/shared-types';
import { POLA_USERNAME } from './username';

export class ListUsersQueryDto {
  @IsOptional() @IsIn(JENJANG_LIST) jenjang?: Jenjang;
  @IsOptional() @IsIn(ROLE_LIST) role?: Role;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) page?: number;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(100) limit?: number;
}

export class CreateUserDto {
  @IsString() @Matches(POLA_USERNAME, { message: 'username 3-50 karakter: huruf kecil, angka, titik, garis bawah, atau strip' })
  username!: string;
  @IsString() @MinLength(1) @MaxLength(150) nama_lengkap!: string;
  @IsOptional() @IsEmail() @MaxLength(255) email?: string;
  @IsOptional() @IsString() @MaxLength(20) no_hp?: string;
  @IsString() @MinLength(8) @MaxLength(72) password!: string;
}

export class UpdateUserDto {
  @IsOptional() @IsString() @MinLength(1) @MaxLength(150) nama_lengkap?: string;
  @IsOptional() @IsEmail() @MaxLength(255) email?: string;
  @IsOptional() @IsString() @MaxLength(20) no_hp?: string;
  @IsOptional() @IsBoolean() is_active?: boolean;
}

export class UserRoleInputDto {
  @IsUUID() id_role!: string;
  /** null = role global (Delta D1). */
  @IsOptional() @IsUUID() id_unit_jenjang!: string | null;
}

export class SetUserRolesDto {
  @IsArray() @ArrayMaxSize(50) @ValidateNested({ each: true }) @Type(() => UserRoleInputDto)
  roles!: UserRoleInputDto[];
}
