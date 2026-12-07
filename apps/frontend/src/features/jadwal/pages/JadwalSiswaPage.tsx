import { CBadge, CButton, CButtonGroup, CCard, CCardBody, CSpinner } from '@coreui/react';
import type { JadwalSaya } from '@siakad/shared-types';
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { host } from '../../../app/host';
import { ApiError } from '../../../lib/api-client';
import { useAnakOrtu } from '../../orang-tua/AnakOrtuContext';
import { jadwalSaya } from '../api';
import { daftarHari, namaHari, rentangJam, sedangBerlangsung, sekarangWib } from '../grid';

const pesanGalat = (e: unknown) => (e instanceof ApiError ? e.message : 'Terjadi kesalahan pada server');
const SINGKAT: Record<number, string> = { 1: 'Sen', 2: 'Sel', 3: 'Rab', 4: 'Kam', 5: 'Jum', 6: 'Sab' };

function DaftarSatuHari({ data, hari, kini }: { data: JadwalSaya; hari: number; kini: { hari: number; jam: string } }) {
  const isi = daftarHari(data.slot, data.jadwal, hari);
  if (isi.length === 0) return <p className="text-body-secondary mb-0">Tidak ada pelajaran.</p>;
  return (
    <>
      {isi.map(({ slot, isi: j }) => slot.jenis === 'ISTIRAHAT' ? (
        <div key={slot.id} className="text-center small text-body-secondary border-top border-bottom py-1 my-2">Istirahat · {rentangJam(slot)}</div>
      ) : (
        <div key={slot.id} className="py-2 border-bottom">
          <div className="d-flex justify-content-between">
            <span><strong>{rentangJam(slot)}</strong> · {j?.nama_mapel ?? <span className="text-body-secondary">kosong</span>}</span>
            {j && sedangBerlangsung(j, kini) && <CBadge color="success">Sekarang</CBadge>}
          </div>
          {j && <div className="small text-body-secondary">{j.nama_guru} · {j.nama_ruangan ?? 'Ruang belum ditentukan'}</div>}
        </div>
      ))}
    </>
  );
}

/**
 * SO-10 Jadwal (portal siswa, mobile-first). Server memakai rombel penempatan AKTIF siswa; id_siswa dari klien diabaikan.
 * Tab Ujian menyusul modul ujian (Putaran 5). Orang tua menyusul pemilih anak (GAP-22).
 */
export function JadwalSiswaPage() {
  const jenjang = host.jenjang ?? 'YAYASAN';
  const { idSiswaAktif, siap } = useAnakOrtu();
  const kini = sekarangWib();
  const [hari, setHari] = useState(kini.hari <= 6 ? kini.hari : 1);
  const [seminggu, setSeminggu] = useState(false);
  const q = useQuery({
    queryKey: [jenjang, 'jadwal', 'saya', idSiswaAktif ?? 'saya'],
    queryFn: () => jadwalSaya(idSiswaAktif ? { id_siswa: idSiswaAktif } : {}),
    enabled: siap,
  });
  const data = q.data?.data;
  const hariSekolah = data ? [...new Set(data.slot.map((s) => s.hari))].sort((a, b) => a - b) : [];

  return (
    <div style={{ maxWidth: 560 }}>
      <h4 className="mb-1">Jadwal Pelajaran</h4>
      {data?.rombel && <p className="text-body-secondary mb-3">{data.rombel.nama_rombel} · {data.nama_semester}</p>}
      {siap && q.isLoading ? <CSpinner size="sm" /> : q.isError ? <p className="text-danger">{pesanGalat(q.error)}</p> : !data ? null : data.jadwal.length === 0 ? (
        <CCard><CCardBody>Jadwal belum disusun. Hubungi sekolah.</CCardBody></CCard>
      ) : (
        <>
          <div className="d-flex justify-content-between align-items-center mb-2 gap-2 flex-wrap">
            {!seminggu && (
              <CButtonGroup size="sm" role="group" aria-label="Pilih hari">
                {hariSekolah.map((h) => (
                  <CButton key={h} color="primary" variant={h === hari ? undefined : 'outline'} onClick={() => setHari(h)}>{SINGKAT[h] ?? h}</CButton>
                ))}
              </CButtonGroup>
            )}
            <CButton size="sm" color="link" onClick={() => setSeminggu(!seminggu)}>{seminggu ? 'Lihat per hari' : 'Lihat seminggu'}</CButton>
          </div>
          {seminggu ? hariSekolah.map((h) => (
            <CCard key={h} className="mb-2">
              <CCardBody>
                <h6>{namaHari(h)}</h6>
                <DaftarSatuHari data={data} hari={h} kini={kini} />
              </CCardBody>
            </CCard>
          )) : (
            <CCard><CCardBody><DaftarSatuHari data={data} hari={hari} kini={kini} /></CCardBody></CCard>
          )}
        </>
      )}
    </div>
  );
}
