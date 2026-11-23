import { CAlert, CBadge, CButton, CSpinner, CTable } from '@coreui/react';
import type { ApiFieldError } from '@siakad/shared-types';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { host } from '../../../app/host';
import { useDialog } from '../../../components/ui/Dialogs';
import type { FieldDef, NilaiForm } from '../../../components/ui/FormBuilder';
import { PanelCard } from '../../../components/ui/PanelCard';
import { ApiError } from '../../../lib/api-client';
import { tanggalIndonesia } from '../../../lib/format';
import { FormModal } from '../../master/FormModal';
import { teks } from '../../master/util';
import { aktifkanSemester, aktifkanTahunAjaran, buatSemester, buatTahunAjaran, daftarSemester, daftarTahunAjaran } from '../api';
import type { Semester, TahunAjaran } from '../../master/tipe';

const FIELD_TA: FieldDef[] = [
  { nama: 'kode', label: 'Kode', wajib: true, maxLength: 20, placeholder: '2026/2027' },
  { nama: 'nama', label: 'Nama', wajib: true, maxLength: 100 },
  { nama: 'tgl_mulai', label: 'Tanggal Mulai', tipe: 'date', wajib: true },
  { nama: 'tgl_selesai', label: 'Tanggal Selesai', tipe: 'date', wajib: true },
];

const FIELD_SEMESTER: FieldDef[] = [
  { nama: 'semester_ke', label: 'Semester', tipe: 'select', wajib: true, pilihan: [{ nilai: '1', label: '1 (Ganjil)' }, { nilai: '2', label: '2 (Genap)' }] },
  { nama: 'nama', label: 'Nama', wajib: true, maxLength: 50 },
  { nama: 'tgl_mulai', label: 'Tanggal Mulai', tipe: 'date', wajib: true },
  { nama: 'tgl_selesai', label: 'Tanggal Selesai', tipe: 'date', wajib: true },
];

const urutan = (a: string, b: string) => (a < b ? 1 : a > b ? -1 : 0);
const NAMA_SEMESTER = { 1: 'Ganjil', 2: 'Genap' } as const;

function rentangSalah(n: NilaiForm): ApiFieldError[] {
  const mulai = teks(n.tgl_mulai);
  const selesai = teks(n.tgl_selesai);
  return mulai && selesai && selesai < mulai ? [{ field: 'tgl_selesai', message: 'Tanggal selesai tidak boleh sebelum tanggal mulai' }] : [];
}

/**
 * ADM-10. Kontrak hanya GET, POST, dan aktifkan: tidak ada tombol ubah atau hapus. Tanggal semester harus di dalam rentang
 * tahun ajarannya (validasi klien, server tetap penentu).
 */
