import { ConflictException, ForbiddenException, NotFoundException, ServiceUnavailableException, StreamableFile, UnauthorizedException } from '@nestjs/common';
import type { Jenjang, Role } from '@siakad/shared-types';
import type { AuthUser } from '../../common/guards/access';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { Readable } from 'node:stream';
import { PdfInternalController, tokenInternalSah } from './pdf-internal.controller';
import { RaporPdfService, watermarkRapor } from './rapor-pdf.service';
import { verifyTtd } from './ttd.util';

const user = (role: Role, sub: string) => ({ sub, jenjang: ['SMP'] as Jenjang[], roles: [{ role, jenjang: 'SMP' as Jenjang }] });
const aktor = { id: 'u-ks', roles: ['KEPALA_SEKOLAH'] };
const S1 = '11111111-1111-4111-8111-111111111111';
const S2 = '22222222-2222-4222-8222-222222222222';
const SEM = '99999999-9999-4999-8999-999999999999';

class PrismaClientKnownRequestError extends Error {
  constructor(message: string, readonly code: string, readonly meta?: { code?: string; message?: string }) {
    super(message);
    this.name = 'PrismaClientKnownRequestError';
  }
}

const catatan = {
  id: 'cat-1', catatan_wali_kelas: 'Rajin', sakit: 1, izin: 0, alpha: 0, keputusan: null,
  siswa: { nama_lengkap: 'Ani Budi', nisn: '001', nis: '2026001' },
  semester: { nama: 'Ganjil', tahun_ajaran: { nama: '2026/2027' } },
  rombel: { nama_rombel: '7-A', wali_kelas: { nama_lengkap: 'Bu Guru' }, kelas: { fase: 'D' } },
};

interface Opsi {
  gagalSiswa?: Record<string, PrismaClientKnownRequestError>;
  queueGagal?: boolean;
  bucketGagal?: boolean;
  rowPdf?: Record<string, unknown> | null;
  siswaSendiri?: { id: string } | null;
  anak?: { id: string } | null;
  waliRombel?: string;
  semesterKe?: number;
  sisaSpp?: string | number;
}

function buat(o: Opsi = {}) {
  const sql: string[] = [];
  const jobs: { id: string; payload: Record<string, unknown> }[] = [];
  const lampir: string[] = [];
  const db = {
    $queryRaw: async (s: TemplateStringsArray, ...v: unknown[]) => {
      const teks = s.join('?').replace(/\s+/g, ' ');
      sql.push(`${teks}|${v.join(',')}`);
      if (teks.includes('sp_setujui_rapor')) {
        const g = o.gagalSiswa?.[String(v[0])];
        if (g) throw g;
        return [];
      }
      if (teks.includes('FROM v_rapor_intrakurikuler')) return [{ nama_mapel_rapor: 'Matematika', nilai_akhir_angka: '91.23', predikat: 'A', deskripsi_capaian: 'Baik', kelompok_mapel: 'UMUM', nama_induk: null, jenis_kurikulum: 'MERDEKA' }];
      if (teks.includes('FROM rapor_catatan c JOIN siswa')) return o.rowPdf === undefined ? [] : [o.rowPdf];
      if (teks.includes('FROM tagihan_spp')) return [{ sisa: o.sisaSpp ?? 0 }];
      if (teks.includes('SELECT DISTINCT')) return [{ id_semester: SEM, semester_ke: o.semesterKe ?? 1, nama_tahun_ajaran: '2026/2027', status_rapor: 'DISETUJUI', pdf_siap: true }];
      return [];
    },
    raporCatatan: { findUnique: async () => catatan },
    raporEkstra: { findMany: async () => [{ nama_ekstrakurikuler: 'Pramuka', predikat: 'B', deskripsi: 'Aktif' }] },
    rombel: { findUnique: async () => ({ wali_kelas: { id_user: o.waliRombel ?? 'u-wali' } }) },
    siswa: { findFirst: async () => (o.siswaSendiri === undefined ? { id: S1 } : o.siswaSendiri) },
    siswaOrtu: { findFirst: async () => (o.anak === undefined ? { id: 'so-1' } : o.anak) },
  };
  const tenant = {
    jenjang: 'SMP' as Jenjang,
    db,
    yayasan: { unitJenjang: { findUnique: async () => ({ nama_jenjang: 'SMP Contoh' }) }, user: { findUnique: async () => ({ nama_lengkap: 'Pak Kepsek' }) } },
    transaksi: async (_a: unknown, fn: (t: typeof db) => Promise<unknown>) => fn(db),
  };
  const storage = {
    bucketAktif: () => { if (o.bucketGagal) throw new ServiceUnavailableException('belum dikonfigurasi'); return 'bkt'; },
    buka: async () => ({ stream: Readable.from(['%PDF-1.4']), mime: 'application/pdf', nama: 'x.pdf', ukuran: 8 }),
    simpanPdfBertanda: async () => ({ jenjang: 'SMP', modul: 'RAPOR', sha256: 'a'.repeat(64), ukuran: 4096 }),
  };
  const queue = {
    enqueuePdfRender: async (id: string, payload: Record<string, unknown>) => { if (o.queueGagal) throw new Error('redis mati'); jobs.push({ id, payload }); },
  };
  // rakitJob kini memakai client per jenjang dari PrismaManager (BUG-032: juga dipanggil tanpa konteks request).
  const manager = {
    jenjang: (j: string) => ({
      ...db,
      $queryRaw: async (s: TemplateStringsArray, ...v: unknown[]) => {
        const teks = s.join('?').replace(/\s+/g, ' ');
        if (teks.includes('FROM v_rapor_intrakurikuler')) return db.$queryRaw(s, ...v);
        lampir.push(`${j}|${teks}|${v.join(',')}`);
        return [{ dilampirkan: true }];
      },
    }),
    yayasan: tenant.yayasan,
  };
  return { svc: new RaporPdfService(tenant as never, manager as never, storage as never, queue as never), sql, jobs, lampir };
}

