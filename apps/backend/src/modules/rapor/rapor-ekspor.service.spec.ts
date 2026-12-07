import { ConflictException, NotFoundException, StreamableFile, UnprocessableEntityException } from '@nestjs/common';
import { Readable } from 'node:stream';
import { RaporEksporService, sanitasiSegmenNama, selCsv } from './rapor-ekspor.service';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Baris = Record<string, any>;
const SEM_ID = '5a6b7c8d-9e0f-4a1b-8c2d-3e4f5a6b7c8d';
const ROMBEL_ID = '6a6b7c8d-9e0f-4a1b-8c2d-3e4f5a6b7c8d';
const PDF_1 = '11111111-1111-4111-8111-111111111111';
const PDF_2 = '22222222-2222-4222-8222-222222222222';
const aktor = { id: 'u-aj', roles: ['ADMIN_JENJANG'] };

async function bacaStream(s: Readable): Promise<Buffer> {
  const chunks: Buffer[] = [];
  for await (const c of s) chunks.push(Buffer.isBuffer(c) ? c : Buffer.from(c as Uint8Array));
  return Buffer.concat(chunks);
}

function buat(o: {
  semAda?: boolean;
  rombel?: Baris | null;
  kandidat?: Baris[];
  storageObjs?: Baris[];
  tahanBuka?: Promise<void>;
} = {}) {
  const auditCatat: Baris[] = [];
  const bukaDipanggil: string[] = [];
  const queryRawSql: string[] = [];
  const kandidatBawaan: Baris[] = [
    {
      id_siswa: 's-1', nisn: '9910000001', nis: '202610001', nama_lengkap: 'Citra Pratama',
      id_rombel: ROMBEL_ID, nama_kelas: 'Kelas 7', tingkat: '7', nama_rombel: '7-A', nomor_urut: 1,
      status_rapor: 'DISETUJUI', is_locked: true, id_storage_object_pdf: PDF_1,
    },
    {
      id_siswa: 's-2', nisn: '9910000002', nis: '202610002', nama_lengkap: 'Bima Saputra',
      id_rombel: ROMBEL_ID, nama_kelas: 'Kelas 7', tingkat: '7', nama_rombel: '7-A', nomor_urut: 2,
      status_rapor: 'DISETUJUI', is_locked: true, id_storage_object_pdf: PDF_2,
    },
    {
      id_siswa: 's-3', nisn: '9910000003', nis: '202610003', nama_lengkap: 'Dewi Lubis',
      id_rombel: 'r-2', nama_kelas: 'Kelas 7', tingkat: '7', nama_rombel: '7-B', nomor_urut: 1,
      status_rapor: 'DRAFT', is_locked: false, id_storage_object_pdf: null,
    },
  ];
  const storageObjsBawaan: Baris[] = [
    { id: PDF_1, status_berkas: 'ATTACHED', sha256_hash: 'a'.repeat(64), size_bytes: 1200n },
    { id: PDF_2, status_berkas: 'PENDING', sha256_hash: null, size_bytes: null },
  ];

  const tenant = {
    jenjang: 'SMP',
    db: {
      semester: {
        findUnique: async () => (o.semAda === false ? null : { id: SEM_ID, nama: 'Semester Ganjil', tahun_ajaran: { kode: '2026/2027', nama: 'TA 2026/2027' } }),
      },
      rombel: {
        findUnique: async () => (o.rombel === undefined ? { id: ROMBEL_ID, id_semester: SEM_ID, nama_rombel: '7-A' } : o.rombel),
      },
      $queryRaw: async (strings: TemplateStringsArray) => {
        queryRawSql.push(strings.join('?'));
        return o.kandidat ?? kandidatBawaan;
      },
    },
    yayasan: {
      storageObject: { findMany: async () => o.storageObjs ?? storageObjsBawaan },
      user: { findMany: async () => [{ nama_lengkap: 'Admin SMP', username: 'smp.admin' }] },
    },
  };
  const storage = {
    buka: async (id: string) => {
      bukaDipanggil.push(id);
      if (o.tahanBuka) await o.tahanBuka;
      return { stream: Readable.from([Buffer.from(`%PDF-1.4\n${id}\n%%EOF`)]), mime: 'application/pdf', nama: `${id}.pdf`, ukuran: 20 };
    },
  };
  const audit = {
    catat: async (e: Baris) => { auditCatat.push(e); },
  };
  return { svc: new RaporEksporService(tenant as never, storage as never, audit as never), auditCatat, bukaDipanggil, queryRawSql };
}

describe('sanitasiSegmenNama & selCsv', () => {
  it('menghapus karakter berbahaya dan path traversal pada segmen nama', () => {
    expect(sanitasiSegmenNama('../../etc/passwd')).toBe('etc passwd');
    expect(sanitasiSegmenNama('Kelas: 7/A* "Utama"')).toBe('Kelas 7 A Utama');
    expect(sanitasiSegmenNama('   ...   ')).toBe('tanpa-nama');
  });

  it('menetralkan formula injection dan mengutip karakter khusus CSV', () => {
    expect(selCsv('=CMD()')).toBe("'=CMD()");
    expect(selCsv('Budi, "Santoso"')).toBe('"Budi, ""Santoso"""');
  });
});

