import { CFormSelect } from '@coreui/react';
import type { MataPelajaran, Pengampu } from '@siakad/shared-types';
import { useQuery } from '@tanstack/react-query';
import { useMemo, useState } from 'react';
import { host } from '../../../app/host';
import type { FieldDef, NilaiForm } from '../../../components/ui/FormBuilder';
import { ambil } from '../../../lib/api-client';
import { daftarSemester } from '../../kelas/api';
import { MasterCrud, type MasterConfig } from '../../master/MasterCrud';
import type { Guru, Rombel, Semester } from '../../master/tipe';
import { teks } from '../../master/util';

/**
 * ADM-15 Pengampu Mapel (F3-02 MVP). `SemesterPicker` di atas; filter per rombel. AJ dan WK menambah dan menghapus;
 * GURU melihat miliknya saja (disaring server). Kontrak tidak punya ubah: mengganti guru = hapus lalu tambah.
 * Dropdown mapel hanya menampilkan mapel aktif yang tingkatnya cocok dengan rombel terpilih (atau mapel tanpa tingkat).
 */
export function PengampuPage() {
  const jenjang = host.jenjang ?? 'YAYASAN';
  const [pilihan, setPilihan] = useState('');

  const semester = useQuery({ queryKey: [jenjang, 'semester'], queryFn: daftarSemester, retry: false });
  const daftarSemesterPengampu: Semester[] = useMemo(() => semester.data?.data ?? [], [semester.data]);
  const idSemester = pilihan || daftarSemesterPengampu.find((s) => s.is_active)?.id || daftarSemesterPengampu[0]?.id || '';

  const guru = useQuery({ queryKey: [jenjang, 'guru', 'pilihan'], queryFn: () => ambil<Guru[]>('/guru', { params: { limit: 100 } }), retry: false });
  const mapel = useQuery({
    queryKey: [jenjang, 'mapel', 'pilihan'],
    queryFn: () => ambil<MataPelajaran[]>('/mapel', { params: { limit: 100, is_active: true } }),
    retry: false,
  });
  const rombel = useQuery({
    queryKey: [jenjang, 'rombel', 'pilihan', idSemester],
    queryFn: () => ambil<Rombel[]>('/rombel', { params: { limit: 100, id_semester: idSemester || undefined } }),
    retry: false,
  });
  const daftarGuru = guru.data?.data;
  const daftarMapel = mapel.data?.data;
  const daftarRombel = rombel.data?.data;

  const konfig = useMemo<MasterConfig<Pengampu>>(() => {
    const tingkatRombel = new Map((daftarRombel ?? []).map((r) => [r.id, r.tingkat]));
    const fields = (idRombel: string): FieldDef[] => {
      const tingkat = tingkatRombel.get(idRombel);
      const mapelCocok = (daftarMapel ?? []).filter((m) => !tingkat || !m.tingkat || m.tingkat === tingkat);
      return [
        { nama: 'id_rombel', label: 'Rombel', tipe: 'select', wajib: true, pilihan: (daftarRombel ?? []).map((r) => ({ nilai: r.id, label: `${r.nama_rombel} (tingkat ${r.tingkat})` })) },
        { nama: 'id_mata_pelajaran', label: 'Mata Pelajaran', tipe: 'select', wajib: true, pilihan: mapelCocok.map((m) => ({ nilai: m.id, label: `${m.kode_mapel} · ${m.nama_mapel}` })) },
        { nama: 'id_guru', label: 'Guru Pengampu', tipe: 'select', wajib: true, pilihan: (daftarGuru ?? []).filter((g) => g.is_active).map((g) => ({ nilai: g.id, label: g.nama_lengkap })) },
      ];
    };
    return {
      judul: 'Pengampu Mapel',
      item: 'Pengampu',
      kunci: 'pengampu',
      path: '/pengampu',
      tanpaCari: true,
      paramTetap: { id_semester: idSemester || undefined },
      filter: { param: 'id_rombel', label: 'Rombel:', pilihan: (daftarRombel ?? []).map((r) => ({ nilai: r.id, label: r.nama_rombel })) },
      kolom: [
        { judul: 'Rombel', sel: (p) => p.nama_rombel },
        { judul: 'Mata Pelajaran', sel: (p) => `${p.kode_mapel} · ${p.nama_mapel}` },
        { judul: 'Guru Pengampu', sel: (p) => p.nama_guru },
      ],
      fields: (nilai) => fields(typeof nilai.id_rombel === 'string' ? nilai.id_rombel : ''),
      awal: { id_rombel: '', id_mata_pelajaran: '', id_guru: '' },
      // Ganti rombel mengosongkan mapel: daftar mapel bergantung tingkat rombel.
      efek: (nama): NilaiForm => (nama === 'id_rombel' ? { id_mata_pelajaran: '' } : {}),
      keBody: (n) => ({ id_guru: teks(n.id_guru), id_mata_pelajaran: teks(n.id_mata_pelajaran), id_rombel: teks(n.id_rombel), id_semester: idSemester }),
      hapus: { pesan: (p) => `${p.nama_guru} tidak bisa lagi mengisi nilai ${p.nama_mapel} di ${p.nama_rombel}. Bila sudah ada jadwal atau nilai, server menolak penghapusan.` },
      roleUbah: ['ADMIN_JENJANG', 'WAKIL_KEPALA_SEKOLAH'],
    };
  }, [daftarGuru, daftarMapel, daftarRombel, idSemester]);

  return (
    <>
      <h4 className="mb-3">Pengampu Mapel</h4>
      {daftarSemesterPengampu.length > 0 && (
        <label className="d-flex align-items-center gap-2 mb-3">
          Semester:
          <CFormSelect size="sm" value={idSemester} onChange={(e) => setPilihan(e.target.value)} style={{ width: 'auto' }}>
            {daftarSemesterPengampu.map((s) => (
              <option key={s.id} value={s.id}>{s.nama}{s.is_active ? ' (aktif)' : ''}</option>
            ))}
          </CFormSelect>
        </label>
      )}
      <MasterCrud config={konfig} />
    </>
  );
}
