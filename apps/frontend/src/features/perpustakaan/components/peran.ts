import { useSesi } from '../../auth/sesi';
import { adalahPetugasPustaka } from '../perpustakaan';

/** Petugas perpustakaan (pustakawan, TU, admin unit, super admin) menurut peran di unit mana pun. Hanya menyembunyikan tombol. */
export function useAdalahPetugas(): boolean {
  const me = useSesi((s) => s.me);
  return me !== null && adalahPetugasPustaka(me.roles.map((r) => r.role));
}
