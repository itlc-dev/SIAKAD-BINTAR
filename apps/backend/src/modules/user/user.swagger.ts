import { ApiProperty } from '@nestjs/swagger';
import { RoleAssignmentDoc } from '../auth/auth.swagger';

/** Kelas dokumen respons (hanya untuk Swagger). Bentuk aslinya: `UserRingkas` di `packages/shared-types/src/auth.ts`. */
export class UserRingkasDoc {
  @ApiProperty({ format: 'uuid' }) id!: string;
  @ApiProperty() username!: string;
  @ApiProperty() nama_lengkap!: string;
  @ApiProperty({ nullable: true }) email!: string | null;
  @ApiProperty({ nullable: true }) no_hp!: string | null;
  @ApiProperty({ enum: ['LOCAL', 'GOOGLE'] }) auth_provider!: string;
  @ApiProperty() is_active!: boolean;
  @ApiProperty({ nullable: true, format: 'date-time' }) last_login_at!: string | null;
  @ApiProperty({ type: [RoleAssignmentDoc] }) roles!: RoleAssignmentDoc[];
}
