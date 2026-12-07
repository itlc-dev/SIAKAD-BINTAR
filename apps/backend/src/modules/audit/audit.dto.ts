import { JENJANG_LIST } from '@siakad/shared-types';
import { Transform, Type } from 'class-transformer';
import { IsIn, IsInt, IsOptional, IsString, IsUUID, Max, MaxLength, Min } from 'class-validator';

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() || undefined : value);
const UNIT_AUDIT_LIST = [...JENJANG_LIST, 'YAYASAN'] as const;

/** Query `GET /audit-log` (API_AND_DB_LOGIC.md §1.2, BUG-075, BUG-04). */
export class ListAuditLogQueryDto {
  @IsOptional() @Transform(({ value }) => (typeof value === 'string' ? value.trim().toUpperCase() || undefined : value)) @IsIn(UNIT_AUDIT_LIST) unit?: string;
  @IsOptional() @Transform(trim) @IsString() @MaxLength(50) modul?: string;
  @IsOptional() @Transform(trim) @IsString() @MaxLength(20) aksi?: string;
  @IsOptional() @Transform(trim) @IsString() @MaxLength(63) tabel_target?: string;
  @IsOptional() @Transform(trim) @IsString() @MaxLength(100) q?: string;
  @IsOptional() @IsUUID() id_user?: string;
  /** Tanggal mulai `YYYY-MM-DD` (awal hari WIB) atau ISO-8601 timestamptz. */
  @IsOptional() @Transform(trim) @IsString() @MaxLength(40) dari?: string;
  /** Tanggal akhir `YYYY-MM-DD` (akhir hari WIB) atau ISO-8601 timestamptz. */
  @IsOptional() @Transform(trim) @IsString() @MaxLength(40) sampai?: string;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) page?: number;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(100) limit?: number;
}
