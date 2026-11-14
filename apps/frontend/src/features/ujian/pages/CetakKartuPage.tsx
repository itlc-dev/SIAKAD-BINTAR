import { CAlert, CButton, CCard, CCardBody, CFormInput, CListGroup, CListGroupItem, CSpinner } from '@coreui/react';
import type { KartuUjian } from '@siakad/shared-types';
import { useQuery } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { host } from '../../../app/host';
import { ApiError } from '../../../lib/api-client';
import { cariSiswa, cetakKartu, type SiswaCari } from '../api';
import { KartuUjianCetak } from '../KartuUjianCetak';

const pesanGalat = (e: unknown) => (e instanceof ApiError ? e.message : 'Terjadi kesalahan pada server');

/**
 * ADM-38 Cetak kartu ujian (TU; sprint Putaran 5). Periode = periode aktif. Server selalu mengevaluasi ulang status kartu: siswa yang
 * menunggak ditolak 403 dengan nominal tunggakannya, penempatan yang belum diumumkan 409.
 */
export function CetakKartuPage() {
  const jenjang = host.jenjang ?? 'YAYASAN';
  const [kata, setKata] = useState('');
  const [tunda, setTunda] = useState('');
  const [siswa, setSiswa] = useState<SiswaCari | null>(null);
  const [kartu, setKartu] = useState<KartuUjian | null>(null);
  const [galat, setGalat] = useState<string | null>(null);
  const [muat, setMuat] = useState(false);

  useEffect(() => {
    const t = setTimeout(() => setTunda(kata.trim()), 300);
    return () => clearTimeout(t);
  }, [kata]);
  const cari = useQuery({ queryKey: [jenjang, 'ujian', 'cari-siswa', tunda], queryFn: () => cariSiswa(tunda), enabled: tunda.length >= 2 });

  const pilih = async (s: SiswaCari) => {
    setSiswa(s);
    setKartu(null);
    setGalat(null);
    setMuat(true);
    try {
      setKartu((await cetakKartu(s.id)).data);
    } catch (e) {
      setGalat(pesanGalat(e));
    } finally {
      setMuat(false);
    }
  };

  return (
    <>
      <h4 className="mb-3">Cetak Kartu Ujian</h4>
      <CCard className="mb-3 d-print-none">
        <CCardBody>
          <CFormInput placeholder="Cari nama, NIS, atau NISN siswa" value={kata} onChange={(e) => setKata(e.target.value)} />
          {cari.isFetching && <CSpinner size="sm" className="mt-2" />}
          {cari.data && (
            <CListGroup className="mt-2">
              {cari.data.data.length === 0 && <CListGroupItem className="text-body-secondary">Tidak ditemukan</CListGroupItem>}
              {cari.data.data.map((s) => (
                <CListGroupItem key={s.id} as="button" active={siswa?.id === s.id} onClick={() => void pilih(s)}>
                  {s.nama_lengkap} <span className="small">({s.nis ?? '-'})</span>
                </CListGroupItem>
              ))}
            </CListGroup>
          )}
        </CCardBody>
      </CCard>
      {muat && <CSpinner size="sm" />}
      {galat && <CAlert color="warning">{siswa?.nama_lengkap}: {galat}</CAlert>}
      {kartu && (
        <>
          <KartuUjianCetak data={kartu} />
          <CButton color="primary" className="mt-3 d-print-none" onClick={() => window.print()}>Cetak</CButton>
        </>
      )}
    </>
  );
}
