import { CAlert, CBadge, CCard, CCardBody, CFormSelect, CSpinner } from '@coreui/react';
import type { AnakOrangTua } from '@siakad/shared-types';
import { useQuery } from '@tanstack/react-query';
import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { host } from '../../app/host';
import { ApiError } from '../../lib/api-client';
import { hasRole } from '../../lib/access';
import { useSesi } from '../auth/sesi';
import { daftarAnakSaya } from './api';

export interface AnakOrtuNilai {
  isOrtu: boolean;
  isSiswa: boolean;
  anakList: AnakOrangTua[];
  anakAktif: AnakOrangTua | null;
  /** `undefined` untuk siswa (endpoint membaca dari token); UUID siswa untuk orang tua. */
  idSiswaAktif: string | undefined;
  setIdAnak: (id: string) => void;
  loading: boolean;
  error: unknown;
  refetch: () => void;
  /** `true` bila halaman siap memanggil endpoint (`SISWA` langsung siap; `ORANG_TUA` menunggu daftar anak tervalidasi). */
  siap: boolean;
}

const AnakOrtuContext = createContext<AnakOrtuNilai>({
  isOrtu: false,
  isSiswa: false,
  anakList: [],
  anakAktif: null,
  idSiswaAktif: undefined,
  setIdAnak: () => undefined,
  loading: false,
  error: null,
  refetch: () => undefined,
  siap: true,
});

function kunciSimpan(jenjang: string | null, idUser: string | undefined): string {
  return `ortu.anak.${jenjang ?? 'YAYASAN'}.${idUser ?? 'anon'}`;
}

function bacaIdTersimpan(kunci: string): string | null {
  try {
    return sessionStorage.getItem(kunci);
  } catch {
    return null;
  }
}

function tulisIdTersimpan(kunci: string, id: string): void {
  try {
    sessionStorage.setItem(kunci, id);
  } catch {
    // Abaikan bila storage diblokir browser
  }
}

/**
 * Konteks pemilih anak untuk akun `ORANG_TUA` di portal siswa-ortu.
 * Bagi akun `SISWA`, konteks tetap inert (`idSiswaAktif = undefined`, `siap = true`).
 */
export function AnakOrtuProvider({ children }: { children: ReactNode }) {
  const me = useSesi((s) => s.me);
  const jenjang = host.jenjang;
  const isSiswa = Boolean(me && hasRole(me, ['SISWA'], jenjang));
  const isOrtu = Boolean(me && hasRole(me, ['ORANG_TUA'], jenjang));
  const modeOrtu = isOrtu && !isSiswa;
  const kunci = kunciSimpan(jenjang, me?.id);

  const [idDipilih, setIdDipilih] = useState<string | null>(() => bacaIdTersimpan(kunci));

  useEffect(() => {
    setIdDipilih(bacaIdTersimpan(kunci));
  }, [kunci]);

  const q = useQuery({
    queryKey: [jenjang ?? 'YAYASAN', 'orang-tua', 'anak-saya', me?.id],
    queryFn: daftarAnakSaya,
    enabled: modeOrtu,
    retry: false,
  });

  const anakList = useMemo(() => q.data?.data ?? [], [q.data]);
  const anakAktif = useMemo(() => {
    if (!modeOrtu || anakList.length === 0) return null;
    return anakList.find((a) => a.id_siswa === idDipilih) ?? anakList[0] ?? null;
  }, [modeOrtu, anakList, idDipilih]);

  useEffect(() => {
    if (modeOrtu && anakAktif && anakAktif.id_siswa !== idDipilih) {
      setIdDipilih(anakAktif.id_siswa);
      tulisIdTersimpan(kunci, anakAktif.id_siswa);
    }
  }, [modeOrtu, anakAktif, idDipilih, kunci]);

  const setIdAnak = (id: string) => {
    setIdDipilih(id);
    tulisIdTersimpan(kunci, id);
  };

  const value = useMemo<AnakOrtuNilai>(() => ({
    isOrtu,
    isSiswa,
    anakList,
    anakAktif,
    idSiswaAktif: modeOrtu ? anakAktif?.id_siswa : undefined,
    setIdAnak,
    loading: modeOrtu ? q.isLoading : false,
    error: modeOrtu ? q.error : null,
    refetch: () => { void q.refetch(); },
    siap: modeOrtu ? (!q.isLoading && Boolean(anakAktif)) : true,
  }), [isOrtu, isSiswa, modeOrtu, anakList, anakAktif, q]);

  return <AnakOrtuContext.Provider value={value}>{children}</AnakOrtuContext.Provider>;
}

export function useAnakOrtu(): AnakOrtuNilai {
  return useContext(AnakOrtuContext);
}

/** Bilah informasi / pemilih anak di atas halaman portal untuk peran `ORANG_TUA` menggunakan komponen standar CoreUI. */
export function PemilihAnakBar() {
  const { isOrtu, isSiswa, anakList, anakAktif, setIdAnak, loading, error } = useAnakOrtu();
  if (!isOrtu || isSiswa) return null;

  if (loading) {
    return (
      <div className="d-flex align-items-center gap-2 mb-3 text-body-secondary small d-print-none">
        <CSpinner size="sm" />
        <span>Memuat data anak…</span>
      </div>
    );
  }

  if (error) {
    const pesan = error instanceof ApiError ? error.message : 'Gagal memuat daftar anak.';
    return <CAlert color="danger" className="mb-3 d-print-none">{pesan}</CAlert>;
  }

  if (anakList.length === 0) {
    return (
      <CAlert color="warning" className="mb-3 d-print-none">
        Akun Anda belum terhubung dengan data siswa di unit ini. Silakan hubungi Tata Usaha sekolah untuk penautan data anak.
      </CAlert>
    );
  }

  return (
    <CCard className="mb-3 d-print-none">
      <CCardBody className="py-2 px-3 d-flex flex-wrap align-items-center justify-content-between gap-2">
        <div className="d-flex align-items-center flex-wrap gap-2">
          <span className="small text-body-secondary">Siswa dipantau:</span>
          {anakList.length === 1 && anakAktif ? (
            <strong>{anakAktif.nama_lengkap}</strong>
          ) : (
            <CFormSelect
              size="sm"
              aria-label="Pilih anak yang dipantau"
              value={anakAktif?.id_siswa ?? ''}
              onChange={(e) => setIdAnak(e.target.value)}
              style={{ width: 'auto', minWidth: 220 }}
            >
              {anakList.map((a) => (
                <option key={a.id_siswa} value={a.id_siswa}>
                  {a.nama_lengkap} ({a.nama_rombel ?? 'Belum berkelas'} · NIS {a.nis})
                </option>
              ))}
            </CFormSelect>
          )}
        </div>
        {anakAktif && (
          <div className="d-flex align-items-center flex-wrap gap-2 small">
            <CBadge color="secondary">NIS {anakAktif.nis}</CBadge>
            {anakAktif.nama_rombel && <CBadge color="info">{anakAktif.nama_rombel}</CBadge>}
            {anakAktif.status_siswa !== 'AKTIF' && <CBadge color="warning">{anakAktif.status_siswa}</CBadge>}
          </div>
        )}
      </CCardBody>
    </CCard>
  );
}
