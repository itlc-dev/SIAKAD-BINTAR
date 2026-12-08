import { CAlert, CButton, CFormInput, CFormSelect, CSpinner, CTable } from '@coreui/react';
import { labelSemester, type IntervalPredikat } from '@siakad/shared-types';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useMemo, useState } from 'react';
import { host } from '../../../app/host';
import { useDialog } from '../../../components/ui/Dialogs';
import { keAngka } from '../../../components/ui/FormBuilder';
import { PanelCard } from '../../../components/ui/PanelCard';
import { useJagaPerubahan } from '../../../hooks/useJagaPerubahan';
import { useKonteksSemester } from '../../../hooks/useKonteksSemester';
import { hasRole } from '../../../lib/access';
import { ApiError } from '../../../lib/api-client';
import { useSesi } from '../../auth/sesi';
import { daftarSemester } from '../../kelas/api';
import { daftarIntervalPredikat, gantiIntervalPredikat } from '../api';

interface Baris { predikat: string; nilai_min: string; nilai_maks: string; keterangan: string }

const BARIS_KOSONG: Baris = { predikat: '', nilai_min: '', nilai_maks: '', keterangan: '' };
const CONTOH: Baris[] = [
  { predikat: 'A', nilai_min: '90', nilai_maks: '100', keterangan: 'Sangat baik' },
  { predikat: 'B', nilai_min: '80', nilai_maks: '89,99', keterangan: 'Baik' },
  { predikat: 'C', nilai_min: '70', nilai_maks: '79,99', keterangan: 'Cukup' },
  { predikat: 'D', nilai_min: '0', nilai_maks: '69,99', keterangan: 'Perlu bimbingan' },
];

const keBaris = (i: IntervalPredikat): Baris => ({
  predikat: i.predikat, nilai_min: String(i.nilai_min).replace('.', ','), nilai_maks: String(i.nilai_maks).replace('.', ','), keterangan: i.keterangan ?? '',
});

/** Angka dari isian ("89,99" atau "89.99"); NaN bila bukan angka. */
const keNilai = (s: string) => keAngka(s);

/** Nilai sah: angka 0-100 dengan paling banyak dua desimal (kolom numeric(5,2); server menolak selebihnya). */
const nilaiSah = (s: string) => {
  const n = keNilai(s);
  return s.trim() !== '' && Number.isFinite(n) && n >= 0 && n <= 100 && Math.abs(n * 100 - Math.round(n * 100)) < 1e-6;
};

/** Pesan server beserta rincian per field bila ada, supaya "Validasi gagal" tidak berdiri sendiri. */
const pesanServer = (err: unknown) => {
  if (!(err instanceof ApiError)) return 'Terjadi kesalahan pada server';
  const rincian = (err.errors ?? []).map((e) => `${e.field}: ${e.message}`).join('; ');
  return rincian ? `${err.message} (${rincian})` : err.message;
};

/**
 * ADM-50 Rentang Predikat (BUG-106). Rentang nilai per predikat untuk satu semester; semester baru tidak punya rentang sampai diisi di sini.
 * Simpan mengganti SELURUH rentang umum semester itu dalam satu transaksi (PUT). Rentang harus utuh dari 0 sampai 100 tanpa celah dan tanpa
 * tumpang tindih: server menolak dengan pesan yang ditampilkan apa adanya. "Muat" mengisi tabel dari semester lain tanpa menyimpan.
 * Template deskripsi per mapel (bagian kedua ADM-50) belum dibangun.
 */
