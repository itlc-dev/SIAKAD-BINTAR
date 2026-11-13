import { HttpException, UnauthorizedException, UnprocessableEntityException } from '@nestjs/common';
import { AuthService, formatTanggalSandi, periksaSandiBaru, susunProfil } from './auth.service';
import { LoginRateLimiter } from './login-rate-limiter';
import { PasswordService } from './password.service';
import { TokenService } from './token.service';

// Baris tabel palsu di test: bentuknya sengaja longgar.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Baris = Record<string, any>;
const unit = (kode: string, aktif = true) => ({ kode_jenjang: kode, is_active: aktif });
const userDb = (o: Baris = {}) => ({
  id: 'u-1', username: 'budi', nama_lengkap: 'Budi', email: null, avatar_url: null, password_hash: null, is_active: true,
  activated_at: new Date('2026-01-01T00:00:00Z'),
  user_roles: [{ role: { nama_role: 'GURU' }, unit_jenjang: unit('SD') }],
  user_jenjang_access: [{ unit_jenjang: unit('SD') }],
  ...o,
});

/** Database yayasan palsu: cukup untuk alur login, refresh, dan logout. */
function buat() {
  const tokens = new TokenService();
  const password = new PasswordService();
  const limiter = new LoginRateLimiter();
  const rt: Baris[] = [];
  const state = { user: userDb() as Baris | null, siswa: null as Baris | null };
  const yayasan = {
    $transaction: async (ops: Promise<unknown>[]) => Promise.all(ops),
    user: {
      findFirst: async () => state.user,
      update: async ({ data }: Baris) => { if (state.user) Object.assign(state.user, data); return state.user; },
    },
    refreshToken: {
      create: async ({ data }: Baris) => { rt.push({ id: `rt-${rt.length}`, is_revoked: false, ...data }); },
      findUnique: async ({ where }: Baris) => rt.find((r) => r.token_hash === where.token_hash) ?? null,
      updateMany: async ({ where, data }: Baris) => {
        const cocok = rt.filter((r) => (where.id ? r.id === where.id : true) && (where.id_user ? r.id_user === where.id_user : true)
          && (where.token_hash ? r.token_hash === where.token_hash : true) && r.is_revoked === where.is_revoked);
        cocok.forEach((r) => Object.assign(r, data));
        return { count: cocok.length };
      },
    },
  };
  const manager = { jenjang: () => ({ siswa: { findFirst: async () => state.siswa }, guru: { findFirst: async () => null } }) };
  const svc = new AuthService({ yayasan } as never, manager as never, password, tokens, limiter);
  return { svc, tokens, password, limiter, rt, state };
}

describe('susunProfil', () => {
  it('SUPER_ADMIN global mendapat semua jenjang', () => {
    const p = susunProfil(userDb({ user_roles: [{ role: { nama_role: 'SUPER_ADMIN' }, unit_jenjang: null }], user_jenjang_access: [] }));
    expect(p.jenjang).toEqual(['SD', 'SMP', 'MTS', 'SMA', 'SMK']);
    expect(p.roles).toEqual([{ role: 'SUPER_ADMIN', jenjang: null }]);
  });
  it('jenjang dari akses dan role, unit nonaktif dibuang', () => {
    const p = susunProfil(userDb({
      user_roles: [{ role: { nama_role: 'GURU' }, unit_jenjang: unit('SD') }, { role: { nama_role: 'KASIR' }, unit_jenjang: unit('SMK', false) }],
      user_jenjang_access: [{ unit_jenjang: unit('SMP') }],
    }));
    expect(p.jenjang).toEqual(['SD', 'SMP']);
    expect(p.roles).toEqual([{ role: 'GURU', jenjang: 'SD' }]);
  });
});

