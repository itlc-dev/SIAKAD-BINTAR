import { Transform, Type } from 'class-transformer';
import { IsInt, IsOptional, Matches, Max, Min } from 'class-validator';

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() || undefined : value);

/** Query `GET /keuangan/laporan/yayasan` (YAY-05). */
export class LaporanKeuanganYayasanQueryDto {
  @IsOptional()
  @Type(() => Number)
  @IsInt({ message: 'Tahun harus berupa bilangan bulat' })
  @Min(2000, { message: 'Tahun minimal 2000' })
  @Max(2100, { message: 'Tahun maksimal 2100' })
  tahun?: number;

  /** Tanggal mulai inklusif `YYYY-MM-DD` (WIB). */
  @IsOptional()
  @Transform(trim)
  @Matches(/^\d{4}-\d{2}-\d{2}$/, { message: 'Tanggal dari harus berformat YYYY-MM-DD' })
  dari?: string;

  /** Tanggal akhir inklusif `YYYY-MM-DD` (WIB). */
  @IsOptional()
  @Transform(trim)
  @Matches(/^\d{4}-\d{2}-\d{2}$/, { message: 'Tanggal sampai harus berformat YYYY-MM-DD' })
  sampai?: string;
}
