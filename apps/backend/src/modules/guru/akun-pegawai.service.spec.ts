import { AkunPegawaiService } from './akun-pegawai.service';

interface Opsi {
  /** Role yang dimiliki akun di jenjang itu (hasil SELECT sebelum dicabut). */
  rolesAda?: string[];
  /** Isi data_sebelum jejak audit terakhir; null = tidak ada jejak. */
  audit?: unknown;
  /** Jumlah baris yang terpengaruh UPDATE users (1 = akun ikut dinonaktifkan atau diaktifkan, 0 = tidak). */
  barisUsers?: number;
}

/** Tx palsu: mencatat tiap pernyataan SQL (teks dengan ? pengganti nilai) dan nilai yang dikirim. */
function tx(o: Opsi = {}) {
  const sql: string[] = [];
  const nilai: unknown[][] = [];
  const catat = (s: TemplateStringsArray, v: unknown[]) => { sql.push(s.join('?').replace(/\s+/g, ' ').trim()); nilai.push(v); };
  const t = {
    $executeRaw: async (s: TemplateStringsArray, ...v: unknown[]) => {
      catat(s, v);
      return s.join('?').includes('UPDATE schema_yayasan.users') ? (o.barisUsers ?? 1) : 1;
    },
    $queryRaw: async (s: TemplateStringsArray, ...v: unknown[]) => {
      catat(s, v);
      if (s.join('?').includes('FROM schema_yayasan.audit_log')) return o.audit === undefined || o.audit === null ? [] : [{ data: o.audit }];
      return (o.rolesAda ?? []).map((nama_role) => ({ nama_role }));
    },
  };
  return { t: t as never, sql, nilai };
}
const svc = () => new AkunPegawaiService({} as never);
const adaSql = (sql: string[], potongan: string) => sql.some((s) => s.includes(potongan));
const isiAudit = (sql: string[], nilai: unknown[][]) => {
  const i = sql.findIndex((s) => s.includes('INSERT INTO schema_yayasan.audit_log'));
  return { i, teks: sql[i] ?? '', nilai: nilai[i] ?? [], json: JSON.parse(String((nilai[i] ?? []).find((v) => typeof v === 'string' && v.startsWith('{')) ?? 'null')) };
};

describe('AkunPegawaiService.hentikan (BUG-101)', () => {
  const p = { aktorId: 'u-admin', tabel: 'staf' as const, idProfil: 's-1', idUser: 'u-1', roles: ['STAF_TU', 'KASIR', 'BENDAHARA'] as never, jenjang: 'SD' as const };

  it('mencabut role modul dan semua sesi, mengembalikan role yang benar-benar dicabut', async () => {
    const { t, sql } = tx({ rolesAda: ['KASIR'] });
    const r = await svc().hentikan(t, p);
    expect(r.roles).toEqual(['KASIR']);
    expect(adaSql(sql, 'DELETE FROM schema_yayasan.user_roles')).toBe(true);
    expect(adaSql(sql, 'UPDATE schema_yayasan.refresh_tokens SET is_revoked = true')).toBe(true);
  });

  it('akun yang tidak punya role atau jenjang lain ikut dinonaktifkan (users.is_active), sehingga tidak bisa login', async () => {
    const { t, sql } = tx({ rolesAda: ['KASIR'], barisUsers: 1 });
    const r = await svc().hentikan(t, p);
    expect(r.akunDinonaktifkan).toBe(true);
    const ubah = sql.find((s) => s.includes('UPDATE schema_yayasan.users')) ?? '';
    expect(ubah).toContain('SET is_active = false');
    // Syarat: belum diblokir, belum dihapus, tidak ada role tersisa, tidak ada akses jenjang lain.
    expect(ubah).toContain('u.is_active AND u.deleted_at IS NULL');
    expect(ubah).toContain('NOT EXISTS (SELECT 1 FROM schema_yayasan.user_roles');
    expect(ubah).toContain('un.kode_jenjang <> ?');
  });

  it('akun yang masih dipakai di tempat lain (UPDATE tidak mengenai baris) tetap aktif', async () => {
    const { t } = tx({ rolesAda: ['STAF_TU'], barisUsers: 0 });
    expect((await svc().hentikan(t, p)).akunDinonaktifkan).toBe(false);
  });

  it('akses jenjang dan username dibiarkan, akun tidak di-soft-delete (bisa dipulihkan)', async () => {
    const { t, sql } = tx({ rolesAda: ['KASIR'] });
    await svc().hentikan(t, p);
    expect(adaSql(sql, 'DELETE FROM schema_yayasan.user_jenjang_access')).toBe(false);
    expect(adaSql(sql, 'deleted_at = now()')).toBe(false);
  });

  it('membaca role sebelum mencabutnya, lalu menulis jejak NONAKTIFKAN_PEGAWAI berisi role dan status akun', async () => {
    const { t, sql, nilai } = tx({ rolesAda: ['KASIR'], barisUsers: 1 });
    await svc().hentikan(t, p);
    const iBaca = sql.findIndex((s) => s.includes('SELECT r.nama_role'));
    const iCabut = sql.findIndex((s) => s.includes('DELETE FROM schema_yayasan.user_roles'));
    const a = isiAudit(sql, nilai);
    expect(iBaca).toBeGreaterThanOrEqual(0);
    expect(iBaca).toBeLessThan(iCabut);
    expect(a.i).toBeGreaterThan(iCabut);
    expect(a.teks).toContain("'NONAKTIFKAN_PEGAWAI'");
    expect(a.nilai).toContain('u-admin');
    expect(a.nilai).toContain('s-1');
    expect(a.json).toEqual({ id_user: 'u-1', roles: ['KASIR'], akun_dinonaktifkan: true });
  });
});

