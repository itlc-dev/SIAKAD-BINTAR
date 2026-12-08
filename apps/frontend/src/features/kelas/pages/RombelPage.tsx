import { CAlert, CBadge, CButton, CFormSelect, CProgress } from '@coreui/react';
import { adalahSmk, labelSemester, TINGKAT_JENJANG, type KandidatSekretaris, type KurikulumBerlaku } from '@siakad/shared-types';
import { useQuery } from '@tanstack/react-query';
import { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { host } from '../../../app/host';
import type { FieldDef, NilaiForm } from '../../../components/ui/FormBuilder';
import { useKonteksSemester } from '../../../hooks/useKonteksSemester';
import { hasRole } from '../../../lib/access';
import { ambil } from '../../../lib/api-client';
import { useSesi } from '../../auth/sesi';
import { ambilSemua } from '../../master/semua';
import { MasterCrud, type MasterConfig } from '../../master/MasterCrud';
import type { Guru, Kelas, Rombel, Semester } from '../../master/tipe';
import { keIsian, teks, teksNullable, teksOpsional } from '../../master/util';
import { daftarSemester, daftarTemplateKelas } from '../api';
import { pilihanNamaRombel, placeholderNamaRombel } from '../template-kelas';
import { TemplateKelasModal } from '../TemplateKelasModal';

/**
 * ADM-12. `SemesterPicker` di atas (default semester aktif). Kontrak tidak punya hapus rombel, jadi tidak ada tombol Hapus.
 * `jumlah_siswa` dari server, tidak dihitung di frontend. Nama wali dan kapasitas diambil dari `/guru` dan `/kelas` (GAP-06);
 * bila role tidak boleh membacanya, kolomnya menampilkan "-" dan halaman tetap jalan.
 * Nama rombel (ujung rombel) dipilih melalui template rombel aktif (`/kelas/template`); detail rombel dibuka dari tombol Detail di kolom Aksi.
 * Akun sekretaris (KEP-25): AJ memilih akun khusus dari `GET /rombel/kandidat-sekretaris` (akun dibuat dulu di halaman User).
 * Role SEKRETARIS_KELAS diberikan dan dicabut server. Bagi GM/WLK endpoint itu 403, jadi kolomnya "-".
 */
export function RombelPage() {
  const jenjang = host.jenjang;
  const kunciJenjang = jenjang ?? 'YAYASAN';
  const adaProgram = adalahSmk(jenjang);
  const tingkatSah = jenjang ? TINGKAT_JENJANG[jenjang] : [];
  const navigate = useNavigate();
  const me = useSesi((s) => s.me);
  const bolehKelola = me !== null && hasRole(me, ['SUPER_ADMIN', 'ADMIN_JENJANG'], host.jenjang);
  const [modalTemplate, setModalTemplate] = useState(false);

  // GAP-04: `GET /semester` hanya untuk AJ. Bagi GM/WLK pemilih kosong dan daftar tampil tanpa filter semester.
  const semester = useQuery({ queryKey: [kunciJenjang, 'semester'], queryFn: daftarSemester, retry: false });
  const daftarSemesterRombel: Semester[] = useMemo(() => semester.data?.data ?? [], [semester.data]);
  const { idSemester, setIdSemester, semesterTerpilih, modePersiapan, kembaliKeAktif } = useKonteksSemester(daftarSemesterRombel);

  // UX-WF-A4: pre-flight check KurikulumBerlaku agar admin tidak menabrak 422 usai isi form Rombel.
  const kurikulumQ = useQuery({
    queryKey: [kunciJenjang, 'kurikulum-berlaku', semesterTerpilih?.id_tahun_ajaran],
    queryFn: () => ambil<KurikulumBerlaku[]>('/kurikulum/berlaku', { params: { id_tahun_ajaran: semesterTerpilih?.id_tahun_ajaran } }),
    enabled: bolehKelola && Boolean(semesterTerpilih?.id_tahun_ajaran),
    retry: false,
  });
  const belumAdaKurikulum = bolehKelola && kurikulumQ.isFetched && !kurikulumQ.isError && (kurikulumQ.data?.data?.length ?? 0) === 0;

  const guru = useQuery({ queryKey: [kunciJenjang, 'guru', 'pilihan'], queryFn: () => ambilSemua<Guru>('/guru'), retry: false });
  const kelas = useQuery({ queryKey: [kunciJenjang, 'kelas', 'pilihan'], queryFn: () => ambilSemua<Kelas>('/kelas'), retry: false });
  const sekretaris = useQuery({
    queryKey: [kunciJenjang, 'rombel', 'kandidat-sekretaris'],
    queryFn: () => ambil<KandidatSekretaris[]>('/rombel/kandidat-sekretaris'),
    enabled: bolehKelola,
    retry: false,
  });
  const templateQ = useQuery({
    queryKey: [kunciJenjang, 'template-kelas'],
    queryFn: () => daftarTemplateKelas(),
    enabled: bolehKelola,
    retry: false,
  });
  const daftarGuru = guru.data?.data;
  const daftarKelas = kelas.data?.data;
  const daftarSekretaris = sekretaris.data?.data;
  const daftarTemplate = templateQ.data?.data;

  const konfig = useMemo<MasterConfig<Rombel>>(() => {
    const namaGuru = new Map((daftarGuru ?? []).map((g) => [g.id, g.nama_lengkap]));
    const namaSekretaris = new Map((daftarSekretaris ?? []).map((a) => [a.id, a.nama_lengkap]));
    const kelasById = new Map((daftarKelas ?? []).map((k) => [k.id, k]));
    const kapasitas = new Map((daftarKelas ?? []).map((k) => [k.id, k.kapasitas]));
    const templates = daftarTemplate ?? [];
    const jumlahAktif = templates.filter((t) => t.is_active).length;

    return {
      judul: 'Data Rombel',
      item: 'Rombel',
      kunci: 'rombel',
      path: '/rombel',
      paramTetap: { id_semester: idSemester || undefined },
      tanpaCari: true,
      catatanForm:
        jumlahAktif === 0
          ? 'Belum ada template rombel aktif. Klik tombol "Template Rombel" di halaman Rombel terlebih dahulu.'
          : undefined,
      aksiHeader: (
        <CButton size="sm" color="secondary" variant="outline" onClick={() => setModalTemplate(true)}>
          Template Rombel
        </CButton>
      ),
      aksiBarisPublik: (r) => (
        <CButton size="sm" color="info" variant="outline" onClick={() => void navigate(`/admin/rombel/${r.id}`)}>
          Detail
        </CButton>
      ),
      kolom: [
        { judul: 'Nama Rombel', sel: (r) => r.nama_rombel },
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
      // `fields` bergantung nilai kelas & mode: ujung rombel wajib dipilih dari template rombel aktif.
      fields: (nilai, mode): FieldDef[] => {
        const kelasTerpilih = kelasById.get(teks(nilai.id_kelas));
        const opsiRombel = pilihanNamaRombel({
          tingkat: kelasTerpilih?.tingkat ?? '',
          programKeahlian: kelasTerpilih?.program_keahlian,
          adaProgram,
          templates,
          nilaiSaatIni: mode === 'ubah' ? teks(nilai.nama_rombel) : undefined,
        });
        return [
          ...(mode === 'tambah'
            ? [{
                nama: 'id_kelas',
                label: 'Kelas',
                tipe: 'select' as const,
                wajib: true,
                pilihan: (daftarKelas ?? []).filter((k) => k.is_active).map((k) => ({ nilai: k.id, label: k.nama_kelas })),
              }]
            : []),
          {
            nama: 'nama_rombel',
            label: 'Nama Rombel',
            tipe: 'select',
            wajib: true,
            pilihan: opsiRombel,
            kosong: placeholderNamaRombel(Boolean(kelasTerpilih), jumlahAktif),
            dikunci: opsiRombel.length === 0,
          },
          { nama: 'id_wali_kelas', label: 'Wali Kelas', tipe: 'select', pilihan: (daftarGuru ?? []).filter((g) => g.is_active).map((g) => ({ nilai: g.id, label: g.nama_lengkap })) },
          {
            nama: 'id_user_sekretaris',
            label: 'Akun Sekretaris',
            tipe: 'select',
            pilihan: (daftarSekretaris ?? []).map((a) => ({ nilai: a.id, label: `${a.nama_lengkap} (${a.username})` })),
          },
          ...(mode === 'ubah' ? [{ nama: 'is_active', label: 'Aktif', tipe: 'switch' as const }] : []),
        ];
      },
      awal: { id_kelas: '', nama_rombel: '', id_wali_kelas: '', id_user_sekretaris: '', is_active: true },
      // Ganti kelas mengosongkan nama_rombel agar pilihan dropdown sesuai tingkat/peminatan kelas terpilih.
      efek: (nama): NilaiForm => (nama === 'id_kelas' ? { nama_rombel: '' } : {}),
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
      roleUbah: ['ADMIN_JENJANG'], // GM dan WLK melihat tombol Detail tanpa tombol tambah/ubah
    };
  }, [adaProgram, daftarGuru, daftarKelas, daftarSekretaris, daftarTemplate, idSemester, navigate]);

  return (
    <>
      <h4 className="mb-3">Rombel</h4>
      {daftarSemesterRombel.length > 0 && (
        <label className="d-flex align-items-center gap-2 mb-3">
          Semester:
          <CFormSelect size="sm" value={idSemester} onChange={(e) => setIdSemester(e.target.value)} style={{ width: 'auto' }}>
            {daftarSemesterRombel.map((s) => (
              <option key={s.id} value={s.id}>{labelSemester(s)}{s.is_active ? ' (aktif)' : ''}</option>
            ))}
          </CFormSelect>
        </label>
      )}
      {modePersiapan && semesterTerpilih && (
        <CAlert color="info" className="py-2 small d-flex justify-content-between align-items-center flex-wrap gap-2">
          <span>Mode Persiapan · Sedang mengelola <strong>{labelSemester(semesterTerpilih)}</strong> (bukan semester aktif).</span>
          <CButton size="sm" color="primary" variant="outline" onClick={kembaliKeAktif}>Kembali ke Semester Aktif</CButton>
        </CAlert>
      )}
      {belumAdaKurikulum && (
        <CAlert color="warning" className="py-2 small">
          Kurikulum berlaku untuk tahun ajaran ini belum diatur. Penambahan rombel baru membutuhkan kurikulum berlaku.{' '}
          <Link to="/admin/kurikulum">Atur Kurikulum Berlaku →</Link>
        </CAlert>
      )}
      <MasterCrud config={konfig} />
      <TemplateKelasModal
        visible={modalTemplate}
        onClose={() => setModalTemplate(false)}
        adaProgram={adaProgram}
        contohTingkat={tingkatSah[0] ?? '7'}
      />
    </>
  );
}
