import { IsIn, IsOptional } from 'class-validator';
import { KATEGORI_MEDIA_LIST, type KategoriMedia } from '@bintar-cms/types';
import { PaginationQueryDto } from '../../common/utils/pagination.dto';

export class MediaQueryDto extends PaginationQueryDto {
  @IsOptional()
  @IsIn(KATEGORI_MEDIA_LIST)
  kategori?: KategoriMedia;
}