export function TahunAjaranPage() {
  const [formTA, setFormTA] = useState(false);
  const [formSemester, setFormSemester] = useState<TahunAjaran | null>(null);
  const [pengingat, setPengingat] = useState(false);
  const dialog = useDialog();
  const qc = useQueryClient();
  const kunci = host.jenjang ?? 'YAYASAN';

  const ta = useQuery({ queryKey: [kunci, 'tahun-ajaran'], queryFn: daftarTahunAjaran });
  const sem = useQuery({ queryKey: [kunci, 'semester'], queryFn: daftarSemester });

  // Hampir semua layar memakai semester aktif sebagai default: setelah aktivasi, semua query jenjang ini dimuat ulang.
  const muatUlangSemua = () => qc.invalidateQueries({ queryKey: [kunci] });

  const aktifkan = useMutation({
    mutationFn: async (p: { jenis: 'ta' | 'semester'; id: string }) => {
      await (p.jenis === 'ta' ? aktifkanTahunAjaran(p.id) : aktifkanSemester(p.id));
    },
    onSuccess: async () => {
      await muatUlangSemua();
      setPengingat(true); // tahun ajaran ikut mengaktifkan semester Ganjilnya (BUG-113), jadi rombel semester itu perlu disiapkan
      dialog.sukses('Berhasil diaktifkan');
    },
    onError: (err) => dialog.gagal(err instanceof ApiError ? err.message : 'Terjadi kesalahan pada server'),
  });

  async function konfirmasiAktifkan(jenis: 'ta' | 'semester', id: string) {
    const pesan =
      jenis === 'semester'
        ? 'Semester aktif saat ini akan dinonaktifkan. Semua layar akan memakai semester ini sebagai default.'
        : 'Tahun ajaran dan semester aktif saat ini akan dinonaktifkan. Semester Ganjil tahun ajaran ini ikut diaktifkan (bila belum ada semesternya yang aktif); semua layar akan memakainya sebagai default.';
    if (await dialog.konfirmasi({ pesan, tombol: 'Ya, Aktifkan!' })) aktifkan.mutate({ jenis, id });
  }

  const daftarTA = [...(ta.data?.data ?? [])].sort((a, b) => urutan(a.tgl_mulai, b.tgl_mulai));
  const semuaSemester = sem.data?.data ?? [];
  const galatMuat = ta.error ?? sem.error;

  function periksaSemester(induk: TahunAjaran) {
    return (n: NilaiForm): ApiFieldError[] => {
      const galat = rentangSalah(n);
      const mulai = teks(n.tgl_mulai);
      const selesai = teks(n.tgl_selesai);
      if (mulai && (mulai < induk.tgl_mulai || mulai > induk.tgl_selesai)) galat.push({ field: 'tgl_mulai', message: 'Tanggal harus di dalam rentang tahun ajaran' });
      if (selesai && (selesai < induk.tgl_mulai || selesai > induk.tgl_selesai)) galat.push({ field: 'tgl_selesai', message: 'Tanggal harus di dalam rentang tahun ajaran' });
      return galat;
    };
  }

  return (
    <>
      <h4 className="mb-3">Tahun Ajaran & Semester</h4>
      {pengingat && (
        <CAlert color="info" dismissible onClose={() => setPengingat(false)}>
          Buat rombel untuk semester ini. <Link to="/admin/rombel">Ke halaman Rombel</Link>
        </CAlert>
      )}
      <PanelCard judul="Tahun Ajaran" aksi={<CButton size="sm" color="primary" onClick={() => setFormTA(true)}>+ Tambah Tahun Ajaran</CButton>}>
        {galatMuat ? (
          <div className="text-center py-4">
            <p>{galatMuat instanceof ApiError ? galatMuat.message : 'Terjadi kesalahan pada server'}</p>
            <CButton size="sm" color="primary" onClick={() => { void ta.refetch(); void sem.refetch(); }}>Coba Lagi</CButton>
          </div>
        ) : ta.isLoading || sem.isLoading ? (
          <CSpinner size="sm" />
        ) : daftarTA.length === 0 ? (
          <p className="text-center text-body-secondary py-4 mb-0">Tidak ada data yang ditampilkan</p>
        ) : (
          daftarTA.map((t) => {
            const semester = semuaSemester.filter((s) => s.id_tahun_ajaran === t.id).sort((a, b) => a.semester_ke - b.semester_ke);
            return (
              <div key={t.id} className="mb-4">
                <div className="d-flex flex-wrap justify-content-between align-items-center gap-2 mb-2">
                  <div>
                    <strong>{t.kode}</strong> · {t.nama}{' '}
                    <span className="text-body-secondary">({tanggalIndonesia(t.tgl_mulai)} - {tanggalIndonesia(t.tgl_selesai)})</span>{' '}
                    {t.is_active && <CBadge color="success">Aktif</CBadge>}
                  </div>
                  <div className="d-flex gap-2">
                    {!t.is_active && (
                      <CButton size="sm" color="success" variant="outline" disabled={aktifkan.isPending} onClick={() => void konfirmasiAktifkan('ta', t.id)}>Aktifkan</CButton>
                    )}
                    {semester.length < 2 && (
                      <CButton size="sm" color="primary" variant="outline" onClick={() => setFormSemester(t)}>+ Semester</CButton>
                    )}
                  </div>
                </div>
                <CTable small bordered className="table-aksen mb-0">
                  <thead>
                    <tr><th>Semester</th><th>Nama</th><th>Mulai</th><th>Selesai</th><th className="text-center">Status</th><th className="text-center">Aksi</th></tr>
                  </thead>
                  <tbody>
                    {semester.length === 0 ? (
                      <tr><td colSpan={6} className="text-center text-body-secondary">Belum ada semester</td></tr>
                    ) : (
                      semester.map((s: Semester) => (
                        <tr key={s.id}>
                          <td>{s.semester_ke} ({NAMA_SEMESTER[s.semester_ke]})</td>
                          <td>{s.nama}</td>
                          <td>{tanggalIndonesia(s.tgl_mulai)}</td>
                          <td>{tanggalIndonesia(s.tgl_selesai)}</td>
                          <td className="text-center">{s.is_active ? <CBadge color="success">Aktif</CBadge> : <CBadge color="secondary">Nonaktif</CBadge>}</td>
                          <td className="text-center">
                            {!s.is_active && (
                              <CButton size="sm" color="success" variant="outline" disabled={aktifkan.isPending} onClick={() => void konfirmasiAktifkan('semester', s.id)}>Aktifkan</CButton>
                            )}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </CTable>
              </div>
            );
          })
        )}
      </PanelCard>

      {formTA && (
        <FormModal
          judul="Tambah Tahun Ajaran"
          fields={FIELD_TA}
          awal={{ kode: '', nama: '', tgl_mulai: '', tgl_selesai: '' }}
          periksa={rentangSalah}
          simpan={(n) => buatTahunAjaran({ kode: teks(n.kode), nama: teks(n.nama), tgl_mulai: teks(n.tgl_mulai), tgl_selesai: teks(n.tgl_selesai) })}
          onSukses={muatUlangSemua}
          onTutup={() => setFormTA(false)}
        />
      )}
      {formSemester && (
        <FormModal
          key={formSemester.id}
          judul={`Tambah Semester · ${formSemester.kode}`}
          fields={FIELD_SEMESTER}
          awal={{ semester_ke: '', nama: '', tgl_mulai: '', tgl_selesai: '' }}
          periksa={periksaSemester(formSemester)}
          simpan={(n) =>
            buatSemester({
              id_tahun_ajaran: formSemester.id,
              semester_ke: Number(n.semester_ke) === 2 ? 2 : 1,
              nama: teks(n.nama),
              tgl_mulai: teks(n.tgl_mulai),
              tgl_selesai: teks(n.tgl_selesai),
            })
          }
          onSukses={muatUlangSemua}
          onTutup={() => setFormSemester(null)}
          catatan={`Tanggal harus di antara ${tanggalIndonesia(formSemester.tgl_mulai)} dan ${tanggalIndonesia(formSemester.tgl_selesai)}.`}
        />
      )}
    </>
  );
}
