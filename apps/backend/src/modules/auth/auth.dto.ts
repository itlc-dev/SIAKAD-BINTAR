import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional, IsString, MaxLength, MinLength } from 'class-validator';

export class LoginDto {
  @ApiProperty({ maxLength: 50, example: 'budi.santoso' }) @IsString() @MinLength(1) @MaxLength(50) username!: string;
  // bcrypt hanya membaca 72 byte pertama, jadi batasnya 72.
  @ApiProperty({ maxLength: 72, format: 'password' }) @IsString() @MinLength(1) @MaxLength(72) password!: string;
}

export class RefreshDto {
  @ApiPropertyOptional({ minLength: 20, maxLength: 200, description: 'Opsional bila dikirim lewat HttpOnly cookie siakad_rt' })
  @IsOptional() @IsString() @MinLength(20) @MaxLength(200)
  refresh_token?: string;
}

/** POST /auth/ganti-sandi (T2-04). Aturan isi (minimal 8, bukan NISN/tanggal lahir/sandi lama) diperiksa service: 422 per field. */
export class GantiSandiDto {
  @ApiProperty({ maxLength: 72, format: 'password' }) @IsString() @MinLength(1) @MaxLength(72) sandi_lama!: string;
  @ApiProperty({ maxLength: 72, format: 'password' }) @IsString() @MinLength(1) @MaxLength(72) sandi_baru!: string;
}
