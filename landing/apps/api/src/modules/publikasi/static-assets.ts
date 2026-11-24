/**
 * Token warna, tipografi, spasi, dan stylesheet untuk situs publik statis.
 * Mengikuti bahasa desain `landing-bina-taruna.html` dan `PLAN.md` §9.5 (R16-R18):
 * datar, tanpa gradien, tanpa bayangan blur besar, sudut 4 px, tanpa hex di `LANDING_CSS`.
 */
export const TOKENS_CSS = `/* Warna Yayasan Pendidikan Bina Taruna. Tema: hijau kalem. */
:root {
  --hijau-50: #f2f6f3;
  --hijau-100: #e3ece6;
  --hijau-200: #c8dacd;
  --hijau-300: #a3c0ac;
  --hijau-400: #7ba589;
  --hijau-500: #578a69;
  --hijau-600: #3d6b4f;
  --hijau-700: #315640;
  --hijau-800: #27442f;
  --hijau-900: #1d3324;

  --warna-yayasan: var(--hijau-600);
  --warna-aksen: var(--warna-yayasan);
  --warna-aksen-gelap: color-mix(in srgb, var(--warna-aksen) 82%, #000);
  --warna-aksen-muda: color-mix(in srgb, var(--warna-aksen) 12%, #fff);
  --warna-sidebar: #24312a;
  --warna-kanvas: #eaeeeb;
  --warna-garis: #d6dcd8;
  --warna-putih: #ffffff;
  --warna-panel-login: #f3f5f3;

  --warna-teks: #24312a;
  --warna-teks-2: #5d6a62;
  --warna-di-aksen: #ffffff;
  --warna-hero-scrim: rgba(20, 30, 24, 0.66);
  --warna-footer-teks: #c9d3cd;

  --warna-sukses: #2eb85c;
  --warna-info: #3399ff;
  --warna-peringatan: #f9b115;
  --warna-bahaya: #e55353;
  --warna-di-peringatan: #24312a;

  --font-sans: 'Inter', 'Segoe UI', system-ui, -apple-system, Roboto, 'Helvetica Neue', Arial, sans-serif;
  --fs-lp-isi: 1rem;
  --fs-lp-hero: clamp(2rem, 4.8vw, 3.5rem);
  --fs-lp-seksi: 1.75rem;
  --fs-lp-kartu: 1.125rem;
  --fs-lp-kode-jenjang: 2.5rem;
  --lh-lp: 1.65;
  --ls-judul: -0.02em;
  --ls-th: 0.02em;

  --radius: 0.25rem;
  --radius-sm: 0.2rem;
  --garis: 1px solid var(--warna-garis);
  --shadow-modal: 0 0.5rem 1rem rgba(0, 0, 0, 0.15);
  --backdrop: rgba(0, 0, 0, 0.5);
  --layout-lp-maks: 1200px;
  --gt: 16px;
  --target-sentuh: 44px;
  --dur-cepat: 0.15s;
  --ease: ease;
  --focus-ring: 0 0 0 0.2rem color-mix(in srgb, var(--warna-aksen) 25%, transparent);
}

:root[data-jenjang='SD'] { --warna-aksen: #c0392b; }
:root[data-jenjang='SMP'] { --warna-aksen: #1f6fb2; }
:root[data-jenjang='MTS'] { --warna-aksen: #1e8449; }
:root[data-jenjang='SMA'] { --warna-aksen: #7d3c98; }
:root[data-jenjang='SMKTR'] { --warna-aksen: #d68910; --warna-di-aksen: var(--warna-sidebar); }
:root[data-jenjang='SMKBM'] { --warna-aksen: #117a8b; }
`;