describe('RaporPdfService.setujui', () => {
  const lama = { h: process.env.HMAC_SIGNATURE_SECRET, p: process.env.PUBLIC_API_URL };
  beforeEach(() => { process.env.HMAC_SIGNATURE_SECRET = 'rahasia-uji'; process.env.PUBLIC_API_URL = 'https://api.contoh.sch.id'; });
  afterEach(() => {
    if (lama.h === undefined) delete process.env.HMAC_SIGNATURE_SECRET; else process.env.HMAC_SIGNATURE_SECRET = lama.h;
    if (lama.p === undefined) delete process.env.PUBLIC_API_URL; else process.env.PUBLIC_API_URL = lama.p;
  });

  it('memanggil sp_setujui_rapor, lalu (setelah commit) mengantrekan HTML ber-QR yang HMAC-nya sah', async () => {
    const { svc, sql, jobs } = buat();
    const r = await svc.setujui({ id_siswa: [S1], id_semester: SEM }, user('KEPALA_SEKOLAH', 'u-ks'), aktor);
    expect(r.data).toMatchObject({ berhasil: 1, gagal: 0 });

    const panggilan = sql.find((t) => t.includes('sp_setujui_rapor'))!;
    const [siswa, sem, penyetuju, idStorage, bucket, key] = panggilan.split('|')[1]!.split(',');
    expect([siswa, sem, penyetuju, bucket]).toEqual([S1, SEM, 'u-ks', 'bkt']);
    expect(key).toBe(`smp/rapor/${new Date().getUTCFullYear()}/${idStorage}`);

    expect(jobs).toHaveLength(1);
    expect(jobs[0]!.id).toBe(idStorage);
    const html = String(jobs[0]!.payload.html);
    expect(html).toContain('Ani Budi');
    expect(html).toContain('>91<');
    expect(html).toContain('Pramuka');
    expect(html).toContain('Fase');
    expect(html).toContain('Pak Kepsek');
    expect(html).toContain('data:image/png;base64,'); // QR tertanam
    expect(watermarkRapor()).toMatch(/^data:image\/png;base64,/);
    expect(html).toContain('<div class="watermark"><img alt="" src="data:image/png;base64,');
    const pkgPath = existsSync(join(process.cwd(), 'package.json')) && process.cwd().replace(/\\/g, '/').endsWith('/apps/backend')
      ? join(process.cwd(), 'package.json')
      : join(process.cwd(), 'apps/backend/package.json');
    const pkg = JSON.parse(readFileSync(pkgPath, 'utf8')) as { files?: string[] };
    expect(pkg.files).toContain('assets');
    const m = new RegExp(`https://api\\.contoh\\.sch\\.id/api/v1/verifikasi/${idStorage}\\.([0-9a-f]{64})`).exec(html);
    expect(m).not.toBeNull();
    expect(verifyTtd(m![1]!, 'SMP', 'RAPOR', 'cat-1', idStorage!, 'rahasia-uji')).toBe(true);
    expect(jobs[0]!.payload).toMatchObject({ jenjang: 'SMP', nama_berkas: 'rapor-2026001.pdf' });
    expect(JSON.stringify(jobs[0]!.payload)).not.toContain('rahasia-uji'); // rahasia tidak ikut ke worker
  });

  it('siswa yang ditolak database (BT409) dilaporkan dan tidak diantrekan; siswa lain tetap disetujui', async () => {
    const { svc, jobs } = buat({ gagalSiswa: { [S2]: new PrismaClientKnownRequestError('x', 'P2010', { code: 'BT422', message: 'Nilai rapor belum lengkap (2 dari 14 mapel kosong)' }) } });
    const r = await svc.setujui({ id_siswa: [S1, S2], id_semester: SEM }, user('KEPALA_SEKOLAH', 'u-ks'), aktor);
    expect(r.data).toMatchObject({ berhasil: 1, gagal: 1 });
    expect(r.data?.hasil[1]).toEqual({ id_siswa: S2, berhasil: false, pesan: 'Nilai rapor belum lengkap (2 dari 14 mapel kosong)', status: 422 });
    expect(jobs).toHaveLength(1);
  });

  it('antrean gagal setelah commit: persetujuan tetap berhasil (data sudah terkunci), tidak melempar', async () => {
    const { svc } = buat({ queueGagal: true });
    const r = await svc.setujui({ id_siswa: [S1], id_semester: SEM }, user('KEPALA_SEKOLAH', 'u-ks'), aktor);
    expect(r.data).toMatchObject({ berhasil: 1, gagal: 0 });
  });

  it('tanpa rahasia HMAC atau tanpa penyimpanan: 503 SEBELUM mengunci apa pun', async () => {
    delete process.env.HMAC_SIGNATURE_SECRET;
    const a = buat();
    await expect(a.svc.setujui({ id_siswa: [S1], id_semester: SEM }, user('KEPALA_SEKOLAH', 'u-ks'), aktor)).rejects.toBeInstanceOf(ServiceUnavailableException);
    expect(a.sql).toHaveLength(0);
    process.env.HMAC_SIGNATURE_SECRET = 'rahasia-uji';
    const b = buat({ bucketGagal: true });
    await expect(b.svc.setujui({ id_siswa: [S1], id_semester: SEM }, user('KEPALA_SEKOLAH', 'u-ks'), aktor)).rejects.toBeInstanceOf(ServiceUnavailableException);
    expect(b.sql).toHaveLength(0);
  });
});

