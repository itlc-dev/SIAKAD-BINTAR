import { Transform } from 'class-transformer';
import { IsBoolean, IsEmail, IsIn, IsOptional, IsString, Matches, MaxLength, MinLength } from 'class-validator';
import { ROLE_STAF_LIST, type RoleStaf } from '@siakad/shared-types';
import { POLA_USERNAME } from '../user/username';
import { WajibBilaAda } from '../../common/validators/wajib-bila-ada';
import { ProfilPegawaiDto, trim } from './guru.dto';

export class CreateStafDto extends ProfilPegawaiDto {
  @IsOptional() @Matches(POLA_USERNAME, { message: 'username 3-50 karakter: huruf kecil, angka, titik, garis bawah, atau strip' })
  username?: string;
  @IsOptional() @Transform(trim) @IsEmail() @MaxLength(255) email?: string;
  @IsString() @MinLength(8) @MaxLength(72) password!: string;
  @Transform(trim) @IsString() @MinLength(1) @MaxLength(150) nama_lengkap!: string;
  @IsOptional() @IsIn(ROLE_STAF_LIST) role?: RoleStaf;
  @IsOptional() @Transform(trim) @IsString() @MinLength(1) @MaxLength(100) bagian?: string;
}

export class UpdateStafDto extends ProfilPegawaiDto {
  @WajibBilaAda() @Transform(trim) @IsString() @MinLength(1) @MaxLength(150) nama_lengkap?: string;
  @IsOptional() @Transform(trim) @IsEmail() @MaxLength(255) email?: string;
  @IsOptional() @IsIn(ROLE_STAF_LIST) role?: RoleStaf;
  @IsOptional() @Transform(trim) @IsString() @MinLength(1) @MaxLength(100) bagian?: string;
  @WajibBilaAda() @IsBoolean() is_active?: boolean;
}
