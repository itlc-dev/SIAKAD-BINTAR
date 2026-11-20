import { useQuery } from '@tanstack/react-query';
import { ambilFoto } from '../../features/profil/api';
import { fotoUnggahan, inisial } from '../../features/profil/foto';

export interface AvatarPenggunaProps {
  nama: string;
  /** `AuthMe.avatar_url`. Berubah setiap foto diganti (`?v=`), jadi menjadi kunci cache foto. */
  avatarUrl: string | null | undefined;
  /** Garis tengah dalam px. */
  ukuran?: number;
  className?: string;
}

/** Lingkaran foto profil; tanpa foto (atau gagal dimuat) menampilkan inisial nama. */
export function AvatarPengguna({ nama, avatarUrl, ukuran = 28, className = '' }: AvatarPenggunaProps) {
  const unggahan = fotoUnggahan(avatarUrl);
  const foto = useQuery({
    queryKey: ['foto-profil', avatarUrl],
    queryFn: ambilFoto,
    enabled: unggahan,
    staleTime: Infinity,
    gcTime: Infinity,
    retry: false,
  });
  const src = unggahan ? foto.data : (avatarUrl ?? undefined);

  return (
    <span
      className={`rounded-circle bg-white text-dark d-inline-flex justify-content-center align-items-center overflow-hidden flex-shrink-0 ${className}`}
      style={{ width: ukuran, height: ukuran, fontSize: ukuran * 0.4, fontWeight: 600 }}
    >
      {src ? <img src={src} alt={`Foto ${nama}`} style={{ width: '100%', height: '100%', objectFit: 'cover' }} /> : inisial(nama)}
    </span>
  );
}
