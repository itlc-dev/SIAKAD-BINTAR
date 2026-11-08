import { CAlert, CBadge, CButton, CFormCheck, CFormInput, CFormSelect, CModal, CModalBody, CModalFooter, CModalHeader, CModalTitle, CProgress, CSpinner } from '@coreui/react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useMemo, useState } from 'react';
import { useBlocker, useParams } from 'react-router-dom';
import { host } from '../../../app/host';
import { useDialog } from '../../../components/ui/Dialogs';
import { PanelCard } from '../../../components/ui/PanelCard';
import { hasRole } from '../../../lib/access';
import { ambil, ApiError, kirim, http } from '../../../lib/api-client';
import { useSesi } from '../../auth/sesi';
import type { Guru, Kelas, Rombel, Semester } from '../../master/tipe';
import { daftarSemester } from '../api';

/**
 * SEMENTARA: `GET /siswa?id_rombel=` dan `POST /rombel/:id/naik-kelas` belum ada di backend (PR #123 hanya `PUT /rombel/:id/siswa`).
 * Bentuk respons mengikuti halaman spesifikasi ADM-13 dan dipakai lewat mock MSW.
 */
interface Anggota {
  id: string;
  nis: string;
  nisn: string;
  nama_lengkap: string;
  jenis_kelamin: 'L' | 'P';
  nomor_urut: number | null;
  status_penempatan: 'AKTIF' | 'SELESAI';
}
interface Entri { id: string; nis: string; nisn: string; nama_lengkap: string; jenis_kelamin: 'L' | 'P'; nomor_urut: string }
interface SiswaCari { id: string; nis: string; nisn: string; nama_lengkap: string; jenis_kelamin: 'L' | 'P' }
interface HasilNaik { dipindahkan: number }

const pesanGalat = (e: unknown) => (e instanceof ApiError ? e.message : 'Terjadi kesalahan pada server');
const keEntri = (a: Anggota): Entri => ({ id: a.id, nis: a.nis, nisn: a.nisn, nama_lengkap: a.nama_lengkap, jenis_kelamin: a.jenis_kelamin, nomor_urut: String(a.nomor_urut ?? '') });

