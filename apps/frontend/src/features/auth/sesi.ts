import type { AuthMe, GantiSandiResponse, LoginResponse } from '@siakad/shared-types';
import { create } from 'zustand';
import { ambil, kirim, onSandiHarusDiganti } from '../../lib/api-client';
import { queryClient } from '../../lib/query-client';
import { session } from '../../lib/session';

/** Zustand hanya untuk state klien (PLAN §2.1): sesi ini tidak menyimpan password dan tidak di-persist. */
interface SesiState {
  status: 'memuat' | 'masuk' | 'keluar';
  me: AuthMe | null;
  /** Pesan untuk halaman login, mis. "Sesi berakhir". */
  pesan: string | null;
  /** Membedakan logout yang disengaja vs sesi habis agar redirect SSO pasca-logout tidak membawa `return_to` lama. */
  alasanKeluar: 'logout' | 'habis' | null;
  pulihkan: () => Promise<void>;
  masuk: (username: string, password: string) => Promise<AuthMe>;
  /** T2-08: aktivasi akun. Berhasil = token baru tanpa pembatasan, `me.must_change_password` false. */
  gantiSandi: (sandiLama: string, sandiBaru: string) => Promise<AuthMe>;
  /** Profil Saya: foto baru langsung tampil di header tanpa menunggu `/auth/me` dimuat ulang. */
  perbaruiAvatar: (avatarUrl: string) => void;
  keluar: () => Promise<void>;
}

export const useSesi = create<SesiState>((set) => ({
  status: 'memuat',
  me: null,
  pesan: null,
  alasanKeluar: null,

  /** Boot (PLAN §6.1 + SSO internal): pulihkan sesi lewat HttpOnly cookie `siakad_rt` (POST /auth/refresh), lalu /auth/me. */
  async pulihkan() {
    try {
      if (!(await session.refresh())) throw new Error('refresh gagal');
      const { data } = await ambil<AuthMe>('/auth/me');
      set({ status: 'masuk', me: data, pesan: null, alasanKeluar: null });
    } catch {
      session.bersihkan();
      set({ status: 'keluar', me: null, alasanKeluar: null });
    }
  },

  async masuk(username, password) {
    const { data } = await kirim<LoginResponse>('/auth/login', { username, password });
    session.simpan(data);
    set({ status: 'masuk', me: data.user, pesan: null, alasanKeluar: null });
    return data.user;
  },

  async gantiSandi(sandi_lama, sandi_baru) {
    const { data } = await kirim<GantiSandiResponse>('/auth/ganti-sandi', { sandi_lama, sandi_baru });
    session.simpan(data);
    queryClient.clear();
    set({ status: 'masuk', me: data.user, pesan: null, alasanKeluar: null });
    return data.user;
  },

  perbaruiAvatar(avatar_url) {
    set((s) => (s.me ? { me: { ...s.me, avatar_url } } : {}));
  },

  async keluar() {
    try {
      await kirim('/auth/logout', {});
    } catch {
      // Token sudah tidak berlaku di server: tetap keluar di sisi klien
    }
    session.bersihkan(true);
    queryClient.clear(); // Komputer kasir dan TU dipakai bergantian (PLAN §7.6)
    set({ status: 'keluar', me: null, pesan: null, alasanKeluar: 'logout' });
  },
}));

// Refresh gagal di tengah sesi atau tab lain logout (PLAN §6.1, §6.3).
session.onBerakhir(() => {
  queryClient.clear();
  useSesi.setState({ status: 'keluar', me: null, pesan: 'Sesi berakhir. Silakan masuk kembali.', alasanKeluar: 'habis' });
});

// Token terbatas memanggil route lain (mis. tab lama): tandai sesi agar WajibLogin membuka halaman ganti sandi.
onSandiHarusDiganti(() => {
  const { me } = useSesi.getState();
  if (me && !me.must_change_password) useSesi.setState({ me: { ...me, must_change_password: true } });
});
