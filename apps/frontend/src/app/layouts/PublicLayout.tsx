import { CFooter } from '@coreui/react';
import type { ReactNode } from 'react';

/**
 * Halaman tanpa login (PLAN frontend §4.2): login, PPDB, verifikasi dokumen. Tanpa sidebar dan header. `main` menjadi
 * landmark halaman. `polos` menghilangkan footer untuk halaman yang mengisi seluruh layar, seperti login terbelah (R15).
 */
export function PublicLayout({ children, polos = false }: { children: ReactNode; polos?: boolean }) {
  return (
    <div className="min-vh-100 d-flex flex-column">
      <main className="flex-grow-1 d-flex flex-column">{children}</main>
      {!polos && (
        <CFooter className="px-4 justify-content-center">
          <small>© Yayasan Pendidikan Bina Taruna · SIAKAD</small>
        </CFooter>
      )}
    </div>
  );
}
