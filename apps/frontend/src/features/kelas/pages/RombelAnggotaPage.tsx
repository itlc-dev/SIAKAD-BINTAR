import { CAlert, CBadge, CButton, CFormCheck, CFormInput, CModal, CModalBody, CModalFooter, CModalHeader, CModalTitle, CProgress, CSpinner } from '@coreui/react';
import type { AnggotaRombel, HasilPenempatan, Siswa } from '@siakad/shared-types';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useMemo, useState } from 'react';
import { useBlocker, useParams } from 'react-router-dom';
import { host } from '../../../app/host';
import { useDialog } from '../../../components/ui/Dialogs';
import { PanelCard } from '../../../components/ui/PanelCard';
import { hasRole } from '../../../lib/access';
import { ambil, ApiError, taruh } from '../../../lib/api-client';
import { ambilSemua } from '../../master/semua';
import { useSesi } from '../../auth/sesi';
import type { Guru, Kelas, Rombel } from '../../master/tipe';
import { daftarJadwal, daftarSlot } from '../../jadwal/api';
import { susunGrid } from '../../jadwal/grid';
import { GridJadwal } from '../../jadwal/pages/GridJadwal';
import { daftarSemester } from '../api';
import { alasanTidakBolehUbah, bodyPenempatan, entriDariSiswa, keEntri, nomorBerikut, periksaAnggota, ringkasPerubahan, type Entri } from '../anggota';

const pesanGalat = (e: unknown) => (e instanceof ApiError ? e.message : 'Terjadi kesalahan pada server');

/**
 * ADM-13. Lihat: AJ, TU, GM, WLK. Ubah anggota: AJ dan TU (TU menempatkan siswa baru, BUG-077).
 * Rombel dari `GET /rombel/:id` (BUG-011), anggota dari `GET /rombel/:id/siswa` dengan `nomor_urut` (BUG-004), simpan lewat
 * `PUT /rombel/:id/siswa`. Naik kelas tidak ada di sini: `POST /rombel/:id/naik-kelas` tidak pernah ada di backend, kenaikan
 * kelas = `/kelas/kenaikan` (`sp_kenaikan_kelas`) dan belum dibuat (BUG-010).
 */
