import { IsBoolean, IsEmail, IsIn, IsOptional, IsString, MaxLength, MinLength } from 'class-validator';
import { CMS_ROLE_LIST, JENJANG_SLUG_LIST, type CmsRole, type JenjangSlug } from '@bintar-cms/types';
import { PaginationQueryDto } from '../../common/utils/pagination.dto';

export class UsersQueryDto extends PaginationQueryDto {
  @IsOptional()
  @IsIn(CMS_ROLE_LIST)
  role?: CmsRole;
}

export class CreateCmsUserDto {
  @IsString()
  @MinLength(3)
  @MaxLength(60)
  username!: string;

  @IsEmail()
  @MaxLength(120)
  email!: string;

  @IsString()
  @MinLength(2)
  @MaxLength(120)
  nama_lengkap!: string;

  @IsString()
  @MinLength(8, { message: 'Kata sandi minimal 8 karakter' })
  @MaxLength(120)
  password!: string;

  @IsIn(CMS_ROLE_LIST)
  role!: CmsRole;

  @IsOptional()
  @IsIn(JENJANG_SLUG_LIST)
  jenjang_slug?: JenjangSlug | null;

  @IsOptional()
  @IsBoolean()
  aktif?: boolean;
}

export class UpdateCmsUserDto {
  @IsOptional()
  @IsEmail()
  @MaxLength(120)
  email?: string;

  @IsOptional()
  @IsString()
  @MinLength(2)
  @MaxLength(120)
  nama_lengkap?: string;

  @IsOptional()
  @IsString()
  @MinLength(8, { message: 'Kata sandi minimal 8 karakter' })
  @MaxLength(120)
  password?: string;

  @IsOptional()
  @IsIn(CMS_ROLE_LIST)
  role?: CmsRole;

  @IsOptional()
  @IsIn(JENJANG_SLUG_LIST)
  jenjang_slug?: JenjangSlug | null;

  @IsOptional()
  @IsBoolean()
  aktif?: boolean;
}
