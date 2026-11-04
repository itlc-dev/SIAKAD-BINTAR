import { JENJANG_LIST, type Jenjang } from '@siakad/shared-types';

const KUNCI = 'dev.jenjang';

/** Spike: jenjang dipilih manual. Di F1-11 diganti resolusi host (PLAN frontend §4.1). */
export function jenjangAwal(): Jenjang {
  try {
    // ?jenjang=SMK hanya di dev, untuk tangkapan layar dan uji tema.
    const dariUrl = import.meta.env.DEV ? new URLSearchParams(location.search).get('jenjang') : null;
    const nilai = dariUrl ?? localStorage.getItem(KUNCI);
    if (nilai && (JENJANG_LIST as readonly string[]).includes(nilai)) return nilai as Jenjang;
  } catch {
    // localStorage bisa dinonaktifkan: pakai bawaan
  }
  return 'SD';
}

export function pasangTema(jenjang: Jenjang) {
  document.documentElement.setAttribute('data-jenjang', jenjang);
  try {
    localStorage.setItem(KUNCI, jenjang);
  } catch {
    // diabaikan
  }
}
