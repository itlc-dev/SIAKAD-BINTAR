import { createHash } from 'node:crypto';
import type {
  FasilitasItem,
  PengaturanSekolah,
  PosItem,
  ProgramJenjang,
  TipePos,
} from '@bintar-cms/types';
import { LANDING_JS, LANDING_CSS, TOKENS_CSS } from './static-assets';

const ASSET_VER = createHash('sha256')
  .update(TOKENS_CSS)
  .update(LANDING_CSS)
  .update(LANDING_JS)
  .digest('hex')
  .slice(0, 10);

export interface StaticSiteInput {
  pengaturan: PengaturanSekolah;
  programs: ProgramJenjang[];
  posTerbit: PosItem[];
  fasilitasAktif: FasilitasItem[];
  assetHashes?: Record<string, string>;
}

export interface StaticPageOutput {
  path: string;
  content: string;
}

const IKON: Record<string, string> = {
  panahKanan: '<path d="M5 12h14M13 6l6 6-6 6"/>',
  panahKiri: '<path d="M19 12H5M11 6l-6 6 6 6"/>',
  panahBawah: '<path d="M6 9l6 6 6-6"/>',
  chevronKiri: '<path d="M15 6l-6 6 6 6"/>',
  chevronKanan: '<path d="M9 6l6 6-6 6"/>',
  menu: '<path d="M4 7h16M4 12h16M4 17h16"/>',
  tutup: '<path d="M6 6l12 12M18 6L6 18"/>',
  pengguna: '<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>',
  telepon: '<path d="M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2z"/>',
  surel: '<path d="M3 5h18v14H3z"/><path d="M3 6l9 7 9-7"/>',
  lokasi: '<path d="M12 21s7-6.2 7-11a7 7 0 1 0-14 0c0 4.8 7 11 7 11z"/><circle cx="12" cy="10" r="2.5"/>',
  jam: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  obrolan: '<path d="M4 5h16v11H9l-5 4z"/>',
  unduh: '<path d="M12 4v11M7 11l5 5 5-5M5 20h14"/>',
  gambar: '<path d="M4 5h16v14H4zM4 16l5-5 4 4 3-3 4 4"/><circle cx="9" cy="9.5" r="1"/>',
  pensil: '<path d="M14.5 5.5l4 4L8 20H4v-4L14.5 5.5z"/>',
  berkas: '<path d="M6 3h8l4 4v14H6z"/><path d="M14 3v4h4M9 13h6M9 17h6"/>',
  kotak: '<path d="M4 6h16v12H4z"/><path d="M4 13h4l2 2h4l2-2h4"/>',
};

