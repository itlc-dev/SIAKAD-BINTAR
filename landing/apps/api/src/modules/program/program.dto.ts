import { Type } from 'class-transformer';
import { IsArray, IsEmail, IsOptional, IsString, MaxLength, ValidateIf, ValidateNested } from 'class-validator';

export class ItemPeminatanDto {
  @IsString()
  @MaxLength(120)
  nama!: string;

  @IsString()
  @MaxLength(255)
  keterangan!: string;
}

export class ItemGaleriDto {
  @IsString()
  @MaxLength(255)
  url!: string;

  @IsString()
  @MaxLength(150)
  keterangan!: string;
}

export class UpdateProgramDto {
  @IsOptional()
  @IsString()
  @MaxLength(120)
  nama?: string;

  @IsOptional()
  @IsString()
  @MaxLength(150)
  judul?: string;

  @IsOptional()
  @IsString()
  @MaxLength(400)
  ringkas?: string;

  @IsOptional()
  @IsString()
  @MaxLength(255)
  hero_foto_url?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  tujuan?: string;

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  butir_tujuan?: string[];

  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => ItemPeminatanDto)
  peminatan?: ItemPeminatanDto[];

  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => ItemGaleriDto)
  galeri?: ItemGaleriDto[];

  @IsOptional()
  @IsString()
  @MaxLength(255)
  brosur_url?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(150)
  brosur_nama?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(40)
  brosur_ukuran?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(255)
  brosur_preview_url?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  operator_nama?: string;

  @IsOptional()
  @IsString()
  @MaxLength(40)
  operator_wa?: string;

  @IsOptional()
  @ValidateIf((o: UpdateProgramDto) => Boolean(o.operator_email?.trim()))
  @IsEmail()
  @MaxLength(120)
  operator_email?: string;
}
