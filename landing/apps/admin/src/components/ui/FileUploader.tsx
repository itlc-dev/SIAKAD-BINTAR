import { CButton, CSpinner } from '@coreui/react';
import CIcon from '@coreui/icons-react';
import { cilCloudUpload } from '@coreui/icons';
import type { MediaItem } from '@bintar-cms/types';
import { useRef, useState } from 'react';
import { ApiError, kirim } from '../../lib/api-client';
import { useDialog } from './Dialogs';

interface FileUploaderProps {
  terima: 'GAMBAR' | 'PDF' | 'SEMUA';
  label?: string;
  onSelesai: (media: MediaItem) => void;
}

export function FileUploader({ terima, label = 'Unggah Berkas', onSelesai }: FileUploaderProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [unggah, setUnggah] = useState(false);
  const dialog = useDialog();

  const accept =
    terima === 'GAMBAR'
      ? 'image/jpeg,image/png,image/webp'
      : terima === 'PDF'
        ? 'application/pdf'
        : 'image/jpeg,image/png,image/webp,application/pdf';

  async function handleFile(file: File | undefined) {
    if (!file) return;
    const isPdf = file.type === 'application/pdf';
    const isImg = ['image/jpeg', 'image/png', 'image/webp'].includes(file.type);
    if (terima === 'GAMBAR' && !isImg) {
      dialog.gagal('Hanya file gambar JPEG, PNG, atau WebP yang diizinkan.');
      return;
    }
    if (terima === 'PDF' && !isPdf) {
      dialog.gagal('Hanya file PDF yang diizinkan.');
      return;
    }
    if (!isImg && !isPdf) {
      dialog.gagal('Format berkas tidak didukung.');
      return;
    }
    const maxBytes = isPdf ? 10 * 1024 * 1024 : 5 * 1024 * 1024;
    if (file.size > maxBytes) {
      dialog.gagal(isPdf ? 'Ukuran PDF maksimal 10 MB.' : 'Ukuran gambar maksimal 5 MB.');
      return;
    }

    const fd = new FormData();
    fd.append('file', file);
    setUnggah(true);
    try {
      const { data } = await kirim<MediaItem>('/media/unggah', fd);
      onSelesai(data);
    } catch (err) {
      dialog.gagal(err instanceof ApiError ? err.message : 'Gagal mengunggah berkas');
    } finally {
      setUnggah(false);
      if (inputRef.current) inputRef.current.value = '';
    }
  }

  return (
    <div className="d-inline-block">
      <input
        ref={inputRef}
        type="file"
        accept={accept}
        className="d-none"
        onChange={(e) => void handleFile(e.target.files?.[0])}
      />
      <CButton
        type="button"
        color="secondary"
        variant="outline"
        size="sm"
        disabled={unggah}
        onClick={() => inputRef.current?.click()}
      >
        {unggah ? <CSpinner size="sm" className="me-1" /> : <CIcon icon={cilCloudUpload} className="me-1" />}
        {unggah ? 'Mengunggah…' : label}
      </CButton>
    </div>
  );
}