export function RombelAnggotaPage() {
  const { id = '' } = useParams();
  const jenjang = host.jenjang ?? 'YAYASAN';
  const dialog = useDialog();
  const qc = useQueryClient();
  const me = useSesi((s) => s.me);
  const bolehUbah = me !== null && hasRole(me, ['SUPER_ADMIN', 'ADMIN_JENJANG', 'STAF_TU'], host.jenjang);
  const [edit, setEdit] = useState<Entri[] | null>(null);
  const [picker, setPicker] = useState(false);

  const rombelQ = useQuery({ queryKey: [jenjang, 'rombel', 'detail', id], queryFn: () => ambil<Rombel>(`/rombel/${id}`), enabled: id !== '' });
  const rombel = rombelQ.data?.data;
  const kelasQ = useQuery({ queryKey: [jenjang, 'kelas', 'pilihan'], queryFn: () => ambilSemua<Kelas>('/kelas'), retry: false });
  const guruQ = useQuery({ queryKey: [jenjang, 'guru', 'pilihan'], queryFn: () => ambilSemua<Guru>('/guru'), retry: false });
  const semQ = useQuery({ queryKey: [jenjang, 'semester'], queryFn: daftarSemester, retry: false });
  // BUG-081: panel jadwal baca-saja. GET /jadwal/pelajaran terbuka untuk AJ, WK, KS, TU, dan wali kelas rombelnya sendiri.
  const bolehLihatJadwal = me !== null && hasRole(me, ['SUPER_ADMIN', 'ADMIN_JENJANG', 'WAKIL_KEPALA_SEKOLAH', 'KEPALA_SEKOLAH', 'STAF_TU', 'WALI_KELAS'], host.jenjang);
  const slotQ = useQuery({ queryKey: [jenjang, 'jadwal', 'slot', rombel?.id_semester], queryFn: () => daftarSlot(rombel?.id_semester), enabled: bolehLihatJadwal && !!rombel, retry: false });
  const jadwalQ = useQuery({
    queryKey: [jenjang, 'jadwal', 'rombel', id, rombel?.id_semester],
    queryFn: () => daftarJadwal({ id_semester: rombel?.id_semester, id_rombel: id }),
    enabled: bolehLihatJadwal && id !== '' && !!rombel,
    retry: false,
  });
  const gridJadwal = useMemo(() => susunGrid(slotQ.data?.data ?? []), [slotQ.data]);
  const anggotaQ = useQuery({ queryKey: [jenjang, 'rombel-anggota', id], queryFn: () => ambil<AnggotaRombel[]>(`/rombel/${id}/siswa`), enabled: id !== '' });

  const kapasitas = kelasQ.data?.data.find((k) => k.id === rombel?.id_kelas)?.kapasitas ?? null;
  const wali = guruQ.data?.data.find((g) => g.id === rombel?.id_wali_kelas)?.nama_lengkap;
  const semester = semQ.data?.data.find((s) => s.id === rombel?.id_semester);
  const server = useMemo(() => anggotaQ.data?.data ?? [], [anggotaQ.data]);
  const alasanTahan = alasanTidakBolehUbah({
    memuat: anggotaQ.isLoading || anggotaQ.isFetching,
    galat: anggotaQ.isError,
    jumlahAnggota: server.length,
    jumlahRombel: rombel?.jumlah_siswa ?? 0,
  });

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

  const simpan = useMutation({
    // Mengirim SELURUH daftar (PUT menggantikan seluruh daftar siswa aktif di rombel).
    mutationFn: (daftar: Entri[]) => taruh<HasilPenempatan>(`/rombel/${id}/siswa`, bodyPenempatan(daftar)),
    onSuccess: async () => {
      setEdit(null);
      await Promise.all([
        qc.invalidateQueries({ queryKey: [jenjang, 'rombel'] }),
        qc.invalidateQueries({ queryKey: [jenjang, 'rombel-anggota', id] }),
        qc.invalidateQueries({ queryKey: [jenjang, 'siswa'] }),
      ]);
      dialog.sukses('Data berhasil disimpan');
    },
    onError: (e) => dialog.gagal(pesanGalat(e)),
  });

  async function kirimSimpan() {
    if (!edit) return;
    const salah = periksaAnggota(edit, kapasitas);
    if (salah) return dialog.gagal(salah);
    // Siswa yang tidak ada di daftar dikeluarkan dari rombel: minta konfirmasi supaya tidak terjadi tanpa disadari.
    const { dikeluarkan } = ringkasPerubahan(server, edit);
    if (dikeluarkan > 0) {
      const ya = await dialog.konfirmasi({ pesan: `${dikeluarkan} siswa akan dikeluarkan dari rombel ini. Lanjutkan?`, tombol: 'Ya, Simpan!' });
      if (!ya) return;
    }
    simpan.mutate(edit);
  }

  function tambahBanyakSiswa(daftarBaru: Siswa[]) {
    setEdit((lama) => {
      let daftar = [...(lama ?? [])];
      let terlewatKapasitas = 0;
      for (const s of daftarBaru) {
        if (daftar.some((e) => e.id === s.id)) continue;
        if (kapasitas !== null && daftar.length >= kapasitas) {
          terlewatKapasitas++;
          continue;
        }
        daftar = [...daftar, entriDariSiswa(s, nomorBerikut(daftar))];
      }
      if (terlewatKapasitas > 0 && kapasitas !== null) {
        dialog.gagal(`Kapasitas kelas ${kapasitas} siswa penuh; ${terlewatKapasitas} siswa tidak dapat ditambahkan`);
      }
      return daftar;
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
              <CButton size="sm" color="primary" disabled={simpan.isPending} onClick={() => void kirimSimpan()}>
                {simpan.isPending && <CSpinner size="sm" className="me-2" />}Simpan
              </CButton>
            </>
          ) : (
            <CButton size="sm" color="primary" disabled={alasanTahan !== null} title={alasanTahan ?? undefined} onClick={() => setEdit(server.map(keEntri))}>
              Ubah anggota
            </CButton>
          ))
        }
      >
        {bolehUbah && !edit && alasanTahan !== null && !anggotaQ.isFetching && <CAlert color="warning" className="py-2">{alasanTahan}</CAlert>}
        <div className="table-responsive">
          <table className="table table-sm table-bordered table-striped table-aksen mb-0">
            <thead>
              <tr>
                <th className="text-center" style={{ width: '6rem' }}>No. Urut</th><th>NIS</th><th>NISN</th><th>Nama</th>
                <th className="text-center">L/P</th><th className="text-center">Status</th>{edit && <th className="text-center">Aksi</th>}
              </tr>
            </thead>
            <tbody>
              {anggotaQ.isError ? (
                <tr><td colSpan={edit ? 7 : 6} className="text-center text-danger py-4">{pesanGalat(anggotaQ.error)}</td></tr>
              ) : (edit ?? server).length === 0 ? (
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
                    <td>{e.nis}</td><td>{e.nisn || '-'}</td><td>{e.nama_lengkap}</td><td className="text-center">{e.jenis_kelamin}</td>
                    <td className="text-center"><CBadge color="success">AKTIF</CBadge></td>
                    <td className="text-center">
                      <CButton size="sm" color="danger" variant="outline" onClick={() => setEdit((d) => d && d.filter((x) => x.id !== e.id))}>Keluarkan</CButton>
                    </td>
                  </tr>
                ))
              ) : (
                server.map((a) => (
                  <tr key={a.id_siswa}>
                    <td className="text-center">{a.nomor_urut ?? '-'}</td><td>{a.nis}</td><td>{a.nisn ?? '-'}</td><td>{a.nama_lengkap}</td>
                    <td className="text-center">{a.jenis_kelamin}</td>
                    <td className="text-center"><CBadge color={a.status_penempatan === 'AKTIF' ? 'success' : 'secondary'}>{a.status_penempatan}</CBadge></td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </PanelCard>

      {bolehLihatJadwal && (
        <PanelCard judul="Jadwal Pelajaran">
          {slotQ.isLoading || jadwalQ.isLoading ? <CSpinner size="sm" /> : jadwalQ.isError || slotQ.isError ? (
            <p className="text-body-secondary mb-0">Jadwal rombel ini tidak dapat ditampilkan.</p>
          ) : (jadwalQ.data?.data ?? []).length === 0 ? (
            <p className="text-body-secondary mb-0">Belum ada jadwal pelajaran untuk rombel ini pada semester ini.</p>
          ) : (
            <GridJadwal grid={gridJadwal} jadwal={jadwalQ.data?.data ?? []} sudut="rombel" />
          )}
        </PanelCard>
      )}

      {picker && <PilihSiswaModal sudah={new Set((edit ?? []).map((e) => e.id))} idSemester={rombel?.id_semester} onPilihBanyak={tambahBanyakSiswa} onTutup={() => setPicker(false)} />}
    </>
  );
}

/** Pencarian multi-pilih hingga 50 siswa sekaligus (UX-WF-A9). Bawaan siswa AKTIF belum berrombel di semester ini. */
function PilihSiswaModal(p: { sudah: Set<string>; idSemester?: string; onPilihBanyak: (s: Siswa[]) => void; onTutup: () => void }) {
  const [cari, setCari] = useState('');
  const [hanyaBelum, setHanyaBelum] = useState(true);
  const [tunda, setTunda] = useState('');
  const [terpilih, setTerpilih] = useState<Map<string, Siswa>>(new Map());
  useEffect(() => {
    const t = setTimeout(() => setTunda(cari), 300);
    return () => clearTimeout(t);
  }, [cari]);
  const hasil = useQuery({
    queryKey: [host.jenjang ?? 'YAYASAN', 'siswa', 'picker', tunda, hanyaBelum, p.idSemester],
    queryFn: () => ambil<Siswa[]>('/siswa', {
      params: { q: tunda || undefined, limit: 50, ...(hanyaBelum ? { belum_berrombel: true, id_semester: p.idSemester } : { status_siswa: 'AKTIF' }) },
    }),
  });
  const kandidat = (hasil.data?.data ?? []).filter((s) => !p.sudah.has(s.id));
  const semuaDicentang = kandidat.length > 0 && kandidat.every((s) => terpilih.has(s.id));
  const toggleSatu = (s: Siswa) => setTerpilih((m) => {
    const baru = new Map(m);
    if (baru.has(s.id)) baru.delete(s.id); else baru.set(s.id, s);
    return baru;
  });
  const toggleSemua = () => setTerpilih((m) => {
    const baru = new Map(m);
    if (semuaDicentang) {
      for (const s of kandidat) baru.delete(s.id);
    } else {
      for (const s of kandidat) baru.set(s.id, s);
    }
    return baru;
  });
  return (
    <CModal visible backdrop="static" size="lg" onClose={p.onTutup}>
      <CModalHeader><CModalTitle>Tambah Siswa (Multi-Pilih)</CModalTitle></CModalHeader>
      <CModalBody>
        <CFormInput placeholder="Cari nama, NIS, atau NISN (hingga 50 siswa)" value={cari} onChange={(e) => setCari(e.target.value)} className="mb-2" />
        <div className="d-flex justify-content-between align-items-center flex-wrap gap-2 mb-2">
          <CFormCheck id="hanya-belum-berrombel" label="Hanya siswa aktif yang belum berrombel di semester ini" checked={hanyaBelum} onChange={(e) => setHanyaBelum(e.target.checked)} />
          {kandidat.length > 0 && (
            <CButton size="sm" color="secondary" variant="outline" onClick={toggleSemua}>
              {semuaDicentang ? 'Batal Pilih Semua' : `Pilih Semua (${kandidat.length})`}
            </CButton>
          )}
        </div>
        {hasil.isFetching && <CSpinner size="sm" />}
        {hasil.isError && <p className="text-danger">{pesanGalat(hasil.error)}</p>}
        <ul className="list-group" style={{ maxHeight: 340, overflowY: 'auto' }}>
          {(hasil.data?.data ?? []).map((s) => {
            const ada = p.sudah.has(s.id);
            const dicentang = terpilih.has(s.id);
            return (
              <li
                key={s.id}
                className="list-group-item d-flex justify-content-between align-items-center"
                style={{ cursor: ada ? 'default' : 'pointer' }}
                onClick={() => !ada && toggleSatu(s)}
              >
                <div className="d-flex align-items-center gap-2">
                  <CFormCheck checked={ada || dicentang} disabled={ada} onChange={() => undefined} aria-label={`Pilih ${s.nama_lengkap}`} />
                  <span>
                    {s.nama_lengkap} <small className="text-body-secondary">NIS {s.nis}</small>
                    {s.rombel_aktif && <small className="text-body-secondary"> · sudah di {s.rombel_aktif}</small>}
                  </span>
                </div>
                {ada && <CBadge color="secondary">Sudah ada</CBadge>}
              </li>
            );
          })}
          {!hasil.isFetching && (hasil.data?.data ?? []).length === 0 && (
            <li className="list-group-item text-center text-body-secondary">Tidak ada siswa yang cocok.</li>
          )}
        </ul>
      </CModalBody>
      <CModalFooter>
        <CButton color="secondary" variant="outline" onClick={p.onTutup}>Tutup</CButton>
        <CButton
          color="primary"
          disabled={terpilih.size === 0}
          title={terpilih.size === 0 ? 'Centang minimal 1 siswa' : undefined}
          onClick={() => {
            p.onPilihBanyak([...terpilih.values()]);
            p.onTutup();
          }}
        >
          Tambahkan {terpilih.size > 0 ? `${terpilih.size} ` : ''}Siswa Terpilih
        </CButton>
      </CModalFooter>
    </CModal>
  );
}
