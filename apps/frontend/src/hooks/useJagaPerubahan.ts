import { useEffect } from 'react';
import { useBlocker } from 'react-router-dom';
import { useDialog } from '../components/ui/Dialogs';

/**
 * Penjaga perubahan belum tersimpan (`UX-WF-A3`, `ADM-18`): pindah rute meminta konfirmasi dialog,
 * menutup atau memuat ulang tab memunculkan peringatan browser (`beforeunload`).
 */
export function useJagaPerubahan(aktif: boolean, pesan = 'Perubahan belum disimpan. Tinggalkan halaman ini?') {
  const dialog = useDialog();
  const penghalang = useBlocker(({ currentLocation, nextLocation }) => aktif && currentLocation.pathname !== nextLocation.pathname);

  useEffect(() => {
    if (penghalang.state !== 'blocked') return;
    void dialog.konfirmasi({ pesan, tombol: 'Ya, Tinggalkan!' })
      .then((ya) => (ya ? penghalang.proceed() : penghalang.reset()));
  }, [penghalang, dialog, pesan]);

  useEffect(() => {
    if (!aktif) return;
    const tahan = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener('beforeunload', tahan);
    return () => window.removeEventListener('beforeunload', tahan);
  }, [aktif]);
}
