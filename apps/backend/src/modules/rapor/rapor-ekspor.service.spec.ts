import 'reflect-metadata';
import { NotFoundException, ServiceUnavailableException, StreamableFile, UnprocessableEntityException } from '@nestjs/common';
import type { Jenjang, Role } from '@siakad/shared-types';
import { Readable } from 'node:stream';
import { ROLES } from '../../common/guards/access';
import { hitungCrc32 } from '../../common/zip-stream';
import { RaporController } from './rapor.controller';
import { bangunNamaArsipZip, RaporEksporService, sanitasiSegmenNama } from './rapor-ekspor.service';

const adminUser = {
  sub: 'u-aj',
  jenjang: ['SMP'] as Jenjang[],
  roles: [{ role: 'ADMIN_JENJANG' as Role, jenjang: 'SMP' as Jenjang }],
};

const SEM = {
  id: '99999999-9999-4999-8999-999999999999',
  nama: 'Semester Ganjil',
  semester_ke: 1,
  tahun_ajaran: { kode: '2026/2027', nama: 'Tahun Ajaran 2026/2027' },
};

const ROMBEL_7A = '11111111-1111-4111-8111-111111111111';
const ROMBEL_7B = '22222222-2222-4222-8222-222222222222';

interface MockOpsi {
  semester?: typeof SEM | null;
  rombel?: { id: string; nama_rombel: string } | null;
  baris?: Record<string, unknown>[];
  berkas?: Record<string, Buffer | Error>;
  storageOff?: boolean;
}

function buat(o: MockOpsi = {}) {
  const auditLogs: unknown[] = [];
  const db = {
    semester: {
      findUnique: async () => (o.semester === undefined ? SEM : o.semester),
      findFirst: async () => (o.semester === undefined ? SEM : o.semester),
    },
    rombel: {
      findFirst: async () => (o.rombel === undefined ? { id: ROMBEL_7A, nama_rombel: '7-A' } : o.rombel),
    },
    $queryRaw: async () => o.baris ?? [],
  };
  const tenant = { jenjang: 'SMP' as Jenjang, db };
  const storage = {
    bucketAktif: () => {
      if (o.storageOff) throw new ServiceUnavailableException('Penyimpanan berkas belum dikonfigurasi');
      return 'disk';
    },
    buka: async (id: string) => {
      const isi = o.berkas?.[id];
      if (isi instanceof Error) throw isi;
      const buf = isi ?? Buffer.from(`%PDF-1.4\nisi-${id}\n%%EOF`);
      return { stream: Readable.from([buf]), mime: 'application/pdf', nama: `${id}.pdf`, ukuran: buf.length };
    },
  };
  const audit = {
    catat: async (entry: unknown) => {
      auditLogs.push(entry);
    },
  };
  return { svc: new RaporEksporService(tenant as never, storage as never, audit as never), auditLogs };
}

/** Ekstrak entri dari buffer ZIP untuk memverifikasi isi arsip hasil streaming. */
function bacaEntriZip(buf: Buffer): Map<string, Buffer> {
  let eocdPos = -1;
  for (let i = buf.length - 22; i >= 0; i--) {
    if (buf.readUInt32LE(i) === 0x06054b50) { eocdPos = i; break; }
  }
  expect(eocdPos).toBeGreaterThanOrEqual(0);
  const total = buf.readUInt16LE(eocdPos + 10);
  let pos = buf.readUInt32LE(eocdPos + 16);
  const hasil = new Map<string, Buffer>();
  for (let i = 0; i < total; i++) {
    expect(buf.readUInt32LE(pos)).toBe(0x02014b50);
    const crc = buf.readUInt32LE(pos + 16);
    const size = buf.readUInt32LE(pos + 20);
    const nameLen = buf.readUInt16LE(pos + 28);
    const extraLen = buf.readUInt16LE(pos + 30);
    const commentLen = buf.readUInt16LE(pos + 32);
    const localOffset = buf.readUInt32LE(pos + 42);
    const name = buf.subarray(pos + 46, pos + 46 + nameLen).toString('utf8');
    pos += 46 + nameLen + extraLen + commentLen;

    const lNameLen = buf.readUInt16LE(localOffset + 26);
    const lExtraLen = buf.readUInt16LE(localOffset + 28);
    const dataStart = localOffset + 30 + lNameLen + lExtraLen;
    const data = buf.subarray(dataStart, dataStart + size);
    expect(hitungCrc32(data)).toBe(crc);
    hasil.set(name, data);
  }
  return hasil;
}

