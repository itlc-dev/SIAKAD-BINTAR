import { CButton, CModal, CModalBody, CModalFooter } from '@coreui/react';
import CIcon from '@coreui/icons-react';
import { cilCheckCircle, cilWarning, cilXCircle } from '@coreui/icons';
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';

type Alert = { jenis: 'sukses' | 'gagal'; pesan: string };
type Konfirmasi = { pesan: string; tombol: string };

interface DialogApi {
  sukses: (pesan?: string) => void;
  gagal: (pesan: string) => void;
  konfirmasi: (opsi?: Partial<Konfirmasi>) => Promise<boolean>;
}

const Ctx = createContext<DialogApi | null>(null);

export function useDialog(): DialogApi {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error('useDialog harus di dalam DialogProvider');
  return ctx;
}

export function DialogProvider({ children }: { children: ReactNode }) {
  const [alert, setAlert] = useState<Alert | null>(null);
  const [tanya, setTanya] = useState<Konfirmasi | null>(null);
  const penyelesai = useRef<((ya: boolean) => void) | null>(null);

  useEffect(() => {
    if (alert?.jenis !== 'sukses') return;
    const t = setTimeout(() => setAlert(null), 1200);
    return () => clearTimeout(t);
  }, [alert]);

  const selesaiTanya = useCallback((ya: boolean) => {
    penyelesai.current?.(ya);
    penyelesai.current = null;
    setTanya(null);
  }, []);

  const api = useMemo<DialogApi>(
    () => ({
      sukses: (pesan = 'Data berhasil disimpan') => setAlert({ jenis: 'sukses', pesan }),
      gagal: (pesan) => setAlert({ jenis: 'gagal', pesan }),
      konfirmasi: (opsi) =>
        new Promise<boolean>((resolve) => {
          penyelesai.current?.(false);
          penyelesai.current = resolve;
          setTanya({
            pesan:
              opsi?.pesan ??
              'Apakah Anda yakin akan menghapus data ini? Data yang sudah dihapus tidak dapat dikembalikan.',
            tombol: opsi?.tombol ?? 'Ya, Hapus!',
          });
        }),
    }),
    [],
  );

  return (
    <Ctx.Provider value={api}>
      {children}

      <CModal
        visible={alert !== null}
        alignment="center"
        size="sm"
        onClose={() => setAlert(null)}
        backdrop={alert?.jenis === 'gagal' ? 'static' : true}
      >
        <CModalBody className="text-center pt-4">
          {alert && (
            <>
              <CIcon
                icon={alert.jenis === 'sukses' ? cilCheckCircle : cilXCircle}
                className={alert.jenis === 'sukses' ? 'text-success' : 'text-danger'}
                style={{ width: 72, height: 72 }}
              />
              <h5 className="mt-3">{alert.jenis === 'sukses' ? 'Berhasil' : 'Gagal'}</h5>
              <p className="mb-0">{alert.pesan}</p>
            </>
          )}
        </CModalBody>
        {alert?.jenis === 'gagal' && (
          <CModalFooter className="justify-content-center border-0 pt-0">
            <CButton color="primary" onClick={() => setAlert(null)}>
              OK
            </CButton>
          </CModalFooter>
        )}
      </CModal>

      <CModal visible={tanya !== null} alignment="center" onClose={() => selesaiTanya(false)}>
        <CModalBody className="text-center pt-4">
          <CIcon icon={cilWarning} className="text-warning" style={{ width: 72, height: 72 }} />
          <h5 className="mt-3">Perhatian</h5>
          <p className="mb-0">{tanya?.pesan}</p>
        </CModalBody>
        <CModalFooter className="justify-content-center border-0 pt-0">
          <CButton color="danger" onClick={() => selesaiTanya(true)}>
            {tanya?.tombol}
          </CButton>
          <CButton color="secondary" variant="outline" onClick={() => selesaiTanya(false)}>
            Batal
          </CButton>
        </CModalFooter>
      </CModal>
    </Ctx.Provider>
  );
}
