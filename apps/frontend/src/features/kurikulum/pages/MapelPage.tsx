import { CBadge } from '@coreui/react';
import { adalahSmk, AGAMA_LIST, FASE_LIST, KELOMPOK_MAPEL_LIST, TINGKAT_JENJANG, type MataPelajaran } from '@siakad/shared-types';
import { useMemo } from 'react';
import { Link } from 'react-router-dom';
import { host } from '../../../app/host';
import type { FieldDef, NilaiForm } from '../../../components/ui/FormBuilder';
import { MasterCrud, type MasterConfig } from '../../master/MasterCrud';
import { angkaNullable, angkaOpsional, keIsian, teks, teksNullable, teksOpsional } from '../../master/util';
import { faseDariTingkat } from '../mapel-fase';

/** Kode peminatan selalu huruf besar (server menolak huruf kecil). null/undefined dibiarkan: null = hapus, undefined = tidak dikirim. */
const kodePeminatan = (v: string | null | undefined) => (typeof v === 'string' ? v.toUpperCase() : v);

/**
 * ADM-14 Mata Pelajaran (F3-02 MVP). Lihat: AJ, WK, GM. Tambah/ubah: AJ, WK. Kontrak tidak punya hapus mapel:
 * nonaktifkan lewat `is_active`. Kolom peminatan (kompetensi keahlian) hanya di unit SMK.
 */
