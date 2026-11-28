import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  HttpException,
  HttpStatus,
  NotFoundException,
  ServiceUnavailableException,
  StreamableFile,
  UnprocessableEntityException,
} from '@nestjs/common';
import { Readable } from 'node:stream';
import type { AuthUser } from '../../common/guards/access';
import type { Aktor, TenantPrisma } from '../../prisma/tenant-prisma.service';
import type { QueueService } from '../queue/queue.service';
import type { StorageService } from '../storage/storage.service';
import { bangunHtmlPdfSurat, ekstrakPlaceholder, renderKontenSurat, sanitasiHtmlSurat } from './surat-html';
import { normalisasiDataIsian, SuratService } from './surat.service';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Baris = Record<string, any>;

const ID_TEMPLATE = '11111111-1111-4111-8111-111111111111';
const ID_SURAT = '22222222-2222-4222-8222-222222222222';
const ID_SISWA = '33333333-3333-4333-8333-333333333333';
const ID_SISWA_LAIN = '44444444-4444-4444-8444-444444444444';
const ID_KS = '55555555-5555-4555-8555-555555555555';
const ID_GURU_KS = '66666666-6666-4666-8666-666666666666';
const ID_PDF = '77777777-7777-4777-8777-777777777777';
const WAKTU = new Date('2026-11-29T01:00:00.000Z');

const uAdmin: AuthUser = { sub: 'u-aj', jenjang: ['SMP'], roles: [{ role: 'ADMIN_JENJANG', jenjang: 'SMP' }] };
const uKs: AuthUser = { sub: ID_KS, jenjang: ['SMP'], roles: [{ role: 'KEPALA_SEKOLAH', jenjang: 'SMP' }] };
const uSiswa: AuthUser = { sub: 'u-sis', jenjang: ['SMP'], roles: [{ role: 'SISWA', jenjang: 'SMP' }] };
const aktorDari = (u: AuthUser): Aktor => ({ id: u.sub, roles: u.roles.map((r) => r.role) });

function barisTemplate(o: Baris = {}): Baris {
  return {
    id: ID_TEMPLATE,
    kode_template: 'SK_AKTIF',
    nama_template: 'Surat Keterangan Aktif',
    jenis_surat: 'KETERANGAN_AKTIF',
    template_html: '<p>Nomor {{no_surat}} untuk {{nama_siswa}} ({{keperluan}})</p>',
    placeholder_fields: ['no_surat', 'nama_siswa', 'keperluan'],
    is_active: true,
    created_at: WAKTU,
    updated_at: WAKTU,
    ...o,
  };
}

function barisSurat(o: Baris = {}): Baris {
  return {
    id: ID_SURAT,
    id_template: ID_TEMPLATE,
    no_surat: null,
    id_siswa: ID_SISWA,
    jenis_surat: 'KETERANGAN_AKTIF',
    data_isian: { keperluan: 'Beasiswa' },
    konten_final: '<p>Nomor (Belum diterbitkan) untuk Citra (Beasiswa)</p>',
    status_surat: 'DRAFT',
    id_penanda_tangan: null,
    barcode_ttd: null,
    sha256_hash: null,
    id_storage_object_pdf: null,
    is_locked: false,
    signed_at: null,
    created_at: WAKTU,
    updated_at: WAKTU,
    template: { kode_template: 'SK_AKTIF', nama_template: 'Surat Keterangan Aktif', template_html: barisTemplate().template_html },
    siswa: { nama_lengkap: 'Citra Sintetis', nis: '2026001', nisn: '9910000001' },
    penanda_tangan: null,
    ...o,
  };
}

interface OpsiMock {
  template?: Baris | null;
  surat?: Baris | null;
  suratList?: Baris[];
  siswa?: Baris | null;
  guru?: Baris | null;
  lockedRow?: Baris[];
  urutMaks?: number;
  storageTersedia?: boolean;
  queueError?: Error;
}

