import { CButton, CFormTextarea, CModal, CModalBody, CModalFooter, CModalHeader, CModalTitle } from '@coreui/react';
import { useState } from 'react';

interface Props {
  visible: boolean;
  judul: string;
  keterangan?: string;
  memproses?: boolean;
  onTutup: () => void;
  onKonfirmasi: (alasan: string) => void;
}

/**
 * Dialog alasan koreksi admin di luar periode input nilai (K-13, BUG-117).
 * Alasan 3-500 karakter dikirim sebagai `alasan_override` dan dicatat di `audit_log` dengan aksi `OVERRIDE_PERIODE`.
 */
export function ModalAlasanOverride({ visible, judul, keterangan, memproses, onTutup, onKonfirmasi }: Props) {
  const [alasan, setAlasan] = useState('');
  const tutup = () => { setAlasan(''); onTutup(); };
  const kirim = () => {
    const bersih = alasan.trim();
    if (bersih.length < 3) return;
    setAlasan('');
    onKonfirmasi(bersih);
  };

  return (
    <CModal visible={visible} onClose={tutup} alignment="center">
      <CModalHeader><CModalTitle>{judul}</CModalTitle></CModalHeader>
      <CModalBody>
        <p className="small">
          {keterangan ?? 'Periode input nilai saat ini sedang ditutup atau belum dibuka. Sebagai Admin, Anda wajib menyertakan alasan koreksi agar tercatat di audit log.'}
        </p>
        <label className="form-label" htmlFor="alasan-override-periode">Alasan koreksi (wajib, 3–500 karakter)</label>
        <CFormTextarea
          id="alasan-override-periode"
          rows={3}
          maxLength={500}
          placeholder="Contoh: Koreksi nilai salah input atas persetujuan Wakil Kepala Sekolah"
          value={alasan}
          onChange={(e) => setAlasan(e.target.value)}
        />
      </CModalBody>
      <CModalFooter>
        <CButton color="secondary" variant="outline" onClick={tutup}>Batal</CButton>
        <CButton color="warning" disabled={alasan.trim().length < 3 || memproses} onClick={kirim}>
          {memproses ? 'Menyimpan…' : 'Lanjutkan dengan Alasan'}
        </CButton>
      </CModalFooter>
    </CModal>
  );
}