/** Penting: nol hex literal di stylesheet ini — semua warna membaca variabel di tokens.css. */
export const LANDING_CSS = `/* Stylesheet landing page statis Bina Taruna. Tanpa nilai hex langsung. */
*, *::before, *::after { box-sizing: border-box; }
html { scroll-behavior: auto; -webkit-text-size-adjust: 100%; }
body {
  margin: 0;
  font-family: var(--font-sans);
  font-size: var(--fs-lp-isi);
  line-height: var(--lh-lp);
  color: var(--warna-teks);
  background: var(--warna-putih);
  overflow-x: hidden;
}
img, svg { max-width: 100%; }
a { color: var(--warna-aksen); text-underline-offset: 3px; }
a:hover { color: var(--warna-aksen-gelap); }
h1, h2, h3, p, ul, ol, figure, blockquote { margin: 0; }
ul, ol { padding: 0; list-style: none; }
button { font-family: inherit; }
:focus-visible { outline: 3px solid var(--warna-aksen); outline-offset: 2px; }

.skip-link {
  position: absolute; left: 8px; top: -64px; z-index: 100;
  padding: 10px 14px; background: var(--warna-putih); color: var(--warna-teks);
  border: 2px solid var(--warna-aksen); border-radius: var(--radius); text-decoration: none; font-weight: 600;
}
.skip-link:focus { top: 8px; }

.ic {
  width: 1.125em; height: 1.125em; flex: none;
  fill: none; stroke: currentColor; stroke-width: 1.8;
  stroke-linecap: round; stroke-linejoin: round; vertical-align: -0.15em;
}
.wadah { max-width: var(--layout-lp-maks); margin: 0 auto; padding: 0 var(--gt); }

/* Tombol */
.bt-btn {
  white-space: nowrap; display: inline-flex; align-items: center; justify-content: center; gap: 6px;
  min-height: var(--target-sentuh); padding: 8px 18px;
  font-family: var(--font-sans); font-size: 0.9375rem; font-weight: 600; line-height: 1.2;
  text-decoration: none; text-align: center; cursor: pointer;
  border: 1px solid transparent; border-radius: var(--radius);
  transition: background var(--dur-cepat) var(--ease), border-color var(--dur-cepat) var(--ease), color var(--dur-cepat) var(--ease);
}
.bt-btn:focus-visible { outline: 0; box-shadow: var(--focus-ring); }
.bt-btn--primary { background: var(--warna-aksen); border-color: var(--warna-aksen); color: var(--warna-di-aksen); }
.bt-btn--primary:hover { background: var(--warna-aksen-gelap); border-color: var(--warna-aksen-gelap); color: var(--warna-di-aksen); }
.bt-btn--outline-primary { background: transparent; border-color: var(--warna-aksen); color: var(--warna-aksen); }
.bt-btn--outline-primary:hover { background: var(--warna-aksen-muda); color: var(--warna-aksen-gelap); }
.bt-btn--putih { background: var(--warna-putih); border-color: var(--warna-putih); color: var(--warna-teks); }
.bt-btn--putih:hover { background: var(--warna-aksen-muda); color: var(--warna-teks); }
.bt-btn--penuh { width: 100%; }

/* Lencana */
.bt-badge {
  display: inline-block; padding: 0.35em 0.65em; font-size: 0.75em; font-weight: 700; line-height: 1;
  color: var(--warna-putih); text-align: center; white-space: nowrap; vertical-align: baseline; border-radius: var(--radius);
}
.bt-badge--aksen { background: var(--warna-aksen-muda); color: var(--warna-aksen-gelap); }
.bt-badge--info { background: color-mix(in srgb, var(--warna-info) 55%, var(--warna-sidebar)); }
.bt-badge--light { background: var(--warna-kanvas); color: var(--warna-teks); }

/* Kartu */
.bt-card {
  display: flex; flex-direction: column; min-width: 0;
  background: var(--warna-putih); border: var(--garis); border-radius: var(--radius); overflow: hidden;
}
.bt-card--mb { margin-bottom: 16px; }
.bt-card__head {
  display: flex; justify-content: space-between; align-items: center; gap: 8px;
  padding: 0.625rem 1rem; background: color-mix(in srgb, var(--warna-kanvas) 40%, var(--warna-putih)); border-bottom: var(--garis);
}
.bt-card__body { padding: 1rem; flex: 1 1 auto; }

/* Bilah PPDB & Header */
.bar { position: relative; background: var(--warna-aksen-gelap); color: var(--warna-di-aksen); font-size: 0.875rem; }
.bar[hidden] { display: none; }
.bar .wadah { display: flex; flex-wrap: wrap; gap: 4px 16px; justify-content: center; padding: 8px 56px; text-align: center; }
.bar__x {
  position: absolute; top: 50%; right: 8px; transform: translateY(-50%);
  display: grid; place-items: center; width: 44px; height: 44px;
  background: none; border: 0; color: inherit; cursor: pointer; border-radius: var(--radius);
}
.bar__x:hover { background: color-mix(in srgb, var(--warna-putih) 14%, transparent); }
.bar__x:focus-visible { outline-color: var(--warna-di-aksen); }
.bar a { color: inherit; font-weight: 600; }
.bar a:hover { color: inherit; text-decoration: none; }

.hd { position: sticky; top: 0; z-index: 20; background: var(--warna-putih); border-bottom: var(--garis); }
.hd__in { display: flex; align-items: center; gap: 16px; min-height: 68px; }
.merek { display: flex; align-items: center; gap: 12px; margin-right: auto; color: var(--warna-teks); text-decoration: none; min-width: 0; }
.merek:hover { color: var(--warna-teks); }
.merek img { height: 48px; width: auto; flex: none; object-fit: contain; }
.merek span { min-width: 0; }
.merek b { display: block; font-size: 0.9375rem; line-height: 1.2; letter-spacing: 0.01em; max-width: 22ch; }
.merek small { display: block; font-size: 0.75rem; color: var(--warna-teks-2); white-space: nowrap; }

.nv { display: flex; gap: 2px; align-self: stretch; align-items: stretch; }
.nv > a, .nv__dd > button {
  display: flex; align-items: center; gap: 6px; white-space: nowrap; padding: 0 12px; height: 100%;
  color: var(--warna-teks); text-decoration: none; font-weight: 500; font-size: 0.9375rem;
  background: none; border: 0; border-bottom: 2px solid transparent; border-top: 2px solid transparent; cursor: pointer;
}
.nv > a:hover, .nv__dd > button:hover { color: var(--warna-aksen); }
.nv .on { color: var(--warna-aksen); border-bottom-color: var(--warna-aksen); }
.nv__dd { position: relative; display: flex; }
.dd {
  position: absolute; top: 100%; left: 0; width: 340px;
  background: var(--warna-putih); border: var(--garis); border-top: 2px solid var(--warna-aksen);
  border-radius: 0 0 var(--radius) var(--radius); box-shadow: var(--shadow-modal); padding: 8px;
}
.dd[hidden] { display: none; }
.dd a, .mm__sub a {
  display: flex; align-items: baseline; gap: 12px; padding: 10px 12px; min-height: 44px;
  color: var(--warna-teks); text-decoration: none; border-radius: var(--radius);
}
.dd a:hover, .mm__sub a:hover { background: var(--warna-aksen-muda); color: var(--warna-aksen-gelap); }
.dd b, .mm__sub b { min-width: 76px; font-weight: 700; color: var(--warna-aksen); }
.dd span, .mm__sub span { font-size: 0.875rem; color: var(--warna-teks-2); }
.ak { display: flex; gap: 8px; }

.mb {
  display: none; place-items: center; width: 44px; height: 44px;
  background: none; border: var(--garis); border-radius: var(--radius); color: var(--warna-teks); cursor: pointer;
}
.mm {
  position: absolute; top: 100%; left: 0; right: 0;
  background: var(--warna-putih); border-bottom: var(--garis); max-height: calc(100vh - 68px); overflow: auto;
}
.mm[hidden] { display: none; }
.mm__a {
  display: flex; justify-content: space-between; align-items: center; width: 100%; min-height: 52px; padding: 0 4px;
  font: 500 1rem var(--font-sans); color: var(--warna-teks); text-decoration: none;
  background: none; border: 0; border-bottom: var(--garis); cursor: pointer; text-align: left;
}
.mm__a.on { color: var(--warna-aksen); }
.mm__sub { background: var(--warna-kanvas); padding: 4px 8px; }
.mm__sub[hidden] { display: none; }
.mm__ak { display: grid; gap: 8px; padding: 16px 0 20px; }
.mm__ak .bt-btn { width: 100%; }

/* Foto & Gambar */
.foto {
  display: grid; place-content: center; justify-items: center; gap: 6px;
  min-height: 200px; width: 100%; background: var(--warna-sidebar); color: var(--warna-footer-teks);
  border-radius: var(--radius); font-size: 0.875rem; text-align: center; padding: 16px;
}
.foto--muda { background: var(--warna-aksen-muda); color: var(--warna-aksen-gelap); border: var(--garis); }
.foto-asli {
  display: block; width: 100%; height: 100%; object-fit: cover; border-radius: var(--radius); border: var(--garis);
  background: var(--warna-kanvas);
}
.foto-kotak { width: 100%; overflow: hidden; border-radius: var(--radius); border: var(--garis); background: var(--warna-kanvas); }
.foto-kotak img { display: block; width: 100%; height: 100%; object-fit: cover; }

/* Hero & Pita Jenjang */
.hero {
  position: relative; isolation: isolate; display: flex; align-items: center;
  min-height: min(620px, 82vh); padding: 72px 0; color: var(--warna-putih);
  background: var(--warna-sidebar); overflow: hidden;
}
.hero__bg { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; z-index: -2; }
.hero::before { content: ''; position: absolute; inset: 0; z-index: -1; background: var(--warna-hero-scrim); }
.hero .wadah { width: 100%; }
.hero__t { max-width: 660px; }
.hero h1 { font-size: var(--fs-lp-hero); line-height: 1.08; font-weight: 700; letter-spacing: var(--ls-judul); text-wrap: balance; }
.hero p { margin-top: 20px; font-size: 1.125rem; max-width: 54ch; color: color-mix(in srgb, var(--warna-putih) 92%, transparent); }
.hero .ak { margin-top: 32px; flex-wrap: wrap; }

.pita { background: var(--warna-aksen); color: var(--warna-di-aksen); }
.pita h2 { font-size: 1rem; font-weight: 400; padding: 20px 0 16px; }
.pita ul {
  display: grid; grid-template-columns: repeat(6, 1fr); gap: 1px;
  background: color-mix(in srgb, var(--warna-di-aksen) 28%, var(--warna-aksen));
  border-top: 1px solid color-mix(in srgb, var(--warna-di-aksen) 28%, var(--warna-aksen));
}
.pita li { background: var(--warna-aksen); }
.pita a { display: block; height: 100%; padding: 24px 16px 28px; color: inherit; text-decoration: none; }
.pita a:hover { background: var(--warna-aksen-gelap); color: inherit; }
.pita li:first-child a { padding-left: 0; }
.pita b { display: block; font-size: var(--fs-lp-kode-jenjang); line-height: 1; letter-spacing: var(--ls-judul); white-space: nowrap; }
.pita span { display: block; margin-top: 8px; font-size: 0.9375rem; line-height: 1.35; }
.pita em { display: inline-flex; gap: 6px; align-items: center; margin-top: 16px; font-style: normal; font-size: 0.875rem; font-weight: 600; transition: transform var(--dur-cepat); }
.pita a:hover em { transform: translateX(3px); }

/* Seksi & Komponen Beranda */
.seksi { padding: 56px 0; }
.seksi--garis { border-top: var(--garis); }
.kanvas { background: var(--warna-kanvas); }
.dua { display: grid; grid-template-columns: 1fr 1fr; gap: 48px; }
.dua--kiri { grid-template-columns: 1fr 2fr; }
.sj { font-size: var(--fs-lp-seksi); font-weight: 700; line-height: 1.2; letter-spacing: var(--ls-judul); }
.sk { display: flex; justify-content: space-between; align-items: baseline; gap: 16px; margin-bottom: 16px; }
.lihat { display: inline-flex; align-items: center; gap: 6px; font-weight: 600; font-size: 0.9375rem; color: var(--warna-aksen); text-decoration: none; white-space: nowrap; }
.lihat:hover { color: var(--warna-aksen-gelap); text-decoration: underline; }
.isi { display: grid; gap: 16px; max-width: 65ch; color: var(--warna-teks); }
.isi .lihat { margin-top: 4px; }
.mk { display: grid; gap: 24px; align-content: start; }
.mk img { width: 100%; max-width: 360px; aspect-ratio: 1; object-fit: cover; border-radius: var(--radius); border: var(--garis); }

.kosong {
  display: flex; flex-direction: column; align-items: center; gap: 8px; padding: 40px 16px;
  color: var(--warna-teks-2); text-align: center; border: var(--garis); border-radius: var(--radius);
}
.fil { display: flex; flex-wrap: wrap; gap: 8px; margin-bottom: 24px; }
.fil button {
  white-space: nowrap; min-height: 44px; padding: 0 18px; font-size: 0.9375rem; font-weight: 500;
  color: var(--warna-teks); background: var(--warna-putih); border: var(--garis); border-radius: var(--radius);
  cursor: pointer; transition: background var(--dur-cepat), border-color var(--dur-cepat);
}
.fil button:hover { background: var(--warna-aksen-muda); }
.fil button.on { background: var(--warna-aksen); border-color: var(--warna-aksen); color: var(--warna-di-aksen); }

.brt { display: grid; grid-template-columns: repeat(3, 1fr); gap: 24px; }
.kb {
  display: flex; flex-direction: column; background: var(--warna-putih); border: var(--garis);
  border-radius: var(--radius); overflow: hidden; color: var(--warna-teks); text-decoration: none; transition: border-color var(--dur-cepat);
}
.kb:hover { border-color: var(--warna-aksen); color: var(--warna-teks); }
.kb[hidden] { display: none; }
.kb .foto, .kb .kb__img { border-radius: 0; min-height: 0; aspect-ratio: 16 / 9; width: 100%; object-fit: cover; border: 0; border-bottom: var(--garis); }
.kb__i { padding: 16px; display: flex; flex-direction: column; flex: 1; }
.kb__b { display: flex; flex-wrap: wrap; gap: 6px; margin-bottom: 8px; }
.kb--pin { border-color: var(--warna-aksen); }
.kb h3 { font-size: 1.0625rem; font-weight: 600; line-height: 1.35; margin: 6px 0 8px; }
.kb:hover h3 { color: var(--warna-aksen); }
.kb p { font-size: 0.9375rem; color: var(--warna-teks-2); flex: 1; }
.meta { font-size: 0.875rem; color: var(--warna-teks-2); display: flex; flex-wrap: wrap; gap: 2px 16px; margin-top: 4px; align-items: center; }

.faq__s { margin-top: 8px; color: var(--warna-teks-2); }
.faq { border-top: var(--garis); }
.faq details { border-bottom: var(--garis); }
.faq summary {
  display: flex; justify-content: space-between; align-items: center; gap: 16px;
  padding: 16px 0; font-weight: 600; cursor: pointer; list-style: none;
}
.faq summary::-webkit-details-marker { display: none; }
.faq summary .ic { transition: transform var(--dur-cepat); }
.faq details[open] summary .ic { transform: rotate(180deg); }
.faq details p { padding: 0 0 18px; color: var(--warna-teks-2); max-width: 65ch; }

.pp { background: var(--warna-aksen-muda); padding: 40px 0; border-top: var(--garis); }
.pp .wadah { display: flex; flex-wrap: wrap; gap: 16px 32px; align-items: center; justify-content: space-between; }
.pp p { margin-top: 6px; color: var(--warna-teks-2); }
.pp .ak { flex-wrap: wrap; }

/* Footer */
.ft { background: var(--warna-sidebar); color: var(--warna-footer-teks); padding: 40px 0 24px; font-size: 0.9375rem; }
.ft .wadah { display: grid; grid-template-columns: 2fr 1fr 1fr 1.6fr; gap: 32px; }
.ft b { color: var(--warna-putih); display: block; margin-bottom: 8px; }
.ft a { display: block; color: inherit; text-decoration: none; padding: 2px 0; word-break: break-word; }
.ft a:hover { color: var(--warna-putih); text-decoration: underline; }
.ft__al { display: block; padding: 2px 0; }
.ft .c { grid-column: 1 / -1; border-top: 1px solid color-mix(in srgb, var(--warna-putih) 12%, transparent); padding-top: 16px; font-size: 0.8125rem; }

/* Halaman Dalam */
.kh { background: var(--warna-kanvas); border-bottom: var(--garis); padding: 48px 0; }
.kh h1 { font-size: clamp(2rem, 4vw, 2.75rem); line-height: 1.1; font-weight: 700; letter-spacing: var(--ls-judul); }
.kh p { margin-top: 10px; color: var(--warna-teks-2); font-size: 1.125rem; max-width: 60ch; }

.ph { background: var(--warna-aksen); color: var(--warna-di-aksen); padding: 24px 0 40px; }
.cr { display: flex; flex-wrap: wrap; gap: 0 8px; font-size: 0.875rem; margin-bottom: 24px; }
.cr a { color: inherit; }
.cr a:hover { color: inherit; text-decoration: none; }
.ph__r { display: flex; gap: 28px; align-items: center; }
.kode {
  display: grid; place-items: center; width: 128px; height: 128px; border-radius: 50%;
  background: var(--warna-di-aksen); color: var(--warna-aksen); font-weight: 700; flex: none; letter-spacing: var(--ls-judul);
}
.ph h1 { font-size: clamp(1.75rem, 3.4vw, 2.25rem); line-height: 1.15; font-weight: 700; letter-spacing: var(--ls-judul); }
.ph p { margin-top: 8px; max-width: 56ch; font-size: 1.0625rem; }
.ph .ak { margin-top: 20px; flex-wrap: wrap; }
.pg { display: grid; grid-template-columns: 2fr 1fr; gap: 48px; padding: 48px var(--gt); }
.pg__utama { display: grid; gap: 40px; min-width: 0; align-content: start; }
.pg__utama .sj { margin-bottom: 16px; }
.tj { max-width: 65ch; margin-bottom: 16px; }
.bl li { position: relative; display: flex; gap: 14px; align-items: flex-start; padding: 12px 0; border-bottom: var(--garis); }
.bl li:first-child { border-top: var(--garis); }
.bl__ic {
  display: grid; place-items: center; width: 28px; height: 28px; border-radius: 50%;
  background: var(--warna-aksen-muda); color: var(--warna-aksen-gelap); flex: none;
}
.bl--besar li { font-size: 1.125rem; padding: 14px 0; }
.gal { display: grid; grid-template-columns: 2fr 1fr; grid-template-rows: 1fr 1fr; gap: 12px; height: 360px; }
.gal .foto, .gal .foto-kotak { min-height: 0; height: 100%; }
.g1 { grid-row: 1 / 3; }
.rb li { display: flex; justify-content: space-between; gap: 16px; flex-wrap: wrap; padding: 12px 0; border-bottom: var(--garis); }
.rb li:first-child { border-top: var(--garis); }
.rb span { color: var(--warna-teks-2); }
.sd { position: sticky; top: 92px; align-self: start; }
.berkas { display: flex; gap: 12px; align-items: center; margin-bottom: 16px; color: var(--warna-aksen); }
.berkas b { display: block; color: var(--warna-teks); font-size: 0.9375rem; word-break: break-word; line-height: 1.3; }
.berkas small { color: var(--warna-teks-2); font-size: 0.8125rem; }
.brs-kosong {
  display: flex; flex-direction: column; align-items: center; gap: 8px; padding: 32px 16px;
  color: var(--warna-teks-2); background: var(--warna-kanvas); border-radius: var(--radius); text-align: center;
}
.kop { display: grid; gap: 8px; font-size: 0.9375rem; }
.kop a { display: flex; gap: 8px; align-items: center; word-break: break-word; }
.kop p { color: var(--warna-teks-2); }
.kop .bt-btn { margin-top: 8px; }
.pn { display: flex; justify-content: space-between; gap: 16px; border-top: var(--garis); padding: 20px 0 56px; }
.pn a { display: flex; align-items: center; gap: 12px; min-height: 44px; font-weight: 600; text-decoration: none; }
.pn small { display: block; font-weight: 400; color: var(--warna-teks-2); font-size: 0.8125rem; }
.pn__n { text-align: right; }
.mbar { display: none; }

/* Fasilitas & Lightbox */
.fg { display: grid; grid-template-columns: repeat(3, 1fr); gap: 24px; }
.fk-item[hidden] { display: none; }
.fk { display: block; width: 100%; padding: 0; background: none; border: 0; text-align: left; cursor: pointer; color: var(--warna-teks); }
.fk h3 { font-size: 1.0625rem; font-weight: 600; margin-top: 10px; }
.fk:hover h3 { color: var(--warna-aksen); }
.fk .foto, .fk .foto-kotak { min-height: 0; aspect-ratio: 4 / 3; }
.lb {
  position: fixed; inset: 0; z-index: 50; background: var(--backdrop);
  display: flex; align-items: center; justify-content: center; gap: 16px; padding: 16px;
}
.lb[hidden] { display: none; }
.lb figure { width: min(760px, 100%, calc((100vh - 140px) * 4 / 3)); }
.lb figcaption { color: var(--warna-putih); margin-top: 12px; font-weight: 600; text-align: center; }
.lb__x, .lb__n {
  display: grid; place-items: center; width: 44px; height: 44px; background: var(--warna-putih);
  border: 0; border-radius: var(--radius); cursor: pointer; color: var(--warna-teks); flex: none;
}
.lb__x { position: absolute; top: 16px; right: 16px; }

/* Tentang Kami */
.visi {
  padding: 32px; border-left: 4px solid var(--warna-aksen); background: var(--warna-aksen-muda);
  font-size: clamp(1.375rem, 2.6vw, 2rem); line-height: 1.35; font-weight: 600; letter-spacing: var(--ls-judul); max-width: 30em;
}
.sjr { display: grid; grid-template-columns: 1fr 1fr; gap: 56px; align-items: start; }
.sjr__f { position: sticky; top: 92px; }
.tl { border-left: 2px solid var(--warna-garis); margin-left: 5px; }
.tl li { position: relative; padding: 0 0 32px 28px; }
.tl li:last-child { padding-bottom: 0; }
.tl li::before {
  content: ''; position: absolute; left: -10px; top: 6px; width: 14px; height: 14px; border-radius: 50%;
  background: var(--warna-aksen); border: 3px solid var(--warna-kanvas); box-sizing: content-box;
}
.tl__th { font-size: 1.5rem; font-weight: 700; color: var(--warna-aksen); line-height: 1.2; }
.tl h3 { font-size: 1.125rem; font-weight: 600; margin: 4px 0; }
.tl p { color: var(--warna-teks-2); max-width: 48ch; }

/* Kontak */
.kk { display: grid; grid-template-columns: 1fr 1fr; gap: 16px; }
.kc { display: flex; flex-direction: column; align-items: flex-start; gap: 6px; padding: 24px; color: var(--warna-aksen); }
.kc__l { color: var(--warna-teks-2); font-size: 0.9375rem; }
.kc__v { font-size: 1.35rem; font-weight: 600; line-height: 1.3; word-break: break-word; }
.kc .bt-btn { margin-top: 10px; }
.kt { display: grid; grid-template-columns: 1fr 1fr; gap: 16px; margin: 24px 0; }
.kt__i { display: flex; gap: 12px; color: var(--warna-aksen); align-items: flex-start; padding-top: 4px; }
.kt__i b { display: block; color: var(--warna-teks); }
.kt__i p { color: var(--warna-teks-2); }
.peta-frame { width: 100%; height: 320px; border: var(--garis); border-radius: var(--radius); }
.bt-tbl-wrap { overflow-x: auto; }
.bt-table { width: 100%; border-collapse: collapse; border: var(--garis); }
.bt-table th, .bt-table td { padding: 12px 16px; border: var(--garis); vertical-align: middle; text-align: left; }
.bt-table thead th {
  background: var(--warna-aksen); color: var(--warna-di-aksen); font-weight: 600;
  text-transform: uppercase; font-size: 0.75rem; letter-spacing: var(--ls-th);
}
.bt-table tbody tr:nth-child(odd) td { background: color-mix(in srgb, var(--warna-kanvas) 45%, var(--warna-putih)); }
.bt-table tbody tr:hover td { background: var(--warna-aksen-muda); }

/* Detail Pos & Daftar Prestasi */
.artikel-isi { display: grid; gap: 18px; max-width: 72ch; font-size: 1.0625rem; }
.artikel-sampul { width: 100%; max-height: 420px; object-fit: cover; border-radius: var(--radius); border: var(--garis); margin-bottom: 24px; }
.pr li { display: grid; grid-template-columns: 76px 1fr; gap: 4px 16px; padding: 16px 0; border-bottom: var(--garis); }
.pr li[hidden] { display: none; }
.pr .th { grid-row: span 2; font-size: 1.5rem; font-weight: 700; color: var(--warna-aksen); line-height: 1.2; }
.pr h3 { font-size: 1.0625rem; font-weight: 600; line-height: 1.35; }

@media (prefers-reduced-motion: reduce) {
  * { transition: none !important; }
}
@media (max-width: 1100px) {
  .nv, .ak.d { display: none; }
  .mb { display: grid; }
  .pg, .sjr { grid-template-columns: 1fr; }
  .pita ul { grid-template-columns: repeat(3, 1fr); }
  .pita li:first-child a { padding-left: 16px; }
  .ft .wadah { grid-template-columns: 1fr 1fr; }
  .sd, .sjr__f { position: static; }
  .pg { gap: 32px; }
  .dua, .dua--kiri { gap: 32px; }
}
@media (max-width: 760px) {
  .seksi { padding: 40px 0; }
  .bar .wadah { padding: 8px 48px 8px 16px; justify-content: flex-start; }
  .hero { min-height: 440px; padding: 48px 0; }
  .dua, .dua--kiri, .kk, .kt { grid-template-columns: 1fr; }
  .pita ul { grid-template-columns: repeat(2, 1fr); }
  .pita b { font-size: 2rem; }
  .pita a { padding: 20px 16px 24px; }
  .brt { grid-template-columns: 1fr; }
  .fg { grid-template-columns: repeat(2, 1fr); gap: 16px; }
  .fk h3 { font-size: 0.9375rem; }
  .ph__r { flex-direction: column; align-items: flex-start; gap: 16px; }
  .kode { width: 96px; height: 96px; }
  .gal { grid-template-columns: 1fr 1fr; grid-template-rows: auto; height: auto; }
  .g1 { grid-row: auto; grid-column: 1 / -1; aspect-ratio: 16 / 9; }
  .g2, .g3 { aspect-ratio: 4 / 3; }
  .hero .ak .bt-btn, .pp .ak .bt-btn, .ph .ak .bt-btn { flex: 1 1 100%; }
  .prog { padding-bottom: 76px; }
  .mbar {
    display: grid; grid-auto-flow: column; grid-auto-columns: 1fr; gap: 8px;
    position: fixed; left: 0; right: 0; bottom: 0; z-index: 15;
    padding: 12px var(--gt); background: var(--warna-putih); border-top: var(--garis);
  }
  .pn { padding-bottom: 32px; }
  .ft .wadah { grid-template-columns: 1fr; gap: 24px; }
  .mk img { max-width: 100%; aspect-ratio: 4 / 3; }
  .tbl-op thead { position: absolute; left: -9999px; }
  .tbl-op, .tbl-op tbody, .tbl-op tr, .tbl-op td { display: block; width: 100%; }
  .tbl-op { border: 0; }
  .bt-tbl-wrap { overflow: visible; }
  .tbl-op tr { border: var(--garis); border-radius: var(--radius); margin-bottom: 12px; background: var(--warna-putih); overflow: hidden; }
  .tbl-op td { display: grid; grid-template-columns: 96px 1fr; gap: 8px; border: 0; border-bottom: var(--garis); background: var(--warna-putih); word-break: break-word; }
  .tbl-op td:last-child { border-bottom: 0; }
  .tbl-op td::before { content: attr(data-label); color: var(--warna-teks-2); font-size: 0.8125rem; font-weight: 600; text-transform: uppercase; letter-spacing: var(--ls-th); }
  .sk { flex-wrap: wrap; }
  .visi { padding: 24px 20px; }
}
`;

