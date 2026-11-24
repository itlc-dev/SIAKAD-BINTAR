import { useQueryClient } from '@tanstack/react-query';
import type { CmsUserMe, LoginResponse } from '@bintar-cms/types';
import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import {
  ambil,
  kirim,
  REFRESH_STORAGE_KEY,
  refreshSesi,
  setAccessToken,
  setOnSesiBerakhir,
} from '../../lib/api-client';
import { temaUntukUser } from '../../lib/access';

interface SesiContextValue {
  status: 'memuat' | 'masuk' | 'keluar';
  user: CmsUserMe | null;
  pesan: string | null;
  masuk: (username: string, password: string) => Promise<CmsUserMe>;
  keluar: () => Promise<void>;
  muatUlangProfil: () => Promise<void>;
}

const SesiCtx = createContext<SesiContextValue | null>(null);

export function useSesi(): SesiContextValue {
  const ctx = useContext(SesiCtx);
  if (!ctx) throw new Error('useSesi harus di dalam SesiProvider');
  return ctx;
}

export function SesiProvider({ children }: { children: ReactNode }) {
  const qc = useQueryClient();
  const [status, setStatus] = useState<'memuat' | 'masuk' | 'keluar'>('memuat');
  const [user, setUser] = useState<CmsUserMe | null>(null);
  const [pesan, setPesan] = useState<string | null>(null);

  useEffect(() => {
    const tema = temaUntukUser(user);
    if (tema) document.documentElement.setAttribute('data-jenjang', tema);
    else document.documentElement.removeAttribute('data-jenjang');
  }, [user]);

  useEffect(() => {
    setOnSesiBerakhir(() => {
      setUser(null);
      setStatus('keluar');
      setPesan('Sesi berakhir, silakan login kembali.');
      qc.clear();
    });
    return () => setOnSesiBerakhir(null);
  }, [qc]);

  const muatUlangProfil = useCallback(async () => {
    const { data } = await ambil<CmsUserMe>('/auth/me');
    setUser(data);
    setStatus('masuk');
  }, []);

  useEffect(() => {
    let aktif = true;
    async function boot() {
      const rt = localStorage.getItem(REFRESH_STORAGE_KEY);
      if (!rt) {
        if (aktif) setStatus('keluar');
        return;
      }
      const okRefresh = await refreshSesi();
      if (!okRefresh) {
        if (aktif) setStatus('keluar');
        return;
      }
      try {
        const { data } = await ambil<CmsUserMe>('/auth/me');
        if (aktif) {
          setUser(data);
          setStatus('masuk');
        }
      } catch {
        if (aktif) setStatus('keluar');
      }
    }
    void boot();
    return () => {
      aktif = false;
    };
  }, []);

  const masuk = useCallback(async (username: string, password: string): Promise<CmsUserMe> => {
    const { data } = await kirim<LoginResponse>('/auth/login', { username, password });
    setAccessToken(data.access_token);
    localStorage.setItem(REFRESH_STORAGE_KEY, data.refresh_token);
    setUser(data.user);
    setStatus('masuk');
    setPesan(null);
    return data.user;
  }, []);

  const keluar = useCallback(async () => {
    const rt = localStorage.getItem(REFRESH_STORAGE_KEY);
    if (rt) {
      try {
        await kirim('/auth/logout', { refresh_token: rt });
      } catch {
        // abaikan error logout jika token sudah kedaluwarsa
      }
    }
    setAccessToken(null);
    localStorage.removeItem(REFRESH_STORAGE_KEY);
    setUser(null);
    setStatus('keluar');
    qc.clear();
  }, [qc]);

  return (
    <SesiCtx.Provider value={{ status, user, pesan, masuk, keluar, muatUlangProfil }}>
      {children}
    </SesiCtx.Provider>
  );
}