export function IntervalPredikatPage() {
  const kunci = host.jenjang ?? 'YAYASAN';
  const dialog = useDialog();
  const qc = useQueryClient();
  const me = useSesi((s) => s.me);
  const bolehUbah = me !== null && hasRole(me, ['SUPER_ADMIN', 'ADMIN_JENJANG', 'WAKIL_KEPALA_SEKOLAH'], host.jenjang);
  const [sumber, setSumber] = useState('');
  const [baris, setBaris] = useState<Baris[]>([]);

  const semester = useQuery({ queryKey: [kunci, 'semester'], queryFn: daftarSemester });
  const daftar = useMemo(() => [...(semester.data?.data ?? [])].sort((a, b) => (a.tgl_mulai < b.tgl_mulai ? 1 : -1)), [semester.data]);
  const { idSemester, setIdSemester, semesterTerpilih, modePersiapan } = useKonteksSemester(daftar);
  const lain = daftar.filter((s) => s.id !== idSemester);
  const idSumber = lain.some((s) => s.id === sumber) ? sumber : (lain[0]?.id ?? '');
  const label = (s: { nama: string; tgl_mulai: string; is_active: boolean }) => `${s.nama} (${s.tgl_mulai})${s.is_active ? ' · aktif' : ''}`;

  const rentang = useQuery({
    queryKey: [kunci, 'interval-predikat', idSemester],
    queryFn: () => daftarIntervalPredikat(idSemester),
    enabled: idSemester !== '',
  });
  const barisServer = useMemo(() => (rentang.data?.data ?? []).map(keBaris), [rentang.data]);
  useEffect(() => {
    if (rentang.data) setBaris(rentang.data.data.map(keBaris));
  }, [rentang.data]);

  const adaPerubahan = useMemo(() => JSON.stringify(baris) !== JSON.stringify(barisServer), [baris, barisServer]);
  useJagaPerubahan(bolehUbah && adaPerubahan, 'Perubahan rentang predikat belum disimpan. Tinggalkan halaman ini?');

  const gantiSemester = async (idBaru: string) => {
    if (bolehUbah && adaPerubahan && !(await dialog.konfirmasi({
      pesan: 'Perubahan rentang predikat belum disimpan dan akan dibuang. Ganti semester?',
      tombol: 'Buang perubahan',
    }))) return;
    setIdSemester(idBaru);
  };

  const simpan = useMutation({
    mutationFn: () => gantiIntervalPredikat({
      id_semester: idSemester,
      items: baris.map((b) => ({ predikat: b.predikat.trim().toUpperCase(), nilai_min: keNilai(b.nilai_min), nilai_maks: keNilai(b.nilai_maks), keterangan: b.keterangan.trim() || null })),
    }),
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: [kunci, 'interval-predikat'] });
      dialog.sukses('Rentang predikat disimpan');
    },
    onError: (err) => dialog.gagal(pesanServer(err)),
  });

  const muat = useMutation({
    mutationFn: () => daftarIntervalPredikat(idSumber),
    onSuccess: (r) => {
      if (r.data.length === 0) dialog.gagal('Semester sumber belum punya rentang predikat');
      else setBaris(r.data.map(keBaris));
    },
    onError: (err) => dialog.gagal(pesanServer(err)),
  });

  const ubah = (i: number, k: keyof Baris, v: string) => setBaris((b) => b.map((x, j) => (j === i ? { ...x, [k]: v } : x)));
  const angkaSalah = baris.some((b) => b.predikat.trim() === '' || !nilaiSah(b.nilai_min) || !nilaiSah(b.nilai_maks));

  return (
    <>
      <h4 className="mb-3">Rentang Predikat</h4>
      {modePersiapan && semesterTerpilih && (
        <CAlert color="info" className="py-2 small d-flex justify-content-between align-items-center flex-wrap gap-2">
          <span>Mode Persiapan · Mengatur rentang predikat untuk <strong>{labelSemester(semesterTerpilih)}</strong>.</span>
          <CButton size="sm" color="primary" variant="outline" onClick={() => void gantiSemester(daftar.find((s) => s.is_active)?.id ?? idSemester)}>
            Kembali ke Semester Aktif
          </CButton>
        </CAlert>
      )}
      <PanelCard
        judul="Rentang Predikat per Semester"
        aksi={bolehUbah && (
          <CButton
            size="sm"
            color="primary"
            disabled={simpan.isPending || baris.length === 0 || angkaSalah || idSemester === '' || !adaPerubahan}
            title={!adaPerubahan ? 'Belum ada perubahan untuk disimpan' : angkaSalah ? 'Periksa nilai 0–100 dan predikat' : undefined}
            onClick={() => simpan.mutate()}
          >
            {simpan.isPending ? <CSpinner size="sm" /> : 'Simpan'}
          </CButton>
        )}
      >
        <div className="d-flex flex-wrap align-items-center gap-3 mb-3">
          <label className="d-flex align-items-center gap-2">
            Semester:
            <CFormSelect size="sm" value={idSemester} onChange={(e) => void gantiSemester(e.target.value)} style={{ width: 'auto' }}>
              {daftar.map((s) => (
                <option key={s.id} value={s.id}>{label(s)}</option>
              ))}
            </CFormSelect>
          </label>
          {bolehUbah && lain.length > 0 && (
            <span className="d-flex align-items-center gap-2">
              Muat dari:
              <CFormSelect size="sm" value={idSumber} onChange={(e) => setSumber(e.target.value)} style={{ width: 'auto' }}>
                {lain.map((s) => (
                  <option key={s.id} value={s.id}>{label(s)}</option>
                ))}
              </CFormSelect>
              <CButton size="sm" color="primary" variant="outline" disabled={muat.isPending} onClick={() => muat.mutate()}>Muat</CButton>
            </span>
          )}
        </div>
        {rentang.isSuccess && rentang.data.data.length === 0 && baris.length === 0 && (
          <CAlert color="warning">
            Semester ini belum punya rentang predikat, jadi nilai akhir rapor tidak mendapat predikat.
            {bolehUbah && <> Muat dari semester lain, atau <CButton size="sm" color="link" className="p-0 align-baseline" onClick={() => setBaris(CONTOH)}>gunakan contoh A-D</CButton>.</>}
          </CAlert>
        )}
        {semester.isError || rentang.isError ? (
          <p className="text-danger">Rentang predikat tidak dapat dimuat.</p>
        ) : (
          <CTable small bordered className="table-aksen mb-2">
            <thead>
              <tr><th style={{ width: '7rem' }}>Predikat</th><th>Nilai min</th><th>Nilai maks</th><th>Keterangan</th>{bolehUbah && <th className="text-center">Aksi</th>}</tr>
            </thead>
            <tbody>
              {baris.map((b, i) => (
                <tr key={i}>
                  {(['predikat', 'nilai_min', 'nilai_maks', 'keterangan'] as const).map((k) => (
                    <td key={k}>
                      <CFormInput size="sm" value={b[k]} maxLength={k === 'predikat' ? 2 : 100} disabled={!bolehUbah} onChange={(e) => ubah(i, k, e.target.value)} />
                    </td>
                  ))}
                  {bolehUbah && (
                    <td className="text-center">
                      <CButton size="sm" color="danger" variant="outline" onClick={() => setBaris((x) => x.filter((_, j) => j !== i))}>Hapus</CButton>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </CTable>
        )}
        {bolehUbah && angkaSalah && baris.length > 0 && (
          <CAlert color="warning" className="py-2">Predikat wajib diisi, dan nilai harus angka 0-100 dengan paling banyak dua desimal (mis. 89,99).</CAlert>
        )}
        {bolehUbah && <CButton size="sm" color="primary" variant="outline" onClick={() => setBaris((x) => [...x, { ...BARIS_KOSONG }])}>+ Tambah Baris</CButton>}
        <p className="text-body-secondary small mt-3 mb-0">
          Rentang harus utuh dari 0 sampai 100 tanpa celah dan tanpa tumpang tindih. Nilai memakai dua desimal, jadi batas bawah satu predikat adalah batas atas
          berikutnya ditambah 0,01 (mis. 89,99 lalu 90). Simpan mengganti seluruh rentang semester ini; rapor yang sudah disetujui tidak berubah.
        </p>
      </PanelCard>
    </>
  );
}
