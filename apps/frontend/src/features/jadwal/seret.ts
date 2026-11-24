import type { JadwalPelajaran, SlotJam } from '@siakad/shared-types';

/** Jarak gerak minimum (px) sebelum sentuhan/klik dianggap seretan agar klik biasa tetap membuka dialog (PRM-12). */
export const AMBANG_SERET_PX = 6;

export type StatusTujuanSeret = 'asal' | 'istirahat' | 'pindah' | 'tukar' | 'bentrok';

export interface EvaluasiSeret {
  status: StatusTujuanSeret;
  alasan?: string;
}

/** Mengembalikan true bila jarak geser pointer sudah melewati ambang seret. */
export function melewatiAmbangSeret(dx: number, dy: number, ambang = AMBANG_SERET_PX): boolean {
  return Math.hypot(dx, dy) >= ambang;
}

/** Menggabungkan daftar jadwal dari beberapa sumber (rombel, guru, ruang) tanpa duplikat menurut `id`. */
export function gabungJadwalTerkait(...sumber: readonly (readonly JadwalPelajaran[] | undefined)[]): JadwalPelajaran[] {
  const peta = new Map<string, JadwalPelajaran>();
  for (const daftar of sumber) {
    if (!daftar) continue;
    for (const item of daftar) peta.set(item.id, item);
  }
  return [...peta.values()];
}

function cariBentrokGuru(
  jadwalTerkait: readonly JadwalPelajaran[],
  idGuru: string,
  idSlot: string,
  kecualikan: ReadonlySet<string>,
): JadwalPelajaran | undefined {
  return jadwalTerkait.find((j) => !kecualikan.has(j.id) && j.id_slot_jam === idSlot && j.id_guru === idGuru);
}

function cariBentrokRuang(
  jadwalTerkait: readonly JadwalPelajaran[],
  idRuangan: string | null,
  idSlot: string,
  kecualikan: ReadonlySet<string>,
): JadwalPelajaran | undefined {
  if (!idRuangan) return undefined;
  return jadwalTerkait.find((j) => !kecualikan.has(j.id) && j.id_slot_jam === idSlot && j.id_ruangan === idRuangan);
}

/**
 * Mengevaluasi apakah `sumber` boleh dipindah ke `slotTujuan` (kosong) atau ditukar dengan `isiTujuan` (terisi).
 * Memeriksa bentrok guru dan ruang pada kedua arah pertukaran sesuai aturan `sp_simpan_jadwal` dan `sp_tukar_jadwal`.
 * Bentrok guru lintas jenjang (BUG-094) tetap diperiksa secara otoritatif oleh server saat dilepas.
 */
export function evaluasiTujuanSeret(
  sumber: JadwalPelajaran,
  slotTujuan: SlotJam,
  isiTujuan: JadwalPelajaran | undefined,
  jadwalTerkait: readonly JadwalPelajaran[],
): EvaluasiSeret {
  if (slotTujuan.id === sumber.id_slot_jam || isiTujuan?.id === sumber.id) {
    return { status: 'asal' };
  }
  if (slotTujuan.jenis !== 'PELAJARAN') {
    return { status: 'istirahat', alasan: 'Slot istirahat tidak dapat diisi pelajaran.' };
  }

  if (!isiTujuan) {
    const kecualikan = new Set([sumber.id]);
    const bentrokGuru = cariBentrokGuru(jadwalTerkait, sumber.id_guru, slotTujuan.id, kecualikan);
    if (bentrokGuru) {
      return {
        status: 'bentrok',
        alasan: `Guru ${sumber.nama_guru} sudah mengajar ${bentrokGuru.nama_mapel} di ${bentrokGuru.nama_rombel} pada jam ini.`,
      };
    }
    const bentrokRuang = cariBentrokRuang(jadwalTerkait, sumber.id_ruangan, slotTujuan.id, kecualikan);
    if (bentrokRuang) {
      return {
        status: 'bentrok',
        alasan: `Ruang ${sumber.nama_ruangan ?? bentrokRuang.nama_ruangan ?? 'ini'} sudah dipakai ${bentrokRuang.nama_rombel} pada jam ini.`,
      };
    }
    return { status: 'pindah' };
  }

  // Tukar dua sel dalam rombel yang sama: periksa kedua arah sambil mengecualikan kedua jadwal yang ditukar.
  const kecualikan = new Set([sumber.id, isiTujuan.id]);
  const bentrokGuruTujuan = cariBentrokGuru(jadwalTerkait, sumber.id_guru, slotTujuan.id, kecualikan);
  if (bentrokGuruTujuan) {
    return {
      status: 'bentrok',
      alasan: `Guru ${sumber.nama_guru} sudah mengajar ${bentrokGuruTujuan.nama_mapel} di ${bentrokGuruTujuan.nama_rombel} pada jam tujuan.`,
    };
  }
  const bentrokRuangTujuan = cariBentrokRuang(jadwalTerkait, sumber.id_ruangan, slotTujuan.id, kecualikan);
  if (bentrokRuangTujuan) {
    return {
      status: 'bentrok',
      alasan: `Ruang ${sumber.nama_ruangan ?? bentrokRuangTujuan.nama_ruangan ?? 'ini'} sudah dipakai ${bentrokRuangTujuan.nama_rombel} pada jam tujuan.`,
    };
  }
  const bentrokGuruAsal = cariBentrokGuru(jadwalTerkait, isiTujuan.id_guru, sumber.id_slot_jam, kecualikan);
  if (bentrokGuruAsal) {
    return {
      status: 'bentrok',
      alasan: `Guru ${isiTujuan.nama_guru} sudah mengajar ${bentrokGuruAsal.nama_mapel} di ${bentrokGuruAsal.nama_rombel} pada jam asal.`,
    };
  }
  const bentrokRuangAsal = cariBentrokRuang(jadwalTerkait, isiTujuan.id_ruangan, sumber.id_slot_jam, kecualikan);
  if (bentrokRuangAsal) {
    return {
      status: 'bentrok',
      alasan: `Ruang ${isiTujuan.nama_ruangan ?? bentrokRuangAsal.nama_ruangan ?? 'ini'} sudah dipakai ${bentrokRuangAsal.nama_rombel} pada jam asal.`,
    };
  }
  return { status: 'tukar' };
}

/** Menjaga posisi kartu bayangan (ghost) tetap di dalam layar saat pointer mendekati tepi kanan atau bawah. */
export function posisiGhost(
  x: number,
  y: number,
  lebarLayar: number,
  tinggiLayar: number,
  lebarKartu = 236,
  tinggiKartu = 92,
): { left: number; top: number } {
  const jarak = 14;
  const tepi = 8;
  const left = x + jarak + lebarKartu > lebarLayar - tepi ? Math.max(tepi, x - lebarKartu - jarak) : x + jarak;
  const top = y + jarak + tinggiKartu > tinggiLayar - tepi ? Math.max(tepi, y - tinggiKartu - jarak) : y + jarak;
  return { left, top };
}