export function escapeHtml(str: string | null | undefined): string {
  if (!str) return '';
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function safeUrl(url: string | null | undefined, prefix = ''): string {
  if (!url) return '#';
  const trimmed = url.trim();
  if (!trimmed) return '#';
  if (/^(https?:\/\/|mailto:|tel:|#)/i.test(trimmed)) return escapeHtml(trimmed);
  if (trimmed.startsWith('/')) return escapeHtml(trimmed);
  if (/^[a-zA-Z0-9_./-]+$/.test(trimmed)) return escapeHtml(`${prefix}${trimmed}`);
  return '#';
}

function resolveAssetUrl(
  url: string | null | undefined,
  prefix: string,
  assetHashes: Record<string, string>,
): string {
  const aman = safeUrl(url, prefix);
  if (aman === '#' || !url) return aman;
  const trimmed = url.trim();
  if (trimmed.includes('?') || trimmed.includes('#')) return aman;
  const key = trimmed.replace(/^\/+/, '');
  if (!key.startsWith('assets/')) return aman;
  const hash = assetHashes[key];
  return hash && /^[a-zA-Z0-9_-]+$/.test(hash) ? `${aman}?v=${hash}` : aman;
}

function ic(nama: string): string {
  return `<svg class="ic" viewBox="0 0 24 24" aria-hidden="true" focusable="false">${IKON[nama] ?? ''}</svg>`;
}

function waLink(nomor: string): string {
  const digits = nomor.replace(/\D/g, '');
  if (!digits) return '#';
  const norm = digits.startsWith('0') ? `62${digits.slice(1)}` : digits;
  return `https://wa.me/${norm}`;
}

function telLink(nomor: string): string {
  const digits = nomor.replace(/[^\d+]/g, '');
  return digits ? `tel:${digits}` : '#';
}

function formatTanggalId(iso: string | null): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return new Intl.DateTimeFormat('id-ID', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: 'Asia/Jakarta',
  }).format(d);
}

function logoProgramAsset(slug: string): string {
  if (slug === 'smk-tr' || slug === 'smk-bm') return 'assets/logo-program-smk.png';
  if (slug === 'sd' || slug === 'smp' || slug === 'mts' || slug === 'sma') {
    return `assets/logo-program-${slug}.png`;
  }
  return 'assets/logo-program-sd.png';
}

const PH_WAVES_KIRI = `<svg class="ph__waves" viewBox="0 0 320 320" preserveAspectRatio="none" aria-hidden="true" focusable="false">
  <g fill="none" stroke="currentColor" stroke-width="1.2">
    <path d="M-20 -10 C 80 60, 120 140, 20 330" />
    <path d="M-5 -10 C 95 65, 132 145, 34 330" />
    <path d="M10 -10 C 110 70, 144 150, 48 330" />
    <path d="M25 -10 C 125 75, 156 155, 62 330" />
    <path d="M40 -10 C 140 80, 168 160, 76 330" />
    <path d="M55 -10 C 155 85, 180 165, 90 330" />
    <path d="M70 -10 C 170 90, 192 170, 104 330" />
    <path d="M85 -10 C 185 95, 204 175, 118 330" />
  </g>
</svg>`;

const PH_WAVES_KANAN = `<svg class="ph__dekor-waves" viewBox="0 0 420 320" preserveAspectRatio="none" aria-hidden="true" focusable="false">
  <g fill="none" stroke="currentColor" stroke-width="1.2">
    <path d="M440 -10 C 310 50, 260 150, 380 330" />
    <path d="M420 -10 C 290 55, 240 155, 360 330" />
    <path d="M400 -10 C 270 60, 220 160, 340 330" />
    <path d="M380 -10 C 250 65, 200 165, 320 330" />
    <path d="M360 -10 C 230 70, 180 170, 300 330" />
    <path d="M340 -10 C 210 75, 160 175, 280 330" />
  </g>
</svg>`;

const PETA_DEFAULT_SHARE_URL = 'https://maps.app.goo.gl/e5EGvTbeK5DwYzcR6';
const PETA_DEFAULT_EMBED_URL = 'https://www.google.com/maps?q=3.7029396,98.6587225&hl=id&z=17&output=embed';

function resolvePetaLokasi(rawUrl: string | null | undefined): { embedUrl: string; openUrl: string } | null {
  const trimmed = rawUrl?.trim();
  if (!trimmed) return null;
  if (trimmed === PETA_DEFAULT_SHARE_URL) {
    return { embedUrl: PETA_DEFAULT_EMBED_URL, openUrl: PETA_DEFAULT_SHARE_URL };
  }
  if (/^https?:\/\//i.test(trimmed)) {
    if (/\/maps\/embed|output=embed/i.test(trimmed)) {
      return { embedUrl: trimmed, openUrl: trimmed.replace(/[?&]output=embed/i, '') };
    }
    const coordMatch = trimmed.match(/@(-?\d+\.\d+),(-?\d+\.\d+)/);
    if (coordMatch) {
      return {
        embedUrl: `https://www.google.com/maps?q=${coordMatch[1]},${coordMatch[2]}&hl=id&z=17&output=embed`,
        openUrl: trimmed,
      };
    }
    return { embedUrl: '', openUrl: trimmed };
  }
  return null;
}

function renderMediaAtauPenanda(
  url: string | null | undefined,
  alt: string,
  prefix: string,
  opsi: {
    className?: string;
    muda?: boolean;
    ratio?: string;
    tinggi?: number;
    assetUrl?: (u: string | null | undefined, p?: string) => string;
  } = {},
): string {
  const styleParts: string[] = [];
  if (opsi.ratio) styleParts.push(`aspect-ratio:${opsi.ratio}`);
  if (opsi.tinggi) styleParts.push(`min-height:${opsi.tinggi}px`);
  const styleAttr = styleParts.length ? ` style="${styleParts.join(';')}"` : '';

  if (url && url.trim()) {
    const src = (opsi.assetUrl ?? safeUrl)(url, prefix);
    return `<div class="foto-kotak ${opsi.className ?? ''}"${styleAttr}><img src="${src}" alt="${escapeHtml(alt)}" loading="lazy" /></div>`;
  }
  return `<div class="foto ${opsi.muda ? 'foto--muda' : ''} ${opsi.className ?? ''}" role="img" aria-label="${escapeHtml(alt)}"${styleAttr}>${ic('gambar')}<span>${escapeHtml(alt)}</span></div>`;
}

function sorotJudulHero(judul: string): string {
  return escapeHtml(judul).replace(
    /\b(SD|SMP|MTs|SMA|SMK(?:-TR|-BM)?)\b/g,
    '<span class="sorot">$1</span>',
  );
}

function renderHeader(
  pengaturan: PengaturanSekolah,
  programs: ProgramJenjang[],
  aktif: 'beranda' | 'program' | 'fasilitas' | 'tentang' | 'kontak',
  prefix: string,
  assetUrl: (url: string | null | undefined, p?: string) => string,
): string {
  const linkProgram = programs
    .map(
      (p) =>
        `<li><a href="${prefix}program/${escapeHtml(p.slug)}.html"><b>${escapeHtml(p.kode)}</b></a></li>`,
    )
    .join('');

  const tombolPpdb = pengaturan.tampil_ppdb
    ? `<a class="bt-btn bt-btn--primary" href="${safeUrl(pengaturan.url_ppdb, prefix)}">PPDB</a>`
    : '';
  const tombolSiakad = `<a class="bt-btn bt-btn--outline-primary" href="${safeUrl(pengaturan.url_siakad, prefix)}">${ic('pengguna')}Login SIAKAD</a>`;

  const barPpdb = pengaturan.tampil_ppdb
    ? `<div class="bar" id="bar-ppdb" role="region" aria-label="Informasi pendaftaran">
        <div class="wadah"><span>${escapeHtml(pengaturan.ppdb_teks_bilah)}</span><a href="${safeUrl(pengaturan.url_ppdb, prefix)}">Daftar Sekarang</a></div>
        <button type="button" class="bar__x" id="bar-ppdb-close" aria-label="Tutup pemberitahuan">${ic('tutup')}</button>
      </div>`
    : '';

  return `<a class="skip-link" href="#isi">Lewati ke isi halaman</a>
  ${barPpdb}
  <header class="hd">
    <div class="wadah hd__in">
      <a class="merek" href="${prefix}index.html">
        <img src="${assetUrl(pengaturan.logo_url, prefix)}" alt="Logo ${escapeHtml(pengaturan.nama_singkat)}" />
        <span><b>${escapeHtml(pengaturan.nama_yayasan)}</b><small>${escapeHtml(pengaturan.subjudul_yayasan)}</small></span>
      </a>
      <nav class="nv" aria-label="Menu utama">
        <a href="${prefix}index.html" class="${aktif === 'beranda' ? 'on' : ''}">Beranda</a>
        <div class="nv__dd" id="nav-prog-wrap">
          <button type="button" id="nav-prog-btn" class="${aktif === 'program' ? 'on' : ''}" aria-expanded="false" aria-haspopup="true">Program ${ic('panahBawah')}</button>
          <div class="dd" id="nav-prog-menu" hidden><ul>${linkProgram}</ul></div>
        </div>
        <a href="${prefix}fasilitas.html" class="${aktif === 'fasilitas' ? 'on' : ''}">Fasilitas</a>
        <a href="${prefix}tentang.html" class="${aktif === 'tentang' ? 'on' : ''}">Tentang Kami</a>
        <a href="${prefix}kontak.html" class="${aktif === 'kontak' ? 'on' : ''}">Kontak</a>
      </nav>
      <div class="ak d">${tombolPpdb}${tombolSiakad}</div>
      <button type="button" class="mb" id="mob-menu-btn" aria-label="Buka menu" aria-expanded="false">${ic('menu')}</button>
    </div>
    <div class="mm" id="mob-menu-drawer" hidden>
      <div class="wadah">
        <a class="mm__a ${aktif === 'beranda' ? 'on' : ''}" href="${prefix}index.html">Beranda</a>
        <div>
          <button type="button" class="mm__a ${aktif === 'program' ? 'on' : ''}" id="mob-prog-btn" aria-expanded="false">Program ${ic('panahBawah')}</button>
          <ul class="mm__sub" id="mob-prog-sub" hidden>${linkProgram}</ul>
        </div>
        <a class="mm__a ${aktif === 'fasilitas' ? 'on' : ''}" href="${prefix}fasilitas.html">Fasilitas</a>
        <a class="mm__a ${aktif === 'tentang' ? 'on' : ''}" href="${prefix}tentang.html">Tentang Kami</a>
        <a class="mm__a ${aktif === 'kontak' ? 'on' : ''}" href="${prefix}kontak.html">Kontak</a>
        <div class="mm__ak">${tombolPpdb}${tombolSiakad}</div>
      </div>
    </div>
  </header>`;
}

const IKON_SOSIAL: Record<string, string> = {
  whatsapp:
    '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M12.04 2a9.92 9.92 0 0 0-8.57 14.92L2 22l5.25-1.38A9.93 9.93 0 1 0 12.04 2Zm5.78 14.07c-.24.68-1.42 1.3-1.97 1.38-.5.07-1.15.1-1.85-.12-.43-.14-.98-.32-1.69-.63-2.98-1.29-4.92-4.3-5.07-4.5-.15-.2-1.21-1.61-1.21-3.08 0-1.47.77-2.2 1.04-2.5.27-.3.6-.37.8-.37.2 0 .4 0 .57.01.18.01.43-.07.67.51.25.6.85 2.07.92 2.22.08.15.13.33.03.53-.1.2-.15.32-.3.5-.15.17-.31.39-.45.52-.15.15-.3.31-.13.61.17.3.78 1.28 1.67 2.07 1.15 1.02 2.11 1.34 2.41 1.49.3.15.47.12.65-.08.17-.2.75-.87.95-1.17.2-.3.4-.25.67-.15.27.1 1.74.82 2.04.97.3.15.5.22.57.35.08.12.08.72-.16 1.4Z"/></svg>',
  facebook:
    '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M13.5 22v-8.2h2.76l.41-3.2H13.5V8.56c0-.93.26-1.56 1.59-1.56h1.7V4.14c-.3-.04-1.3-.14-2.47-.14-2.44 0-4.12 1.49-4.12 4.23v2.37H7.44v3.2h2.76V22h3.3Z"/></svg>',
  instagram:
    '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M7.75 2h8.5A5.75 5.75 0 0 1 22 7.75v8.5A5.75 5.75 0 0 1 16.25 22h-8.5A5.75 5.75 0 0 1 2 16.25v-8.5A5.75 5.75 0 0 1 7.75 2Zm0 2A3.75 3.75 0 0 0 4 7.75v8.5A3.75 3.75 0 0 0 7.75 20h8.5A3.75 3.75 0 0 0 20 16.25v-8.5A3.75 3.75 0 0 0 16.25 4h-8.5Zm9.5 1.5a1.25 1.25 0 1 1 0 2.5 1.25 1.25 0 0 1 0-2.5ZM12 7a5 5 0 1 1 0 10 5 5 0 0 1 0-10Zm0 2a3 3 0 1 0 0 6 3 3 0 0 0 0-6Z"/></svg>',
  youtube:
    '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M21.6 7.2a2.7 2.7 0 0 0-1.9-1.9C18 4.8 12 4.8 12 4.8s-6 0-7.7.5a2.7 2.7 0 0 0-1.9 1.9C2 8.9 2 12 2 12s0 3.1.4 4.8a2.7 2.7 0 0 0 1.9 1.9c1.7.5 7.7.5 7.7.5s6 0 7.7-.5a2.7 2.7 0 0 0 1.9-1.9c.4-1.7.4-4.8.4-4.8s0-3.1-.4-4.8ZM10 15.2V8.8l5.3 3.2-5.3 3.2Z"/></svg>',
  tiktok:
    '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M16.6 5.82A4.28 4.28 0 0 1 15.54 3h-3.09v12.4a2.59 2.59 0 0 1-2.59 2.5c-1.42 0-2.6-1.16-2.6-2.6 0-1.72 1.66-3.01 3.37-2.48V9.66c-3.45-.46-6.47 2.22-6.47 5.64 0 3.33 2.76 5.7 5.69 5.7 3.14 0 5.69-2.55 5.69-5.7V9.01a7.35 7.35 0 0 0 4.3 1.38V7.3s-1.88.09-3.24-1.48Z"/></svg>',
};

function renderTombolSosial(nama: keyof typeof IKON_SOSIAL, label: string, url: string, tampilBilaKosong: boolean): string {
  const bersih = url.trim();
  const href = bersih ? safeUrl(bersih) : '#';
  if (bersih && href !== '#') {
    return `<a class="ft__soc" href="${href}" target="_blank" rel="noopener noreferrer" aria-label="${escapeHtml(label)}" title="${escapeHtml(label)}">${IKON_SOSIAL[nama]}</a>`;
  }
  if (!tampilBilaKosong) return '';
  return `<span class="ft__soc ft__soc--off" role="img" aria-label="${escapeHtml(label)} belum diatur" title="${escapeHtml(label)} (atur tautan di CMS)">${IKON_SOSIAL[nama]}</span>`;
}

function renderFooter(
  pengaturan: PengaturanSekolah,
  programs: ProgramJenjang[],
  prefix: string,
  assetUrl: (url: string | null | undefined, p?: string) => string,
): string {
  const waUrl =
    pengaturan.sosial_whatsapp?.trim() || (pengaturan.nomor_admin.trim() ? waLink(pengaturan.nomor_admin) : '');
  const tombolSosial = [
    renderTombolSosial('whatsapp', 'WhatsApp', waUrl, true),
    renderTombolSosial('facebook', 'Facebook', pengaturan.sosial_facebook ?? '', true),
    renderTombolSosial('instagram', 'Instagram', pengaturan.sosial_instagram ?? '', true),
    renderTombolSosial('youtube', 'YouTube', pengaturan.sosial_youtube ?? '', true),
    renderTombolSosial('tiktok', 'TikTok', pengaturan.sosial_tiktok ?? '', false),
  ]
    .filter(Boolean)
    .join('');

  return `<footer class="ft">
    <div class="ft__top">
      <div class="wadah">
        <a class="ft__brand" href="${prefix}index.html">
          <img src="${assetUrl('assets/logo-bintar-putih.png', prefix)}" alt="Logo ${escapeHtml(pengaturan.nama_singkat)}" />
          <span class="ft__brand-name">${escapeHtml(pengaturan.nama_yayasan)}</span>
        </a>
      </div>
    </div>
    <div class="ft__main">
      <div class="wadah ft__grid">
        <div class="ft__info">
          ${pengaturan.alamat.trim() ? `<p class="ft__info-al">${escapeHtml(pengaturan.alamat)}</p>` : ''}
          ${pengaturan.nomor_admin.trim() ? `<a class="ft__info-row" href="${telLink(pengaturan.nomor_admin)}">${ic('telepon')}<span>${escapeHtml(pengaturan.nomor_admin)}</span></a>` : ''}
          ${pengaturan.email.trim() ? `<a class="ft__info-row" href="mailto:${escapeHtml(pengaturan.email)}">${ic('surel')}<span>${escapeHtml(pengaturan.email)}</span></a>` : ''}
          <div class="ft__info-foot">
            <div class="ft__sos" aria-label="Media sosial">${tombolSosial}</div>
            <span class="ft__copy">© ${escapeHtml(pengaturan.nama_yayasan)}</span>
          </div>
        </div>
        <div class="ft__col">
          <b>Menu</b>
          <a href="${prefix}index.html">Beranda</a>
          <a href="${prefix}fasilitas.html">Fasilitas</a>
          <a href="${prefix}tentang.html">Tentang Kami</a>
          <a href="${prefix}kontak.html">Kontak</a>
          <a href="${prefix}pos/index.html">Berita &amp; Pengumuman</a>
        </div>
        <div class="ft__col">
          <b>Program</b>
          ${programs.map((p) => `<a href="${prefix}program/${escapeHtml(p.slug)}.html">${escapeHtml(p.kode)}</a>`).join('')}
        </div>
        <div class="ft__itlc-col">
          <div class="ft__itlc">
            <img src="${assetUrl('assets/powered-by-itlc.png', prefix)}" alt="Powered by ITLC, Create Beyond" width="196" height="96" loading="lazy" />
          </div>
        </div>
      </div>
    </div>
  </footer>`;
}

function bungkusHtml(opsi: {
  judul: string;
  deskripsi: string;
  temaJenjang?: string;
  prefix: string;
  pengaturan: PengaturanSekolah;
  programs: ProgramJenjang[];
  aktif: 'beranda' | 'program' | 'fasilitas' | 'tentang' | 'kontak';
  isi: string;
  assetUrl: (url: string | null | undefined, p?: string) => string;
}): string {
  const attr = opsi.temaJenjang ? ` data-jenjang="${escapeHtml(opsi.temaJenjang)}"` : '';
  return `<!doctype html>
<html lang="id"${attr}>
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>${escapeHtml(opsi.judul)} | ${escapeHtml(opsi.pengaturan.nama_singkat)}</title>
  <meta name="description" content="${escapeHtml(opsi.deskripsi)}" />
  <link rel="icon" type="image/png" href="${opsi.assetUrl(opsi.pengaturan.logo_url, opsi.prefix)}" />
  <link rel="preconnect" href="https://fonts.googleapis.com" />
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
  <link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700;800&display=swap" />
  <link rel="stylesheet" href="${opsi.prefix}assets/tokens.css?v=${ASSET_VER}" />
  <link rel="stylesheet" href="${opsi.prefix}assets/landing.css?v=${ASSET_VER}" />
  <script src="${opsi.prefix}assets/landing.js?v=${ASSET_VER}" defer></script>
</head>
<body>
  ${renderHeader(opsi.pengaturan, opsi.programs, opsi.aktif, opsi.prefix, opsi.assetUrl)}
  <div id="isi">
    ${opsi.isi}
  </div>
  ${renderFooter(opsi.pengaturan, opsi.programs, opsi.prefix, opsi.assetUrl)}
</body>
</html>`;
}

function labelTipePos(tipe: TipePos): string {
  switch (tipe) {
    case 'PENGUMUMAN':
      return 'Pengumuman';
    case 'ARTIKEL':
      return 'Artikel';
    case 'PRESTASI':
      return 'Prestasi';
    default:
      return 'Berita';
  }
}

function badgeKelasPos(tipe: TipePos): string {
  if (tipe === 'PENGUMUMAN') return 'bt-badge--aksen';
  if (tipe === 'PRESTASI') return 'bt-badge--info';
  return 'bt-badge--light';
}

function renderKartuPos(
  pos: PosItem,
  prefix: string,
  extra = false,
  assetUrl: (url: string | null | undefined, p?: string) => string = safeUrl,
): string {
  const labelTipe = labelTipePos(pos.tipe);
  const badgeKelas = badgeKelasPos(pos.tipe);
  const tanggal = formatTanggalId(pos.published_at ?? pos.created_at);
  const metaTeks = pos.waktu_baca ? `${tanggal} · ${pos.waktu_baca}` : tanggal;
  const extraAttr = extra ? ' data-filter-extra="true" hidden' : '';
  return `<a href="${prefix}pos/${escapeHtml(pos.slug)}.html" class="kb${pos.disematkan ? ' kb--pin' : ''}" data-filter-target="terbaru" data-filter-tags="${escapeHtml(labelTipe)}"${extraAttr}>
    ${renderMediaAtauPenanda(pos.sampul_url, pos.judul, prefix, { className: 'kb__img', muda: true, ratio: '16/9', assetUrl })}
    <div class="kb__i">
      <div class="kb__b">
        <span class="bt-badge ${badgeKelas}">${labelTipe}</span>
        ${pos.disematkan ? '<span class="bt-badge bt-badge--aksen">Disematkan</span>' : ''}
      </div>
      <span class="meta">${escapeHtml(metaTeks)}</span>
      <h3>${escapeHtml(pos.judul)}</h3>
      <p>${escapeHtml(pos.ringkasan)}</p>
    </div>
  </a>`;
}

function pilihPosBeranda(posTerbit: PosItem[]): Array<{ pos: PosItem; extra: boolean }> {
  const utama = posTerbit.slice(0, 6);
  const sudah = new Set(utama.map((p) => p.id));
  const hasil: Array<{ pos: PosItem; extra: boolean }> = utama.map((pos) => ({ pos, extra: false }));
  const jumlahPerTipe: Record<TipePos, number> = { BERITA: 0, PENGUMUMAN: 0, ARTIKEL: 0, PRESTASI: 0 };
  for (const p of utama) jumlahPerTipe[p.tipe] += 1;

  for (const p of posTerbit.slice(6)) {
    if (sudah.has(p.id)) continue;
    if (jumlahPerTipe[p.tipe] >= 6) continue;
    sudah.add(p.id);
    jumlahPerTipe[p.tipe] += 1;
    hasil.push({ pos: p, extra: true });
  }
  return hasil;
}

export function renderStaticSite(input: StaticSiteInput): StaticPageOutput[] {
  const { pengaturan, programs, posTerbit, fasilitasAktif, assetHashes = {} } = input;
  const assetUrl = (url: string | null | undefined, prefix = '') => resolveAssetUrl(url, prefix, assetHashes);
  const pages: StaticPageOutput[] = [];

  pages.push({ path: 'assets/tokens.css', content: TOKENS_CSS });
  pages.push({ path: 'assets/landing.css', content: LANDING_CSS });
  pages.push({ path: 'assets/landing.js', content: LANDING_JS });

  // 1. Beranda (index.html)
  const gabunganTerbaru = pilihPosBeranda(posTerbit)
    .map(({ pos, extra }) => renderKartuPos(pos, '', extra, assetUrl))
    .join('\n');

  const berandaIsi = `<main>
    <section class="hero">
      <img class="hero__bg" src="${assetUrl(pengaturan.hero_foto_url)}" alt="Gedung ${escapeHtml(pengaturan.nama_singkat)}" />
      <div class="wadah">
        <div class="hero__t">
          <h1>${sorotJudulHero(pengaturan.hero_judul)}</h1>
          <p>${escapeHtml(pengaturan.hero_subjudul)}</p>
          ${pengaturan.tampil_ppdb ? `<div class="ak"><a class="bt-btn bt-btn--cta" href="${safeUrl(pengaturan.url_ppdb)}">Daftar PPDB ${ic('panahKanan')}</a></div>` : ''}
        </div>
      </div>
    </section>

    <section class="pita" aria-label="Pilih jenjang">
      <div class="wadah">
        <ul>
          ${programs
            .map(
              (p) =>
                `<li><a href="program/${escapeHtml(p.slug)}.html"><b>${escapeHtml(p.kode)}</b><span>${escapeHtml(p.nama)}</span><em>Lihat Program ${ic('panahKanan')}</em></a></li>`,
            )
            .join('')}
        </ul>
      </div>
    </section>

    <section class="seksi">
      <div class="wadah">
        <div class="sk">
          <h2 class="sj">Berita terbaru</h2>
          <a href="pos/index.html" class="lihat">Lihat Semua Data ${ic('panahKanan')}</a>
        </div>
        <div class="fil" role="group" aria-label="Saring menurut jenis" data-filter-group="terbaru">
          <button type="button" class="on" data-filter="semua" aria-pressed="true">Semua</button>
          <button type="button" data-filter="Berita" aria-pressed="false">Berita</button>
          <button type="button" data-filter="Pengumuman" aria-pressed="false">Pengumuman</button>
          <button type="button" data-filter="Artikel" aria-pressed="false">Artikel</button>
          <button type="button" data-filter="Prestasi" aria-pressed="false">Prestasi</button>
        </div>
        ${
          gabunganTerbaru
            ? `<div class="brt">${gabunganTerbaru}</div>
               <div class="kosong" data-filter-empty="terbaru" hidden>${ic('kotak')}<span>Tidak ada data yang ditampilkan</span></div>`
            : `<div class="kosong">${ic('kotak')}<span>Tidak ada data yang ditampilkan</span></div>`
        }
      </div>
    </section>

    <section class="seksi seksi--garis">
      <div class="wadah dua dua--kiri">
        <div class="mk">
          <h2 class="sj">${escapeHtml(pengaturan.tentang_judul)}</h2>
          <img src="${assetUrl(pengaturan.tentang_foto_url)}" alt="${escapeHtml(pengaturan.tentang_judul)}" />
        </div>
        <div class="isi">
          ${pengaturan.tentang_paragraf.map((par) => `<p>${escapeHtml(par)}</p>`).join('')}
          <a class="lihat" href="tentang.html">Tentang Kami ${ic('panahKanan')}</a>
        </div>
      </div>
    </section>

    <section class="seksi kanvas" aria-labelledby="faq-judul">
      <div class="wadah dua dua--kiri">
        <div>
          <h2 class="sj" id="faq-judul">Pertanyaan yang sering diajukan</h2>
          <p class="faq__s">Tidak menemukan jawaban? <a href="kontak.html">Hubungi Kami</a>.</p>
        </div>
        <div class="faq">
          ${
            pengaturan.faq.length > 0
              ? pengaturan.faq
                  .map(
                    (item) =>
                      `<details><summary>${escapeHtml(item.pertanyaan)}${ic('panahBawah')}</summary><p>${escapeHtml(item.jawaban)}</p></details>`,
                  )
                  .join('')
              : `<div class="kosong">${ic('kotak')}<span>Belum ada pertanyaan yang ditambahkan</span></div>`
          }
        </div>
      </div>
    </section>

    ${
      pengaturan.tampil_ppdb
        ? `<section class="pp">
            <div class="wadah">
              <div>
                <h2 class="sj">${escapeHtml(pengaturan.ppdb_judul_cta)}</h2>
                <p>${escapeHtml(pengaturan.ppdb_deskripsi_cta)}</p>
              </div>
              <div class="ak">
                <a class="bt-btn bt-btn--primary" href="${safeUrl(pengaturan.url_ppdb)}">Daftar Sekarang</a>
                <a class="bt-btn bt-btn--outline-primary" href="${safeUrl(pengaturan.url_lacak_ppdb)}">Lacak Pendaftaran</a>
              </div>
            </div>
          </section>`
        : ''
    }
  </main>`;

  pages.push({
    path: 'index.html',
    content: bungkusHtml({
      judul: 'Beranda',
      deskripsi: pengaturan.hero_subjudul,
      prefix: '',
      pengaturan,
      programs,
      aktif: 'beranda',
      isi: berandaIsi,
      assetUrl,
    }),
  });

  // 2. Program per Jenjang (6 halaman)
  programs.forEach((prog, idx) => {
    const prev = programs[(idx + programs.length - 1) % programs.length];
    const next = programs[(idx + 1) % programs.length];
    const hubungi = waLink(prog.operator_wa);
    const logoAsset = logoProgramAsset(prog.slug);
    const heroFotoUrl = prog.hero_foto_url?.trim() || null;

    const phVisualHtml = heroFotoUrl
      ? `<div class="ph__media" aria-hidden="true"><img src="${assetUrl(heroFotoUrl, '../')}" alt="" /></div>`
      : `<div class="ph__dekor" aria-hidden="true">${PH_WAVES_KANAN}<img class="ph__dekor-logo" src="${assetUrl(logoAsset, '../')}" alt="" /></div>`;

    const galeriHtml = [0, 1, 2]
      .map((i) => {
        const g = prog.galeri[i];
        const cls = i === 0 ? 'g1' : i === 1 ? 'g2' : 'g3';
        return renderMediaAtauPenanda(g?.url, g?.keterangan || `Foto kegiatan ${prog.kode} ${i + 1}`, '../', {
          className: cls,
          assetUrl,
        });
      })
      .join('');

    const brosurHtml = prog.brosur_url
      ? `<div class="berkas">${ic('berkas')}<div><b>${escapeHtml(prog.brosur_nama || `Brosur-${prog.kode}.pdf`)}</b><small>${escapeHtml(prog.brosur_ukuran || 'PDF')}</small></div></div>
         <a class="bt-btn bt-btn--primary bt-btn--penuh" href="${safeUrl(prog.brosur_url, '../')}" download>${ic('unduh')}Unduh Brosur</a>`
      : `<div class="brs-kosong">${ic('berkas')}<span>Brosur belum tersedia</span></div>`;

    const isiProgram = `<main class="prog">
      <section class="ph">
        ${PH_WAVES_KIRI}
        ${phVisualHtml}
        <div class="wadah">
          <div class="ph__r">
            <img class="ph__logo" src="${assetUrl(logoAsset, '../')}" alt="Logo ${escapeHtml(prog.kode)} ${escapeHtml(pengaturan.nama_singkat)}" />
            <div>
              <h1>${escapeHtml(prog.judul)}</h1>
              <p>${escapeHtml(prog.ringkas)}</p>
              ${pengaturan.tampil_ppdb ? `<div class="ak"><a class="bt-btn bt-btn--putih ph__cta" href="${safeUrl(pengaturan.url_ppdb, '../')}">Daftar PPDB ${escapeHtml(prog.kode)} ${ic('panahKanan')}</a></div>` : ''}
            </div>
          </div>
        </div>
      </section>

      <div class="wadah pg">
        <div class="pg__utama">
          <section>
            <h2 class="sj">Tujuan jenjang</h2>
            <p class="tj">${escapeHtml(prog.tujuan)}</p>
            <ul class="bl">
              ${prog.butir_tujuan.map((b) => `<li><span class="bl__ic">${ic('pensil')}</span><span>${escapeHtml(b)}</span></li>`).join('')}
            </ul>
          </section>
          <section>
            <h2 class="sj">Foto kegiatan</h2>
            <div class="gal">${galeriHtml}</div>
          </section>
          ${
            prog.peminatan.length > 0
              ? `<section>
                  <h2 class="sj">${prog.slug === 'sma' ? 'Peminatan' : 'Kompetensi keahlian'}</h2>
                  <ul class="rb">${prog.peminatan.map((m) => `<li><b>${escapeHtml(m.nama)}</b>${m.keterangan ? `<span>${escapeHtml(m.keterangan)}</span>` : ''}</li>`).join('')}</ul>
                </section>`
              : ''
          }
        </div>
        <aside class="sd">
          <div class="bt-card bt-card--mb">
            <div class="bt-card__head"><strong>Brosur</strong></div>
            <div class="bt-card__body">${brosurHtml}</div>
          </div>
          <div class="bt-card">
            <div class="bt-card__head"><strong>Kontak operator</strong></div>
            <div class="bt-card__body kop">
              ${
                prog.operator_nama.trim() || prog.operator_wa.trim() || prog.operator_email.trim()
                  ? `${prog.operator_nama.trim() ? `<b>${escapeHtml(prog.operator_nama)}</b>` : ''}
                     <p>Menjawab pertanyaan tentang pendaftaran dan program ${escapeHtml(prog.kode)}.</p>
                     ${prog.operator_wa.trim() ? `<a href="${telLink(prog.operator_wa)}">${ic('telepon')} ${escapeHtml(prog.operator_wa)}</a>` : ''}
                     ${prog.operator_email.trim() ? `<a href="mailto:${escapeHtml(prog.operator_email)}">${ic('surel')} ${escapeHtml(prog.operator_email)}</a>` : ''}
                     ${prog.operator_wa.trim() ? `<a class="bt-btn bt-btn--primary bt-btn--penuh" href="${hubungi}" target="_blank" rel="noopener noreferrer">${ic('obrolan')}Hubungi Operator</a>` : ''}`
                  : `<p>Kontak operator ${escapeHtml(prog.kode)} belum diatur di CMS.</p>`
              }
            </div>
          </div>
        </aside>
      </div>

      <div class="wadah">
        <nav class="pn" aria-label="Program lain">
          <a href="${escapeHtml(prev.slug)}.html">${ic('chevronKiri')}<span><small>Sebelumnya</small>${escapeHtml(prev.kode)}</span></a>
          <a href="${escapeHtml(next.slug)}.html" class="pn__n"><span><small>Berikutnya</small>${escapeHtml(next.kode)}</span>${ic('chevronKanan')}</a>
        </nav>
      </div>
      <div class="mbar">
        ${pengaturan.tampil_ppdb ? `<a class="bt-btn bt-btn--primary" href="${safeUrl(pengaturan.url_ppdb, '../')}">Daftar PPDB</a>` : ''}
        ${prog.operator_wa.trim() ? `<a class="bt-btn bt-btn--outline-primary" href="${hubungi}" target="_blank" rel="noopener noreferrer">Hubungi Operator</a>` : ''}
      </div>
    </main>`;

    pages.push({
      path: `program/${prog.slug}.html`,
      content: bungkusHtml({
        judul: `Program ${prog.kode}`,
        deskripsi: prog.ringkas,
        temaJenjang: prog.tema_jenjang,
        prefix: '../',
        pengaturan,
        programs,
        aktif: 'program',
        isi: isiProgram,
        assetUrl,
      }),
    });
  });

  // 3. Fasilitas (fasilitas.html) — satu daftar gabungan untuk seluruh yayasan
  const fasilitasCards = fasilitasAktif
    .map(
      (f) => `<li class="fk-item">
        <button type="button" class="fk" data-lb-trigger data-lb-title="${escapeHtml(f.judul)}" data-lb-src="${f.gambar_url ? assetUrl(f.gambar_url) : ''}">
          ${renderMediaAtauPenanda(f.gambar_url, `Foto ${f.judul}`, '', { muda: true, ratio: '4/3', assetUrl })}
          <h3>${escapeHtml(f.judul)}</h3>
        </button>
      </li>`,
    )
    .join('\n');

  const isiFasilitas = `<main>
    <section class="kh"><div class="wadah"><h1>Fasilitas</h1><p>Ruang belajar dan sarana pendukung bersama di ${escapeHtml(pengaturan.nama_singkat)}.</p></div></section>
    <section class="seksi">
      <div class="wadah">
        ${
          fasilitasAktif.length
            ? `<ul class="fg">${fasilitasCards}</ul>`
            : `<div class="kosong">${ic('kotak')}<span>Tidak ada data yang ditampilkan</span></div>`
        }
      </div>
    </section>
    <div class="lb" id="fasilitas-lb" role="dialog" aria-modal="true" aria-label="Pratinjau fasilitas" hidden>
      <button type="button" class="lb__x" id="lb-close" aria-label="Tutup">${ic('tutup')}</button>
      <button type="button" class="lb__n" id="lb-prev" aria-label="Sebelumnya">${ic('chevronKiri')}</button>
      <figure>
        <img id="lb-img" class="foto-asli" style="aspect-ratio:4/3" alt="" hidden />
        <div id="lb-placeholder" class="foto foto--muda" style="aspect-ratio:4/3">${ic('gambar')}<span>Foto fasilitas</span></div>
        <figcaption id="lb-caption"></figcaption>
      </figure>
      <button type="button" class="lb__n" id="lb-next" aria-label="Berikutnya">${ic('chevronKanan')}</button>
    </div>
  </main>`;

  pages.push({
    path: 'fasilitas.html',
    content: bungkusHtml({
      judul: 'Fasilitas',
      deskripsi: `Ruang belajar dan sarana pendukung di ${pengaturan.nama_singkat}.`,
      prefix: '',
      pengaturan,
      programs,
      aktif: 'fasilitas',
      isi: isiFasilitas,
      assetUrl,
    }),
  });

  // 4. Tentang Kami (tentang.html)
  const isiTentang = `<main>
    <section class="kh"><div class="wadah"><h1>Tentang Kami</h1><p>Yayasan pendidikan dengan enam unit jenjang dalam satu lingkungan belajar.</p></div></section>
    <section class="seksi">
      <div class="wadah">
        <h2 class="sj" style="margin-bottom:16px">Visi</h2>
        <blockquote class="visi">${escapeHtml(pengaturan.visi)}</blockquote>
      </div>
    </section>
    <section class="seksi seksi--garis">
      <div class="wadah dua dua--kiri">
        <h2 class="sj">Misi</h2>
        <ul class="bl bl--besar">
          ${pengaturan.misi.map((m) => `<li><span class="bl__ic">${ic('pensil')}</span><span>${escapeHtml(m)}</span></li>`).join('')}
        </ul>
      </div>
    </section>
    <section class="seksi kanvas">
      <div class="wadah">
        <h2 class="sj" style="margin-bottom:24px">Sejarah sekolah</h2>
        <div class="sjr">
          ${
            pengaturan.sejarah.length > 0
              ? `<ol class="tl">
                  ${pengaturan.sejarah
                    .map(
                      (s) =>
                        `<li><span class="tl__th">${escapeHtml(s.tahun)}</span><h3>${escapeHtml(s.judul)}</h3><p>${escapeHtml(s.deskripsi)}</p></li>`,
                    )
                    .join('')}
                </ol>`
              : `<div class="kosong">${ic('kotak')}<span>Belum ada data sejarah yang ditambahkan</span></div>`
          }
          <div class="sjr__f">
            ${renderMediaAtauPenanda(pengaturan.sejarah_foto_url, 'Foto sejarah sekolah', '', { tinggi: 400, assetUrl })}
          </div>
        </div>
      </div>
    </section>
  </main>`;

  pages.push({
    path: 'tentang.html',
    content: bungkusHtml({
      judul: 'Tentang Kami',
      deskripsi: pengaturan.visi,
      prefix: '',
      pengaturan,
      programs,
      aktif: 'tentang',
      isi: isiTentang,
      assetUrl,
    }),
  });

  // 5. Kontak (kontak.html)
  const petaInfo = resolvePetaLokasi(pengaturan.peta_embed_url);
  const petaHtml = petaInfo
    ? `<div class="peta-box">
        ${
          petaInfo.embedUrl
            ? `<iframe class="peta-frame" src="${safeUrl(petaInfo.embedUrl)}" title="Peta lokasi sekolah" loading="lazy" allowfullscreen referrerpolicy="no-referrer-when-downgrade"></iframe>`
            : ''
        }
        <div class="peta-aksi">
          <a class="bt-btn bt-btn--outline-primary" href="${safeUrl(petaInfo.openUrl)}" target="_blank" rel="noopener noreferrer">${ic('lokasi')}Buka di Google Maps</a>
        </div>
      </div>`
    : renderMediaAtauPenanda(null, 'Peta lokasi sekolah', '', { tinggi: 280 });

  const isiKontak = `<main>
    <section class="kh"><div class="wadah"><h1>Kontak</h1><p>Hubungi admin sekolah atau operator masing-masing jenjang.</p></div></section>
    <section class="seksi">
      <div class="wadah">
        <div class="kk">
          <div class="bt-card"><div class="bt-card__body kc">${ic('surel')}<span class="kc__l">Email sekolah</span>${pengaturan.email.trim() ? `<a class="kc__v" href="mailto:${escapeHtml(pengaturan.email)}">${escapeHtml(pengaturan.email)}</a>` : '<span class="kc__v">Belum diatur</span>'}</div></div>
          <div class="bt-card"><div class="bt-card__body kc">${ic('telepon')}<span class="kc__l">Nomor admin</span>${pengaturan.nomor_admin.trim() ? `<a class="kc__v" href="${telLink(pengaturan.nomor_admin)}">${escapeHtml(pengaturan.nomor_admin)}</a><a class="bt-btn bt-btn--primary" href="${waLink(pengaturan.nomor_admin)}" target="_blank" rel="noopener noreferrer">${ic('obrolan')}Chat WhatsApp</a>` : '<span class="kc__v">Belum diatur</span>'}</div></div>
        </div>
        <div class="kt">
          <div class="kt__i">${ic('lokasi')}<div><b>Alamat</b><p>${escapeHtml(pengaturan.alamat.trim() || 'Belum diatur di CMS')}</p></div></div>
          <div class="kt__i">${ic('jam')}<div><b>Jam layanan</b><p>${escapeHtml(pengaturan.jam_layanan.trim() || 'Belum diatur di CMS')}</p></div></div>
        </div>
        ${petaHtml}
      </div>
    </section>
    <section class="seksi seksi--garis">
      <div class="wadah">
        <h2 class="sj" style="margin-bottom:16px">Operator tiap jenjang</h2>
        <div class="bt-tbl-wrap">
          <table class="bt-table tbl-op">
            <thead><tr><th>Jenjang</th><th>Operator</th><th>Nomor</th><th>Email</th></tr></thead>
            <tbody>
              ${programs
                .map(
                  (p) =>
                    `<tr><td data-label="Jenjang"><a href="program/${escapeHtml(p.slug)}.html"><b>${escapeHtml(p.kode)}</b></a></td><td data-label="Operator">${escapeHtml(p.operator_nama.trim() || '—')}</td><td data-label="Nomor">${p.operator_wa.trim() ? `<a href="${waLink(p.operator_wa)}" target="_blank" rel="noopener noreferrer">${escapeHtml(p.operator_wa)}</a>` : '—'}</td><td data-label="Email">${p.operator_email.trim() ? `<a href="mailto:${escapeHtml(p.operator_email)}">${escapeHtml(p.operator_email)}</a>` : '—'}</td></tr>`,
                )
                .join('')}
            </tbody>
          </table>
        </div>
      </div>
    </section>
  </main>`;

  pages.push({
    path: 'kontak.html',
    content: bungkusHtml({
      judul: 'Kontak',
      deskripsi: `Kontak resmi ${pengaturan.nama_singkat} dan operator jenjang.`,
      prefix: '',
      pengaturan,
      programs,
      aktif: 'kontak',
      isi: isiKontak,
      assetUrl,
    }),
  });

  // 6. Daftar Pos & Detail Pos (pos/index.html, pos/<slug>.html)
  const isiPosIndex = `<main>
    <section class="kh"><div class="wadah"><h1>Berita &amp; Pengumuman</h1><p>Informasi resmi, berita kegiatan, artikel, dan prestasi sekolah.</p></div></section>
    <section class="seksi">
      <div class="wadah">
        <div class="fil" role="group" aria-label="Saring menurut jenis" data-filter-group="terbaru">
          <button type="button" class="on" data-filter="semua" aria-pressed="true">Semua</button>
          <button type="button" data-filter="Berita" aria-pressed="false">Berita</button>
          <button type="button" data-filter="Pengumuman" aria-pressed="false">Pengumuman</button>
          <button type="button" data-filter="Artikel" aria-pressed="false">Artikel</button>
          <button type="button" data-filter="Prestasi" aria-pressed="false">Prestasi</button>
        </div>
        ${
          posTerbit.length
            ? `<div class="brt">${posTerbit.map((p) => renderKartuPos(p, '../', false, assetUrl)).join('\n')}</div>
               <div class="kosong" data-filter-empty="terbaru" hidden>${ic('kotak')}<span>Tidak ada data yang ditampilkan</span></div>`
            : `<div class="kosong">${ic('kotak')}<span>Tidak ada data yang ditampilkan</span></div>`
        }
      </div>
    </section>
  </main>`;

  pages.push({
    path: 'pos/index.html',
    content: bungkusHtml({
      judul: 'Berita & Pengumuman',
      deskripsi: 'Kumpulan berita, pengumuman, artikel, dan prestasi sekolah.',
      prefix: '../',
      pengaturan,
      programs,
      aktif: 'beranda',
      isi: isiPosIndex,
      assetUrl,
    }),
  });

  for (const pos of posTerbit) {
    const labelTipe = labelTipePos(pos.tipe);
    const paragrafIsi = pos.isi
      .split(/\n{2,}/)
      .map((s) => s.trim())
      .filter(Boolean)
      .map((p) => `<p>${escapeHtml(p).replace(/\n/g, '<br />')}</p>`)
      .join('\n');

    const isiDetail = `<main>
      <section class="kh">
        <div class="wadah">
          <nav class="cr" aria-label="Jejak halaman"><a href="../index.html">Beranda</a><span>/</span><a href="index.html">Berita &amp; Pengumuman</a><span>/</span><span aria-current="page">${labelTipe}</span></nav>
          <h1>${escapeHtml(pos.judul)}</h1>
          <p>${escapeHtml(pos.penulis)} · ${escapeHtml(formatTanggalId(pos.published_at ?? pos.created_at))}${pos.waktu_baca ? ` · ${escapeHtml(pos.waktu_baca)}` : ''}</p>
        </div>
      </section>
      <section class="seksi">
        <div class="wadah">
          ${pos.sampul_url ? `<img class="artikel-sampul" src="${assetUrl(pos.sampul_url, '../')}" alt="${escapeHtml(pos.judul)}" />` : ''}
          <div class="artikel-isi">${paragrafIsi}</div>
          <div style="margin-top:32px"><a class="lihat" href="index.html">${ic('panahKiri')} Kembali ke Semua Pos</a></div>
        </div>
      </section>
    </main>`;

    pages.push({
      path: `pos/${pos.slug}.html`,
      content: bungkusHtml({
        judul: pos.judul,
        deskripsi: pos.ringkasan,
        prefix: '../',
        pengaturan,
        programs,
        aktif: 'beranda',
        isi: isiDetail,
        assetUrl,
      }),
    });
  }

  return pages;
}
