import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import { ArrayMaxSize, IsArray, IsBoolean, IsEmail, IsIn, IsInt, IsOptional, IsString, IsUUID, Matches, Max, MaxLength, Min, MinLength, ValidateNested } from 'class-validator';
import { ALASAN_RESET_SANDI_LIST, BULK_SUMBER_LIST, JENJANG_LIST, PESAN_NO_HP, POLA_NO_HP, ROLE_LIST, SANDI_MIN_PANJANG, type AlasanResetSandi, type BulkSumber, type Jenjang, type Role } from '@siakad/shared-types';
import { POLA_USERNAME } from './username';
import { WajibBilaAda } from '../../common/validators/wajib-bila-ada';

export class ListUsersQueryDto {
  @ApiPropertyOptional({ enum: JENJANG_LIST }) @IsOptional() @IsIn(JENJANG_LIST) jenjang?: Jenjang;
  @ApiPropertyOptional({ enum: ROLE_LIST }) @IsOptional() @IsIn(ROLE_LIST) role?: Role;
  @ApiPropertyOptional({ description: 'Filter status aktif akun (UX-WF-B7)' })
  @IsOptional()
  @Transform(({ value }) => (value === 'true' || value === true ? true : value === 'false' || value === false ? false : value))
  @IsBoolean()
  is_active?: boolean;
  @ApiPropertyOptional({ minimum: 1, default: 1 }) @IsOptional() @Type(() => Number) @IsInt() @Min(1) page?: number;
  @ApiPropertyOptional({ minimum: 1, maximum: 100, default: 20 }) @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(100) limit?: number;
  /** Mencari nama lengkap, username, atau email (tanpa membedakan huruf besar-kecil). */
  @ApiPropertyOptional({ maxLength: 100 }) @IsOptional() @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value)) @IsString() @MaxLength(100) q?: string;
}

export class UserRoleInputDto {
  @ApiProperty({ format: 'uuid' }) @IsUUID() id_role!: string;
  /** null = role global (Delta D1). */
  @ApiPropertyOptional({ format: 'uuid', nullable: true, description: 'null = role global (Delta D1)' }) @IsOptional() @IsUUID() id_unit_jenjang!: string | null;
}

export class CreateUserDto {
  @ApiProperty({ example: 'budi.santoso', description: '3-50 karakter: huruf kecil, angka, titik, garis bawah, atau strip' })
  @IsString() @Matches(POLA_USERNAME, { message: 'username 3-50 karakter: huruf kecil, angka, titik, garis bawah, atau strip' })
  username!: string;
  @ApiProperty() @IsString() @MinLength(1) @MaxLength(150) nama_lengkap!: string;
  @ApiPropertyOptional() @IsOptional() @IsEmail() @MaxLength(255) email?: string;
  @ApiPropertyOptional() @IsOptional() @Matches(POLA_NO_HP, { message: PESAN_NO_HP }) no_hp?: string;
  @ApiProperty({ minLength: 8, maxLength: 72, format: 'password' }) @IsString() @MinLength(8) @MaxLength(72) password!: string;
  @ApiPropertyOptional({ type: () => [UserRoleInputDto], description: 'Daftar role awal yang langsung diberikan saat membuat user' })
  @IsOptional() @IsArray() @ArrayMaxSize(20) @ValidateNested({ each: true }) @Type(() => UserRoleInputDto)
  roles?: UserRoleInputDto[];
}

export class UpdateUserDto {
  @ApiPropertyOptional() @WajibBilaAda() @IsString() @MinLength(1) @MaxLength(150) nama_lengkap?: string;
  @ApiPropertyOptional() @IsOptional() @IsEmail() @MaxLength(255) email?: string;
  @ApiPropertyOptional() @IsOptional() @Matches(POLA_NO_HP, { message: PESAN_NO_HP }) no_hp?: string;
  @ApiPropertyOptional() @WajibBilaAda() @IsBoolean() is_active?: boolean;
}

/** POST /users/:id/reset-sandi (T2-05, USL-012 butir 7, BUG-035). `LAINNYA` wajib `catatan` (diperiksa service, 422). */
export class ResetSandiDto {
  @ApiProperty({ enum: ALASAN_RESET_SANDI_LIST }) @IsIn(ALASAN_RESET_SANDI_LIST) alasan!: AlasanResetSandi;
  @ApiPropertyOptional({ maxLength: 500 }) @IsOptional() @IsString() @MaxLength(500) catatan?: string;
}

export class SetUserRolesDto {
  @ApiProperty({ type: () => [UserRoleInputDto], description: 'Mengganti seluruh daftar role user' })
  @IsArray() @ArrayMaxSize(50) @ValidateNested({ each: true }) @Type(() => UserRoleInputDto)
  roles!: UserRoleInputDto[];
}

/** POST /users/bulk-generate (khusus DEVELOPER - PRM-09 / K-03). */
export class BulkGenerateUsersDto {
  @ApiProperty({ enum: BULK_SUMBER_LIST }) @IsIn(BULK_SUMBER_LIST) sumber!: BulkSumber;
  @ApiPropertyOptional({ enum: JENJANG_LIST, description: 'Opsional bila header X-Jenjang sudah dikirim' })
  @IsOptional() @IsIn(JENJANG_LIST) jenjang?: Jenjang;
  @ApiPropertyOptional({ minLength: SANDI_MIN_PANJANG, maxLength: 72, format: 'password', description: 'Wajib untuk sumber ORTU' })
  @IsOptional() @IsString() @MinLength(SANDI_MIN_PANJANG) @MaxLength(72) sandi_bersama?: string;
}
