import { IsString, MaxLength, MinLength } from 'class-validator';

export class LoginDto {
  @IsString() @MinLength(1) @MaxLength(50) username!: string;
  // bcrypt hanya membaca 72 byte pertama, jadi batasnya 72.
  @IsString() @MinLength(1) @MaxLength(72) password!: string;
}

export class RefreshDto {
  @IsString() @MinLength(20) @MaxLength(200) refresh_token!: string;
}