/** ADM-13. Lihat: AJ, GM, WLK. Ubah anggota dan naik kelas: AJ. */
export function RombelAnggotaPage() {
  const { id = '' } = useParams();
  const jenjang = host.jenjang ?? 'YAYASAN';
  const dialog = useDialog();
  const qc = useQueryClient();
  const me = useSesi((s) => s.me);
  const bolehUbah = me !== null && hasRole(me, ['SUPER_ADMIN', 'ADMIN_JENJANG'], host.jenjang);
  const [edit, setEdit] = useState<Entri[] | null>(null);
  const [picker, setPicker] = useState(false);
  const [naik, setNaik] = useState(false);

  // Tidak ada `GET /rombel/:id` di kontrak: rombel diambil dari daftar (ADM-13 "Endpoint").
  const rombelQ = useQuery({ queryKey: [jenjang, 'rombel', 'semua'], queryFn: () => ambil<Rombel[]>('/rombel', { params: { limit: 100 } }) });
  const rombel = rombelQ.data?.data.find((r) => r.id === id);
  const kelasQ = useQuery({ queryKey: [jenjang, 'kelas', 'pilihan'], queryFn: () => ambil<Kelas[]>('/kelas', { params: { limit: 100 } }), retry: false });
  const guruQ = useQuery({ queryKey: [jenjang, 'guru', 'pilihan'], queryFn: () => ambil<Guru[]>('/guru', { params: { limit: 100 } }), retry: false });
  const semQ = useQuery({ queryKey: [jenjang, 'semester'], queryFn: daftarSemester, retry: false });
  const anggotaQ = useQuery({
    queryKey: [jenjang, 'rombel-anggota', id],
    queryFn: () => ambil<Anggota[]>('/siswa', { params: { id_rombel: id, limit: 100 } }),
    enabled: id !== '',
  });

  const kapasitas = kelasQ.data?.data.find((k) => k.id === rombel?.id_kelas)?.kapasitas ?? null;
  const wali = guruQ.data?.data.find((g) => g.id === rombel?.id_wali_kelas)?.nama_lengkap;
  const semester = semQ.data?.data.find((s) => s.id === rombel?.id_semester);
  const server = useMemo(() => anggotaQ.data?.data ?? [], [anggotaQ.data]);
  const aktifServer = server.filter((a) => a.status_penempatan === 'AKTIF');

  // Peringatan perubahan belum tersimpan: tutup tab dan pindah halaman di dalam aplikasi.
  const kotor = edit !== null;
  const penghalang = useBlocker(kotor);
  useEffect(() => {
    if (penghalang.state !== 'blocked') return;
    void dialog.konfirmasi({ pesan: 'Perubahan belum disimpan. Tinggalkan halaman ini?', tombol: 'Ya, Tinggalkan!' }).then((ya) => (ya ? penghalang.proceed() : penghalang.reset()));
  }, [penghalang, dialog]);
  useEffect(() => {
    if (!kotor) return;
    const tahan = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener('beforeunload', tahan);
    return () => window.removeEventListener('beforeunload', tahan);
  }, [kotor]);

  function validasiKlien(daftar: Entri[]): string | null {
    if (kapasitas !== null && daftar.length > kapasitas) return `Jumlah siswa (${daftar.length}) melebihi kapasitas kelas (${kapasitas})`;
    const nomor = daftar.map((e) => Number(e.nomor_urut));
    if (nomor.some((n) => !Number.isInteger(n) || n < 1)) return 'Nomor urut harus bilangan bulat lebih dari 0';
    if (new Set(nomor).size !== nomor.length) return 'Nomor urut tidak boleh sama';
    return null;
  }

  const simpan = useMutation({
    // Mengirim SELURUH daftar (PUT menggantikan seluruh daftar siswa aktif di rombel).
    mutationFn: (daftar: Entri[]) =>
      http.put(`/rombel/${id}/siswa`, { siswa: daftar.map((e) => ({ id_siswa: e.id, nomor_urut: Number(e.nomor_urut) })) }),
    onSuccess: async () => {
      setEdit(null);
      await qc.invalidateQueries({ queryKey: [jenjang] });
      dialog.sukses('Data berhasil disimpan');
    },
    onError: (e) => dialog.gagal(pesanGalat(e)),
  });

  function kirimSimpan() {
    if (!edit) return;
    const salah = validasiKlien(edit);
    if (salah) dialog.gagal(salah);
    else simpan.mutate(edit);
  }

  function tambahSiswa(s: SiswaCari) {
    setEdit((lama) => {
      const daftar = lama ?? [];
      if (daftar.some((e) => e.id === s.id)) return daftar;
      if (kapasitas !== null && daftar.length >= kapasitas) {
        dialog.gagal(`Kapasitas kelas ${kapasitas} siswa sudah penuh`);
        return daftar;
      }
      const maks = daftar.reduce((m, e) => Math.max(m, Number(e.nomor_urut) || 0), 0);
      return [...daftar, { ...s, nomor_urut: String(maks + 1) }];
    });
  }

  const urutkanNama = () => setEdit((d) => (d ? [...d].sort((a, b) => a.nama_lengkap.localeCompare(b.nama_lengkap, 'id')).map((e, i) => ({ ...e, nomor_urut: String(i + 1) })) : d));

  if (rombelQ.isLoading) return <CSpinner />;
  if (rombelQ.isError || !rombel) {
    return <CAlert color="danger">{rombelQ.isError ? pesanGalat(rombelQ.error) : 'Data tidak ditemukan'}</CAlert>;
  }

  return (
    <>
      <h4 className="mb-3">Rombel {rombel.nama_rombel}</h4>
      <PanelCard judul="Keterangan Rombel">
        <dl className="row mb-0">
          <dt className="col-sm-3">Kelas</dt><dd className="col-sm-9">{rombel.nama_kelas} (tingkat {rombel.tingkat})</dd>
          <dt className="col-sm-3">Semester</dt><dd className="col-sm-9">{semester?.nama ?? '-'}</dd>
          <dt className="col-sm-3">Wali Kelas</dt>
          <dd className="col-sm-9">{rombel.id_wali_kelas ? (wali ?? '-') : <span className="text-danger">Belum ada wali kelas</span>}</dd>
          <dt className="col-sm-3">Siswa / Kapasitas</dt>
          <dd className="col-sm-9">
            {rombel.jumlah_siswa}{kapasitas ? ` / ${kapasitas}` : ''}
            {kapasitas ? <CProgress thin className="mt-1" value={Math.min(100, Math.round((rombel.jumlah_siswa / kapasitas) * 100))} /> : null}
          </dd>
        </dl>
      </PanelCard>

      <PanelCard
        judul="Anggota Rombel"
        aksi={
          bolehUbah &&
          (edit ? (
            <>
              <CButton size="sm" color="secondary" variant="outline" onClick={() => setPicker(true)}>+ Tambah siswa</CButton>
              <CButton size="sm" color="secondary" variant="outline" onClick={urutkanNama}>Urutkan menurut nama</CButton>
              <CButton size="sm" color="secondary" variant="outline" disabled={simpan.isPending} onClick={() => setEdit(null)}>Batal</CButton>
              <CButton size="sm" color="primary" disabled={simpan.isPending} onClick={kirimSimpan}>
                {simpan.isPending && <CSpinner size="sm" className="me-2" />}Simpan
              </CButton>
            </>
          ) : (
            <>
              <CButton size="sm" color="primary" onClick={() => setEdit(aktifServer.map(keEntri))}>Ubah anggota</CButton>
              <CButton size="sm" color="warning" variant="outline" onClick={() => setNaik(true)}>Naik kelas</CButton>
            </>
          ))
        }
      >
        <div className="table-responsive">
          <table className="table table-sm table-bordered table-striped table-aksen mb-0">
            <thead>
              <tr>
                <th className="text-center" style={{ width: '6rem' }}>No. Urut</th><th>NIS</th><th>NISN</th><th>Nama</th>
                <th className="text-center">L/P</th><th className="text-center">Status</th>{edit && <th className="text-center">Aksi</th>}
              </tr>
            </thead>
            <tbody>
              {(edit ?? server).length === 0 ? (
                <tr><td colSpan={edit ? 7 : 6} className="text-center text-body-secondary py-4">Tidak ada data yang ditampilkan</td></tr>
              ) : edit ? (
                edit.map((e) => (
                  <tr key={e.id}>
                    <td>
                      <CFormInput
                        size="sm"
                        inputMode="numeric"
                        aria-label={`Nomor urut ${e.nama_lengkap}`}
                        value={e.nomor_urut}
                        onChange={(ev) => setEdit((d) => d && d.map((x) => (x.id === e.id ? { ...x, nomor_urut: ev.target.value } : x)))}
                      />
                    </td>
                    <td>{e.nis}</td><td>{e.nisn}</td><td>{e.nama_lengkap}</td><td className="text-center">{e.jenis_kelamin}</td>
                    <td className="text-center"><CBadge color="success">AKTIF</CBadge></td>
                    <td className="text-center">
                      <CButton size="sm" color="danger" variant="outline" onClick={() => setEdit((d) => d && d.filter((x) => x.id !== e.id))}>Keluarkan</CButton>
                    </td>
                  </tr>
                ))
              ) : (
                server.map((a) => (
                  <tr key={a.id}>
                    <td className="text-center">{a.nomor_urut ?? '-'}</td><td>{a.nis}</td><td>{a.nisn}</td><td>{a.nama_lengkap}</td>
                    <td className="text-center">{a.jenis_kelamin}</td>
                    <td className="text-center"><CBadge color={a.status_penempatan === 'AKTIF' ? 'success' : 'secondary'}>{a.status_penempatan}</CBadge></td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </PanelCard>

      {picker && <PilihSiswaModal sudah={new Set((edit ?? []).map((e) => e.id))} onPilih={tambahSiswa} onTutup={() => setPicker(false)} />}
      {naik && (
        <NaikKelasModal
          rombel={rombel}
          anggota={aktifServer}
          semesterList={semQ.data?.data ?? []}
          onTutup={() => setNaik(false)}
          onSelesai={async (r) => {
            setNaik(false);
            await qc.invalidateQueries({ queryKey: [jenjang] });
            dialog.sukses(r);
          }}
        />
      )}
    </>
  );
}

/** Pencarian siswa jenjang ini. GAP-28: filter "belum punya rombel di semester ini" belum ada di kontrak. */
function PilihSiswaModal(p: { sudah: Set<string>; onPilih: (s: SiswaCari) => void; onTutup: () => void }) {
  const [cari, setCari] = useState('');
  const [tunda, setTunda] = useState('');
  useEffect(() => {
    const t = setTimeout(() => setTunda(cari), 300);
    return () => clearTimeout(t);
  }, [cari]);
  const hasil = useQuery({
    queryKey: [host.jenjang ?? 'YAYASAN', 'siswa', 'picker', tunda],
    queryFn: () => ambil<SiswaCari[]>('/siswa', { params: { search: tunda || undefined, limit: 10 } }),
  });
  return (
    <CModal visible backdrop="static" onClose={p.onTutup}>
      <CModalHeader><CModalTitle>Tambah Siswa</CModalTitle></CModalHeader>
      <CModalBody>
        <CFormInput placeholder="Cari nama, NIS, atau NISN" value={cari} onChange={(e) => setCari(e.target.value)} className="mb-2" />
        {hasil.isFetching && <CSpinner size="sm" />}
        {hasil.isError && <p className="text-danger">{pesanGalat(hasil.error)}</p>}
        <ul className="list-group">
          {(hasil.data?.data ?? []).map((s) => (
            <li key={s.id} className="list-group-item d-flex justify-content-between align-items-center">
              <span>{s.nama_lengkap} <small className="text-body-secondary">NIS {s.nis}</small></span>
              <CButton size="sm" color="primary" disabled={p.sudah.has(s.id)} onClick={() => p.onPilih(s)}>{p.sudah.has(s.id) ? 'Sudah ada' : 'Tambah'}</CButton>
            </li>
          ))}
        </ul>
      </CModalBody>
      <CModalFooter><CButton color="secondary" variant="outline" onClick={p.onTutup}>Tutup</CButton></CModalFooter>
    </CModal>
  );
}

/** Dialog naik kelas: rombel tujuan (semester lain), siswa tercentang (default semua), ringkasan hasil. */
function NaikKelasModal(p: {
  rombel: Rombel;
  anggota: Anggota[];
  semesterList: Semester[];
  onTutup: () => void;
  onSelesai: (ringkasan: string) => Promise<void>;
}) {
  const [tujuan, setTujuan] = useState('');
  const [terpilih, setTerpilih] = useState<Set<string>>(() => new Set(p.anggota.map((a) => a.id)));
  const dialog = useDialog();
  const daftar = useQuery({ queryKey: [host.jenjang ?? 'YAYASAN', 'rombel', 'semua'], queryFn: () => ambil<Rombel[]>('/rombel', { params: { limit: 100 } }) });
  const kandidat = (daftar.data?.data ?? []).filter((r) => r.id_semester !== p.rombel.id_semester);

  const kirimNaik = useMutation({
    mutationFn: () => kirim<HasilNaik>(`/rombel/${p.rombel.id}/naik-kelas`, { id_rombel_tujuan: tujuan, id_siswa: [...terpilih] }),
    onSuccess: async (r) => {
      const t = kandidat.find((x) => x.id === tujuan);
      const sem = p.semesterList.find((s) => s.id === t?.id_semester);
      await p.onSelesai(`${r.data.dipindahkan} siswa dipindahkan ke ${t?.nama_rombel ?? 'rombel tujuan'}${sem ? ` semester ${sem.nama}` : ''}.`);
    },
    onError: (e) => dialog.gagal(pesanGalat(e)),
  });

  const geser = (id: string) => setTerpilih((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });

  return (
    <CModal visible size="lg" backdrop="static" onClose={p.onTutup}>
      <CModalHeader><CModalTitle>Naik Kelas · {p.rombel.nama_rombel}</CModalTitle></CModalHeader>
      <CModalBody>
        <CFormSelect aria-label="Rombel tujuan" value={tujuan} onChange={(e) => setTujuan(e.target.value)} className="mb-3">
          <option value="">Pilih rombel tujuan (semester lain)…</option>
          {kandidat.map((r) => <option key={r.id} value={r.id}>{r.nama_rombel}</option>)}
        </CFormSelect>
        <p className="text-body-secondary small">
          Siswa yang tidak dicentang (tinggal kelas) tetap di rombel ini dan perlu ditempatkan manual ke rombel semester berikutnya.
        </p>
        {p.anggota.map((a) => (
          <CFormCheck key={a.id} id={`naik-${a.id}`} label={`${a.nama_lengkap} (${a.nis})`} checked={terpilih.has(a.id)} onChange={() => geser(a.id)} />
        ))}
      </CModalBody>
      <CModalFooter>
        <CButton color="secondary" variant="outline" onClick={p.onTutup} disabled={kirimNaik.isPending}>Batal</CButton>
        <CButton color="primary" disabled={!tujuan || terpilih.size === 0 || kirimNaik.isPending} onClick={() => kirimNaik.mutate()}>
          {kirimNaik.isPending && <CSpinner size="sm" className="me-2" />}Pindahkan {terpilih.size} siswa
        </CButton>
      </CModalFooter>
    </CModal>
  );
}