function buatMock(o: OpsiMock = {}) {
  const panggilan: Baris = { create: [], update: [], executeRaw: [], enqueue: [] };
  let queryCall = 0;

  const tx = {
    templateSurat: {
      findMany: async () => [barisTemplate()],
      count: async () => 1,
      findUnique: async () => (o.template === undefined ? barisTemplate() : o.template),
      create: async (a: Baris) => {
        panggilan.create.push(a);
        return barisTemplate(a.data);
      },
      update: async (a: Baris) => {
        panggilan.update.push(a);
        return barisTemplate(a.data);
      },
    },
    suratDigital: {
      findMany: async () => o.suratList ?? [barisSurat()],
      count: async () => (o.suratList ?? [barisSurat()]).length,
      findUnique: async () => (o.surat === undefined ? barisSurat() : o.surat),
      create: async (a: Baris) => {
        panggilan.create.push(a);
        return barisSurat(a.data);
      },
      update: async (a: Baris) => {
        panggilan.update.push(a);
        return barisSurat({ ...(o.surat ?? {}), ...a.data });
      },
    },
    semester: {
      findFirst: async () => ({ nama: 'Ganjil', tahun_ajaran: { nama: '2026/2027' } }),
    },
    siswa: {
      findFirst: async () =>
        o.siswa === undefined
          ? {
              id: ID_SISWA,
              nama_lengkap: 'Citra Sintetis',
              nis: '2026001',
              nisn: '9910000001',
              tempat_lahir: 'Medan',
              tanggal_lahir: new Date('2012-05-10T00:00:00.000Z'),
              jenis_kelamin: 'P',
              agama: 'Islam',
              alamat: 'Jl. Contoh No. 1',
              penempatan_siswa: [{ rombel: { nama_rombel: '7-A', kelas: { nama_kelas: 'Kelas 7', tingkat: '7' } } }],
              mutasi_siswa: [
                { jenis: 'KELUAR', tanggal: new Date('2026-11-20T00:00:00.000Z'), sekolah_asal_tujuan: 'SMPN 2', alasan: 'Pindah domisili' },
              ],
            }
          : o.siswa,
    },
    siswaOrtu: {
      findFirst: async () => null,
    },
    guru: {
      findFirst: async () => (o.guru === undefined ? { id: ID_GURU_KS } : o.guru),
    },
    $queryRaw: async () => {
      queryCall++;
      if (queryCall === 1) return o.lockedRow ?? [{ id: ID_SURAT, status_surat: (o.surat ?? barisSurat()).status_surat }];
      return [{ maks: o.urutMaks ?? 4 }];
    },
    $executeRaw: async (strings: TemplateStringsArray, ...vals: unknown[]) => {
      panggilan.executeRaw.push({ sql: strings.join('?'), vals });
      return 1;
    },
  };

  const tenant = {
    jenjang: 'SMP',
    db: tx,
    yayasan: {
      unitJenjang: { findUnique: async () => ({ alamat: 'Jl. Marelan Raya III No. 100' }) },
      user: { findUnique: async () => ({ nama_lengkap: 'Kepala Sekolah SMP' }) },
    },
    transaksi: async (_aktor: Aktor, fn: (t: typeof tx) => Promise<unknown>) => fn(tx),
  } as unknown as TenantPrisma;

  const storage = {
    bucketAktif: () => {
      if (o.storageTersedia === false) throw new ServiceUnavailableException('Storage mati');
      return 'lokal';
    },
    buka: async () => ({ stream: Readable.from(Buffer.from('%PDF-1.4\n%%EOF')), mime: 'application/pdf', nama: 'surat.pdf', ukuran: 14 }),
  } as unknown as StorageService;

  const queue = {
    enqueuePdfRender: async (id: string, payload: Record<string, unknown>) => {
      if (o.queueError) throw o.queueError;
      panggilan.enqueue.push({ id, payload });
    },
  } as unknown as QueueService;

  return { service: new SuratService(tenant, storage, queue), panggilan };
}

describe('surat-html sanitasi & render', () => {
  it('menghapus <script>, event handler, dan URL eksternal/javascript serta meng-escape nilai placeholder', () => {
    const kotor =
      '<p onclick="alert(1)">Halo {{nama_siswa}}</p><script>evil()</script><img src="https://jahat.test/x.png" onerror="x()" /><a href="javascript:alert(1)">klik</a>';
    const bersih = sanitasiHtmlSurat(kotor);
    expect(bersih).not.toContain('<script');
    expect(bersih).not.toContain('onclick');
    expect(bersih).not.toContain('onerror');
    expect(bersih).not.toContain('javascript:');
    expect(bersih).not.toContain('https://jahat.test');

    const dirender = renderKontenSurat(kotor, { nama_siswa: '<script>xss</script> & "Budi"' });
    expect(dirender).toContain('&lt;script&gt;xss&lt;/script&gt; &amp; &quot;Budi&quot;');
    expect(ekstrakPlaceholder('<p>{{a}} {{ b_1 }} {{a}}</p>')).toEqual(['a', 'b_1']);
  });

  it('bangunHtmlPdfSurat menyusun dokumen A4 lengkap dengan QR data URL', () => {
    const html = bangunHtmlPdfSurat({
      jenjang: 'SMP',
      sekolah: 'SMP Swasta Bina Taruna Medan',
      alamat: 'Jl. Marelan Raya III No. 100',
      no_surat: '005/SKA-SMP/XI/2026',
      jenis_surat: 'KETERANGAN_AKTIF',
      konten_final: '<p>Isi surat</p>',
      penanda_tangan: 'Kepala Sekolah SMP',
      nip_penanda_tangan: '198001012005011001',
      tanggal_ttd: '29 November 2026',
      qr_data_url: 'data:image/png;base64,AAA=',
      tautan_verifikasi: 'https://admin.example.sch.id/verifikasi/abc',
    });
    expect(html).toContain('005/SKA-SMP/XI/2026');
    expect(html).toContain('data:image/png;base64,AAA=');
    expect(html).toContain('NIP. 198001012005011001');
  });
});

