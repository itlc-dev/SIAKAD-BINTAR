import { CAlert, CButton, CCard, CCardBody, CFormInput, CFormLabel, CFormSelect, CListGroup, CListGroupItem, CSpinner } from '@coreui/react';
import type { KartuUjian } from '@siakad/shared-types';
import { useQuery } from '@tanstack/react-query';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { host } from '../../../app/host';
import { ApiError } from '../../../lib/api-client';
import { tanggalIndonesia } from '../../../lib/format';
import { cariSiswa, cetakKartu, daftarPeriodeUjian, type SiswaCari } from '../api';
import { KartuUjianCetak } from '../KartuUjianCetak';

const pesanGalat = (e: unknown) => (e instanceof ApiError ? e.message : 'Terjadi kesalahan pada server');

/**
 * ADM-38 Cetak kartu ujian (TU, AJ; BUG-070, BUG-071). Staf dapat memilih periode ujian (bawaan periode aktif) lalu mencari siswa.
 * Server selalu mengevaluasi ulang status kartu: siswa menunggak ditolak 403, penempatan belum diumumkan 409.
 */
export function CetakKartuPage() {
  const jenjang = host.jenjang ?? 'YAYASAN';
  const [pilihPeriode, setPilihPeriode] = useState('');
  const [kata, setKata] = useState('');
  const [tunda, setTunda] = useState('');
  const [siswa, setSiswa] = useState<SiswaCari | null>(null);
  const [kartu, setKartu] = useState<KartuUjian | null>(null);
  const [galat, setGalat] = useState<string | null>(null);
  const [muat, setMuat] = useState(false);

  const periodeQ = useQuery({ queryKey: [jenjang, 'ujian', 'periode'], queryFn: daftarPeriodeUjian, retry: false });
  const daftarPeriode = useMemo(() => periodeQ.data?.data ?? [], [periodeQ.data]);
  const idPeriode = pilihPeriode || daftarPeriode.find((p) => p.is_active)?.id || daftarPeriode[0]?.id || '';

  useEffect(() => {
    const t = setTimeout(() => setTunda(kata.trim()), 300);
    return () => clearTimeout(t);
  }, [kata]);
  const cari = useQuery({ queryKey: [jenjang, 'ujian', 'cari-siswa', tunda], queryFn: () => cariSiswa(tunda), enabled: tunda.length >= 2 });

  const muatKartu = useCallback(async (s: SiswaCari, periodeId: string) => {
    setKartu(null);
    setGalat(null);
    setMuat(true);
    try {
      setKartu((await cetakKartu(s.id, periodeId || undefined)).data);
    } catch (e) {
      setGalat(pesanGalat(e));
    } finally {
      setMuat(false);
    }
  }, []);

  const pilih = (s: SiswaCari) => {
    setSiswa(s);
    void muatKartu(s, idPeriode);
  };

  const gantiPeriode = (baru: string) => {
    setPilihPeriode(baru);
    if (siswa) void muatKartu(siswa, baru);
  };

  return (
    <>
      <h4 className="mb-3 d-print-none">Cetak Kartu Ujian</h4>
      <CCard className="mb-3 d-print-none">
        <CCardBody>
          <div className="mb-3">
            <CFormLabel htmlFor="cetak-periode">Periode ujian</CFormLabel>
            <CFormSelect id="cetak-periode" value={idPeriode} onChange={(e) => gantiPeriode(e.target.value)} disabled={periodeQ.isLoading}>
              {daftarPeriode.length === 0 && <option value="">Belum ada periode ujian</option>}
              {daftarPeriode.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.nama_semester} · {p.jenis_ujian} ({tanggalIndonesia(p.tgl_mulai)} - {tanggalIndonesia(p.tgl_selesai)})
                  {p.is_active ? ' · Aktif' : ''} · {p.status_penempatan}
                </option>
              ))}
            </CFormSelect>
          </div>
          <CFormLabel htmlFor="cetak-cari-siswa">Cari siswa</CFormLabel>
          <CFormInput id="cetak-cari-siswa" placeholder="Cari nama, NIS, atau NISN siswa" value={kata} onChange={(e) => setKata(e.target.value)} />
          {cari.isFetching && <CSpinner size="sm" className="mt-2" />}
          {cari.data && (
            <CListGroup className="mt-2">
              {cari.data.data.length === 0 && <CListGroupItem className="text-body-secondary">Tidak ditemukan</CListGroupItem>}
              {cari.data.data.map((s) => (
                <CListGroupItem key={s.id} as="button" active={siswa?.id === s.id} onClick={() => pilih(s)}>
                  {s.nama_lengkap} <span className="small">({s.nis ?? '-'})</span>
                </CListGroupItem>
              ))}
            </CListGroup>
          )}
        </CCardBody>
      </CCard>
      {muat && <CSpinner size="sm" className="d-print-none" />}
      {galat && <CAlert color="warning" className="d-print-none">{siswa?.nama_lengkap}: {galat}</CAlert>}
      {kartu && (
        <>
          <KartuUjianCetak data={kartu} />
          <CButton color="primary" className="mt-3 d-print-none" onClick={() => window.print()}>Cetak</CButton>
        </>
      )}
    </>
  );
}