describe('AkunPegawaiService.jejakNonaktif (BUG-101)', () => {
  it('mengambil role dari jejak terakhir, hanya yang termasuk daftar boleh, beserta status akun', async () => {
    const { t } = tx({ audit: { id_user: 'u-1', roles: ['KASIR', 'SUPER_ADMIN', 'ADMIN_JENJANG'], akun_dinonaktifkan: true } });
    expect(await svc().jejakNonaktif(t, 'staf', 's-1', ['STAF_TU', 'KASIR', 'BENDAHARA'])).toEqual({ roles: ['KASIR'], akunDinonaktifkan: true });
  });

  it('tanpa jejak atau isi tidak sah: tidak ada role dan akun tidak dianggap dinonaktifkan oleh kita', async () => {
    const kosong = { roles: [], akunDinonaktifkan: false };
    expect(await svc().jejakNonaktif(tx().t, 'guru', 'g-1', ['GURU'])).toEqual(kosong);
    expect(await svc().jejakNonaktif(tx({ audit: 'bukan-objek' }).t, 'guru', 'g-1', ['GURU'])).toEqual(kosong);
    expect(await svc().jejakNonaktif(tx({ audit: { roles: 'GURU', akun_dinonaktifkan: 'true' } }).t, 'guru', 'g-1', ['GURU'])).toEqual(kosong);
  });

  it('jejak dicari per tabel dan id profil di jenjang itu, urut terbaru', async () => {
    const { t, sql, nilai } = tx({ audit: { roles: ['GURU'] } });
    await svc().jejakNonaktif(t, 'guru', 'g-7', ['GURU']);
    expect(sql[0]).toContain("aksi = 'NONAKTIFKAN_PEGAWAI'");
    expect(sql[0]).toContain('modul = current_schema()');
    expect(sql[0]).toContain('ORDER BY created_at DESC LIMIT 1');
    expect(nilai[0]).toEqual(['guru', 'g-7']);
  });
});

describe('AkunPegawaiService.pulihkan (BUG-101)', () => {
  it('memberi kembali tiap role di jenjang itu; akun tidak disentuh bila tidak diminta', async () => {
    const { t, sql, nilai } = tx();
    await svc().pulihkan(t, 'u-1', ['GURU'], 'SD');
    expect(nilai.some((v) => v.includes('GURU') && v.includes('SD') && v.includes('u-1'))).toBe(true);
    expect(adaSql(sql, 'UPDATE schema_yayasan.users')).toBe(false);
  });

  it('mengaktifkan kembali akun yang tadi ikut dinonaktifkan, hanya akun yang belum dihapus dan memang nonaktif', async () => {
    const { t, sql } = tx();
    await svc().pulihkan(t, 'u-1', [], 'SD', true);
    const ubah = sql.find((s) => s.includes('UPDATE schema_yayasan.users')) ?? '';
    expect(ubah).toContain('SET is_active = true');
    expect(ubah).toContain('deleted_at IS NULL AND NOT is_active');
  });
});