export const LANDING_JS = `(function () {
  // Tutup bilah PPDB
  const bar = document.getElementById('bar-ppdb');
  const barClose = document.getElementById('bar-ppdb-close');
  if (bar && barClose) {
    barClose.addEventListener('click', function () {
      bar.hidden = true;
    });
  }

  // Menu mobile & dropdown Program desktop
  const progWrap = document.getElementById('nav-prog-wrap');
  const progBtn = document.getElementById('nav-prog-btn');
  const progMenu = document.getElementById('nav-prog-menu');
  const mobBtn = document.getElementById('mob-menu-btn');
  const mobDrawer = document.getElementById('mob-menu-drawer');
  const mobProgBtn = document.getElementById('mob-prog-btn');
  const mobProgSub = document.getElementById('mob-prog-sub');

  function tutupDropdown() {
    if (progMenu && progBtn) {
      progMenu.hidden = true;
      progBtn.setAttribute('aria-expanded', 'false');
    }
  }

  if (progBtn && progMenu && progWrap) {
    progBtn.addEventListener('click', function () {
      const buka = progMenu.hidden;
      progMenu.hidden = !buka;
      progBtn.setAttribute('aria-expanded', String(buka));
    });
    progWrap.addEventListener('mouseenter', function () {
      progMenu.hidden = false;
      progBtn.setAttribute('aria-expanded', 'true');
    });
    progWrap.addEventListener('mouseleave', tutupDropdown);
    document.addEventListener('mousedown', function (e) {
      if (!progWrap.contains(e.target)) tutupDropdown();
    });
  }

  if (mobBtn && mobDrawer) {
    mobBtn.addEventListener('click', function () {
      const buka = mobDrawer.hidden;
      mobDrawer.hidden = !buka;
      mobBtn.setAttribute('aria-expanded', String(buka));
    });
  }

  if (mobProgBtn && mobProgSub) {
    mobProgBtn.addEventListener('click', function () {
      const buka = mobProgSub.hidden;
      mobProgSub.hidden = !buka;
      mobProgBtn.setAttribute('aria-expanded', String(buka));
    });
  }

  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape') {
      tutupDropdown();
      if (mobDrawer && mobBtn && !mobDrawer.hidden) {
        mobDrawer.hidden = true;
        mobBtn.setAttribute('aria-expanded', 'false');
      }
    }
  });

  // Penyaring umum berbasis data-filter-group & data-filter-item
  document.querySelectorAll('[data-filter-group]').forEach(function (group) {
    const targetSel = group.getAttribute('data-filter-group');
    const emptyEl = document.querySelector('[data-filter-empty="' + targetSel + '"]');
    const buttons = group.querySelectorAll('button[data-filter]');
    const items = document.querySelectorAll('[data-filter-target="' + targetSel + '"]');

    buttons.forEach(function (btn) {
      btn.addEventListener('click', function () {
        const val = btn.getAttribute('data-filter') || 'semua';
        buttons.forEach(function (b) {
          const aktif = b === btn;
          b.classList.toggle('on', aktif);
          b.setAttribute('aria-pressed', String(aktif));
        });
        let visibleCount = 0;
        items.forEach(function (item) {
          const raw = item.getAttribute('data-filter-tags') || '';
          const tags = raw.split(/\s+/).filter(Boolean);
          const cocok = val === 'semua' || tags.includes(val);
          item.hidden = !cocok;
          if (cocok) visibleCount += 1;
        });
        if (emptyEl) emptyEl.hidden = visibleCount > 0;
      });
    });
  });

  // Lightbox Fasilitas
  const lb = document.getElementById('fasilitas-lb');
  if (lb) {
    const lbImg = document.getElementById('lb-img');
    const lbPlaceholder = document.getElementById('lb-placeholder');
    const lbCaption = document.getElementById('lb-caption');
    const lbClose = document.getElementById('lb-close');
    const lbPrev = document.getElementById('lb-prev');
    const lbNext = document.getElementById('lb-next');
    const triggers = Array.from(document.querySelectorAll('[data-lb-trigger]'));
    let activeIdx = -1;

    function daftarAktif() {
      return triggers.filter(function (el) {
        const parent = el.closest('[data-filter-target]');
        return !parent || !parent.hidden;
      });
    }

    function tampil(idx) {
      const list = daftarAktif();
      if (!list.length) return;
      activeIdx = ((idx % list.length) + list.length) % list.length;
      const btn = list[activeIdx];
      const title = btn.getAttribute('data-lb-title') || '';
      const src = btn.getAttribute('data-lb-src') || '';
      if (lbCaption) lbCaption.textContent = title;
      if (src && lbImg && lbPlaceholder) {
        lbImg.src = src;
        lbImg.alt = title;
        lbImg.hidden = false;
        lbPlaceholder.hidden = true;
      } else if (lbImg && lbPlaceholder) {
        lbImg.hidden = true;
        lbPlaceholder.hidden = false;
        const span = lbPlaceholder.querySelector('span');
        if (span) span.textContent = 'Foto ' + title;
      }
      lb.hidden = false;
    }

    triggers.forEach(function (btn) {
      btn.addEventListener('click', function () {
        const list = daftarAktif();
        const idx = list.indexOf(btn);
        tampil(idx >= 0 ? idx : 0);
      });
    });

    if (lbClose) lbClose.addEventListener('click', function () { lb.hidden = true; });
    if (lbPrev) lbPrev.addEventListener('click', function () { tampil(activeIdx - 1); });
    if (lbNext) lbNext.addEventListener('click', function () { tampil(activeIdx + 1); });
    lb.addEventListener('click', function (e) { if (e.target === lb) lb.hidden = true; });
    document.addEventListener('keydown', function (e) {
      if (lb.hidden) return;
      if (e.key === 'Escape') lb.hidden = true;
      if (e.key === 'ArrowRight') tampil(activeIdx + 1);
      if (e.key === 'ArrowLeft') tampil(activeIdx - 1);
    });
  }
})();
`;
