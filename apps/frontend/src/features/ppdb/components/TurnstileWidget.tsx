import { useEffect, useRef } from 'react';

const URL_SKRIP = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';

interface TurnstileApi {
  render: (el: HTMLElement, opsi: { sitekey: string; callback: (token: string) => void; 'expired-callback': () => void; 'error-callback': () => void }) => string;
  reset: (id?: string) => void;
  remove: (id?: string) => void;
}
declare global {
  interface Window {
    turnstile?: TurnstileApi;
  }
}

let janjiSkrip: Promise<void> | null = null;
function muatSkrip(): Promise<void> {
  if (window.turnstile) return Promise.resolve();
  janjiSkrip ??= new Promise<void>((selesai, gagal) => {
    const s = document.createElement('script');
    s.src = URL_SKRIP;
    s.async = true;
    s.onload = () => selesai();
    s.onerror = () => {
      janjiSkrip = null;
      gagal(new Error('Captcha tidak dapat dimuat'));
    };
    document.head.appendChild(s);
  });
  return janjiSkrip;
}

/**
 * Widget Cloudflare Turnstile. Tanpa `VITE_TURNSTILE_SITE_KEY` komponen tidak menampilkan apa pun dan `onToken` tidak
 * dipanggil (server juga harus tanpa `TURNSTILE_SECRET_KEY`). Ubah `ulang` untuk memuat ulang widget setelah pengiriman gagal:
 * token Turnstile hanya berlaku sekali.
 */
export function TurnstileWidget(p: { onToken: (token: string | null) => void; ulang: number }) {
  const kunci = import.meta.env.VITE_TURNSTILE_SITE_KEY;
  const wadah = useRef<HTMLDivElement>(null);
  const onToken = useRef(p.onToken);
  onToken.current = p.onToken;

  useEffect(() => {
    if (!kunci || !wadah.current) return;
    let id: string | undefined;
    let batal = false;
    onToken.current(null);
    muatSkrip()
      .then(() => {
        if (batal || !wadah.current || !window.turnstile) return;
        id = window.turnstile.render(wadah.current, {
          sitekey: kunci,
          callback: (t) => onToken.current(t),
          'expired-callback': () => onToken.current(null),
          'error-callback': () => onToken.current(null),
        });
      })
      .catch(() => onToken.current(null));
    return () => {
      batal = true;
      if (id && window.turnstile) window.turnstile.remove(id);
    };
  }, [kunci, p.ulang]);

  if (!kunci) return null;
  return <div ref={wadah} className="my-3" />;
}

/** Captcha aktif bila kunci situs diisi: tombol kirim menunggu token. */
export const captchaAktif = (): boolean => Boolean(import.meta.env.VITE_TURNSTILE_SITE_KEY);
