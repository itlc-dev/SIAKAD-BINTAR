import 'reflect-metadata';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { UpdateArsipDto } from './arsip/arsip.dto';
import { UpdateGuruDto } from './guru/guru.dto';
import { UpdateStafDto } from './guru/staf.dto';
import { UpdateAsetDto } from './inventaris/aset.dto';
import { UpdateKategoriAsetDto } from './inventaris/kategori.dto';
import { UpdateRuanganDto } from './inventaris/ruangan.dto';
import { UpdateJadwalPelajaranDto, UpdateSlotJamDto } from './jadwal/jadwal.dto';
import { UpdateKelasDto, UpdateRombelDto } from './kelas/kelas.dto';
import { UpdateMapelDto } from './kurikulum/kurikulum.dto';
import { UpdatePeriodeDto } from './ppdb/ppdb.dto';
import { UpdateUserDto } from './user/user.dto';

// BUG-037: kolom WAJIB (NOT NULL) tidak boleh `null` pada PATCH; kolom opsional (nullable) boleh `null` untuk mengosongkan.
const galat = async <T extends object>(kelas: new () => T, badan: object) =>
  (await validate(plainToInstance(kelas, badan))).map((e) => e.property);

const WAJIB: [string, new () => object, string[]][] = [
  ['UpdateArsipDto', UpdateArsipDto, ['judul', 'kategori']],
  ['UpdateAsetDto', UpdateAsetDto, ['kode_aset', 'nama_aset', 'id_kategori', 'kondisi', 'status']],
  ['UpdateKategoriAsetDto', UpdateKategoriAsetDto, ['kode_kategori', 'nama_kategori']],
  ['UpdateRuanganDto', UpdateRuanganDto, ['kode_ruangan', 'nama_ruangan']],
  ['UpdateSlotJamDto', UpdateSlotJamDto, ['jam_ke', 'jam_mulai', 'jam_selesai', 'jenis']],
  ['UpdateJadwalPelajaranDto', UpdateJadwalPelajaranDto, ['id_slot_jam']],
  ['UpdateKelasDto', UpdateKelasDto, ['nama_kelas', 'is_active']],
  ['UpdateRombelDto', UpdateRombelDto, ['nama_rombel', 'is_active']],
  ['UpdateMapelDto', UpdateMapelDto, ['nama_mapel', 'kelompok_mapel', 'urutan_rapor', 'is_muatan_lokal', 'is_active']],
  ['UpdatePeriodeDto', UpdatePeriodeDto, ['tahun_ajaran', 'nama_periode', 'tgl_buka', 'tgl_tutup', 'kuota', 'persyaratan', 'status']],
  ['UpdateUserDto', UpdateUserDto, ['nama_lengkap', 'is_active']],
];

describe.each(WAJIB)('%s: kolom wajib null ditolak (BUG-037)', (_nama, kelas, kolom) => {
  it.each(kolom)('%s null -> ditolak', async (k) => {
    expect(await galat(kelas, { [k]: null })).toContain(k);
  });
  it('badan kosong tetap sah (tidak ada yang berubah)', async () => {
    expect(await galat(kelas, {})).toEqual([]);
  });
});

describe('kolom opsional boleh null untuk mengosongkan', () => {
  it('kelas: kapasitas, id_ruangan', async () => {
    expect(await galat(UpdateKelasDto, { kapasitas: null, id_ruangan: null })).toEqual([]);
  });
  it('rombel: id_wali_kelas, id_ruangan', async () => {
    expect(await galat(UpdateRombelDto, { id_wali_kelas: null, id_ruangan: null })).toEqual([]);
  });
  it('mapel: nama_rapor, tingkat, fase, jam_per_minggu, program_keahlian', async () => {
    expect(await galat(UpdateMapelDto, { nama_rapor: null, tingkat: null, fase: null, jam_per_minggu: null, program_keahlian: null })).toEqual([]);
  });
  it('user: email, no_hp', async () => {
    expect(await galat(UpdateUserDto, { email: null, no_hp: null })).toEqual([]);
  });
  it('ruangan, jadwal pelajaran, arsip, dan aset: kolom opsional boleh null', async () => {
    expect(await galat(UpdateRuanganDto, { jenis_ruangan: null, kapasitas: null, lantai: null, kondisi: null, keterangan_kondisi: null })).toEqual([]);
    expect(await galat(UpdateJadwalPelajaranDto, { id_ruangan: null })).toEqual([]);
    expect(await galat(UpdateArsipDto, { nomor_dokumen: null, tahun: null, deskripsi: null })).toEqual([]);
    expect(await galat(UpdateAsetDto, { id_ruangan: null, merk: null, tahun_perolehan: null, harga_perolehan: null, sumber_dana: null, catatan: null })).toEqual([]);
  });
});

describe('guru dan staf (BUG-037, BUG-038)', () => {
  it('nama_lengkap dan is_active null ditolak pada PATCH guru dan staf', async () => {
    for (const kelas of [UpdateGuruDto, UpdateStafDto] as (new () => object)[]) {
      const p = await galat(kelas, { nama_lengkap: null, is_active: null });
      expect(p).toEqual(expect.arrayContaining(['nama_lengkap', 'is_active']));
    }
  });

  it('kolom opsional pegawai boleh null untuk mengosongkan', async () => {
    expect(await galat(UpdateGuruDto, { email: null, nip: null, nuptk: null, jabatan: null, status_kepegawaian: null, no_hp: null })).toEqual([]);
    expect(await galat(UpdateStafDto, { email: null, nip: null, jabatan: null, bagian: null, status_kepegawaian: null, no_hp: null })).toEqual([]);
  });

  it.each(['abc', '------', '++++++', '12345'])('no_hp "%s" ditolak di guru, staf, dan user', async (hp) => {
    for (const kelas of [UpdateGuruDto, UpdateStafDto, UpdateUserDto] as (new () => object)[]) {
      expect(await galat(kelas, { no_hp: hp })).toContain('no_hp');
    }
  });

  it('no_hp sah diterima', async () => {
    for (const kelas of [UpdateGuruDto, UpdateStafDto, UpdateUserDto] as (new () => object)[]) {
      expect(await galat(kelas, { no_hp: '+62 812-3456-7890' })).toEqual([]);
    }
  });
});
