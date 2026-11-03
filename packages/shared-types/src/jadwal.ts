/** 1 = Senin ... 6 = Sabtu. Sama dengan slot_jam.hari. */
export const HARI_LIST = [1, 2, 3, 4, 5, 6] as const;
export type Hari = (typeof HARI_LIST)[number];
export const HARI_NAMA: Record<Hari, string> = { 1: 'Senin', 2: 'Selasa', 3: 'Rabu', 4: 'Kamis', 5: 'Jumat', 6: 'Sabtu' };

export const JENIS_SLOT_LIST = ['PELAJARAN', 'ISTIRAHAT'] as const;
export type JenisSlot = (typeof JENIS_SLOT_LIST)[number];

export const STATUS_PENEMPATAN_LIST = ['BELUM', 'DRAFT', 'DIUMUMKAN'] as const;
export type StatusPenempatan = (typeof STATUS_PENEMPATAN_LIST)[number];

export const STRATEGI_PENEMPATAN_LIST = ['CAMPUR', 'BERURUTAN'] as const;
export type StrategiPenempatan = (typeof STRATEGI_PENEMPATAN_LIST)[number];
