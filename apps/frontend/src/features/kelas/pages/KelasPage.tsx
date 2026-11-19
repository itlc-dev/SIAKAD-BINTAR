import { CBadge } from '@coreui/react';
import type { Jenjang } from '@siakad/shared-types';
import { useQuery } from '@tanstack/react-query';
import { useMemo } from 'react';
import { host } from '../../../app/host';
import type { FieldDef, NilaiForm } from '../../../components/ui/FormBuilder';
import { ambil } from '../../../lib/api-client';
import { MasterCrud, type MasterConfig } from '../../master/MasterCrud';
import type { Kelas, Ruangan } from '../../master/tipe';
import { angkaNullable, angkaOpsional, keIsian, teks, teksNullable, teksOpsional } from '../../master/util';

// SEMENTARA: salinan dari `shared-types/src/kelas.ts` (PR #123). Ganti dengan impor setelah PR itu masuk main.
const TINGKAT_JENJANG: Record<Jenjang, readonly string[]> = {
  SD: ['1', '2', '3', '4', '5', '6'],
  SMP: ['7', '8', '9'],
  MTS: ['7', '8', '9'],
  SMA: ['10', '11', '12'],
  SMK: ['10', '11', '12'],
};
const FASE_LIST = ['A', 'B', 'C', 'D', 'E', 'F'] as const;

function faseUntukTingkat(tingkat: string): string {
  const t = Number(tingkat);
  if (!Number.isInteger(t)) return '';
  if (t <= 2) return 'A';
  if (t <= 4) return 'B';
  if (t <= 6) return 'C';
  if (t <= 9) return 'D';
  if (t === 10) return 'E';
  return t <= 12 ? 'F' : '';
}

/** ADM-11. Kontrak nyata (PR #123): `tingkat` dan `program_keahlian` tidak bisa diubah setelah dibuat, ruangan dipilih lewat `id_ruangan`. */
export function KelasPage() {
  const jenjang = host.jenjang;
  const adaProgram = jenjang === 'SMK';
  const tingkatSah = jenjang ? TINGKAT_JENJANG[jenjang] : [];

  // Ruangan dari tabel `ruangan` (PR #114, GET /inventaris/ruangan). Kegagalan memuat tidak memblokir form: pilihan kosong.
  const ruangan = useQuery({
    queryKey: [jenjang ?? 'YAYASAN', 'ruangan', 'pilihan'],
    queryFn: () => ambil<Ruangan[]>('/inventaris/ruangan', { params: { limit: 100 } }),
  });
  const daftarRuangan = ruangan.data?.data;

  const konfig = useMemo<MasterConfig<Kelas>>(() => {
    const namaRuangan = new Map((daftarRuangan ?? []).map((r) => [r.id, r.nama_ruangan]));
    return {
      judul: 'Data Kelas',
      item: 'Kelas',
      kunci: 'kelas',
      path: '/kelas',
      paramCari: 'q',
      filter: { param: 'tingkat', label: 'Tingkat:', pilihan: tingkatSah.map((t) => ({ nilai: t, label: t })) },
      kolom: [
        { judul: 'Nama Kelas', sel: (k) => k.nama_kelas },
        { judul: 'Tingkat', rata: 'tengah', sel: (k) => k.tingkat },
        { judul: 'Fase', rata: 'tengah', sel: (k) => k.fase ?? '-' },
        ...(adaProgram ? [{ judul: 'Program Keahlian', rata: 'tengah' as const, sel: (k: Kelas) => k.program_keahlian ?? '-' }] : []),
        { judul: 'Ruangan', sel: (k) => (k.id_ruangan ? (namaRuangan.get(k.id_ruangan) ?? '-') : '-') },
        { judul: 'Kapasitas', rata: 'kanan', sel: (k) => k.kapasitas ?? '-' },
        { judul: 'Aktif', rata: 'tengah', sel: (k) => <CBadge color={k.is_active ? 'success' : 'secondary'}>{k.is_active ? 'Aktif' : 'Nonaktif'}</CBadge> },
      ],
      fields: (_nilai, mode): FieldDef[] => [
        { nama: 'nama_kelas', label: 'Nama Kelas', wajib: true, maxLength: 50 },
        { nama: 'tingkat', label: 'Tingkat', tipe: 'select', wajib: true, dikunci: mode === 'ubah', pilihan: tingkatSah.map((t) => ({ nilai: t, label: t })) },
        // Fase otomatis dari tingkat (terkunci): server yang menentukan, klien tidak mengirimnya.
        { nama: 'fase', label: 'Fase (otomatis)', tipe: 'select', dikunci: true, pilihan: FASE_LIST.map((f) => ({ nilai: f, label: f })) },
        ...(adaProgram
          ? [{ nama: 'program_keahlian', label: 'Program Keahlian', tipe: 'select' as const, wajib: true, dikunci: mode === 'ubah',
              pilihan: [{ nilai: 'TR', label: 'TR (Teknik/Rekayasa)' }, { nilai: 'BM', label: 'BM (Bisnis/Manajemen)' }] }]
          : []),
        { nama: 'id_ruangan', label: 'Ruangan', tipe: 'select', pilihan: (daftarRuangan ?? []).map((r) => ({ nilai: r.id, label: `${r.kode_ruangan} · ${r.nama_ruangan}` })) },
        { nama: 'kapasitas', label: 'Kapasitas', tipe: 'number', wajib: true, min: 1, max: 100 },
        ...(mode === 'ubah' ? [{ nama: 'is_active', label: 'Aktif', tipe: 'switch' as const }] : []),
      ],
      awal: { nama_kelas: '', tingkat: '', fase: '', program_keahlian: '', id_ruangan: '', kapasitas: '', is_active: true },
      // Fase terisi otomatis dari tingkat dan tidak bisa diubah (ADM-11).
      efek: (nama, nilai): NilaiForm => (nama === 'tingkat' && typeof nilai === 'string' ? { fase: faseUntukTingkat(nilai) } : {}),
      keBody: (n, mode) =>
        mode === 'tambah'
          ? {
              nama_kelas: teks(n.nama_kelas),
              tingkat: teks(n.tingkat),
              program_keahlian: adaProgram ? teks(n.program_keahlian) : undefined, // jenjang lain: tidak dikirim, server menyimpan NULL
              kapasitas: angkaOpsional(n.kapasitas),
              id_ruangan: teksOpsional(n.id_ruangan),
            }
          : {
              // Mode ubah: kolom opsional yang dikosongkan dikirim null supaya benar-benar terhapus (BUG-036).
              nama_kelas: teks(n.nama_kelas),
              kapasitas: angkaNullable(n.kapasitas),
              id_ruangan: teksNullable(n.id_ruangan),
              is_active: n.is_active === true,
            },
      dariBaris: (k) => ({
        nama_kelas: k.nama_kelas, tingkat: k.tingkat, fase: keIsian(k.fase), program_keahlian: keIsian(k.program_keahlian),
        id_ruangan: keIsian(k.id_ruangan), kapasitas: keIsian(k.kapasitas), is_active: k.is_active,
      }),
      hapus: { pesan: (k) => `Kelas ${k.nama_kelas} tidak akan tampil lagi. Kelas yang sudah punya rombel sebaiknya dinonaktifkan, bukan dihapus.` },
      roleUbah: ['ADMIN_JENJANG'],
    };
  }, [adaProgram, daftarRuangan, tingkatSah]);

  return (
    <>
      <h4 className="mb-3">Kelas</h4>
      <MasterCrud config={konfig} />
    </>
  );
}
