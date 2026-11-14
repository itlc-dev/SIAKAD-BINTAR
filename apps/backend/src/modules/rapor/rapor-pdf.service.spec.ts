import { ConflictException, ForbiddenException, NotFoundException, ServiceUnavailableException, StreamableFile, UnauthorizedException } from '@nestjs/common';
import type { Jenjang, Role } from '@siakad/shared-types';
import { Readable } from 'node:stream';
import { PdfInternalController, tokenInternalSah } from './pdf-internal.controller';
import { RaporPdfService } from './rapor-pdf.service';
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
  rombel: { nama_rombel: '7-A', wali_kelas: { nama_lengkap: 'Bu Guru' } },
};

interface Opsi {
  gagalSiswa?: Record<string, PrismaClientKnownRequestError>;
  queueGagal?: boolean;
  bucketGagal?: boolean;
  rowPdf?: Record<string, unknown> | null;
  siswaSendiri?: { id: string } | null;
  anak?: { id: string } | null;
  waliRombel?: string;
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
      if (teks.includes('FROM v_rapor_intrakurikuler')) return [{ nama_mapel_rapor: 'Matematika', nilai_akhir_angka: '91.23', predikat: 'A', deskripsi_capaian: 'Baik' }];
      if (teks.includes('FROM rapor_catatan c JOIN siswa')) return o.rowPdf === undefined ? [] : [o.rowPdf];
      if (teks.includes('SELECT DISTINCT')) return [{ id_semester: SEM, nama_semester: 'Ganjil', nama_tahun_ajaran: '2026/2027', status_rapor: 'DISETUJUI', pdf_siap: true }];
      return [];
    },
    raporCatatan: { findUnique: async () => catatan },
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
  const manager = {
    jenjang: (j: string) => ({ $queryRaw: async (s: TemplateStringsArray, ...v: unknown[]) => { lampir.push(`${j}|${s.join('?').replace(/\s+/g, ' ')}|${v.join(',')}`); return [{ dilampirkan: true }]; } }),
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
    expect(html).toContain('91,23');
    expect(html).toContain('Pak Kepsek');
    expect(html).toContain('data:image/png;base64,'); // QR tertanam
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
  it('siswa membaca miliknya; siswa lain 403; orang tua wajib id anak dan harus anaknya', async () => {
    const r = await buat().svc.saya({}, user('SISWA', 'u-s'));
    expect(r.data).toEqual([{ id_siswa: S1, id_semester: SEM, nama_semester: 'Ganjil', nama_tahun_ajaran: '2026/2027', status_rapor: 'DISETUJUI', pdf: 'SIAP' }]);
    await expect(buat().svc.saya({ id_siswa: S2 }, user('SISWA', 'u-s'))).rejects.toBeInstanceOf(ForbiddenException);
    await expect(buat().svc.saya({}, user('ORANG_TUA', 'u-o'))).rejects.toBeInstanceOf(ForbiddenException);
    await expect(buat({ anak: null }).svc.saya({ id_siswa: S2 }, user('ORANG_TUA', 'u-o'))).rejects.toBeInstanceOf(ForbiddenException);
    await expect(buat().svc.saya({ id_siswa: S2 }, user('ORANG_TUA', 'u-o'))).resolves.toBeDefined();
    await expect(buat().svc.saya({}, user('GURU', 'u-g'))).rejects.toBeInstanceOf(ForbiddenException);
  });

  const row = { status_rapor: 'DISETUJUI', id_rombel: 'ro-1', nis: '2026001', id_pdf: 'sto-1' };

  it('mengalirkan PDF bila ATTACHED: siswa sendiri, wali kelas rombelnya, kepala sekolah', async () => {
    for (const u of [user('SISWA', 'u-s'), user('WALI_KELAS', 'u-wali'), user('KEPALA_SEKOLAH', 'u-ks')]) {
      const f = await buat({ rowPdf: row }).svc.bukaPdf(S1, { id_semester: SEM }, u);
      expect(f).toBeInstanceOf(StreamableFile);
      expect(f.getHeaders()).toMatchObject({ type: 'application/pdf', disposition: 'inline; filename="rapor-2026001.pdf"' });
    }
  });

  it('bukan haknya 403: siswa lain, anak orang lain, wali kelas rombel lain', async () => {
    await expect(buat({ rowPdf: row, siswaSendiri: { id: S2 } }).svc.bukaPdf(S1, { id_semester: SEM }, user('SISWA', 'u-s'))).rejects.toBeInstanceOf(ForbiddenException);
    await expect(buat({ rowPdf: row, anak: null }).svc.bukaPdf(S1, { id_semester: SEM }, user('ORANG_TUA', 'u-o'))).rejects.toBeInstanceOf(ForbiddenException);
    await expect(buat({ rowPdf: row, waliRombel: 'u-lain' }).svc.bukaPdf(S1, { id_semester: SEM }, user('WALI_KELAS', 'u-wali'))).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('belum ada baris 404; disetujui tetapi PDF belum terlampir 409; belum disetujui 404', async () => {
    await expect(buat({ rowPdf: null }).svc.bukaPdf(S1, { id_semester: SEM }, user('KEPALA_SEKOLAH', 'u-ks'))).rejects.toBeInstanceOf(NotFoundException);
    await expect(buat({ rowPdf: { ...row, id_pdf: null } }).svc.bukaPdf(S1, { id_semester: SEM }, user('KEPALA_SEKOLAH', 'u-ks'))).rejects.toBeInstanceOf(ConflictException);
    await expect(buat({ rowPdf: { ...row, id_pdf: null, status_rapor: 'DRAFT' } }).svc.bukaPdf(S1, { id_semester: SEM }, user('KEPALA_SEKOLAH', 'u-ks'))).rejects.toBeInstanceOf(NotFoundException);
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
