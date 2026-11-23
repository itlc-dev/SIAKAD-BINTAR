import { HttpException } from '@nestjs/common';

interface TxSemester {
  semester?: {
    findFirst?: (args: { where: { is_active: boolean }; select: { id: true; tgl_mulai: true } }) => Promise<{ id: string; tgl_mulai: Date } | null>;
    findUnique?: (args: { where: { id: string }; select: { tgl_mulai: true } }) => Promise<{ tgl_mulai: Date } | null>;
  };
}

/**
 * K-14 (BUG-114): semester yang `tgl_mulai`-nya lebih awal dari semester aktif sudah selesai dan terkunci baca saja (HTTP 423).
 * Penjaga database (`30_lock_guard.sql`, `trg_a_guard_semester_lampau`) tetap menjadi penentu akhir untuk semua jalur.
 */
export async function pastikanSemesterBelumLampau(tx: TxSemester, idSemester: string): Promise<void> {
  if (!tx.semester?.findFirst || !tx.semester?.findUnique) return;
  const aktif = await tx.semester.findFirst({ where: { is_active: true }, select: { id: true, tgl_mulai: true } });
  if (!aktif || aktif.id === idSemester) return;
  const target = await tx.semester.findUnique({ where: { id: idSemester }, select: { tgl_mulai: true } });
  if (target && target.tgl_mulai < aktif.tgl_mulai) {
    throw new HttpException('Semester ini sudah selesai dan terkunci baca saja', 423);
  }
}
