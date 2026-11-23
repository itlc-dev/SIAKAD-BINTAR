export type ModeTampilanJadwal = 'rombel' | 'guru' | 'ruang';

/**
 * PRM-11: jadwal dibuka dalam mode lihat bawaan (tanpa "+ isi"). Sel baru bisa diklik bila pengguna berhak (AJ/WK/SA),
 * tampilan per rombel, dan mode edit diaktifkan lewat tombol "Edit Jadwal".
 */
export function sedangEditJadwal(bolehUbah: boolean, mode: ModeTampilanJadwal, modeEdit: boolean): boolean {
  return bolehUbah && mode === 'rombel' && modeEdit;
}

export function judulPanelJadwal(mode: ModeTampilanJadwal, sedangEdit: boolean): string {
  if (mode === 'guru') return 'Grid per guru (hanya lihat)';
  if (mode === 'ruang') return 'Grid per ruang (hanya lihat)';
  return sedangEdit ? 'Grid per rombel (mode edit)' : 'Grid per rombel (mode lihat)';
}
