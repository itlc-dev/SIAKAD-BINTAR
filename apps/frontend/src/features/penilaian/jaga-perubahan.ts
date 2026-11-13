import { useEffect } from 'react';
import { useBlocker } from 'react-router-dom';
import { useDialog } from '../../components/ui/Dialogs';

/**
 * Nilai yang belum disimpan tidak hilang diam-diam (ADM-18 "Perilaku grid"): pindah menu meminta konfirmasi, menutup atau memuat
 * ulang tab memunculkan peringatan browser. Pola sama dengan RombelAnggotaPage.
 */
export function useJagaPerubahan(aktif: boolean) {
  const dialog = useDialog();
  // Hanya pindah halaman. Ganti pengampu/TP (query string di path yang sama) dikonfirmasi halaman itu sendiri.
  const penghalang = useBlocker(({ currentLocation, nextLocation }) => aktif && currentLocation.pathname !== nextLocation.pathname);
  useEffect(() => {
    if (penghalang.state !== 'blocked') return;
    void dialog.konfirmasi({ pesan: 'Nilai belum disimpan. Tinggalkan halaman ini?', tombol: 'Ya, Tinggalkan!' })
      .then((ya) => (ya ? penghalang.proceed() : penghalang.reset()));
  }, [penghalang, dialog]);
  useEffect(() => {
    if (!aktif) return;
    const tahan = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener('beforeunload', tahan);
    return () => window.removeEventListener('beforeunload', tahan);
  }, [aktif]);
}
