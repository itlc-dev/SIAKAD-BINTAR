import { createHash } from 'node:crypto';
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, renameSync, unlinkSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { ConflictException, Injectable, Logger } from '@nestjs/common';
import type {
  CmsUserMe,
  FasilitasItem,
  ItemFaq,
  ItemGaleri,
  ItemPeminatan,
  JenjangSlug,
  PengaturanSekolah,
  PosItem,
  ProgramJenjang,
  RingkasanPublikasi,
  RiwayatPublikasiItem,
  StatusKonten,
  StatusPublikasi,
  TemaJenjang,
  TipePos,
  TonggakSejarah,
} from '@bintar-cms/types';
import { getCmsEnv } from '../../config/env';
import { PrismaService } from '../../prisma/prisma.service';
import { selesaikanTautanPendek } from './peta-lokasi';
import { renderStaticSite } from './static-builder.service';

const POLA_ASET_BAWAAN = /\.(png|jpe?g|webp|svg|ico)$/i;

export function bacaHashAsetBawaan(assetsDir: string): Record<string, string> {
  if (!existsSync(assetsDir)) return {};
  const hashes: Record<string, string> = {};
  for (const file of readdirSync(assetsDir)) {
    if (!POLA_ASET_BAWAAN.test(file)) continue;
    const buf = readFileSync(join(assetsDir, file));
    hashes[`assets/${file}`] = createHash('sha256').update(buf).digest('hex').slice(0, 10);
  }
  return hashes;
}

@Injectable()
export class PublikasiService {
  private readonly logger = new Logger(PublikasiService.name);
  private sedangBuild = false;
  private antreUlang = false;

  constructor(private readonly prisma: PrismaService) {}

  async publikasiOtomatis(actor?: CmsUserMe): Promise<void> {
    if (this.sedangBuild) {
      this.antreUlang = true;
      return;
    }
    try {
      await this.build(actor);
    } catch (err) {
      this.logger.error(
        `Publikasi otomatis gagal: ${err instanceof Error ? err.message : String(err)}`,
      );
    }
    while (this.antreUlang) {
      this.antreUlang = false;
      try {
        await this.build(actor);
      } catch (err) {
        this.logger.error(
          `Publikasi otomatis ulang gagal: ${err instanceof Error ? err.message : String(err)}`,
        );
        break;
      }
    }
  }

  private tulisAtomik(tujuan: string, isi: string): void {
    mkdirSync(dirname(tujuan), { recursive: true });
    const tmp = `${tujuan}.tmp`;
    writeFileSync(tmp, isi, 'utf8');
    renameSync(tmp, tujuan);
  }

  private salinAsetBawaan(assetsDir: string, outDir: string): void {
    const targetAssets = join(outDir, 'assets');
    mkdirSync(targetAssets, { recursive: true });
    if (!existsSync(assetsDir)) return;
    for (const file of readdirSync(assetsDir)) {
      if (!POLA_ASET_BAWAAN.test(file)) continue;
      const tujuan = join(targetAssets, file);
      const tmp = `${tujuan}.tmp`;
      copyFileSync(join(assetsDir, file), tmp);
      renameSync(tmp, tujuan);
    }
  }

  async status(): Promise<RingkasanPublikasi> {
    const [
      pengaturan,
      posTerbit,
      posDraft,
      prestasiTerbit,
      fasilitasAktif,
      programJenjang,
      mediaTotal,
      riwayatRows,
    ] = await Promise.all([
      this.prisma.pengaturanSekolah.findUnique({ where: { id: 1 }, select: { perlu_publikasi: true } }),
      this.prisma.pos.count({ where: { deleted_at: null, status: 'TERBIT' } }),
      this.prisma.pos.count({ where: { deleted_at: null, status: 'DRAFT' } }),
      this.prisma.pos.count({ where: { deleted_at: null, status: 'TERBIT', tipe: 'PRESTASI' } }),
      this.prisma.fasilitas.count({ where: { deleted_at: null, aktif: true } }),
      this.prisma.programJenjang.count(),
      this.prisma.mediaFile.count(),
      this.prisma.riwayatPublikasi.findMany({ orderBy: { created_at: 'desc' }, take: 20 }),
    ]);

    const riwayat: RiwayatPublikasiItem[] = riwayatRows.map((r) => ({
      ...r,
      status: r.status as StatusPublikasi,
      created_at: r.created_at.toISOString(),
    }));

    return {
      perlu_publikasi: pengaturan?.perlu_publikasi ?? true,
      statistik: {
        pos_terbit: posTerbit,
        pos_draft: posDraft,
        prestasi_terbit: prestasiTerbit,
        fasilitas_aktif: fasilitasAktif,
        program_jenjang: programJenjang,
        media_total: mediaTotal,
      },
      publikasi_terakhir: riwayat[0] ?? null,
      riwayat,
    };
  }

