import { ApiProperty } from '@nestjs/swagger';
import { JENJANG_LIST, ROLE_LIST } from '@siakad/shared-types';

/** Kelas dokumen respons (hanya untuk Swagger). Bentuk aslinya: `packages/shared-types/src/auth.ts`. */
export class RoleAssignmentDoc {
  @ApiProperty({ enum: ROLE_LIST }) role!: string;
  @ApiProperty({ enum: JENJANG_LIST, nullable: true, description: 'null = role berlaku global (Delta D1)' }) jenjang!: string | null;
}

export class AuthMeDoc {
  @ApiProperty({ format: 'uuid' }) id!: string;
  @ApiProperty() username!: string;
  @ApiProperty() nama_lengkap!: string;
  @ApiProperty({ nullable: true }) email!: string | null;
  @ApiProperty({ nullable: true }) avatar_url!: string | null;
  @ApiProperty({ type: [RoleAssignmentDoc] }) roles!: RoleAssignmentDoc[];
  @ApiProperty({ enum: JENJANG_LIST, isArray: true, description: 'Jenjang yang boleh diakses' }) jenjang!: string[];
  @ApiProperty({ description: 'Tahap 2: true = akun belum aktif, token terbatas, wajib ganti sandi' }) must_change_password!: boolean;
}

export class TokenPairDoc {
  @ApiProperty() access_token!: string;
  @ApiProperty({ description: 'Dirotasi tiap refresh; yang lama dicabut' }) refresh_token!: string;
  @ApiProperty({ description: 'Umur access token (detik)', example: 900 }) expires_in!: number;
}

export class LoginResponseDoc extends TokenPairDoc {
  @ApiProperty({ type: AuthMeDoc }) user!: AuthMeDoc;
}
