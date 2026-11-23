import { CBadge, CFormSelect, CProgress } from '@coreui/react';
import { labelSemester, type KandidatSekretaris } from '@siakad/shared-types';
import { useQuery } from '@tanstack/react-query';
import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { host } from '../../../app/host';
import type { FieldDef, NilaiForm } from '../../../components/ui/FormBuilder';
import { ambil } from '../../../lib/api-client';
import { ambilSemua } from '../../master/semua';
import { MasterCrud, type MasterConfig } from '../../master/MasterCrud';
import type { Guru, Kelas, Rombel, Semester } from '../../master/tipe';
import { keIsian, teks, teksNullable, teksOpsional } from '../../master/util';
import { daftarSemester } from '../api';

/**
 * ADM-12. `SemesterPicker` di atas (default semester aktif). Kontrak tidak punya hapus rombel, jadi tidak ada tombol Hapus.
 * `jumlah_siswa` dari server, tidak dihitung di frontend. Nama wali dan kapasitas diambil dari `/guru` dan `/kelas` (GAP-06);
 * bila role tidak boleh membacanya, kolomnya menampilkan "-" dan halaman tetap jalan.
 * Akun sekretaris (KEP-25): AJ memilih akun khusus dari `GET /rombel/kandidat-sekretaris` (akun dibuat dulu di halaman User).
 * Role SEKRETARIS_KELAS diberikan dan dicabut server. Bagi GM/WLK endpoint itu 403, jadi kolomnya "-".
 */
