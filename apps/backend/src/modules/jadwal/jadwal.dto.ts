import { Type } from 'class-transformer';
import { ArrayMaxSize, IsArray, IsIn, IsInt, IsOptional, IsUUID, Matches, Max, Min, ValidateIf, ValidateNested } from 'class-validator';
import { HARI_LIST, JENIS_SLOT_LIST, POLA_JAM, type Hari, type JenisSlot } from '@siakad/shared-types';
import { WajibBilaAda } from '../../common/validators/wajib-bila-ada';

const PESAN_JAM = { message: 'format jam harus HH:mm (24 jam)' };

// ─── Slot jam ───────────────────────────────────────────────────────────────────────────────────

export class ListSlotJamQueryDto {
  @IsOptional() @IsUUID() id_semester?: string;
  @IsOptional() @Type(() => Number) @IsIn(HARI_LIST) hari?: Hari;
}

export class UpdateSlotJamDto {
  @WajibBilaAda() @IsInt() @Min(1) @Max(20) jam_ke?: number;
  @WajibBilaAda() @Matches(POLA_JAM, PESAN_JAM) jam_mulai?: string;
  @WajibBilaAda() @Matches(POLA_JAM, PESAN_JAM) jam_selesai?: string;
  @WajibBilaAda() @IsIn(JENIS_SLOT_LIST) jenis?: JenisSlot;
}

export class CreateSlotJamDto {
  @IsOptional() @IsUUID() id_semester?: string;
  @IsIn(HARI_LIST) hari!: Hari;
  @IsInt() @Min(1) @Max(20) jam_ke!: number;
  @Matches(POLA_JAM, PESAN_JAM) jam_mulai!: string;
  @Matches(POLA_JAM, PESAN_JAM) jam_selesai!: string;
  @IsIn(JENIS_SLOT_LIST) jenis!: JenisSlot;
}

/** Satu baris `PUT /jadwal/slot-jam/susunan`. `id` ada = jam lama dipertahankan. */
export class SlotSusunanDto {
  @IsOptional() @IsUUID() id?: string;
  @IsInt() @Min(1) @Max(30) jam_ke!: number;
  @Matches(POLA_JAM, PESAN_JAM) jam_mulai!: string;
  @Matches(POLA_JAM, PESAN_JAM) jam_selesai!: string;
  @IsIn(JENIS_SLOT_LIST) jenis!: JenisSlot;
}

export class SimpanSusunanHariDto {
  @IsOptional() @IsUUID() id_semester?: string;
  @Type(() => Number) @IsIn(HARI_LIST) hari!: Hari;
  @IsArray() @ArrayMaxSize(30) @ValidateNested({ each: true }) @Type(() => SlotSusunanDto) slot!: SlotSusunanDto[];
}

export class SalinSlotJamDto {
  @IsUUID() id_semester_asal!: string;
  @IsUUID() id_semester_tujuan!: string;
}

/** `POST /jadwal/pelajaran/tukar` (BUG-096). */
export class TukarJadwalDto {
  @IsUUID() id_a!: string;
  @IsUUID() id_b!: string;
}

// ─── Jadwal pelajaran ───────────────────────────────────────────────────────────────────────────

export class ListJadwalPelajaranQueryDto {
  @IsOptional() @IsUUID() id_semester?: string;
  @IsOptional() @IsUUID() id_rombel?: string;
  @IsOptional() @IsUUID() id_guru?: string;
  @IsOptional() @IsUUID() id_ruangan?: string;
}

export class CreateJadwalPelajaranDto {
  @IsUUID() id_pengampu!: string;
  @IsUUID() id_slot_jam!: string;
  @IsOptional() @IsUUID() id_ruangan?: string;
}

export class UpdateJadwalPelajaranDto {
  @WajibBilaAda() @IsUUID() id_slot_jam?: string;
  @IsOptional() @ValidateIf((_, v) => v !== null) @IsUUID() id_ruangan?: string | null;
}

/** `POST /jadwal/salin` (BUG-082): menyalin jadwal pelajaran semua rombel dari satu semester ke semester lain. */
export class SalinJadwalDto {
  @IsUUID() id_semester_asal!: string;
  @IsUUID() id_semester_tujuan!: string;
}

// ─── Jadwal saya ────────────────────────────────────────────────────────────────────────────────

export class JadwalSayaQueryDto {
  @IsOptional() @IsUUID() id_semester?: string;
  @IsOptional() @Type(() => Number) @IsIn(HARI_LIST) hari?: Hari;
  @IsOptional() @IsUUID() id_siswa?: string;
}
