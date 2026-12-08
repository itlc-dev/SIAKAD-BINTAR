import { useCallback, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { host } from '../app/host';
import type { Semester } from '../features/master/tipe';

const kunciStorage = () => `siakad.konteks.semester.${host.jenjang ?? 'YAYASAN'}`;

function bacaStorage(): string {
  try {
    return sessionStorage.getItem(kunciStorage()) ?? '';
  } catch {
    return '';
  }
}

function tulisStorage(id: string) {
  try {
    if (id) sessionStorage.setItem(kunciStorage(), id);
    else sessionStorage.removeItem(kunciStorage());
  } catch {
    // abaikan bila mode privasi memblokir sessionStorage
  }
}

/**
 * Konteks semester lengket lintas halaman akademik (UX-WF-A7).
 * Prioritas resolusi: `?id_semester=` di URL → state pilihan → `sessionStorage` tervalidasi → semester aktif → semester pertama.
 */
export function useKonteksSemester(daftarSemester: Semester[]) {
  const [searchParams, setSearchParams] = useSearchParams();
  const paramUrl = searchParams.get('id_semester') ?? '';
  const [pilihanLokal, setPilihanLokal] = useState<string>(() => paramUrl || bacaStorage());

  const aktif = useMemo(() => daftarSemester.find((s) => s.is_active) ?? null, [daftarSemester]);

  const idSemester = useMemo(() => {
    if (daftarSemester.length === 0) return '';
    const valid = (id: string) => id !== '' && daftarSemester.some((s) => s.id === id);
    if (valid(paramUrl)) return paramUrl;
    if (valid(pilihanLokal)) return pilihanLokal;
    const tersimpan = bacaStorage();
    if (valid(tersimpan)) return tersimpan;
    return aktif?.id ?? daftarSemester[0]!.id;
  }, [daftarSemester, paramUrl, pilihanLokal, aktif]);

  const setIdSemester = useCallback((id: string) => {
    setPilihanLokal(id);
    tulisStorage(id);
    setSearchParams((prev) => {
      const next = new URLSearchParams(prev);
      if (id) next.set('id_semester', id);
      else next.delete('id_semester');
      return next;
    }, { replace: true });
  }, [setSearchParams]);

  const kembaliKeAktif = useCallback(() => {
    if (!aktif) return;
    setIdSemester(aktif.id);
  }, [aktif, setIdSemester]);

  const semesterTerpilih = useMemo(
    () => daftarSemester.find((s) => s.id === idSemester) ?? null,
    [daftarSemester, idSemester],
  );

  const modePersiapan = Boolean(aktif && semesterTerpilih && semesterTerpilih.id !== aktif.id);

  return {
    idSemester,
    setIdSemester,
    semesterTerpilih,
    semesterAktif: aktif,
    modePersiapan,
    kembaliKeAktif,
  };
}