describe('SuratService (F5-03 / N7)', () => {
  const secretLama = process.env.HMAC_SIGNATURE_SECRET;
  beforeEach(() => {
    process.env.HMAC_SIGNATURE_SECRET = 'rahasia-uji-surat-digital-32-byte-min';
  });
  afterAll(() => {
    if (secretLama === undefined) delete process.env.HMAC_SIGNATURE_SECRET;
    else process.env.HMAC_SIGNATURE_SECRET = secretLama;
  });

  it('buatTemplate: menyaring HTML berbahaya dan menolak kode duplikat (409)', async () => {
    const m = buatMock({ template: null });
    const res = await m.service.buatTemplate(
      {
        kode_template: 'SK_BARU',
        nama_template: 'Template Uji',
        jenis_surat: 'KETERANGAN_AKTIF',
        template_html: '<p>Surat untuk {{nama_siswa}}</p><script>alert(1)</script>',
      },
      aktorDari(uAdmin),
    );
    expect(m.panggilan.create[0].data.template_html).toBe('<p>Surat untuk {{nama_siswa}}</p>');
    expect(m.panggilan.create[0].data.placeholder_fields).toEqual(['nama_siswa']);
    expect(res.message).toBe('Template surat dibuat');

    await expect(
      buatMock({ template: barisTemplate() }).service.buatTemplate(
        { kode_template: 'SK_AKTIF', nama_template: 'Duplikat', jenis_surat: 'KETERANGAN_AKTIF', template_html: '<p>Halo dunia</p>' },
        aktorDari(uAdmin),
      ),
    ).rejects.toThrow(ConflictException);
  });

  it('buat: mengisi placeholder otomatis siswa & mutasi, menolak template nonaktif (422), dan mencegah override no_surat', async () => {
    await expect(
      buatMock({ template: barisTemplate({ is_active: false }) }).service.buat({ id_template: ID_TEMPLATE }, aktorDari(uAdmin)),
    ).rejects.toThrow(UnprocessableEntityException);

    const m = buatMock({
      template: barisTemplate({
        template_html: '<p>{{no_surat}} | {{nama_siswa}} | {{sekolah_asal_tujuan}} | {{keperluan}}</p>',
      }),
    });
    await m.service.buat(
      { id_template: ID_TEMPLATE, id_siswa: ID_SISWA, data_isian: { keperluan: 'Pindah', no_surat: 'PALSU/999' } },
      aktorDari(uAdmin),
    );
    expect(m.panggilan.create[0].data.konten_final).toContain('(Belum diterbitkan) | Citra Sintetis | SMPN 2 | Pindah');
    expect(m.panggilan.create[0].data.konten_final).not.toContain('PALSU/999');
  });

  it('ubah: mengembalikan 423 Locked jika surat terkunci dan 409 jika sudah DIAJUKAN', async () => {
    const mLocked = buatMock({ surat: barisSurat({ status_surat: 'DITANDATANGANI', is_locked: true }) });
    const err = await mLocked.service.ubah(ID_SURAT, { data_isian: { keperluan: 'X' } }, aktorDari(uAdmin)).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(HttpException);
    expect((err as HttpException).getStatus()).toBe(HttpStatus.LOCKED);

    await expect(
      buatMock({ surat: barisSurat({ status_surat: 'DIAJUKAN' }) }).service.ubah(ID_SURAT, { data_isian: { keperluan: 'X' } }, aktorDari(uAdmin)),
    ).rejects.toThrow(ConflictException);
  });

  it('ajukan: menerbitkan nomor surat berurut dengan advisory lock dan menolak non-DRAFT (409)', async () => {
    const m = buatMock({ surat: barisSurat({ status_surat: 'DRAFT' }), urutMaks: 12 });
    const res = await m.service.ajukan(ID_SURAT, aktorDari(uAdmin));
    expect(m.panggilan.update[0].data.status_surat).toBe('DIAJUKAN');
    expect(m.panggilan.update[0].data.no_surat).toMatch(/^013\/SKA-SMP\/[IVX]+\/\d{4}$/);
    expect(res.data.status_surat).toBe('DIAJUKAN');

    await expect(
      buatMock({ surat: barisSurat({ status_surat: 'DIAJUKAN' }) }).service.ajukan(ID_SURAT, aktorDari(uAdmin)),
    ).rejects.toThrow(ConflictException);
  });

  it('tandaTangani: mengunci surat dengan barcode_ttd 64 char, menyiapkan storage_objects PENDING, dan mengantrekan job PDF', async () => {
    const m = buatMock({ surat: barisSurat({ status_surat: 'DIAJUKAN', no_surat: '013/SKA-SMP/XI/2026' }) });
    const res = await m.service.tandaTangani(ID_SURAT, uKs, aktorDari(uKs));

    expect(m.panggilan.update[0].data).toMatchObject({
      status_surat: 'DITANDATANGANI',
      id_penanda_tangan: ID_GURU_KS,
      is_locked: true,
    });
    expect(m.panggilan.update[0].data.barcode_ttd).toMatch(/^[0-9a-f]{64}$/);
    expect(m.panggilan.enqueue).toHaveLength(1);
    expect(m.panggilan.enqueue[0].payload.jenjang).toBe('SMP');
    expect(m.panggilan.enqueue[0].payload.html).toContain('013/SKA-SMP/XI/2026');
    expect(res.data.status_surat).toBe('DITANDATANGANI');
    expect(res.data.status_pdf).toBe('DIPROSES');

    // Gagal cepat 503 bila storage belum dikonfigurasi
    await expect(
      buatMock({ surat: barisSurat({ status_surat: 'DIAJUKAN' }), storageTersedia: false }).service.tandaTangani(ID_SURAT, uKs, aktorDari(uKs)),
    ).rejects.toThrow(ServiceUnavailableException);

    // Ditolak 409 bila bukan DIAJUKAN
    await expect(
      buatMock({ surat: barisSurat({ status_surat: 'DRAFT' }) }).service.tandaTangani(ID_SURAT, uKs, aktorDari(uKs)),
    ).rejects.toThrow(ConflictException);
  });

  it('bukaPdf & detail: siswa hanya boleh akses surat DITANDATANGANI miliknya; 409 saat PDF DIPROSES; 200 saat SIAP', async () => {
    await expect(
      buatMock({ surat: barisSurat({ status_surat: 'DRAFT', id_siswa: ID_SISWA }) }).service.detail(ID_SURAT, uSiswa),
    ).rejects.toThrow(ForbiddenException);

    await expect(
      buatMock({ surat: barisSurat({ status_surat: 'DITANDATANGANI', id_siswa: ID_SISWA_LAIN }) }).service.detail(ID_SURAT, uSiswa),
    ).rejects.toThrow(ForbiddenException);

    await expect(
      buatMock({ surat: barisSurat({ status_surat: 'DITANDATANGANI', id_storage_object_pdf: null }) }).service.bukaPdf(ID_SURAT, uAdmin),
    ).rejects.toThrow(ConflictException);

    await expect(
      buatMock({ surat: barisSurat({ status_surat: 'DRAFT', id_storage_object_pdf: null }) }).service.bukaPdf(ID_SURAT, uAdmin),
    ).rejects.toThrow(NotFoundException);

    const stream = await buatMock({
      surat: barisSurat({ status_surat: 'DITANDATANGANI', no_surat: '013/SKA-SMP/XI/2026', id_storage_object_pdf: ID_PDF }),
    }).service.bukaPdf(ID_SURAT, uSiswa);
    expect(stream).toBeInstanceOf(StreamableFile);
  });

  it('normalisasiDataIsian: menolak kunci tidak valid dan nilai non-primitif', () => {
    expect(() => normalisasiDataIsian({ 'nama-salah': 'x' })).toThrow(BadRequestException);
    expect(() => normalisasiDataIsian({ ok: { bersarang: true } })).toThrow(BadRequestException);
    expect(normalisasiDataIsian({ keperluan: '  Beasiswa  ', angka: 2026 })).toEqual({ keperluan: 'Beasiswa', angka: '2026' });
  });
});
