import type {
  FasilitasItem,
  PengaturanSekolah,
  PosItem,
  PrestasiItem,
  ProgramJenjang,
} from '@bintar-cms/types';
import { LANDING_JS, LANDING_CSS, TOKENS_CSS } from './static-assets';

export interface StaticSiteInput {
  pengaturan: PengaturanSekolah;
  programs: ProgramJenjang[];
  posTerbit: PosItem[];
  prestasiTerbit: PrestasiItem[];
  fasilitasAktif: FasilitasItem[];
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

function renderMediaAtauPenanda(
  url: string | null | undefined,
  alt: string,
  prefix: string,
  opsi: { className?: string; muda?: boolean; ratio?: string; tinggi?: number } = {},
): string {
  const styleParts: string[] = [];
  if (opsi.ratio) styleParts.push(`aspect-ratio:${opsi.ratio}`);
  if (opsi.tinggi) styleParts.push(`min-height:${opsi.tinggi}px`);
  const styleAttr = styleParts.length ? ` style="${styleParts.join(';')}"` : '';

  if (url && url.trim()) {
    return `<div class="foto-kotak ${opsi.className ?? ''}"${styleAttr}><img src="${safeUrl(url, prefix)}" alt="${escapeHtml(alt)}" loading="lazy" /></div>`;
  }
  return `<div class="foto ${opsi.muda ? 'foto--muda' : ''} ${opsi.className ?? ''}" role="img" aria-label="${escapeHtml(alt)}"${styleAttr}>${ic('gambar')}<span>${escapeHtml(alt)}</span></div>`;
}

function renderHeader(
  pengaturan: PengaturanSekolah,
  programs: ProgramJenjang[],
  aktif: 'beranda' | 'program' | 'fasilitas' | 'tentang' | 'kontak',
  prefix: string,
): string {
  const linkProgram = programs
    .map(
      (p) =>
        `<li><a href="${prefix}program/${escapeHtml(p.slug)}.html"><b>${escapeHtml(p.kode)}</b><span>${escapeHtml(p.nama)}</span></a></li>`,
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
        <img src="${safeUrl(pengaturan.logo_url, prefix)}" alt="Logo ${escapeHtml(pengaturan.nama_singkat)}" />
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

function renderFooter(pengaturan: PengaturanSekolah, programs: ProgramJenjang[], prefix: string): string {
  return `<footer class="ft">
    <div class="wadah">
      <div>
        <b>${escapeHtml(pengaturan.nama_singkat)}</b>
        <p>${escapeHtml(pengaturan.tagline)}. Lembaga pendidikan dalam satu yayasan.</p>
      </div>
      <div>
        <b>Menu</b>
        <a href="${prefix}index.html">Beranda</a>
        <a href="${prefix}fasilitas.html">Fasilitas</a>
        <a href="${prefix}tentang.html">Tentang Kami</a>
        <a href="${prefix}kontak.html">Kontak</a>
        <a href="${prefix}pos/index.html">Berita &amp; Pengumuman</a>
        <a href="${prefix}prestasi.html">Prestasi</a>
      </div>
      <div>
        <b>Program</b>
        ${programs.map((p) => `<a href="${prefix}program/${escapeHtml(p.slug)}.html">${escapeHtml(p.kode)}</a>`).join('')}
      </div>
      <div>
        <b>Hubungi Kami</b>
        <a href="mailto:${escapeHtml(pengaturan.email)}">${escapeHtml(pengaturan.email)}</a>
        <a href="${waLink(pengaturan.nomor_admin)}">${escapeHtml(pengaturan.nomor_admin)}</a>
        <span class="ft__al">${escapeHtml(pengaturan.alamat)}</span>
      </div>
      <div class="c">© ${escapeHtml(pengaturan.nama_yayasan)}</div>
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
}): string {
  const attr = opsi.temaJenjang ? ` data-jenjang="${escapeHtml(opsi.temaJenjang)}"` : '';
  return `<!doctype html>
<html lang="id"${attr}>
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>${escapeHtml(opsi.judul)} | ${escapeHtml(opsi.pengaturan.nama_singkat)}</title>
  <meta name="description" content="${escapeHtml(opsi.deskripsi)}" />
  <link rel="icon" type="image/png" href="${safeUrl(opsi.pengaturan.logo_url, opsi.prefix)}" />
  <link rel="stylesheet" href="${opsi.prefix}assets/tokens.css" />
  <link rel="stylesheet" href="${opsi.prefix}assets/landing.css" />
  <script src="${opsi.prefix}assets/landing.js" defer></script>
</head>
<body>
  ${renderHeader(opsi.pengaturan, opsi.programs, opsi.aktif, opsi.prefix)}
  <div id="isi">
    ${opsi.isi}
  </div>
  ${renderFooter(opsi.pengaturan, opsi.programs, opsi.prefix)}
</body>
</html>`;
}

function renderKartuPos(pos: PosItem, prefix: string): string {
  const labelTipe =
    pos.tipe === 'PENGUMUMAN' ? 'Pengumuman' : pos.tipe === 'ARTIKEL' ? 'Artikel' : 'Berita';
  const badgeKelas = pos.tipe === 'PENGUMUMAN' ? 'bt-badge--aksen' : 'bt-badge--light';
  const tanggal = formatTanggalId(pos.published_at ?? pos.created_at);
  const metaTeks = pos.waktu_baca ? `${tanggal} · ${pos.waktu_baca}` : tanggal;
  return `<a href="${prefix}pos/${escapeHtml(pos.slug)}.html" class="kb${pos.disematkan ? ' kb--pin' : ''}" data-filter-target="terbaru" data-filter-tags="${escapeHtml(labelTipe)}">
    ${renderMediaAtauPenanda(pos.sampul_url, pos.judul, prefix, { className: 'kb__img', muda: true, ratio: '16/9' })}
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

function labelTingkat(t: string): string {
  const map: Record<string, string> = {
    KABUPATEN: 'Kabupaten',
    PROVINSI: 'Provinsi',
    NASIONAL: 'Nasional',
    INTERNASIONAL: 'Internasional',
  };
  return map[t] ?? t;
}

export function renderStaticSite(input: StaticSiteInput): StaticPageOutput[] {
  const { pengaturan, programs, posTerbit, prestasiTerbit, fasilitasAktif } = input;
  const pages: StaticPageOutput[] = [];

  pages.push({ path: 'assets/tokens.css', content: TOKENS_CSS });
  pages.push({ path: 'assets/landing.css', content: LANDING_CSS });
  pages.push({ path: 'assets/landing.js', content: LANDING_JS });

  // 1. Beranda (index.html)
  const kartuPosBeranda = posTerbit.slice(0, 6).map((p) => renderKartuPos(p, '')).join('\n');
  const kartuPrestasiBeranda = prestasiTerbit
    .slice(0, 3)
    .map(
      (pr) => `<a href="prestasi.html" class="kb" data-filter-target="terbaru" data-filter-tags="Prestasi">
        ${renderMediaAtauPenanda(pr.foto_url, pr.judul, '', { className: 'kb__img', muda: true, ratio: '16/9' })}
        <div class="kb__i">
          <div class="kb__b">
            <span class="bt-badge bt-badge--info">Prestasi</span>
            <span class="bt-badge bt-badge--light">${escapeHtml(labelTingkat(pr.tingkat))}</span>
          </div>
          <span class="meta">${escapeHtml(String(pr.tahun))} · ${escapeHtml(pr.kode_jenjang)}</span>
          <h3>${escapeHtml(pr.judul)}</h3>
          <p>${escapeHtml(pr.nama_peraih)}. ${escapeHtml(pr.ringkasan)}</p>
        </div>
      </a>`,
    )
    .join('\n');

  const gabunganTerbaru = [kartuPosBeranda, kartuPrestasiBeranda].filter(Boolean).join('\n');

  const berandaIsi = `<main>
    <section class="hero">
      <img class="hero__bg" src="${safeUrl(pengaturan.hero_foto_url)}" alt="Gedung ${escapeHtml(pengaturan.nama_singkat)}" />
      <div class="wadah">
        <div class="hero__t">
          <h1>${escapeHtml(pengaturan.hero_judul)}</h1>
          <p>${escapeHtml(pengaturan.hero_subjudul)}</p>
          ${pengaturan.tampil_ppdb ? `<div class="ak"><a class="bt-btn bt-btn--putih" href="${safeUrl(pengaturan.url_ppdb)}">Daftar PPDB ${ic('panahKanan')}</a></div>` : ''}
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
          <img src="${safeUrl(pengaturan.tentang_foto_url)}" alt="${escapeHtml(pengaturan.tentang_judul)}" />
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
          ${pengaturan.faq
            .map(
              (item) =>
                `<details><summary>${escapeHtml(item.pertanyaan)}${ic('panahBawah')}</summary><p>${escapeHtml(item.jawaban)}</p></details>`,
            )
            .join('')}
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
    }),
  });

  // 2. Program per Jenjang (6 halaman)
  programs.forEach((prog, idx) => {
    const prev = programs[(idx + programs.length - 1) % programs.length];
    const next = programs[(idx + 1) % programs.length];
    const hubungi = waLink(prog.operator_wa);
    const kodeBulat =
      prog.kode.length > 3 && prog.kode.includes('-')
        ? `<span style="text-align:center;line-height:1.05">${escapeHtml(prog.kode.split('-')[0])}<br />${escapeHtml(prog.kode.split('-')[1])}</span>`
        : escapeHtml(prog.kode);

    const galeriHtml = [0, 1, 2]
      .map((i) => {
        const g = prog.galeri[i];
        const cls = i === 0 ? 'g1' : i === 1 ? 'g2' : 'g3';
        return renderMediaAtauPenanda(g?.url, g?.keterangan || `Foto kegiatan ${prog.kode} ${i + 1}`, '../', {
          className: cls,
        });
      })
      .join('');

    const brosurHtml = prog.brosur_url
      ? `<div class="berkas">${ic('berkas')}<div><b>${escapeHtml(prog.brosur_nama || `Brosur-${prog.kode}.pdf`)}</b><small>${escapeHtml(prog.brosur_ukuran || 'PDF')}</small></div></div>
         <a class="bt-btn bt-btn--primary bt-btn--penuh" href="${safeUrl(prog.brosur_url, '../')}" download>${ic('unduh')}Unduh Brosur</a>`
      : `<div class="brs-kosong">${ic('berkas')}<span>Brosur belum tersedia</span></div>`;

    const isiProgram = `<main class="prog">
      <section class="ph">
        <div class="wadah">
          <nav class="cr" aria-label="Jejak halaman"><a href="../index.html">Beranda</a><span>/</span><span>Program</span><span>/</span><span aria-current="page">${escapeHtml(prog.kode)}</span></nav>
          <div class="ph__r">
            <div class="kode" style="font-size:${prog.kode.length > 3 ? '1.5rem' : '2rem'}">${kodeBulat}</div>
            <div>
              <h1>${escapeHtml(prog.judul)}</h1>
              <p>${escapeHtml(prog.ringkas)}</p>
              ${pengaturan.tampil_ppdb ? `<div class="ak"><a class="bt-btn bt-btn--putih" href="${safeUrl(pengaturan.url_ppdb, '../')}">Daftar PPDB ${escapeHtml(prog.kode)}</a></div>` : ''}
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
              <b>${escapeHtml(prog.operator_nama)}</b>
              <p>Menjawab pertanyaan tentang pendaftaran dan program ${escapeHtml(prog.kode)}.</p>
              <a href="${telLink(prog.operator_wa)}">${ic('telepon')} ${escapeHtml(prog.operator_wa)}</a>
              <a href="mailto:${escapeHtml(prog.operator_email)}">${ic('surel')} ${escapeHtml(prog.operator_email)}</a>
              <a class="bt-btn bt-btn--primary bt-btn--penuh" href="${hubungi}" target="_blank" rel="noopener noreferrer">${ic('obrolan')}Hubungi Operator</a>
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
        <a class="bt-btn bt-btn--outline-primary" href="${hubungi}" target="_blank" rel="noopener noreferrer">Hubungi Operator</a>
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
      }),
    });
  });

  // 3. Fasilitas (fasilitas.html)
  const fasilitasCards = fasilitasAktif
    .map(
      (f) => `<li class="fk-item" data-filter-target="fasilitas" data-filter-tags="${escapeHtml(f.jenjang_slugs.join(' '))}">
        <button type="button" class="fk" data-lb-trigger data-lb-title="${escapeHtml(f.judul)}" data-lb-src="${f.gambar_url ? safeUrl(f.gambar_url) : ''}">
          ${renderMediaAtauPenanda(f.gambar_url, `Foto ${f.judul}`, '', { muda: true, ratio: '4/3' })}
          <h3>${escapeHtml(f.judul)}</h3>
        </button>
      </li>`,
    )
    .join('\n');

  const isiFasilitas = `<main>
    <section class="kh"><div class="wadah"><h1>Fasilitas</h1><p>Ruang belajar dan sarana pendukung di ${escapeHtml(pengaturan.nama_singkat)}.</p></div></section>
    <section class="seksi">
      <div class="wadah">
        <div class="fil" role="group" aria-label="Pilih jenjang" data-filter-group="fasilitas">
          <button type="button" class="on" data-filter="semua" aria-pressed="true">Semua</button>
          ${programs.map((p) => `<button type="button" data-filter="${escapeHtml(p.slug)}" aria-pressed="false">${escapeHtml(p.kode)}</button>`).join('')}
        </div>
        ${
          fasilitasAktif.length
            ? `<ul class="fg">${fasilitasCards}</ul>
               <div class="kosong" data-filter-empty="fasilitas" hidden>${ic('kotak')}<span>Tidak ada fasilitas untuk jenjang ini</span></div>`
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
          <ol class="tl">
            ${pengaturan.sejarah
              .map(
                (s) =>
                  `<li><span class="tl__th">${escapeHtml(s.tahun)}</span><h3>${escapeHtml(s.judul)}</h3><p>${escapeHtml(s.deskripsi)}</p></li>`,
              )
              .join('')}
          </ol>
          <div class="sjr__f">
            ${renderMediaAtauPenanda(pengaturan.sejarah_foto_url, 'Foto sejarah sekolah', '', { tinggi: 400 })}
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
    }),
  });

  // 5. Kontak (kontak.html)
  const petaHtml = pengaturan.peta_embed_url
    ? `<iframe class="peta-frame" src="${safeUrl(pengaturan.peta_embed_url)}" title="Peta lokasi sekolah" loading="lazy" referrerpolicy="no-referrer-when-downgrade"></iframe>`
    : renderMediaAtauPenanda(null, 'Peta lokasi sekolah', '', { tinggi: 280 });

  const isiKontak = `<main>
    <section class="kh"><div class="wadah"><h1>Kontak</h1><p>Hubungi admin sekolah atau operator masing-masing jenjang.</p></div></section>
    <section class="seksi">
      <div class="wadah">
        <div class="kk">
          <div class="bt-card"><div class="bt-card__body kc">${ic('surel')}<span class="kc__l">Email sekolah</span><a class="kc__v" href="mailto:${escapeHtml(pengaturan.email)}">${escapeHtml(pengaturan.email)}</a></div></div>
          <div class="bt-card"><div class="bt-card__body kc">${ic('telepon')}<span class="kc__l">Nomor admin</span><a class="kc__v" href="${telLink(pengaturan.nomor_admin)}">${escapeHtml(pengaturan.nomor_admin)}</a><a class="bt-btn bt-btn--primary" href="${waLink(pengaturan.nomor_admin)}" target="_blank" rel="noopener noreferrer">${ic('obrolan')}Chat WhatsApp</a></div></div>
        </div>
        <div class="kt">
          <div class="kt__i">${ic('lokasi')}<div><b>Alamat</b><p>${escapeHtml(pengaturan.alamat)}</p></div></div>
          <div class="kt__i">${ic('jam')}<div><b>Jam layanan</b><p>${escapeHtml(pengaturan.jam_layanan)}</p></div></div>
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
                    `<tr><td data-label="Jenjang"><a href="program/${escapeHtml(p.slug)}.html"><b>${escapeHtml(p.kode)}</b></a></td><td data-label="Operator">${escapeHtml(p.operator_nama)}</td><td data-label="Nomor"><a href="${waLink(p.operator_wa)}" target="_blank" rel="noopener noreferrer">${escapeHtml(p.operator_wa)}</a></td><td data-label="Email"><a href="mailto:${escapeHtml(p.operator_email)}">${escapeHtml(p.operator_email)}</a></td></tr>`,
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
    }),
  });

  // 6. Daftar Pos & Detail Pos (pos/index.html, pos/<slug>.html)
  const isiPosIndex = `<main>
    <section class="kh"><div class="wadah"><h1>Berita &amp; Pengumuman</h1><p>Informasi resmi, berita kegiatan, dan artikel sekolah.</p></div></section>
    <section class="seksi">
      <div class="wadah">
        <div class="fil" role="group" aria-label="Saring menurut jenis" data-filter-group="terbaru">
          <button type="button" class="on" data-filter="semua" aria-pressed="true">Semua</button>
          <button type="button" data-filter="Berita" aria-pressed="false">Berita</button>
          <button type="button" data-filter="Pengumuman" aria-pressed="false">Pengumuman</button>
          <button type="button" data-filter="Artikel" aria-pressed="false">Artikel</button>
        </div>
        ${
          posTerbit.length
            ? `<div class="brt">${posTerbit.map((p) => renderKartuPos(p, '../')).join('\n')}</div>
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
      deskripsi: 'Kumpulan berita, pengumuman, dan artikel sekolah.',
      prefix: '../',
      pengaturan,
      programs,
      aktif: 'beranda',
      isi: isiPosIndex,
    }),
  });

  for (const pos of posTerbit) {
    const labelTipe =
      pos.tipe === 'PENGUMUMAN' ? 'Pengumuman' : pos.tipe === 'ARTIKEL' ? 'Artikel' : 'Berita';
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
          ${pos.sampul_url ? `<img class="artikel-sampul" src="${safeUrl(pos.sampul_url, '../')}" alt="${escapeHtml(pos.judul)}" />` : ''}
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
      }),
    });
  }

  // 7. Prestasi (prestasi.html)
  const isiPrestasi = `<main>
    <section class="kh"><div class="wadah"><h1>Prestasi</h1><p>Capaian siswa ${escapeHtml(pengaturan.nama_singkat)} di tingkat kabupaten hingga internasional.</p></div></section>
    <section class="seksi">
      <div class="wadah">
        <div class="fil" role="group" aria-label="Pilih jenjang" data-filter-group="prestasi">
          <button type="button" class="on" data-filter="semua" aria-pressed="true">Semua</button>
          ${programs.map((p) => `<button type="button" data-filter="${escapeHtml(p.slug)}" aria-pressed="false">${escapeHtml(p.kode)}</button>`).join('')}
        </div>
        ${
          prestasiTerbit.length
            ? `<ul class="pr">
                ${prestasiTerbit
                  .map(
                    (pr) => `<li data-filter-target="prestasi" data-filter-tags="${escapeHtml(pr.slug_jenjang)}">
                      <span class="th">${escapeHtml(String(pr.tahun))}</span>
                      <h3>${escapeHtml(pr.judul)}</h3>
                      <div class="meta"><span>${escapeHtml(pr.nama_peraih)}, ${escapeHtml(pr.kode_jenjang)}</span><span class="bt-badge bt-badge--aksen">${escapeHtml(labelTingkat(pr.tingkat))}</span></div>
                    </li>`,
                  )
                  .join('')}
              </ul>
              <div class="kosong" data-filter-empty="prestasi" hidden>${ic('kotak')}<span>Tidak ada data yang ditampilkan</span></div>`
            : `<div class="kosong">${ic('kotak')}<span>Tidak ada data yang ditampilkan</span></div>`
        }
      </div>
    </section>
  </main>`;

  pages.push({
    path: 'prestasi.html',
    content: bungkusHtml({
      judul: 'Prestasi',
      deskripsi: `Daftar prestasi siswa ${pengaturan.nama_singkat}.`,
      prefix: '',
      pengaturan,
      programs,
      aktif: 'beranda',
      isi: isiPrestasi,
    }),
  });

  return pages;
}
