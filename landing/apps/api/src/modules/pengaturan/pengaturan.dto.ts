import { Type } from 'class-transformer';
import {
  IsArray,
  IsBoolean,
  IsEmail,
  IsOptional,
  IsString,
  MaxLength,
  ValidateIf,
  ValidateNested,
} from 'class-validator';

export class TonggakSejarahDto {
  @IsString()
  @MaxLength(20)
  tahun!: string;

  @IsString()
  @MaxLength(120)
  judul!: string;

  @IsString()
  @MaxLength(500)
  deskripsi!: string;
}

export class ItemFaqDto {
  @IsString()
  @MaxLength(250)
  pertanyaan!: string;

  @IsString()
  @MaxLength(1000)
  jawaban!: string;
}

export class UpdatePengaturanDto {
  @IsOptional()
  @IsString()
  @MaxLength(150)
  nama_yayasan?: string;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  subjudul_yayasan?: string;

  @IsOptional()
  @IsString()
  @MaxLength(80)
  nama_singkat?: string;

  @IsOptional()
  @IsString()
  @MaxLength(160)
  tagline?: string;

  @IsOptional()
  @IsString()
  @MaxLength(255)
  logo_url?: string;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  hero_judul?: string;

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  hero_subjudul?: string;

  @IsOptional()
  @IsString()
  @MaxLength(255)
  hero_foto_url?: string;

  @IsOptional()
  @IsString()
  @MaxLength(150)
  tentang_judul?: string;

  @IsOptional()
  @IsString()
  @MaxLength(255)
  tentang_foto_url?: string;

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  tentang_paragraf?: string[];

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  visi?: string;

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  misi?: string[];

  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => TonggakSejarahDto)
  sejarah?: TonggakSejarahDto[];

  @IsOptional()
  @IsString()
  @MaxLength(255)
  sejarah_foto_url?: string;

  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => ItemFaqDto)
  faq?: ItemFaqDto[];

  @IsOptional()
  @ValidateIf((o: UpdatePengaturanDto) => Boolean(o.email?.trim()))
  @IsEmail()
  @MaxLength(120)
  email?: string;

  @IsOptional()
  @IsString()
  @MaxLength(40)
  nomor_admin?: string;

  @IsOptional()
  @IsString()
  @MaxLength(255)
  alamat?: string;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  jam_layanan?: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  peta_embed_url?: string | null;

  @IsOptional()
  @IsBoolean()
  tampil_ppdb?: boolean;

  @IsOptional()
  @IsString()
  @MaxLength(255)
  ppdb_teks_bilah?: string;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  ppdb_judul_cta?: string;

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  ppdb_deskripsi_cta?: string;

  @IsOptional()
  @IsString()
  @MaxLength(255)
  url_ppdb?: string;

  @IsOptional()
  @IsString()
  @MaxLength(255)
  url_lacak_ppdb?: string;

  @IsOptional()
  @IsString()
  @MaxLength(255)
  url_siakad?: string;

  @IsOptional()
  @IsString()
  @MaxLength(255)
  sosial_whatsapp?: string;

  @IsOptional()
  @IsString()
  @MaxLength(255)
  sosial_facebook?: string;

  @IsOptional()
  @IsString()
  @MaxLength(255)
  sosial_instagram?: string;

  @IsOptional()
  @IsString()
  @MaxLength(255)
  sosial_youtube?: string;

  @IsOptional()
  @IsString()
  @MaxLength(255)
  sosial_tiktok?: string;
}
