import { ApiProperty } from '@nestjs/swagger';
import { JENJANG_LIST, ROLE_LIST } from '@siakad/shared-types';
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

/** Bentuk aslinya: `RoleRef` di `packages/shared-types/src/auth.ts` (USL-025). */
export class RoleRefDoc {
  @ApiProperty({ format: 'uuid' }) id!: string;
  @ApiProperty({ enum: ROLE_LIST }) nama_role!: string;
  @ApiProperty({ nullable: true }) deskripsi!: string | null;
  @ApiProperty() level_hierarki!: number;
}

/** Bentuk aslinya: `UnitJenjangRingkas` di `packages/shared-types/src/auth.ts` (USL-025). */
export class UnitJenjangRingkasDoc {
  @ApiProperty({ format: 'uuid' }) id!: string;
  @ApiProperty({ enum: JENJANG_LIST }) kode_jenjang!: string;
  @ApiProperty() nama_jenjang!: string;
  @ApiProperty() is_active!: boolean;
}