describe('RaporPdfService.saya dan bukaPdf', () => {
  it('saya: nama semester Genap dibakukan dari semester_ke = 2', async () => {
    const r = await buat({ semesterKe: 2 }).svc.saya({}, user('SISWA', 'u-s'));
    expect(r.data[0]?.nama_semester).toBe('Semester Genap');
  });

  it('siswa membaca miliknya; siswa lain 403; orang tua wajib id anak dan harus anaknya', async () => {
    const r = await buat().svc.saya({}, user('SISWA', 'u-s'));
    expect(r.data).toEqual([{ id_siswa: S1, id_semester: SEM, nama_semester: 'Semester Ganjil', nama_tahun_ajaran: '2026/2027', status_rapor: 'DISETUJUI', pdf: 'SIAP' }]);
    await expect(buat().svc.saya({ id_siswa: S2 }, user('SISWA', 'u-s'))).rejects.toBeInstanceOf(ForbiddenException);
    await expect(buat().svc.saya({}, user('ORANG_TUA', 'u-o'))).rejects.toBeInstanceOf(ForbiddenException);
    await expect(buat({ anak: null }).svc.saya({ id_siswa: S2 }, user('ORANG_TUA', 'u-o'))).rejects.toBeInstanceOf(ForbiddenException);
    await expect(buat().svc.saya({ id_siswa: S2 }, user('ORANG_TUA', 'u-o'))).resolves.toBeDefined();
    await expect(buat().svc.saya({}, user('GURU', 'u-g'))).rejects.toBeInstanceOf(ForbiddenException);
  });

  const row = { status_rapor: 'DISETUJUI', id_rombel: 'ro-1', nis: '2026001', id_pdf: 'sto-1' };

  it('mengalirkan PDF rapor resmi bila ATTACHED: wali kelas, kepala sekolah, orang tua; SISWA ditolak 403', async () => {
    for (const u of [user('WALI_KELAS', 'u-wali'), user('KEPALA_SEKOLAH', 'u-ks'), user('ORANG_TUA', 'u-o')]) {
      const f = await buat({ rowPdf: row }).svc.bukaPdf(S1, { id_semester: SEM }, u);
      expect(f).toBeInstanceOf(StreamableFile);
      expect(f.getHeaders()).toMatchObject({ type: 'application/pdf', disposition: 'inline; filename="rapor-2026001.pdf"' });
    }
    await expect(buat({ rowPdf: row }).svc.bukaPdf(S1, { id_semester: SEM }, user('SISWA', 'u-s'))).rejects.toThrow(/Transkrip Nilai/);
  });

  it('bukan haknya 403: siswa, anak orang lain, wali kelas rombel lain', async () => {
    await expect(buat({ rowPdf: row, siswaSendiri: { id: S2 } }).svc.bukaPdf(S1, { id_semester: SEM }, user('SISWA', 'u-s'))).rejects.toBeInstanceOf(ForbiddenException);
    await expect(buat({ rowPdf: row, anak: null }).svc.bukaPdf(S1, { id_semester: SEM }, user('ORANG_TUA', 'u-o'))).rejects.toBeInstanceOf(ForbiddenException);
    await expect(buat({ rowPdf: row, waliRombel: 'u-lain' }).svc.bukaPdf(S1, { id_semester: SEM }, user('WALI_KELAS', 'u-wali'))).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('siswa meminta rapor resmi yang tidak ada tetap 403 (bukan 404), jadi keberadaan rapor tidak bocor', async () => {
    await expect(buat({ rowPdf: undefined }).svc.bukaPdf(S1, { id_semester: SEM }, user('SISWA', 'u-s'))).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('belum ada baris 404; disetujui tetapi PDF belum terlampir 409; belum disetujui 404', async () => {
    await expect(buat({ rowPdf: null }).svc.bukaPdf(S1, { id_semester: SEM }, user('KEPALA_SEKOLAH', 'u-ks'))).rejects.toBeInstanceOf(NotFoundException);
    await expect(buat({ rowPdf: { ...row, id_pdf: null } }).svc.bukaPdf(S1, { id_semester: SEM }, user('KEPALA_SEKOLAH', 'u-ks'))).rejects.toBeInstanceOf(ConflictException);
    await expect(buat({ rowPdf: { ...row, id_pdf: null, status_rapor: 'DRAFT' } }).svc.bukaPdf(S1, { id_semester: SEM }, user('KEPALA_SEKOLAH', 'u-ks'))).rejects.toBeInstanceOf(NotFoundException);
  });

  it('BUG-03 / AUD-04: ORANG_TUA ditolak 403 saat SPP belum lunas; KS & wali kelas tetap bisa membuka', async () => {
    await expect(buat({ rowPdf: row, sisaSpp: '350000' }).svc.bukaPdf(S1, { id_semester: SEM }, user('ORANG_TUA', 'u-o'))).rejects.toThrow(/SPP/);
    await expect(buat({ rowPdf: row, sisaSpp: '350000' }).svc.bukaPdf(S1, { id_semester: SEM }, user('KEPALA_SEKOLAH', 'u-ks'))).resolves.toBeInstanceOf(StreamableFile);
    await expect(buat({ rowPdf: row, sisaSpp: '350000' }).svc.bukaPdf(S1, { id_semester: SEM }, user('WALI_KELAS', 'u-wali'))).resolves.toBeInstanceOf(StreamableFile);
  });

  it('AUD-04 anti-oracle: ORANG_TUA mengakses non-anak saat rapor tidak ada tetap 403 (bukan 404)', async () => {
    await expect(buat({ rowPdf: undefined, anak: null }).svc.bukaPdf(S1, { id_semester: SEM }, user('ORANG_TUA', 'u-o'))).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('AUD-04 multi-role WALI_KELAS+ORANG_TUA mengakses anak di rombel lain fallback ke kepemilikan ortu dan gerbang SPP', async () => {
    const multi: AuthUser = {
      sub: 'u-multi',
      jenjang: ['SMP'],
      roles: [{ role: 'WALI_KELAS', jenjang: 'SMP' }, { role: 'ORANG_TUA', jenjang: 'SMP' }],
    };
    await expect(buat({ rowPdf: row, waliRombel: 'u-lain', sisaSpp: 0 }).svc.bukaPdf(S1, { id_semester: SEM }, multi)).resolves.toBeInstanceOf(StreamableFile);
    await expect(buat({ rowPdf: row, waliRombel: 'u-lain', sisaSpp: '250000' }).svc.bukaPdf(S1, { id_semester: SEM }, multi)).rejects.toThrow(/SPP/);
  });
});

describe('RaporPdfService.transkripSaya dan unduhPdfTranskrip', () => {
  const SEM2 = '88888888-8888-4888-8888-888888888888';

  function buatTranskrip(opsi: { sem?: Record<string, unknown>[]; mapel?: Record<string, unknown>[] } = {}) {
    const semDefault = [
      {
        id_semester: SEM, kode_tahun_ajaran: '2026/2027', nama_tahun_ajaran: 'Tahun Ajaran 2026/2027',
        semester_ke: 1, nama_semester: 'Semester Ganjil', nama_rombel: '7-A', tingkat: '7', fase: 'D',
        status_rapor: 'DISETUJUI', sakit: 1, izin: 0, alpha: 0, catatan_wali_kelas: 'Baik sekali', keputusan: null,
      },
      {
        id_semester: SEM2, kode_tahun_ajaran: '2026/2027', nama_tahun_ajaran: 'Tahun Ajaran 2026/2027',
        semester_ke: 2, nama_semester: 'Semester Genap', nama_rombel: '7-A', tingkat: '7', fase: 'D',
        status_rapor: 'DRAFT', sakit: 2, izin: 1, alpha: 0, catatan_wali_kelas: 'Rahasia draft', keputusan: 'NAIK',
      },
    ];
    const mapelDefault = [
      {
        id_semester: SEM, id_mata_pelajaran: 'mp-1', nama_mapel_rapor: 'Matematika', kelompok_mapel: 'UMUM',
        urutan_rapor: 1, jenis_kurikulum: 'MERDEKA', nilai_akhir_angka: '90', predikat: 'A', deskripsi_capaian: 'Sangat baik',
      },
      {
        id_semester: SEM, id_mata_pelajaran: 'mp-2', nama_mapel_rapor: 'Bahasa Indonesia', kelompok_mapel: 'UMUM',
        urutan_rapor: 2, jenis_kurikulum: 'MERDEKA', nilai_akhir_angka: '84', predikat: 'B', deskripsi_capaian: 'Baik',
      },
    ];
    const db = {
      siswa: { findFirst: async () => ({ id: S1, nama_lengkap: 'Ani Budi', nis: '2026001', nisn: '0012345678' }) },
      siswaOrtu: { findFirst: async () => ({ id: 'so-1' }) },
      $queryRaw: async (s: TemplateStringsArray) => {
        const teks = s.join('?');
        if (teks.includes('SELECT DISTINCT ON')) return opsi.sem ?? semDefault;
        if (teks.includes('FROM v_rapor_intrakurikuler')) return opsi.mapel ?? mapelDefault;
        return [];
      },
    };
    const yayasan = { unitJenjang: { findUnique: async () => ({ alamat: 'Jl. Marelan Raya III No. 100' }) } };
    const tenant = { jenjang: 'SMP' as Jenjang, db };
    const manager = { yayasan };
    return new RaporPdfService(tenant as never, manager as never, {} as never, {} as never);
  }

  it('transkripSaya menampilkan nilai hanya untuk semester DISETUJUI dan menyembunyikan isi semester DRAFT', async () => {
    const svc = buatTranskrip();
    const res = await svc.transkripSaya({}, user('SISWA', 'u-s'));
    expect(res.data.siswa).toMatchObject({ id: S1, nama_lengkap: 'Ani Budi', nis: '2026001' });
    const disetujui = res.data.semester.find((s) => s.id_semester === SEM)!;
    const draft = res.data.semester.find((s) => s.id_semester === SEM2)!;
    expect(disetujui.mapel).toHaveLength(2);
    expect(disetujui.rata_rata).toBe(87);
    expect(disetujui.catatan_wali_kelas).toBe('Baik sekali');
    expect(draft.mapel).toEqual([]);
    expect(draft.rata_rata).toBeNull();
    expect(draft.catatan_wali_kelas).toBeNull();
    expect(draft.keputusan).toBeNull();
  });

  it('unduhPdfTranskrip mengalirkan PDF attachment valid untuk semester disetujui dan 404 untuk semester DRAFT', async () => {
    const svc = buatTranskrip();
    const file = await svc.unduhPdfTranskrip({ id_semester: SEM }, user('SISWA', 'u-s'));
    expect(file).toBeInstanceOf(StreamableFile);
    expect(file.getHeaders()).toMatchObject({
      type: 'application/pdf',
      disposition: 'attachment; filename="transkrip-nilai-2026001-2026-2027-s1.pdf"',
    });
    const chunks: Buffer[] = [];
    for await (const c of file.getStream()) chunks.push(Buffer.from(c));
    const teks = Buffer.concat(chunks).toString('latin1');
    expect(teks.startsWith('%PDF-1.4')).toBe(true);
    expect(teks).toContain('TRANSKRIP NILAI AKADEMIK');
    expect(teks).toContain('BUKAN RAPOR RESMI');

    await expect(svc.unduhPdfTranskrip({ id_semester: SEM2 }, user('SISWA', 'u-s'))).rejects.toBeInstanceOf(NotFoundException);
  });
});

describe('RaporPdfService.transkrip: syarat SPP lunas dan nama semester', () => {
  const SEM2 = '88888888-8888-4888-8888-888888888888';
  const semBase = {
    kode_tahun_ajaran: '2026/2027', nama_tahun_ajaran: 'Tahun Ajaran 2026/2027', nama_rombel: '7-A', tingkat: '7', fase: 'D',
    status_rapor: 'DISETUJUI', sakit: 1, izin: 0, alpha: 0, catatan_wali_kelas: 'Catatan', keputusan: null,
  };
  const mapel = (id: string) => ({
    id_semester: id, id_mata_pelajaran: 'mp-1', nama_mapel_rapor: 'Matematika', kelompok_mapel: 'UMUM',
    urutan_rapor: 1, jenis_kurikulum: 'MERDEKA', nilai_akhir_angka: '90', predikat: 'A', deskripsi_capaian: 'Baik',
  });

  function buat(sem: Record<string, unknown>[]) {
    const db = {
      siswa: { findFirst: async () => ({ id: S1, nama_lengkap: 'Ani Budi', nis: '2026001', nisn: '0012345678' }) },
      siswaOrtu: { findFirst: async () => ({ id: 'so-1' }) },
      $queryRaw: async (st: TemplateStringsArray, ...nilai: unknown[]) => {
        const teks = st.join('?');
        if (teks.includes('SELECT DISTINCT ON')) {
          expect(teks).toContain("j.kategori = 'SPP'"); // gerbang SPP ada di query yang sama dengan data semester
          return sem;
        }
        if (teks.includes('FROM v_rapor_intrakurikuler')) {
          const ids = nilai.flat() as string[]; // hanya semester terbuka yang boleh ikut diminta
          return ids.filter((i) => typeof i === 'string' && (i === SEM || i === SEM2)).map(mapel);
        }
        return [];
      },
    };
    const manager = { yayasan: { unitJenjang: { findUnique: async () => ({ alamat: 'Jl. Contoh' }) } } };
    return new RaporPdfService({ jenjang: 'SMP' as Jenjang, db } as never, manager as never, {} as never, {} as never);
  }

  it('semester DISETUJUI tetapi SPP belum lunas: nilai disembunyikan, spp_lunas=false, sisa_spp terisi', async () => {
    const svc = buat([{ ...semBase, id_semester: SEM, semester_ke: 1, nama_semester: 'Semester Ganjil', sisa_spp: '150000' }]);
    const sem = (await svc.transkripSaya({}, user('SISWA', 'u-s'))).data.semester[0]!;
    expect(sem).toMatchObject({ status_rapor: 'DISETUJUI', spp_lunas: false, sisa_spp: 150000, mapel: [], rata_rata: null, catatan_wali_kelas: null, keputusan: null, sakit: null });
  });

  it('SPP lunas (atau belum ada tagihan): nilai tampil', async () => {
    const svc = buat([
      { ...semBase, id_semester: SEM, semester_ke: 1, nama_semester: 'Semester Ganjil', sisa_spp: '0' },
      { ...semBase, id_semester: SEM2, semester_ke: 2, nama_semester: 'Semester Genap', sisa_spp: null },
    ]);
    const semua = (await svc.transkripSaya({}, user('SISWA', 'u-s'))).data.semester;
    expect(semua.every((s) => s.spp_lunas && s.sisa_spp === 0 && s.mapel.length === 1)).toBe(true);
  });

  it('PDF: semester menunggak ditolak 403 dengan pesan SPP; tanpa id_semester hanya semester lunas yang dicetak', async () => {
    const campur = buat([
      { ...semBase, id_semester: SEM, semester_ke: 1, nama_semester: 'Semester Ganjil', sisa_spp: '100000' },
      { ...semBase, id_semester: SEM2, semester_ke: 2, nama_semester: 'Semester Genap', sisa_spp: '0' },
    ]);
    await expect(campur.unduhPdfTranskrip({ id_semester: SEM }, user('SISWA', 'u-s'))).rejects.toBeInstanceOf(ForbiddenException);
    await expect(campur.unduhPdfTranskrip({ id_semester: SEM }, user('SISWA', 'u-s'))).rejects.toThrow(/SPP.*belum lunas/);
    const file = await campur.unduhPdfTranskrip({}, user('SISWA', 'u-s'));
    const chunks: Buffer[] = [];
    for await (const c of file.getStream()) chunks.push(Buffer.from(c));
    const teks = Buffer.concat(chunks).toString('latin1');
    expect(teks.startsWith('%PDF-1.4')).toBe(true);
    expect(teks).toContain('Semester Genap');
    expect(teks).not.toContain('Semester Ganjil');

    const semuaTunggak = buat([{ ...semBase, id_semester: SEM, semester_ke: 1, nama_semester: 'Semester Ganjil', sisa_spp: '100000' }]);
    await expect(semuaTunggak.unduhPdfTranskrip({}, user('SISWA', 'u-s'))).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('nama_semester dibakukan dari semester_ke walau data lama bernama "Ganjil"/"Genap"', async () => {
    const svc = buat([
      { ...semBase, id_semester: SEM, semester_ke: 1, nama_semester: 'Ganjil', sisa_spp: '0' },
      { ...semBase, id_semester: SEM2, semester_ke: 2, nama_semester: 'genap 26', sisa_spp: '0' },
    ]);
    const nama = (await svc.transkripSaya({}, user('SISWA', 'u-s'))).data.semester.map((s) => s.nama_semester).sort();
    expect(nama).toEqual(['Semester Ganjil', 'Semester Genap']);
  });
});

describe('RaporPdfService.terimaPdf dan endpoint internal', () => {
  it('menyimpan PDF lalu memanggil sp_lampirkan_pdf_ttd di schema jenjang objek itu', async () => {
    const { svc, lampir } = buat();
    const r = await svc.terimaPdf('sto-1', Readable.from(['%PDF']));
    expect(lampir[0]).toContain('SMP|');
    expect(lampir[0]).toContain('sp_lampirkan_pdf_ttd');
    expect(lampir[0]).toContain(`sto-1,${'a'.repeat(64)},4096`);
    expect(r.data).toEqual({ id_storage: 'sto-1', sha256: 'a'.repeat(64), ukuran: 4096, dilampirkan: true });
  });

  it('tokenInternalSah: sama persis saja; kosong atau beda panjang ditolak', () => {
    expect(tokenInternalSah('abc', 'abc')).toBe(true);
    expect(tokenInternalSah('abd', 'abc')).toBe(false);
    expect(tokenInternalSah('ab', 'abc')).toBe(false);
    expect(tokenInternalSah(undefined, 'abc')).toBe(false);
    expect(tokenInternalSah('abc', undefined)).toBe(false);
    expect(tokenInternalSah('', '')).toBe(false);
  });

  it('endpoint: tanpa PDF_WORKER_TOKEN 503 (tertutup), token salah 401, token benar meneruskan aliran', async () => {
    const lama = process.env.PDF_WORKER_TOKEN;
    const dipanggil: string[] = [];
    const ctrl = new PdfInternalController({ terimaPdf: async (id: string) => { dipanggil.push(id); return { ok: true }; } } as never);
    const req = Readable.from(['%PDF']) as never;
    try {
      delete process.env.PDF_WORKER_TOKEN;
      expect(() => ctrl.terima('sto-1', 'x', req)).toThrow(ServiceUnavailableException);
      process.env.PDF_WORKER_TOKEN = 'token-rahasia';
      expect(() => ctrl.terima('sto-1', 'salah', req)).toThrow(UnauthorizedException);
      expect(() => ctrl.terima('sto-1', undefined, req)).toThrow(UnauthorizedException);
      await ctrl.terima('sto-1', 'token-rahasia', req);
      expect(dipanggil).toEqual(['sto-1']);
    } finally {
      if (lama === undefined) delete process.env.PDF_WORKER_TOKEN; else process.env.PDF_WORKER_TOKEN = lama;
    }
  });
});

describe('RaporPdfService.kirimUlangPending (BUG-032)', () => {
  const lamaH = process.env.HMAC_SIGNATURE_SECRET;
  beforeEach(() => { process.env.HMAC_SIGNATURE_SECRET = 'rahasia-uji'; });
  afterEach(() => { if (lamaH === undefined) delete process.env.HMAC_SIGNATURE_SECRET; else process.env.HMAC_SIGNATURE_SECRET = lamaH; });
  const ID_REC = '33333333-3333-4333-8333-333333333333';
  const siapkan = (o: { status?: string; jenjang?: string; hasilAntre?: 'dikirim' | 'masih-antre'; audit?: unknown[] } = {}) => {
    const kueri: string[] = [];
    const dikirim: { id: string; payload: Record<string, unknown> }[] = [];
    const yayasan = {
      $queryRaw: async (s: TemplateStringsArray, ...v: unknown[]) => {
        const t = s.join('?').replace(/\s+/g, ' ');
        kueri.push(`${t}|${v.join(',')}`);
        if (t.includes('FROM storage_objects')) return [{ id: 'st-1', jenjang_unit: o.jenjang ?? 'SMP', id_record_asal: ID_REC }];
        if (t.includes('FROM audit_log')) return o.audit ?? [{ id_user: 'u-ks', created_at: new Date('2026-11-17T13:24:38Z') }];
        return [];
      },
      unitJenjang: { findUnique: async () => ({ nama_jenjang: 'SMP Contoh' }) },
      user: { findUnique: async (x: { where: { id: string } }) => ({ nama_lengkap: x.where.id === 'u-ks' ? 'Bu Kepsek' : '?' }) },
    };
    const db = {
      raporCatatan: {
        findUnique: async (x: { where: { id?: string } }) => (x.where.id
          ? { id_siswa: 's-1', id_semester: 'sem-1', status_rapor: o.status ?? 'DISETUJUI' }
          : {
            id: ID_REC, catatan_wali_kelas: null, sakit: 0, izin: 0, alpha: 0, keputusan: null,
            siswa: { nama_lengkap: 'Ani', nisn: '1', nis: '2026001' },
            semester: { nama: 'Ganjil', tahun_ajaran: { nama: '2026/2027' } },
            rombel: { nama_rombel: '7-A', wali_kelas: null, kelas: { fase: 'D' } },
          }),
      },
      raporEkstra: { findMany: async () => [] },
      $queryRaw: async () => [],
    };
    const manager = { yayasan, jenjang: () => db };
    const queue = { kirimUlangPdfRender: async (id: string, payload: Record<string, unknown>) => { dikirim.push({ id, payload }); return o.hasilAntre ?? 'dikirim'; } };
    return { svc: new RaporPdfService({} as never, manager as never, {} as never, queue as never), kueri, dikirim };
  };

  it('objek PENDING lama dirakit ulang dan dikirim; penyetuju dan tanggal dari audit persetujuan', async () => {
    const { svc, kueri, dikirim } = siapkan();
    const r = await svc.kirimUlangPending(10);
    expect(r).toEqual({ dikirim: 1, masih_antre: 0, dilewati: 0, gagal: 0 });
    expect(kueri[0]).toContain("status_berkas = 'PENDING'");
    expect(kueri[0]).toMatch(/make_interval\(mins => \?::int\).*\|10$/);
    expect(dikirim[0]!.id).toBe('st-1');
    expect(String(dikirim[0]!.payload.html)).toContain('Bu Kepsek');
    expect(String(dikirim[0]!.payload.html)).toContain('17 November 2026');
  });

  it('job masih antre tidak dihitung terkirim; rapor belum DISETUJUI dan jenjang tak dikenal dilewati', async () => {
    expect(await siapkan({ hasilAntre: 'masih-antre' }).svc.kirimUlangPending()).toMatchObject({ dikirim: 0, masih_antre: 1 });
    expect(await siapkan({ status: 'DIAJUKAN' }).svc.kirimUlangPending()).toMatchObject({ dikirim: 0, dilewati: 1 });
    expect(await siapkan({ jenjang: 'XYZ' }).svc.kirimUlangPending()).toMatchObject({ dikirim: 0, dilewati: 1 });
  });
});