export function RombelPage() {
  const jenjang = host.jenjang ?? 'YAYASAN';
  const [pilihan, setPilihan] = useState('');

  // GAP-04: `GET /semester` hanya untuk AJ. Bagi GM/WLK pemilih kosong dan daftar tampil tanpa filter semester.
  const semester = useQuery({ queryKey: [jenjang, 'semester'], queryFn: daftarSemester, retry: false });
  const daftarSemesterRombel: Semester[] = useMemo(() => semester.data?.data ?? [], [semester.data]);
  const idSemester = pilihan || daftarSemesterRombel.find((s) => s.is_active)?.id || daftarSemesterRombel[0]?.id || '';

  const guru = useQuery({ queryKey: [jenjang, 'guru', 'pilihan'], queryFn: () => ambilSemua<Guru>('/guru'), retry: false });
  const kelas = useQuery({ queryKey: [jenjang, 'kelas', 'pilihan'], queryFn: () => ambilSemua<Kelas>('/kelas'), retry: false });
  const sekretaris = useQuery({
    queryKey: [jenjang, 'rombel', 'kandidat-sekretaris'],
    queryFn: () => ambil<KandidatSekretaris[]>('/rombel/kandidat-sekretaris'),
    retry: false,
  });
  const daftarGuru = guru.data?.data;
  const daftarKelas = kelas.data?.data;
  const daftarSekretaris = sekretaris.data?.data;

  const konfig = useMemo<MasterConfig<Rombel>>(() => {
    const namaGuru = new Map((daftarGuru ?? []).map((g) => [g.id, g.nama_lengkap]));
    const namaSekretaris = new Map((daftarSekretaris ?? []).map((a) => [a.id, a.nama_lengkap]));
    const kapasitas = new Map((daftarKelas ?? []).map((k) => [k.id, k.kapasitas]));
    const namaKelas = new Map((daftarKelas ?? []).map((k) => [k.id, k.nama_kelas]));
    const fields = (mode: 'tambah' | 'ubah'): FieldDef[] => [
      ...(mode === 'tambah'
        ? [{ nama: 'id_kelas', label: 'Kelas', tipe: 'select' as const, wajib: true,
            pilihan: (daftarKelas ?? []).filter((k) => k.is_active).map((k) => ({ nilai: k.id, label: k.nama_kelas })) }]
        : []),
      { nama: 'nama_rombel', label: 'Nama Rombel', wajib: true, maxLength: 50 },
      { nama: 'id_wali_kelas', label: 'Wali Kelas', tipe: 'select', pilihan: (daftarGuru ?? []).filter((g) => g.is_active).map((g) => ({ nilai: g.id, label: g.nama_lengkap })) },
      { nama: 'id_user_sekretaris', label: 'Akun Sekretaris', tipe: 'select',
        pilihan: (daftarSekretaris ?? []).map((a) => ({ nilai: a.id, label: `${a.nama_lengkap} (${a.username})` })) },
      ...(mode === 'ubah' ? [{ nama: 'is_active', label: 'Aktif', tipe: 'switch' as const }] : []),
    ];
    return {
      judul: 'Data Rombel',
      item: 'Rombel',
      kunci: 'rombel',
      path: '/rombel',
      paramTetap: { id_semester: idSemester || undefined },
      tanpaCari: true,
      kolom: [
        { judul: 'Nama Rombel', sel: (r) => <Link to={`/admin/rombel/${r.id}`}>{r.nama_rombel}</Link> },
        { judul: 'Kelas', sel: (r) => `${r.nama_kelas} (tingkat ${r.tingkat})` },
        {
          judul: 'Wali Kelas',
          sel: (r) =>
            r.id_wali_kelas ? (namaGuru.get(r.id_wali_kelas) ?? '-') : <span className="text-danger">Belum ada wali kelas</span>,
        },
        { judul: 'Sekretaris', sel: (r) => (r.id_user_sekretaris ? (namaSekretaris.get(r.id_user_sekretaris) ?? '-') : '-') },
        {
          judul: 'Siswa / Kapasitas',
          lebar: '14rem',
          sel: (r) => {
            const kap = kapasitas.get(r.id_kelas) ?? null;
            return (
              <div>
                <small>{r.jumlah_siswa}{kap ? ` / ${kap}` : ''}</small>
                {kap ? <CProgress thin value={Math.min(100, Math.round((r.jumlah_siswa / kap) * 100))} color={r.jumlah_siswa >= kap ? 'danger' : 'primary'} /> : null}
              </div>
            );
          },
        },
        { judul: 'Aktif', rata: 'tengah', sel: (r) => <CBadge color={r.is_active ? 'success' : 'secondary'}>{r.is_active ? 'Aktif' : 'Nonaktif'}</CBadge> },
      ],
      // `fields` bergantung mode, jadi dibungkus fungsi. id_semester tidak jadi field: terkunci ke semester terpilih.
      fields: (_nilai, mode) => fields(mode),
      awal: { id_kelas: '', nama_rombel: '', id_wali_kelas: '', id_user_sekretaris: '', is_active: true },
      // Nama rombel disalin dari nama kelas, masih bisa diubah.
      efek: (nama, nilai): NilaiForm => (nama === 'id_kelas' && typeof nilai === 'string' ? { nama_rombel: namaKelas.get(nilai) ?? '' } : {}),
      keBody: (n, mode) =>
        mode === 'tambah'
          ? {
              id_kelas: teks(n.id_kelas), id_semester: idSemester, id_wali_kelas: teksOpsional(n.id_wali_kelas),
              id_user_sekretaris: teksOpsional(n.id_user_sekretaris), nama_rombel: teks(n.nama_rombel),
            }
          : {
              nama_rombel: teks(n.nama_rombel), id_wali_kelas: teksNullable(n.id_wali_kelas), // null = lepas wali (BUG-036)
              id_user_sekretaris: teksNullable(n.id_user_sekretaris), is_active: n.is_active === true, // null = lepas akun sekretaris
            },
      dariBaris: (r) => ({
        id_kelas: r.id_kelas, nama_rombel: r.nama_rombel, id_wali_kelas: keIsian(r.id_wali_kelas), id_user_sekretaris: keIsian(r.id_user_sekretaris),
        is_active: r.is_active,
      }),
      roleUbah: ['ADMIN_JENJANG'], // GM dan WLK melihat tanpa tombol tambah/ubah
    };
  }, [daftarGuru, daftarKelas, daftarSekretaris, idSemester]);

  return (
    <>
      <h4 className="mb-3">Rombel</h4>
      {daftarSemesterRombel.length > 0 && (
        <label className="d-flex align-items-center gap-2 mb-3">
          Semester:
          <CFormSelect size="sm" value={idSemester} onChange={(e) => setPilihan(e.target.value)} style={{ width: 'auto' }}>
            {daftarSemesterRombel.map((s) => (
              <option key={s.id} value={s.id}>{labelSemester(s)}{s.is_active ? ' (aktif)' : ''}</option>
            ))}
          </CFormSelect>
        </label>
      )}
      <MasterCrud config={konfig} />
    </>
  );
}