describe('RaporEksporService helper nama berkas', () => {
  it('sanitasiSegmenNama dan bangunNamaArsipZip menghasilkan nama bersih dan aman lintas OS', () => {
    expect(sanitasiSegmenNama('7-A / Unggulan: *1*')).toBe('7-A_Unggulan_1');
    expect(sanitasiSegmenNama('   ...  ', 'Siswa')).toBe('Siswa');
    expect(bangunNamaArsipZip('SMP', {
      id: SEM.id, nama: 'Semester Ganjil', semester_ke: 1, kode_tahun_ajaran: '2026/2027', nama_tahun_ajaran: 'TA 2026/2027',
    })).toBe('Rapor_SMP_2026_2027_Semester_Ganjil.zip');
    expect(bangunNamaArsipZip('SMKTR', {
      id: SEM.id, nama: 'Genap', semester_ke: 2, kode_tahun_ajaran: '2026/2027', nama_tahun_ajaran: 'TA 2026/2027',
    }, '10 TKR-1')).toBe('Rapor_SMKTR_2026_2027_Genap_10_TKR-1.zip');
  });
});

describe('RaporEksporService.pratinjau (ADM-53)', () => {
  it('menghitung total siswa, siap_unduh, belum_siap per rombel termasuk rombel kosong', async () => {
    const { svc } = buat({
      baris: [
        { id_rombel: ROMBEL_7A, nama_rombel: '7-A', id_siswa: 's-1', nis: '2026001', nama_lengkap: 'Ani', nomor_urut: 1, status_rapor: 'DISETUJUI', id_storage_pdf: 'sto-1' },
        { id_rombel: ROMBEL_7A, nama_rombel: '7-A', id_siswa: 's-2', nis: '2026002', nama_lengkap: 'Budi', nomor_urut: 2, status_rapor: 'DISETUJUI', id_storage_pdf: null },
        { id_rombel: ROMBEL_7A, nama_rombel: '7-A', id_siswa: 's-3', nis: '2026003', nama_lengkap: 'Cici', nomor_urut: 3, status_rapor: 'DRAFT', id_storage_pdf: null },
        { id_rombel: ROMBEL_7B, nama_rombel: '7-B', id_siswa: null, nis: null, nama_lengkap: null, nomor_urut: null, status_rapor: null, id_storage_pdf: null },
      ],
    });

    const res = await svc.pratinjau({});
    expect(res.data).toEqual({
      semester: {
        id: SEM.id,
        nama: 'Semester Ganjil',
        semester_ke: 1,
        kode_tahun_ajaran: '2026/2027',
        nama_tahun_ajaran: 'Tahun Ajaran 2026/2027',
      },
      total_siswa: 3,
      siap_unduh: 1,
      belum_siap: 2,
      per_rombel: [
        { id_rombel: ROMBEL_7A, nama_rombel: '7-A', total_siswa: 3, siap_unduh: 1, belum_siap: 2 },
        { id_rombel: ROMBEL_7B, nama_rombel: '7-B', total_siswa: 0, siap_unduh: 0, belum_siap: 0 },
      ],
    });
  });

  it('semester tidak ada atau rombel bukan milik semester melempar 404', async () => {
    await expect(buat({ semester: null }).svc.pratinjau({})).rejects.toBeInstanceOf(NotFoundException);
    await expect(buat({ rombel: null }).svc.pratinjau({ id_rombel: ROMBEL_7A })).rejects.toBeInstanceOf(NotFoundException);
  });
});

