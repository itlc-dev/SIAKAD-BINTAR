import { Injectable, Logger, NotFoundException, OnModuleInit, Optional, StreamableFile, UnauthorizedException, HttpException, HttpStatus, UnprocessableEntityException } from '@nestjs/common';
import type { Request } from 'express';
import {
  JENJANG_LIST, SANDI_MIN_PANJANG, type ApiFieldError, type AuthMe, type GantiSandiResponse, type Jenjang, type LoginResponse,
  type RoleAssignment, type Role, type TokenPair,
} from '@siakad/shared-types';
import { PrismaManager } from '../../prisma/prisma-manager.service';
import { TenantPrisma } from '../../prisma/tenant-prisma.service';
import { AuditService, type AuditCatatEntry } from '../audit/audit.service';
import { QueueService } from '../queue/queue.service';
import { StorageService } from '../storage/storage.service';
import { LoginRateLimiter } from './login-rate-limiter';
import { PasswordService } from './password.service';
import { StatusAkunService } from './status-akun.service';
import { TokenService } from './token.service';

const GAGAL_LOGIN = 'Username atau kata sandi salah';

/**
 * Jendela toleransi (ms) untuk rotasi cookie paralel antar-tab di subdomain berbeda (`admin.` dan `sma.`
 * memuat bersamaan membawa cookie lama yang sama). Hanya berlaku untuk refresh berbasis cookie; tidak pernah
 * menerbitkan token baru untuk token yang sudah dicabut — hanya mencegah pencabutan massal dan meminta klien
 * mengulang dengan cookie baru yang sudah ditulis tab pertama.
 */
export const GRACE_ROTASI_MS = 5_000;

