import { BadRequestException, ForbiddenException } from '@nestjs/common';
import type { Jenjang, Role } from '@siakad/shared-types';
import type { Prisma } from '../generated/jenjang';
import { type AuthUser, hasRole } from './guards/access';

type Db = Pick<Prisma.TransactionClient, 'siswa' | 'siswaOrtu'>;

/**
 * Menentukan siswa yang boleh diakses user portal (CLAUDE.md §4: jangan percaya `id_siswa` dari SIS/ORT).
 * SISWA: dirinya sendiri (`idSiswa` lain = 403). ORANG_TUA: `idSiswa` wajib dan harus anaknya (403).
 * Peran staf (`peranStaf`) boleh mengakses siswa mana pun di jenjangnya, tetapi `idSiswa` wajib (400).
 * Dipakai modul keuangan dan ujian (helper L0 tanpa state, CLAUDE.md §7.1).
 */
export async function siswaMilikUser(
  db: Db, idSiswa: string | undefined, user: AuthUser, jenjang: Jenjang, peranStaf: readonly Role[] = [],
): Promise<string> {
  if (peranStaf.length && hasRole(user, ['SUPER_ADMIN', ...peranStaf], jenjang)) {
    if (!idSiswa) throw new BadRequestException('id_siswa wajib dikirim');
    return idSiswa;
  }
  if (hasRole(user, ['SISWA'], jenjang)) {
    const s = await db.siswa.findFirst({ where: { id_user: user.sub, deleted_at: null }, select: { id: true } });
    if (!s || (idSiswa && idSiswa !== s.id)) throw new ForbiddenException('Data ini bukan milik Anda');
    return s.id;
  }
  if (hasRole(user, ['ORANG_TUA'], jenjang)) {
    if (!idSiswa) throw new BadRequestException('id_siswa anak wajib dikirim');
    const anak = await db.siswaOrtu.findFirst({
      where: { id_siswa: idSiswa, orang_tua: { id_user: user.sub }, siswa: { deleted_at: null } },
      select: { id: true },
    });
    if (!anak) throw new ForbiddenException('Siswa ini bukan anak Anda');
    return idSiswa;
  }
  throw new ForbiddenException('Role Anda tidak diizinkan');
}