export function MapelPage() {
  const jenjang = host.jenjang;
  const adaProgram = adalahSmk(jenjang);
  const tingkatSah = jenjang ? TINGKAT_JENJANG[jenjang] : [];

  const konfig = useMemo<MasterConfig<MataPelajaran>>(() => ({
    judul: 'Data Mata Pelajaran',
    item: 'Mata Pelajaran',
    kunci: 'mapel',
    path: '/mapel',
    paramCari: 'q',
    filter: [
      { param: 'tingkat', label: 'Tingkat:', pilihan: tingkatSah.map((t) => ({ nilai: t, label: t })) },
      { param: 'kelompok_mapel', label: 'Kelompok:', pilihan: KELOMPOK_MAPEL_LIST.map((k) => ({ nilai: k, label: k })) },
    ],
    kolom: [
      { judul: 'Kode', sel: (m) => <code>{m.kode_mapel}</code> },
      { judul: 'Nama Mata Pelajaran', sel: (m) => m.nama_mapel },
      { judul: 'Kelompok', rata: 'tengah', sel: (m) => m.kelompok_mapel },
      { judul: 'Tingkat', rata: 'tengah', sel: (m) => m.tingkat ?? 'Semua' },
      { judul: 'Fase', rata: 'tengah', sel: (m) => m.fase ?? '-' },
      { judul: 'Jam/Minggu', rata: 'kanan', sel: (m) => m.jam_per_minggu ?? '-' },
      ...(adaProgram ? [{ judul: 'Peminatan', rata: 'tengah' as const, sel: (m: MataPelajaran) => m.program_keahlian ?? 'Umum' }] : []),
      { judul: 'LM & TP', rata: 'tengah', sel: (m) => <Link to={`/admin/mapel/${m.id}/tp`} state={{ nama: m.nama_mapel }}>Atur</Link> },
      { judul: 'Mulok', rata: 'tengah', sel: (m) => (m.is_muatan_lokal ? 'Ya' : '-') },
      { judul: 'Khusus agama', rata: 'tengah', sel: (m) => (m.untuk_agama ? m.untuk_agama.charAt(0) + m.untuk_agama.slice(1).toLowerCase() : 'Semua') },
      { judul: 'Aktif', rata: 'tengah', sel: (m) => <CBadge color={m.is_active ? 'success' : 'secondary'}>{m.is_active ? 'Aktif' : 'Nonaktif'}</CBadge> },
    ],
    fields: (_nilai, mode): FieldDef[] => [
      { nama: 'kode_mapel', label: 'Kode Mapel', wajib: true, maxLength: 30, dikunci: mode === 'ubah' },
      { nama: 'nama_mapel', label: 'Nama Mata Pelajaran', wajib: true, maxLength: 150 },
      { nama: 'nama_rapor', label: 'Nama di Rapor (bila berbeda)', maxLength: 150 },
      { nama: 'kelompok_mapel', label: 'Kelompok', tipe: 'select', wajib: true, pilihan: KELOMPOK_MAPEL_LIST.map((k) => ({ nilai: k, label: k })) },
      { nama: 'tingkat', label: 'Tingkat (kosong = semua tingkat)', tipe: 'select', kosong: 'Semua tingkat', pilihan: tingkatSah.map((t) => ({ nilai: t, label: t })) },
      // Fase otomatis dari tingkat (terkunci): server yang menentukan, klien tidak mengirimnya (BUG-108).
      { nama: 'fase', label: 'Fase (otomatis)', tipe: 'select', dikunci: true, kosong: 'Mengikuti kelas', pilihan: FASE_LIST.map((f) => ({ nilai: f, label: f })) },
      { nama: 'jam_per_minggu', label: 'Jam per Minggu', tipe: 'number', min: 0, max: 40 },
      ...(adaProgram
        ? [{ nama: 'program_keahlian', label: 'Peminatan (kompetensi keahlian, kosong = umum)', maxLength: 20 }]
        : []),
      { nama: 'urutan_rapor', label: 'Urutan di Rapor', tipe: 'number', min: 0, max: 999 },
      { nama: 'is_muatan_lokal', label: 'Muatan Lokal', tipe: 'switch' },
      { nama: 'untuk_agama', label: 'Khusus agama (kosong = semua siswa)', tipe: 'select', kosong: 'Semua siswa', pilihan: AGAMA_LIST.map((a) => ({ nilai: a, label: a.charAt(0) + a.slice(1).toLowerCase() })) },
      ...(mode === 'ubah' ? [{ nama: 'is_active', label: 'Aktif', tipe: 'switch' as const }] : []),
    ],
    awal: {
      kode_mapel: '', nama_mapel: '', nama_rapor: '', kelompok_mapel: 'UMUM', tingkat: '', fase: '', jam_per_minggu: '',
      program_keahlian: '', urutan_rapor: '', is_muatan_lokal: false, untuk_agama: '', is_active: true,
    },
    // Fase terisi otomatis dari tingkat dan tidak bisa diubah, seperti di form Kelas.
    efek: (nama, nilai): NilaiForm => (nama === 'tingkat' && typeof nilai === 'string' ? { fase: faseDariTingkat(nilai) } : {}),
    keBody: (n, mode) => {
      // Mode ubah: kolom opsional yang dikosongkan dikirim null supaya benar-benar terhapus (BUG-036). Mode tambah: dibuang.
      const t = mode === 'ubah' ? teksNullable : teksOpsional;
      const a = mode === 'ubah' ? angkaNullable : angkaOpsional;
      return {
      ...(mode === 'tambah' ? { kode_mapel: teks(n.kode_mapel) } : { is_active: n.is_active === true }),
      nama_mapel: teks(n.nama_mapel),
      nama_rapor: t(n.nama_rapor),
      kelompok_mapel: teksOpsional(n.kelompok_mapel), // NOT NULL dan wajib di form
      tingkat: t(n.tingkat),
      jam_per_minggu: a(n.jam_per_minggu),
      program_keahlian: adaProgram ? kodePeminatan(t(n.program_keahlian)) : undefined,
      urutan_rapor: angkaOpsional(n.urutan_rapor), // NOT NULL: kosong = tidak berubah
      is_muatan_lokal: n.is_muatan_lokal === true,
      untuk_agama: mode === 'ubah' ? (teksOpsional(n.untuk_agama) ?? null) : teksOpsional(n.untuk_agama),
      };
    },
    dariBaris: (m) => ({
      kode_mapel: m.kode_mapel, nama_mapel: m.nama_mapel, nama_rapor: keIsian(m.nama_rapor), kelompok_mapel: m.kelompok_mapel,
      tingkat: keIsian(m.tingkat), fase: faseDariTingkat(m.tingkat), jam_per_minggu: keIsian(m.jam_per_minggu),
      program_keahlian: keIsian(m.program_keahlian), urutan_rapor: keIsian(m.urutan_rapor), is_muatan_lokal: m.is_muatan_lokal, untuk_agama: m.untuk_agama ?? '',
      is_active: m.is_active,
    }),
    roleUbah: ['ADMIN_JENJANG', 'WAKIL_KEPALA_SEKOLAH'],
  }), [adaProgram, tingkatSah]);

  return (
    <>
      <h4 className="mb-3">Mata Pelajaran</h4>
      <MasterCrud config={konfig} />
    </>
  );
}