  async build(actor?: CmsUserMe): Promise<RiwayatPublikasiItem> {
    if (this.sedangBuild) {
      throw new ConflictException('Publikasi situs sedang berjalan, silakan tunggu sebentar');
    }
    this.sedangBuild = true;
    const mulai = Date.now();
    const env = getCmsEnv();

    try {
      const [pengaturanRow, programRows, posRows, fasilitasRows] = await Promise.all([
        this.prisma.pengaturanSekolah.findUnique({ where: { id: 1 } }),
        this.prisma.programJenjang.findMany({ orderBy: { urutan: 'asc' } }),
        this.prisma.pos.findMany({
          where: { deleted_at: null, status: 'TERBIT' },
          orderBy: [{ disematkan: 'desc' }, { published_at: 'desc' }, { created_at: 'desc' }],
        }),
        this.prisma.fasilitas.findMany({
          where: { deleted_at: null, aktif: true },
          orderBy: [{ urutan: 'asc' }, { created_at: 'desc' }],
        }),
      ]);

      if (!pengaturanRow) throw new Error('Data pengaturan_sekolah belum tersedia');

      const pengaturan: PengaturanSekolah = {
        ...pengaturanRow,
        tentang_paragraf: (pengaturanRow.tentang_paragraf as string[]) ?? [],
        misi: (pengaturanRow.misi as string[]) ?? [],
        sejarah: (pengaturanRow.sejarah as unknown as TonggakSejarah[]) ?? [],
        faq: (pengaturanRow.faq as unknown as ItemFaq[]) ?? [],
        updated_at: pengaturanRow.updated_at.toISOString(),
      };

      const programs: ProgramJenjang[] = programRows.map((p) => ({
        ...p,
        slug: p.slug as JenjangSlug,
        tema_jenjang: p.tema_jenjang as TemaJenjang,
        butir_tujuan: (p.butir_tujuan as string[]) ?? [],
        peminatan: (p.peminatan as unknown as ItemPeminatan[]) ?? [],
        galeri: (p.galeri as unknown as ItemGaleri[]) ?? [],
        updated_at: p.updated_at.toISOString(),
      }));

      const posTerbit: PosItem[] = posRows.map((p) => ({
        ...p,
        tipe: p.tipe as TipePos,
        status: p.status as StatusKonten,
        berlaku_sampai: p.berlaku_sampai ? p.berlaku_sampai.toISOString().slice(0, 10) : null,
        published_at: p.published_at ? p.published_at.toISOString() : null,
        created_at: p.created_at.toISOString(),
        updated_at: p.updated_at.toISOString(),
      }));

      const fasilitasAktif: FasilitasItem[] = fasilitasRows.map((f) => ({
        ...f,
        jenjang_slugs: f.jenjang_slugs as JenjangSlug[],
        created_at: f.created_at.toISOString(),
        updated_at: f.updated_at.toISOString(),
      }));

      const assetHashes = bacaHashAsetBawaan(env.assetsDir);
      const petaUrlTerurai = await selesaikanTautanPendek(pengaturan.peta_embed_url);

      const pages = renderStaticSite({
        pengaturan,
        programs,
        posTerbit,
        fasilitasAktif,
        assetHashes,
        petaUrlTerurai,
      });

      this.salinAsetBawaan(env.assetsDir, env.staticOutDir);

      // Hapus prestasi.html lama bila masih tersisa dari publikasi sebelumnya
      const legacyPrestasiPath = join(env.staticOutDir, 'prestasi.html');
      if (existsSync(legacyPrestasiPath)) {
        unlinkSync(legacyPrestasiPath);
      }

      // Bersihkan file pos/<slug>.html yang sudah tidak terbit
      const posDir = join(env.staticOutDir, 'pos');
      if (existsSync(posDir)) {
        const validPosFiles = new Set(posTerbit.map((p) => `${p.slug}.html`));
        validPosFiles.add('index.html');
        for (const f of readdirSync(posDir)) {
          if (f.endsWith('.html') && !validPosFiles.has(f)) {
            unlinkSync(join(posDir, f));
          }
        }
      }

      for (const page of pages) {
        this.tulisAtomik(join(env.staticOutDir, page.path), page.content);
      }

      const jumlahHalaman = pages.filter((p) => p.path.endsWith('.html')).length;
      const durasi = Date.now() - mulai;

      const [riwayat] = await this.prisma.$transaction([
        this.prisma.riwayatPublikasi.create({
          data: {
            id_user: actor?.id ?? null,
            nama_pemicu: actor?.nama_lengkap ?? 'CLI Build',
            status: 'SUKSES',
            jumlah_halaman: jumlahHalaman,
            durasi_ms: durasi,
            catatan: `Berhasil membangun ${jumlahHalaman} halaman HTML statis`,
          },
        }),
        this.prisma.pengaturanSekolah.updateMany({
          where: { id: 1 },
          data: { perlu_publikasi: false },
        }),
      ]);

      return {
        ...riwayat,
        status: riwayat.status as StatusPublikasi,
        created_at: riwayat.created_at.toISOString(),
      };
    } catch (err) {
      const durasi = Date.now() - mulai;
      await this.prisma.riwayatPublikasi.create({
        data: {
          id_user: actor?.id ?? null,
          nama_pemicu: actor?.nama_lengkap ?? 'CLI Build',
          status: 'GAGAL',
          jumlah_halaman: 0,
          durasi_ms: durasi,
          catatan: err instanceof Error ? err.message : 'Gagal membangun situs statis',
        },
      });
      throw err;
    } finally {
      this.sedangBuild = false;
    }
  }
}
