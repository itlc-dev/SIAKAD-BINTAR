import { IsOptional, IsUUID } from 'class-validator';

export class DashboardSiswaQueryDto {
  @IsOptional() @IsUUID() id_siswa?: string;
}