describe('RaporEksporService.eksporZip (ADM-53)', () => {
  it('mengembalikan 422 bila belum ada satu pun PDF siap unduh', async () => {
    const { svc } = buat({
      baris: [
        { id_rombel: ROMBEL_7A, nama_rombel: '7-A', id_siswa: 's-1', nis: '2026001', nama_lengkap: 'Ani', nomor_urut: 1, status_rapor: 'DRAFT', id_storage_pdf: null },
      ],
    });
    await expect(svc.eksporZip({}, adminUser)).rejects.toBeInstanceOf(UnprocessableEntityException);
  });

  it('mengembalikan 503 bila penyimpanan berkas belum dikonfigurasi sebelum mulai streaming', async () => {
    const { svc } = buat({
      storageOff: true,
      baris: [
        { id_rombel: ROMBEL_7A, nama_rombel: '7-A', id_siswa: 's-1', nis: '2026001', nama_lengkap: 'Ani', nomor_urut: 1, status_rapor: 'DISETUJUI', id_storage_pdf: 'sto-1' },
      ],
    });
    await expect(svc.eksporZip({}, adminUser)).rejects.toBeInstanceOf(ServiceUnavailableException);
  });

  it('mengalirkan ZIP valid berisi PDF per rombel dan manifest.txt (termasuk menangani berkas hilang secara anggun)', async () => {
    const pdf1 = Buffer.from('%PDF-1.4\nRapor Ani Lestari\n%%EOF');
    const pdf2 = Buffer.from('%PDF-1.4\nRapor Ani Duplikat\n%%EOF');
    const { svc, auditLogs } = buat({
      baris: [
        { id_rombel: ROMBEL_7A, nama_rombel: '7-A', id_siswa: 's-1', nis: '2026001', nama_lengkap: 'Ani Lestari', nomor_urut: 1, status_rapor: 'DISETUJUI', id_storage_pdf: 'sto-1' },
        { id_rombel: ROMBEL_7A, nama_rombel: '7-A', id_siswa: 's-2', nis: '2026001', nama_lengkap: 'Ani Lestari', nomor_urut: 2, status_rapor: 'DISETUJUI', id_storage_pdf: 'sto-2' },
        { id_rombel: ROMBEL_7A, nama_rombel: '7-A', id_siswa: 's-3', nis: '2026003', nama_lengkap: 'Hilang Disk', nomor_urut: 3, status_rapor: 'DISETUJUI', id_storage_pdf: 'sto-hilang' },
        { id_rombel: ROMBEL_7B, nama_rombel: '7-B', id_siswa: 's-4', nis: '2026004', nama_lengkap: 'Dodi Proses', nomor_urut: 1, status_rapor: 'DISETUJUI', id_storage_pdf: null },
        { id_rombel: ROMBEL_7B, nama_rombel: '7-B', id_siswa: 's-5', nis: '2026005', nama_lengkap: 'Eka Draft', nomor_urut: 2, status_rapor: 'DRAFT', id_storage_pdf: null },
      ],
      berkas: {
        'sto-1': pdf1,
        'sto-2': pdf2,
        'sto-hilang': new NotFoundException('Berkas tidak ditemukan'),
      },
    });

    const file = await svc.eksporZip({}, adminUser);
    expect(file).toBeInstanceOf(StreamableFile);
    expect(file.getHeaders()).toMatchObject({
      type: 'application/zip',
      disposition: 'attachment; filename="Rapor_SMP_2026_2027_Semester_Ganjil.zip"',
    });

    const chunks: Buffer[] = [];
    for await (const c of file.getStream()) chunks.push(Buffer.isBuffer(c) ? c : Buffer.from(c as Uint8Array));
    const entri = bacaEntriZip(Buffer.concat(chunks));

    expect([...entri.keys()]).toEqual([
      '7-A/2026001_Ani_Lestari.pdf',
      '7-A/2026001_Ani_Lestari_2.pdf',
      'manifest.txt',
    ]);
    expect(entri.get('7-A/2026001_Ani_Lestari.pdf')!.equals(pdf1)).toBe(true);
    expect(entri.get('7-A/2026001_Ani_Lestari_2.pdf')!.equals(pdf2)).toBe(true);

    const manifest = entri.get('manifest.txt')!.toString('utf8');
    expect(manifest).toContain('Jenjang         : SMP');
    expect(manifest).toContain('Berhasil Ekspor : 2');
    expect(manifest).toContain('Dilewati        : 3');
    expect(manifest).toContain('7-A/2026001_Ani_Lestari.pdf');
    expect(manifest).toContain('Hilang Disk (Berkas PDF tidak tersedia di penyimpanan)');
    expect(manifest).toContain('Dodi Proses (PDF rapor masih diproses)');
    expect(manifest).toContain('Eka Draft (Rapor belum disetujui (status: DRAFT))');

    expect(auditLogs).toHaveLength(1);
    expect(auditLogs[0]).toMatchObject({ id_user: 'u-aj', aksi: 'EKSPOR_RAPOR_ZIP', modul: 'rapor' });
  });
});

describe('RaporController @Roles ekspor-zip (ADM-53)', () => {
  const peran = (metode: keyof RaporController): string[] =>
    Reflect.getMetadata(ROLES, RaporController.prototype[metode] as object) ?? [];

  it('pratinjauEksporZip dan eksporZip dibatasi khusus ADMIN_JENJANG', () => {
    expect(peran('pratinjauEksporZip')).toEqual(['ADMIN_JENJANG']);
    expect(peran('eksporZip')).toEqual(['ADMIN_JENJANG']);
  });
});
