import { IsString, MaxLength, MinLength } from 'class-validator';

export class LoginDto {
  @IsString()
  @MinLength(2)
  @MaxLength(60)
  username!: string;

  @IsString()
  @MinLength(1)
  @MaxLength(120)
  password!: string;
}

export class RefreshDto {
  @IsString()
  @MinLength(10)
  refresh_token!: string;
}

export class GantiSandiDto {
  @IsString()
  @MinLength(1)
  password_lama!: string;

  @IsString()
  @MinLength(8, { message: 'Password baru minimal 8 karakter' })
  @MaxLength(120)
  password_baru!: string;
}