describe('RaporEksporService.ringkasan (USL-020)', () => {
  it('menghitung jumlah rapor SIAP, DIPROSES, BELUM_FINAL, estimasi ukuran, dan perincian rombel', async () => {
    const { svc, queryRawSql } = buat();
    const r = await svc.ringkasan({ id_semester: SEM_ID });
    expect(queryRawSql[0]).toContain('FROM rapor_intrakurikuler ri');
    expect(queryRawSql[0]).not.toContain('rc.id_storage_object_pdf');
    expect(r.data).toMatchObject({
      jenjang: 'SMP',
      kode_tahun_ajaran: '2026/2027',
      nama_semester: 'Semester Ganjil',
      total_siswa: 3,
      total_siap: 1,
      total_diproses: 1,
      total_belum_final: 1,
      estimasi_ukuran_bytes: 1200,
    });
    expect(r.data.rombel).toEqual([
      { id_rombel: ROMBEL_ID, nama_kelas: 'Kelas 7', nama_rombel: '7-A', total_siswa: 2, siap: 1, diproses: 1, belum_final: 0 },
      { id_rombel: 'r-2', nama_kelas: 'Kelas 7', nama_rombel: '7-B', total_siswa: 1, siap: 0, diproses: 0, belum_final: 1 },
    ]);
  });

  it('semester tidak ada: 404; rombel dari semester lain: 422', async () => {
    await expect(buat({ semAda: false }).svc.ringkasan({ id_semester: SEM_ID })).rejects.toBeInstanceOf(NotFoundException);
    await expect(buat({ rombel: null }).svc.ringkasan({ id_semester: SEM_ID, id_rombel: ROMBEL_ID })).rejects.toBeInstanceOf(NotFoundException);
    await expect(
      buat({ rombel: { id: ROMBEL_ID, id_semester: 'sem-lain', nama_rombel: '7-A' } }).svc.ringkasan({ id_semester: SEM_ID, id_rombel: ROMBEL_ID }),
    ).rejects.toBeInstanceOf(UnprocessableEntityException);
  });
});

describe('RaporEksporService.eksporZip (USL-020)', () => {
  it('mengalirkan ZIP berisi _MANIFEST.csv, _RINGKASAN.txt, dan hanya PDF final, lalu mencatat audit_log', async () => {
    const { svc, auditCatat, bukaDipanggil } = buat();
    const file = await svc.eksporZip({ id_semester: SEM_ID }, aktor);
    expect(file).toBeInstanceOf(StreamableFile);
    expect(file.getHeaders()).toMatchObject({
      type: 'application/zip',
      disposition: 'attachment; filename="SMP_2026-2027_Semester-Ganjil.zip"',
    });

    const buf = await bacaStream(file.getStream());
    const teks = buf.toString('utf8');
    expect(teks).toContain('SMP_2026-2027_Semester-Ganjil/_MANIFEST.csv');
    expect(teks).toContain('SMP_2026-2027_Semester-Ganjil/_RINGKASAN.txt');
    expect(teks).toContain('SMP_2026-2027_Semester-Ganjil/Kelas 7/7-A/9910000001_Citra Pratama.pdf');
    expect(teks).toContain('9910000001,Citra Pratama,Kelas 7,7-A,Kelas 7/7-A/9910000001_Citra Pratama.pdf');
    expect(teks).toContain('9910000002,Bima Saputra,Kelas 7,7-A,,,,DIPROSES');
    expect(teks).toContain('9910000003,Dewi Lubis,Kelas 7,7-B,,,,BELUM_FINAL');
    expect(teks).toContain('Rombel Tanpa PDF (1):');
    expect(teks).toContain('Kelas 7 / 7-B');
    expect(bukaDipanggil).toEqual([PDF_1]);
    expect(auditCatat).toHaveLength(1);
    expect(auditCatat[0]).toMatchObject({
      id_user: 'u-aj',
      aksi: 'EKSPOR_RAPOR_ZIP',
      modul: 'rapor',
      data_sesudah: { jenjang: 'SMP', id_semester: SEM_ID, jumlah_berkas: 1, belum_final: 2 },
    });
  });

  it('tanpa rapor PDF final: 422 dan kunci ekspor dilepas kembali', async () => {
    const { svc } = buat({ storageObjs: [] });
    await expect(svc.eksporZip({ id_semester: SEM_ID }, aktor)).rejects.toBeInstanceOf(UnprocessableEntityException);
    // Panggilan berikutnya tidak tertahan 409.
    await expect(svc.eksporZip({ id_semester: SEM_ID }, aktor)).rejects.toBeInstanceOf(UnprocessableEntityException);
  });

  it('hanya 1 ekspor serentak per proses backend: ekspor kedua ditolak 409 sampai yang pertama selesai', async () => {
    let lepasBuka!: () => void;
    const tahanBuka = new Promise<void>((r) => { lepasBuka = r; });
    const { svc } = buat({ tahanBuka });

    const pertama = await svc.eksporZip({ id_semester: SEM_ID }, aktor);
    await expect(svc.eksporZip({ id_semester: SEM_ID }, aktor)).rejects.toBeInstanceOf(ConflictException);

    lepasBuka();
    await bacaStream(pertama.getStream());

    // Setelah ekspor pertama selesai, ekspor berikutnya boleh jalan.
    const kedua = await svc.eksporZip({ id_semester: SEM_ID }, aktor);
    await bacaStream(kedua.getStream());
  });
});