/** Foto profil: `users.avatar_url` = `auth/me/foto?v=<id storage_objects>`. `v` membuat cache peramban ikut berganti saat foto diganti. */
export const URL_FOTO_PROFIL = 'auth/me/foto';
const MIME_FOTO: ReadonlySet<string> = new Set(['image/jpeg', 'image/png']);
const POLA_ID_FOTO = /^auth\/me\/foto\?v=([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/i;
/** Id objek penyimpanan dari avatar_url, atau null bila avatar bukan foto unggahan (mis. URL Google atau kosong). */
export const idFotoDariUrl = (url: string | null): string | null => url?.match(POLA_ID_FOTO)?.[1] ?? null;

/** Profil + role + jenjang untuk satu user aktif. Dipakai login, refresh, dan GET /auth/me. */
export function susunProfil(u: {
  id: string; username: string; nama_lengkap: string; email: string | null; avatar_url: string | null;
  activated_at: Date | null;
  user_roles:{ role: { nama_role: string }; unit_jenjang: { kode_jenjang: string; is_active: boolean } | null }[];
  user_jenjang_access: { unit_jenjang: { kode_jenjang: string; is_active: boolean } }[];
}): AuthMe {
  const roles: RoleAssignment[] = u.user_roles
    .filter((r) => r.unit_jenjang === null || r.unit_jenjang.is_active)
    .map((r) => ({ role: r.role.nama_role as Role, jenjang: (r.unit_jenjang?.kode_jenjang ?? null) as Jenjang | null }));
  const semuaJenjang = roles.some((r) => r.role === 'SUPER_ADMIN' && r.jenjang === null);
  const jenjang = semuaJenjang
    ? [...JENJANG_LIST]
    : JENJANG_LIST.filter((j) =>
        u.user_jenjang_access.some((a) => a.unit_jenjang.is_active && a.unit_jenjang.kode_jenjang === j)
        || roles.some((r) => r.jenjang === j));
  // T2-04: akun belum aktif (activated_at NULL) wajib ganti sandi. Akun yang hanya ber-role ORANG_TUA selalu aktif (kontrak AuthMe).
  const hanyaOrtu = roles.length > 0 && roles.every((r) => r.role === 'ORANG_TUA');
  const must_change_password = u.activated_at === null && !hanyaOrtu;
  return { id: u.id, username: u.username, nama_lengkap: u.nama_lengkap, email: u.email, avatar_url: u.avatar_url, roles, jenjang, must_change_password };
}

/** `ddMMyyyy` dari kolom DATE (disimpan UTC tengah malam oleh Prisma). */
export function formatTanggalSandi(d: Date): string {
  const dd = String(d.getUTCDate()).padStart(2, '0');
  const mm = String(d.getUTCMonth() + 1).padStart(2, '0');
  return `${dd}${mm}${d.getUTCFullYear()}`;
}

/**
 * Aturan sandi baru (T2-04, API_AND_DB_LOGIC.md §1.2): minimal SANDI_MIN_PANJANG, tidak sama dengan sandi lama, NISN, atau
 * tanggal lahir `ddMMyyyy`. Mengembalikan galat per field; kosong = lolos.
 */
export function periksaSandiBaru(baru: string, lama: string, terlarang: { nisn: string[]; tanggal: string[] }): ApiFieldError[] {
  const galat: ApiFieldError[] = [];
  if (baru.length < SANDI_MIN_PANJANG) galat.push({ field: 'sandi_baru', message: `Kata sandi baru minimal ${SANDI_MIN_PANJANG} karakter` });
  if (baru === lama) galat.push({ field: 'sandi_baru', message: 'Kata sandi baru tidak boleh sama dengan kata sandi lama' });
  if (terlarang.nisn.includes(baru)) galat.push({ field: 'sandi_baru', message: 'Kata sandi baru tidak boleh sama dengan NISN' });
  if (terlarang.tanggal.includes(baru)) galat.push({ field: 'sandi_baru', message: 'Kata sandi baru tidak boleh sama dengan tanggal lahir' });
  return galat;
}

const INCLUDE_PROFIL = {
  user_roles: { include: { role: true, unit_jenjang: true } },
  user_jenjang_access: { include: { unit_jenjang: true } },
} as const;

@Injectable()
export class AuthService implements OnModuleInit {
  private readonly log = new Logger(AuthService.name);
  private readonly rotasiBaru = new Map<string, number>();

  /** Properti biasa supaya test bisa memajukan waktu tanpa fake timer (pola LoginRateLimiter). */
  sekarang: () => number = () => Date.now();

  constructor(
    private readonly tenant: TenantPrisma,
    private readonly manager: PrismaManager,
    private readonly password: PasswordService,
    private readonly tokens: TokenService,
    private readonly limiter: LoginRateLimiter,
    private readonly storage: StorageService,
    @Optional() private readonly audit?: AuditService,
    @Optional() private readonly statusAkun?: StatusAkunService,
    @Optional() private readonly queue?: QueueService,
  ) {}

  async onModuleInit(): Promise<void> {
    if (!this.queue) return;
    try {
      await this.queue.jadwalkan('auth-bersihkan-refresh', 6 * 60 * 60 * 1000, () =>
        this.tenant.yayasan.$executeRaw`
          DELETE FROM schema_yayasan.refresh_tokens
          WHERE id IN (
            SELECT id FROM schema_yayasan.refresh_tokens
            WHERE expires_at < now() - interval '1 day'
               OR (is_revoked AND created_at < now() - interval '7 days')
            LIMIT 5000
          )`,
      );
    } catch (e) {
      this.log.warn(`Gagal menjadwalkan auth-bersihkan-refresh: ${(e as Error).message}`);
    }
  }

  async login(username: string, password: string, ip: string | undefined, device: string | undefined): Promise<LoginResponse> {
    const uname = username.trim().toLowerCase();
    if (!this.limiter.izinkan(`${ip ?? '-'}|${uname}`)) {
      throw new HttpException('Terlalu banyak percobaan login. Coba lagi satu menit lagi', HttpStatus.TOO_MANY_REQUESTS);
    }
    const db = this.tenant.yayasan;
    const user = await db.user.findFirst({ where: { username: uname, deleted_at: null }, include: INCLUDE_PROFIL });
    const cocok = user?.password_hash && user.is_active
      ? await this.password.verify(password, user.password_hash)
      : await this.password.tolakDenganWaktuSama(password);
    if (!user || !cocok) {
      const alasan = !user ? 'USER_TIDAK_ADA' : !user.is_active ? 'AKUN_NONAKTIF' : 'SANDI_SALAH';
      await this.catatAudit({
        id_user: user?.id ?? null,
        aksi: 'LOGIN_GAGAL',
        modul: 'auth',
        tabel_target: 'users',
        id_record_target: user?.id ?? null,
        data_sesudah: { username: uname, alasan },
        ip_address: ip,
        user_agent: device,
      });
      throw new UnauthorizedException(GAGAL_LOGIN);
    }
    await db.user.update({ where: { id: user.id }, data: { last_login_at: new Date() } });
    await this.catatAudit({
      id_user: user.id,
      aksi: 'LOGIN_BERHASIL',
      modul: 'auth',
      tabel_target: 'users',
      id_record_target: user.id,
      data_sesudah: { username: uname },
      ip_address: ip,
      user_agent: device,
    });
    const profil = susunProfil(user);
    return { ...(await this.terbitkan(profil, device)), user: profil };
  }

  private async catatAudit(e: AuditCatatEntry): Promise<void> {
    if (!this.audit) return;
    try {
      await this.audit.catat(e);
    } catch (err) {
      this.log.error(`Gagal mencatat audit ${e.aksi}: ${(err as Error).message}`);
    }
  }

  /**
   * Rotasi: token lama dicabut, token baru terbit secara atomik. Token yang sudah dicabut dipakai lagi = kemungkinan dicuri,
   * jadi SEMUA sesi user itu dicabut — kecuali bila permintaan datang dari cookie SSO dalam jendela singkat `GRACE_ROTASI_MS`
   * setelah rotasi normal oleh perangkat yang sama (tab subdomain berbeda yang memuat bersamaan).
   */
  async refresh(refreshToken: string, device: string | undefined, opsi: { dariCookie?: boolean } = {}): Promise<TokenPair> {
    const db = this.tenant.yayasan;
    const hash = this.tokens.hashRefresh(refreshToken);
    const row = await db.refreshToken.findUnique({ where: { token_hash: hash } });
    if (!row) throw new UnauthorizedException('Refresh token tidak valid');
    if (row.is_revoked) {
      return this.tanganiReuse(row, hash, device, opsi.dariCookie === true);
    }
    if (row.expires_at.getTime() <= this.sekarang()) throw new UnauthorizedException('Refresh token kedaluwarsa');
    const user = await db.user.findFirst({ where: { id: row.id_user, deleted_at: null, is_active: true }, include: INCLUDE_PROFIL });
    if (!user) throw new UnauthorizedException('Akun tidak aktif');

    const profil = susunProfil(user);
    const access = this.tokens.signAccess({
      sub: profil.id, jenjang: profil.jenjang, roles: profil.roles, must_change_password: profil.must_change_password,
    });
    const refresh = this.tokens.buatRefresh();
    const deviceInfo = (device ?? row.device_info ?? undefined)?.slice(0, 255) ?? null;

    const berhasil = await db.$transaction(async (tx) => {
      const dicabut = await tx.refreshToken.updateMany({ where: { id: row.id, is_revoked: false }, data: { is_revoked: true } });
      if (dicabut.count !== 1) return false;
      await tx.refreshToken.create({
        data: { id_user: profil.id, token_hash: refresh.hash, device_info: deviceInfo, expires_at: refresh.expires_at },
      });
      return true;
    });

    if (!berhasil) {
      return this.tanganiReuse(row, hash, device, opsi.dariCookie === true);
    }
    this.catatRotasiBaru(hash);
    return { access_token: access.token, refresh_token: refresh.token, expires_in: access.expires_in };
  }

  private catatRotasiBaru(hash: string): void {
    const sekarang = this.sekarang();
    if (this.rotasiBaru.size > 10_000) {
      for (const [k, sampai] of this.rotasiBaru) if (sampai <= sekarang) this.rotasiBaru.delete(k);
    }
    this.rotasiBaru.set(hash, sekarang + GRACE_ROTASI_MS);
  }

  private async tanganiReuse(
    row: { id: string; id_user: string; device_info: string | null },
    hash: string,
    device: string | undefined,
    dariCookie: boolean,
  ): Promise<never> {
    if (dariCookie && (await this.dalamGraceRotasi(row, hash, device))) {
      throw new UnauthorizedException({
        message: 'Sesi sedang diperbarui di tab lain, silakan coba lagi',
        kode: 'TOKEN_SEDANG_DIROTASI',
      });
    }
    await this.tenant.yayasan.refreshToken.updateMany({ where: { id_user: row.id_user, is_revoked: false }, data: { is_revoked: true } });
    throw new UnauthorizedException('Refresh token sudah dipakai. Silakan login ulang');
  }

  private async dalamGraceRotasi(
    row: { id: string; id_user: string; device_info: string | null },
    hash: string,
    device: string | undefined,
  ): Promise<boolean> {
    const sekarang = this.sekarang();
    const sampai = this.rotasiBaru.get(hash);
    if (sampai !== undefined && sampai > sekarang) return true;
    // Fallback lintas worker PM2: cek apakah ada token aktif baru (< GRACE_ROTASI_MS) untuk user & perangkat yang sama.
    const rtRepo = this.tenant.yayasan.refreshToken;
    if (typeof rtRepo.findFirst !== 'function') return false;
    const deviceInfo = (device ?? row.device_info ?? undefined)?.slice(0, 255) ?? null;
    const aktifBaru = await rtRepo.findFirst({
      where: {
        id: { not: row.id },
        id_user: row.id_user,
        is_revoked: false,
        device_info: deviceInfo,
        created_at: { gte: new Date(sekarang - GRACE_ROTASI_MS) },
      },
      select: { id: true },
    });
    return aktifBaru !== null;
  }

  /** Mencabut satu refresh token milik user yang sedang login. Token milik orang lain diabaikan (tidak membocorkan keberadaannya). */
  async logout(idUser: string, refreshToken: string): Promise<void> {
    await this.tenant.yayasan.refreshToken.updateMany({
      where: { id_user: idUser, token_hash: this.tokens.hashRefresh(refreshToken), is_revoked: false },
      data: { is_revoked: true },
    });
  }

  async me(idUser: string): Promise<AuthMe> {
    const user = await this.tenant.yayasan.user.findFirst({
      where: { id: idUser, deleted_at: null, is_active: true }, include: INCLUDE_PROFIL,
    });
    if (!user) throw new UnauthorizedException('Akun tidak aktif');
    return susunProfil(user);
  }

  /**
   * POST /auth/me/foto (multipart). Hanya JPEG atau PNG. Berkas lama ditandai ORPHANED supaya dibersihkan job GC.
   * Kepemilikan tidak perlu dicek: selalu foto milik user di token, tidak pernah id dari klien.
   */
  async unggahFoto(req: Request, idUser: string): Promise<{ avatar_url: string }> {
    const { id } = await this.storage.upload(req, 'YAYASAN', 'avatar', { mimeDiizinkan: MIME_FOTO });
    const avatar_url = `${URL_FOTO_PROFIL}?v=${id}`;
    await this.tenant.yayasan.$transaction(async (tx) => {
      const user = await tx.user.findFirst({ where: { id: idUser, deleted_at: null, is_active: true }, select: { avatar_url: true } });
      if (!user) throw new UnauthorizedException('Akun tidak aktif');
      const lama = idFotoDariUrl(user.avatar_url);
      await this.storage.attachStorage(tx, id, 'avatar', idUser);
      await tx.user.update({ where: { id: idUser }, data: { avatar_url } });
      if (lama) {
        await tx.$executeRaw`
          UPDATE schema_yayasan.storage_objects SET status_berkas = 'ORPHANED', updated_at = now()
          WHERE id = ${lama}::uuid AND modul_asal = 'avatar' AND status_berkas = 'ATTACHED'`;
      }
    });
    return { avatar_url };
  }

  /** GET /auth/me/foto: foto milik user di token, dialirkan apa adanya (bukan envelope JSON). 404 bila belum pernah mengunggah. */
  async bukaFoto(idUser: string): Promise<StreamableFile> {
    const user = await this.tenant.yayasan.user.findFirst({ where: { id: idUser, deleted_at: null, is_active: true }, select: { avatar_url: true } });
    const id = idFotoDariUrl(user?.avatar_url ?? null);
    if (!id) throw new NotFoundException('Foto profil belum diunggah');
    const b = await this.storage.buka(id);
    return new StreamableFile(b.stream, { type: b.mime, disposition: 'inline', ...(b.ukuran !== null ? { length: b.ukuran } : {}) });
  }

  /**
   * POST /auth/ganti-sandi (T2-04). Boleh dipanggil token terbatas. Berhasil: hash baru, `activated_at` diisi (sekali),
   * SEMUA refresh token user dicabut, lalu pasangan token baru tanpa pembatasan diterbitkan.
   */
  async gantiSandi(idUser: string, sandiLama: string, sandiBaru: string, device: string | undefined): Promise<GantiSandiResponse> {
    const db = this.tenant.yayasan;
    const user = await db.user.findFirst({ where: { id: idUser, deleted_at: null, is_active: true }, include: INCLUDE_PROFIL });
    if (!user) throw new UnauthorizedException('Akun tidak aktif');
    if (!user.password_hash || !(await this.password.verify(sandiLama, user.password_hash))) {
      throw new UnprocessableEntityException([{ field: 'sandi_lama', message: 'Kata sandi lama salah' }]);
    }
    const galat = periksaSandiBaru(sandiBaru, sandiLama, await this.dataTerlarang(user.id, susunProfil(user).jenjang));
    if (galat.length) throw new UnprocessableEntityException(galat);

    const hash = await this.password.hash(sandiBaru);
    await db.$transaction([
      db.user.update({ where: { id: user.id }, data: { password_hash: hash, activated_at: user.activated_at ?? new Date() } }),
      db.refreshToken.updateMany({ where: { id_user: user.id, is_revoked: false }, data: { is_revoked: true } }),
    ]);
    this.statusAkun?.lupakan(user.id);
    const profil = susunProfil({ ...user, activated_at: user.activated_at ?? new Date() });
    return { ...(await this.terbitkan(profil, device)), user: profil };
  }

  /** NISN dan tanggal lahir milik user di setiap jenjang aksesnya (siswa, guru). Staf tidak menyimpan tanggal lahir. */
  private async dataTerlarang(idUser: string, jenjang: Jenjang[]): Promise<{ nisn: string[]; tanggal: string[] }> {
    const hasil = await Promise.all(
      jenjang.map(async (j) => {
        const db = this.manager.jenjang(j);
        const [siswa, guru] = await Promise.all([
          db.siswa.findFirst({ where: { id_user: idUser, deleted_at: null }, select: { nisn: true, tanggal_lahir: true } }),
          db.guru.findFirst({ where: { id_user: idUser, deleted_at: null }, select: { tanggal_lahir: true } }),
        ]);
        return { siswa, guru };
      }),
    );
    const nisn: string[] = [];
    const tanggal: string[] = [];
    for (const { siswa, guru } of hasil) {
      if (siswa?.nisn) nisn.push(siswa.nisn);
      for (const t of [siswa?.tanggal_lahir, guru?.tanggal_lahir]) if (t) tanggal.push(formatTanggalSandi(t));
    }
    return { nisn, tanggal };
  }

  private async terbitkan(profil: AuthMe, device: string | undefined): Promise<TokenPair> {
    const access = this.tokens.signAccess({
      sub: profil.id, jenjang: profil.jenjang, roles: profil.roles, must_change_password: profil.must_change_password,
    });
    const refresh = this.tokens.buatRefresh();
    await this.tenant.yayasan.refreshToken.create({
      data: { id_user: profil.id, token_hash: refresh.hash, device_info: device?.slice(0, 255) ?? null, expires_at: refresh.expires_at },
    });
    return { access_token: access.token, refresh_token: refresh.token, expires_in: access.expires_in };
  }
}