describe('AuthService', () => {
  it('login sukses: pasangan token, profil, dan yang disimpan HASH refresh token (bukan tokennya)', async () => {
    const { svc, password, rt, state, tokens } = buat();
    state.user = userDb({ password_hash: await password.hash('rahasia123') });
    const r = await svc.login('  BUDI ', 'rahasia123', '1.1.1.1', 'jest');
    expect(r.user.username).toBe('budi');
    expect(tokens.verifyAccess(r.access_token).roles).toEqual([{ role: 'GURU', jenjang: 'SD' }]);
    expect(rt).toHaveLength(1);
    expect(rt[0].token_hash).toBe(tokens.hashRefresh(r.refresh_token));
    expect(JSON.stringify(rt[0])).not.toContain(r.refresh_token);
  });

  it('pesan salah-password, user-tidak-ada, dan akun nonaktif sama', async () => {
    const { svc, password, state } = buat();
    state.user = userDb({ password_hash: await password.hash('benar-benar') });
    const e1 = await svc.login('budi', 'salah', '1.1.1.1', undefined).catch((e) => e);
    state.user = null;
    const e2 = await svc.login('hantu', 'apa-saja', '1.1.1.2', undefined).catch((e) => e);
    state.user = userDb({ password_hash: await password.hash('benar-benar'), is_active: false });
    const e3 = await svc.login('budi', 'benar-benar', '1.1.1.3', undefined).catch((e) => e);
    for (const e of [e1, e2, e3]) expect(e).toBeInstanceOf(UnauthorizedException);
    expect(e1.message).toBe(e2.message);
    expect(e1.message).toBe(e3.message);
  });

  it('percobaan ke-6 dalam semenit mendapat 429', async () => {
    const { svc, state } = buat();
    state.user = null;
    for (let i = 0; i < 5; i++) await svc.login('budi', 'x', '9.9.9.9', undefined).catch(() => undefined);
    const e = await svc.login('budi', 'x', '9.9.9.9', undefined).catch((x) => x);
    expect(e).toBeInstanceOf(HttpException);
    expect(e.getStatus()).toBe(429);
  });

  it('refresh berputar; memakai token lama lagi mencabut semua sesi user', async () => {
    const { svc, password, state, rt } = buat();
    state.user = userDb({ password_hash: await password.hash('rahasia123') });
    const login = await svc.login('budi', 'rahasia123', '1.1.1.1', undefined);
    const baru = await svc.refresh(login.refresh_token, undefined);
    expect(baru.refresh_token).not.toBe(login.refresh_token);
    expect(rt.filter((r) => !r.is_revoked)).toHaveLength(1);
    await expect(svc.refresh(login.refresh_token, undefined)).rejects.toThrow(/sudah dipakai/);
    expect(rt.every((r) => r.is_revoked)).toBe(true);
    await expect(svc.refresh(baru.refresh_token, undefined)).rejects.toThrow(/sudah dipakai/);
  });

  it('refresh menolak token acak dan token kedaluwarsa', async () => {
    const { svc, password, state, rt } = buat();
    state.user = userDb({ password_hash: await password.hash('rahasia123') });
    await expect(svc.refresh('x'.repeat(60), undefined)).rejects.toThrow(UnauthorizedException);
    const login = await svc.login('budi', 'rahasia123', '1.1.1.1', undefined);
    rt[0].expires_at = new Date(Date.now() - 1000);
    await expect(svc.refresh(login.refresh_token, undefined)).rejects.toThrow(/kedaluwarsa/);
  });

  it('logout hanya mencabut token milik user itu', async () => {
    const { svc, password, state, rt } = buat();
    state.user = userDb({ password_hash: await password.hash('rahasia123') });
    const login = await svc.login('budi', 'rahasia123', '1.1.1.1', undefined);
    await svc.logout('orang-lain', login.refresh_token);
    expect(rt[0].is_revoked).toBe(false);
    await svc.logout('u-1', login.refresh_token);
    expect(rt[0].is_revoked).toBe(true);
  });
});

describe('Aktivasi akun (T2-04)', () => {
  const belumAktif = async (password: PasswordService) => userDb({ password_hash: await password.hash('15082012'), activated_at: null });

  it('akun belum aktif: login memberi must_change_password dan token terbatas; refresh tidak melepasnya', async () => {
    const { svc, password, state, tokens } = buat();
    state.user = await belumAktif(password);
    const r = await svc.login('budi', '15082012', '1.1.1.1', undefined);
    expect(r.user.must_change_password).toBe(true);
    expect(tokens.verifyAccess(r.access_token).must_change_password).toBe(true);
    const baru = await svc.refresh(r.refresh_token, undefined);
    expect(tokens.verifyAccess(baru.access_token).must_change_password).toBe(true);
  });

  it('akun aktif dan akun yang hanya ORANG_TUA tidak dibatasi', async () => {
    const { svc, password, state, tokens } = buat();
    state.user = userDb({ password_hash: await password.hash('rahasia123') });
    expect(tokens.verifyAccess((await svc.login('budi', 'rahasia123', '2.2.2.2', undefined)).access_token).must_change_password).toBe(false);
    const ortu = susunProfil(userDb({ activated_at: null, user_roles: [{ role: { nama_role: 'ORANG_TUA' }, unit_jenjang: unit('SD') }] }));
    expect(ortu.must_change_password).toBe(false);
  });

  it('ganti sandi menolak sandi lama salah, kurang dari 8, sama dengan lama, NISN, dan tanggal lahir (422 per field)', async () => {
    const { svc, password, state } = buat();
    state.user = await belumAktif(password);
    state.siswa = { nisn: '0012345678', tanggal_lahir: new Date('2012-08-15T00:00:00Z') };
    await expect(svc.gantiSandi('u-1', 'salah', 'sandiBaru99', undefined)).rejects.toThrow(UnprocessableEntityException);
    for (const baru of ['pendek', '15082012', '0012345678']) {
      const e = await svc.gantiSandi('u-1', '15082012', baru, undefined).catch((x) => x);
      expect(e).toBeInstanceOf(UnprocessableEntityException);
      expect(e.getResponse().message[0].field).toBe('sandi_baru');
    }
  });

  it('ganti sandi berhasil: activated_at terisi, semua refresh token dicabut, token baru tanpa pembatasan', async () => {
    const { svc, password, state, rt, tokens } = buat();
    state.user = await belumAktif(password);
    await svc.login('budi', '15082012', '1.1.1.1', undefined);
    const r = await svc.gantiSandi('u-1', '15082012', 'SandiBaru#2026', undefined);
    expect(state.user?.activated_at).toBeInstanceOf(Date);
    expect(r.user.must_change_password).toBe(false);
    expect(tokens.verifyAccess(r.access_token).must_change_password).toBe(false);
    expect(rt.filter((x) => !x.is_revoked)).toHaveLength(1);
    expect(await password.verify('SandiBaru#2026', state.user?.password_hash)).toBe(true);
  });

  it('helper aturan sandi dan format tanggal ddMMyyyy', () => {
    expect(formatTanggalSandi(new Date('2012-08-05T00:00:00Z'))).toBe('05082012');
    expect(periksaSandiBaru('SandiKuat1', 'lama1234', { nisn: [], tanggal: [] })).toEqual([]);
  });
});

