/**
 * HTML rapor yang dirender pdf-worker menjadi PDF (API_AND_DB_LOGIC.md §4.3 langkah 2). Fungsi murni: tidak membaca database dan tidak
 * membuat QR; pemanggil (RaporService) menyiapkan data, QR, dan watermark (data URL). Semua teks dari database di-escape supaya isi rapor
 * tidak bisa menyisipkan markup ke halaman yang dirender Chromium.
 *
 * Tata letak mengikuti contoh rapor sekolah (revisi USL-028): kepala identitas dua kolom yang diulang di tiap halaman, tabel
 * "Nilai dan Capaian Kompetensi" dengan pita kelompok mapel, dua baris capaian per mapel, tabel ekstrakurikuler, serta kaki halaman
 * "wali kelas - kelas | Rapor Kurikulum … TP. …" dan "n of N". Logo biru dipasang sebagai watermark di lapisan paling belakang.
 */
export interface MapelRaporPdf {
  nama: string;
  nilai: number | null;
  predikat: string | null;
  /** Dua kalimat capaian dipisah baris baru (fn_kalimat): kalimat pertama "Menunjukkan…", kedua "Perlu bantuan…". */
  deskripsi: string | null;
  /** UMUM | PILIHAN | MULOK | KEJURUAN. Menentukan pita kelompok. Bawaan UMUM. */
  kelompok?: string;
  /** Nama mapel induk (mis. "Ilmu Pengetahuan Alam" untuk Fisika). Sub-mapel dinomori 5.1, 5.2, … di bawah baris induk. */
  induk?: string | null;
  /** Rincian khusus Kurikulum 2013 (`rapor_detail_k13`). */
  kkm?: number | null;
  nilai_pengetahuan?: number | null;
  predikat_pengetahuan?: string | null;
  deskripsi_pengetahuan?: string | null;
  nilai_keterampilan?: number | null;
  predikat_keterampilan?: string | null;
  deskripsi_keterampilan?: string | null;
}

export interface SikapK13RaporPdf {
  predikat_spiritual: string | null;
  deskripsi_spiritual: string | null;
  predikat_sosial: string | null;
  deskripsi_sosial: string | null;
}

export interface EkstraRaporPdf {
  nama: string;
  predikat: string | null;
  keterangan: string | null;
}

export interface DataRaporPdf {
  sekolah: string;
  jenjang: string;
  alamat?: string | null;
  /** Label kurikulum untuk kaki halaman, mis. "Merdeka" atau "2013". */
  kurikulum?: string;
  siswa: { nama_lengkap: string; nisn: string | null; nis: string; kelas: string; fase?: string | null; semester: string; tahun_ajaran: string };
  mapel: MapelRaporPdf[];
  ekstra?: EkstraRaporPdf[];
  /** Sikap Spiritual & Sosial khusus Kurikulum 2013 (`rapor_sikap_k13`). */
  sikap_k13?: SikapK13RaporPdf | null;
  /** `tingkat` = tingkat kelas siswa pada rapor ini (angka), dipakai untuk kalimat keputusan ("Naik ke kelas 7"). */
  catatan: { catatan_wali_kelas: string | null; sakit: number; izin: number; alpha: number; keputusan: string | null; wali_kelas: string | null; tingkat?: number | null };
  ttd: { penyetuju: string | null; tanggal: string; qr_data_url: string; tautan: string };
  /** Data URL gambar watermark (logo biru). Kosong = tanpa watermark. */
  watermark_data_url?: string | null;
}

const PETA_ESCAPE: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
export const esc = (v: string | number | null | undefined): string => String(v ?? '').replace(/[&<>"']/g, (c) => PETA_ESCAPE[c]!);

/** Literal string CSS untuk `content:` kaki halaman. Entitas HTML tidak dikenali di <style>, jadi karakter berbahaya di-escape gaya CSS. */
const cssStr = (v: string): string =>
  `"${v.replace(/[\\"<>&\r\n]/g, (c) => `\\${c.charCodeAt(0).toString(16)} `)}"`;

/** Tingkat terakhir per jenjang; sama dengan fn_tingkat_akhir() di 24_kenaikan.sql (NAIK di tingkat ini diproses sebagai LULUS). */
const TINGKAT_AKHIR: Record<string, number> = { SD: 6, SMP: 9, MTS: 9 };

/** Kalimat keputusan untuk rapor, bukan kode mentah. Tanpa tingkat, kembali ke kalimat umum. */
export function teksKeputusan(keputusan: string, jenjang: string, tingkat?: number | null): string {
  const akhir = TINGKAT_AKHIR[jenjang.toUpperCase()] ?? 12;
  const ada = typeof tingkat === 'number' && Number.isFinite(tingkat);
  if (keputusan === 'LULUS' || (keputusan === 'NAIK' && ada && tingkat >= akhir)) return 'Lulus';
  if (keputusan === 'NAIK') return ada ? `Naik ke kelas ${tingkat + 1}` : 'Naik kelas';
  if (keputusan === 'TINGGAL') return ada ? `Tinggal di kelas ${tingkat}` : 'Tinggal kelas';
  return keputusan;
}

/** Deskripsi dua kalimat dipisah baris baru di database (fn_kalimat); di HTML menjadi `<br>`. */
const paragraf = (t: string | null) => (t ? esc(t).replace(/\r?\n/g, '<br>') : '-');
/** Nilai akhir rapor ditampilkan bulat, seperti rapor sekolah (84, bukan 84,00). */
const angka = (n: number | null) => (n === null ? '-' : String(Math.round(n)));

const URUTAN_KELOMPOK = ['UMUM', 'PILIHAN', 'KEJURUAN', 'MULOK'] as const;
const NAMA_KELOMPOK: Record<string, string> = {
  UMUM: 'Mata Pelajaran Umum',
  PILIHAN: 'Mata Pelajaran Pilihan',
  KEJURUAN: 'Mata Pelajaran Kejuruan',
  MULOK: 'Muatan Lokal',
};

/** Capaian dipecah per baris: baris pertama kalimat penguasaan, sisanya kalimat "perlu bantuan". Kosong menjadi "-". */
function duaBaris(deskripsi: string | null): [string, string] {
  const bagian = (deskripsi ?? '').split(/\r?\n/).map((s) => s.trim()).filter(Boolean);
  if (!bagian.length) return ['-', '-'];
  return [esc(bagian[0]), bagian.length > 1 ? esc(bagian.slice(1).join(' ')) : '-'];
}

function barisMapel(mapel: MapelRaporPdf[]): string {
  const rank = (k: string | undefined) => {
    const i = URUTAN_KELOMPOK.indexOf((k ?? 'UMUM') as (typeof URUTAN_KELOMPOK)[number]);
    return i === -1 ? URUTAN_KELOMPOK.length : i;
  };
  // Sort stabil: urutan dari database (urutan_rapor) dipertahankan di dalam satu kelompok.
  const urut = mapel.map((m, i) => ({ m, i })).sort((a, b) => rank(a.m.kelompok) - rank(b.m.kelompok) || a.i - b.i).map((x) => x.m);
  const html: string[] = [];
  let kelompokKini: string | null = null;
  let hurufKe = 0;
  let nomor = 0;
  let indukKini: string | null = null;
  let sub = 0;
  for (const m of urut) {
    const kelompok = m.kelompok ?? 'UMUM';
    if (kelompok !== kelompokKini) {
      kelompokKini = kelompok;
      indukKini = null;
      html.push(`<tr class="pita"><td class="c">${String.fromCharCode(65 + hurufKe++)}</td><td colspan="3">${esc(NAMA_KELOMPOK[kelompok] ?? kelompok)}</td></tr>`);
    }
    let label: string;
    let kolomNo = '';
    if (m.induk) {
      if (m.induk !== indukKini) {
        indukKini = m.induk;
        sub = 0;
        nomor++;
        html.push(`<tr><td class="c">${nomor}</td><td colspan="3" class="induk">${esc(m.induk)}</td></tr>`);
      }
      sub++;
      label = `<span class="sub">${nomor}.${sub}</span>${esc(m.nama)}`;
    } else {
      indukKini = null;
      nomor++;
      kolomNo = String(nomor);
      label = esc(m.nama);
    }
    const [a, b] = duaBaris(m.deskripsi);
    html.push(
      `<tr><td class="c" rowspan="2">${kolomNo}</td><td rowspan="2" class="mid">${label}</td><td class="c mid" rowspan="2">${angka(m.nilai)}</td><td>${a}</td></tr>` +
        `<tr><td>${b}</td></tr>`,
    );
  }
  return html.join('');
}

const LABEL_SIKAP: Record<string, string> = {
  SB: 'Sangat Baik (SB)',
  B: 'Baik (B)',
  C: 'Cukup (C)',
  K: 'Kurang (K)',
};
const teksPredikatSikap = (p: string | null | undefined): string => (p ? (LABEL_SIKAP[p] ?? esc(p)) : '-');

/** Baris tabel nilai khusus Kurikulum 2013 untuk satu aspek (`pengetahuan` atau `keterampilan`). */
function barisMapelK13(mapel: MapelRaporPdf[], aspek: 'pengetahuan' | 'keterampilan'): string {
  const rank = (k: string | undefined) => {
    const i = URUTAN_KELOMPOK.indexOf((k ?? 'UMUM') as (typeof URUTAN_KELOMPOK)[number]);
    return i === -1 ? URUTAN_KELOMPOK.length : i;
  };
  const urut = mapel.map((m, i) => ({ m, i })).sort((a, b) => rank(a.m.kelompok) - rank(b.m.kelompok) || a.i - b.i).map((x) => x.m);
  const html: string[] = [];
  let kelompokKini: string | null = null;
  let hurufKe = 0;
  let nomor = 0;
  let indukKini: string | null = null;
  let sub = 0;
  for (const m of urut) {
    const kelompok = m.kelompok ?? 'UMUM';
    if (kelompok !== kelompokKini) {
      kelompokKini = kelompok;
      indukKini = null;
      html.push(`<tr class="pita"><td class="c">${String.fromCharCode(65 + hurufKe++)}</td><td colspan="5">${esc(NAMA_KELOMPOK[kelompok] ?? kelompok)}</td></tr>`);
    }
    let label: string;
    let kolomNo = '';
    if (m.induk) {
      if (m.induk !== indukKini) {
        indukKini = m.induk;
        sub = 0;
        nomor++;
        html.push(`<tr><td class="c">${nomor}</td><td colspan="5" class="induk">${esc(m.induk)}</td></tr>`);
      }
      sub++;
      label = `<span class="sub">${nomor}.${sub}</span>${esc(m.nama)}`;
    } else {
      indukKini = null;
      nomor++;
      kolomNo = String(nomor);
      label = esc(m.nama);
    }
    const nilaiAspek = aspek === 'pengetahuan' ? (m.nilai_pengetahuan ?? m.nilai) : (m.nilai_keterampilan ?? null);
    const predAspek = aspek === 'pengetahuan' ? (m.predikat_pengetahuan ?? m.predikat) : (m.predikat_keterampilan ?? null);
    const deskAspek = aspek === 'pengetahuan' ? (m.deskripsi_pengetahuan ?? m.deskripsi) : (m.deskripsi_keterampilan ?? null);
    html.push(
      `<tr><td class="c">${kolomNo}</td><td class="mid">${label}</td><td class="c">${angka(m.kkm ?? null)}</td>` +
        `<td class="c">${angka(nilaiAspek)}</td><td class="c">${esc(predAspek) || '-'}</td><td>${paragraf(deskAspek)}</td></tr>`,
    );
  }
  return html.join('');
}

function barisEkstra(ekstra: EkstraRaporPdf[]): string {
  const isi = ekstra.map(
    (e, i) => `<tr><td class="c">${i + 1}</td><td>${esc(e.nama)}</td><td class="c">${esc(e.predikat) || '-'}</td><td>${e.keterangan ? paragraf(e.keterangan) : '-'}</td></tr>`,
  );
  // Contoh rapor sekolah selalu menampilkan sedikitnya dua baris; baris kosong menandakan tempat yang belum terisi.
  for (let i = isi.length; i < 2; i++) isi.push(`<tr><td class="c">${i + 1}</td><td>&nbsp;</td><td></td><td></td></tr>`);
  return isi.join('');
}

export function bangunHtmlRapor(d: DataRaporPdf): string {
  const s = d.siswa;
  const adalahK13 = d.kurikulum === '2013';
  const kaki = `${d.catatan.wali_kelas ?? ''} - ${s.kelas} | Rapor Kurikulum ${d.kurikulum ?? 'Merdeka'} TP. ${s.tahun_ajaran}`.replace(/^ - /, '');
  const nisNisn = [s.nis, s.nisn].filter(Boolean).join('/') || '-';
  const watermark = d.watermark_data_url ? `<div class="watermark"><img alt="" src="${esc(d.watermark_data_url)}"></div>` : '';
  const barisKeduaKanan = adalahK13
    ? '<td class="l2">Kurikulum</td><td>: Kurikulum 2013</td>'
    : `<td class="l2">Fase</td><td>: ${esc(s.fase) || '-'}</td>`;
  const kepala = `<table class="id"><tr>
  <td class="l">Nama</td><td class="v">: <b>${esc(s.nama_lengkap).toUpperCase()}</b></td><td class="l2">Kelas</td><td>: ${esc(s.kelas)}</td></tr><tr>
  <td class="l">NIS/NISN</td><td class="v">: ${esc(nisNisn)}</td>${barisKeduaKanan}</tr><tr>
  <td class="l">Nama Sekolah</td><td class="v">: ${esc(d.sekolah)}</td><td class="l2">Semester</td><td>: ${esc(s.semester)}</td></tr><tr>
  <td class="l">Alamat</td><td class="v">: ${esc(d.alamat) || '-'}</td><td class="l2">Tahun Pelajaran</td><td>: ${esc(s.tahun_ajaran)}</td></tr></table>`;
  const ekstra = barisEkstra(d.ekstra ?? []);
  const bagianUtama = adalahK13
    ? `<h2>A. Sikap</h2>
<table class="nilai"><thead><tr><th style="width:22%">Aspek Sikap</th><th style="width:20%">Predikat</th><th>Deskripsi</th></tr></thead>
<tbody>
  <tr><td><b>1. Sikap Spiritual</b></td><td class="c">${teksPredikatSikap(d.sikap_k13?.predikat_spiritual)}</td><td>${paragraf(d.sikap_k13?.deskripsi_spiritual ?? null)}</td></tr>
  <tr><td><b>2. Sikap Sosial</b></td><td class="c">${teksPredikatSikap(d.sikap_k13?.predikat_sosial)}</td><td>${paragraf(d.sikap_k13?.deskripsi_sosial ?? null)}</td></tr>
</tbody></table>
<h2>B. Pengetahuan</h2>
<table class="nilai"><thead><tr><th style="width:5%">No</th><th style="width:26%">Mata Pelajaran</th><th style="width:7%">KKM</th><th style="width:8%">Nilai</th><th style="width:9%">Predikat</th><th>Deskripsi</th></tr></thead>
<tbody>${d.mapel.length ? barisMapelK13(d.mapel, 'pengetahuan') : '<tr><td colspan="6" class="c">Belum ada nilai</td></tr>'}</tbody></table>
<h2>C. Keterampilan</h2>
<table class="nilai"><thead><tr><th style="width:5%">No</th><th style="width:26%">Mata Pelajaran</th><th style="width:7%">KKM</th><th style="width:8%">Nilai</th><th style="width:9%">Predikat</th><th>Deskripsi</th></tr></thead>
<tbody>${d.mapel.length ? barisMapelK13(d.mapel, 'keterampilan') : '<tr><td colspan="6" class="c">Belum ada nilai</td></tr>'}</tbody></table>
<h2>D. Ekstrakurikuler</h2>
<table class="nilai"><thead><tr><th style="width:5%">No</th><th style="width:34%">Kegiatan Ekstrakurikuler</th><th style="width:10%">Predikat</th><th>Keterangan</th></tr></thead>
<tbody>${ekstra}</tbody></table>
<div class="blok">
<h2>E. Ketidakhadiran</h2>
<table class="nilai absen"><tbody><tr><td>Sakit</td><td>${d.catatan.sakit} hari</td></tr><tr><td>Izin</td><td>${d.catatan.izin} hari</td></tr><tr><td>Tanpa Keterangan</td><td>${d.catatan.alpha} hari</td></tr></tbody></table>
</div>
<div class="blok">
<h2>F. Catatan Wali Kelas</h2>
<div class="kotak">${paragraf(d.catatan.catatan_wali_kelas)}</div>
</div>
${d.catatan.keputusan ? `<div class="blok"><h2>G. Keputusan</h2><div class="kotak">${esc(teksKeputusan(d.catatan.keputusan, d.jenjang, d.catatan.tingkat))}</div></div>` : ''}`
    : `<h2>A. Nilai dan Capaian Kompetensi</h2>
<table class="nilai"><thead><tr><th style="width:5%">No</th><th style="width:25%">Mata Pelajaran</th><th style="width:9%">Nilai Akhir</th><th>Capaian Kompetensi</th></tr></thead>
<tbody>${d.mapel.length ? barisMapel(d.mapel) : '<tr><td colspan="4" class="c">Belum ada nilai</td></tr>'}</tbody></table>
<h2>B. Ekstrakurikuler</h2>
<table class="nilai"><thead><tr><th style="width:5%">No</th><th style="width:34%">Kegiatan Ekstrakurikuler</th><th style="width:10%">Predikat</th><th>Keterangan</th></tr></thead>
<tbody>${ekstra}</tbody></table>
<div class="blok">
<h2>C. Ketidakhadiran</h2>
<table class="nilai absen"><tbody><tr><td>Sakit</td><td>${d.catatan.sakit} hari</td></tr><tr><td>Izin</td><td>${d.catatan.izin} hari</td></tr><tr><td>Tanpa Keterangan</td><td>${d.catatan.alpha} hari</td></tr></tbody></table>
</div>
<div class="blok">
<h2>D. Catatan Wali Kelas</h2>
<div class="kotak">${paragraf(d.catatan.catatan_wali_kelas)}</div>
</div>
${d.catatan.keputusan ? `<div class="blok"><h2>E. Keputusan</h2><div class="kotak">${esc(teksKeputusan(d.catatan.keputusan, d.jenjang, d.catatan.tingkat))}</div></div>` : ''}`;
  return `<!doctype html>
<html lang="id"><head><meta charset="utf-8"><title>Rapor ${esc(s.nama_lengkap)}</title>
<style>
  @page {
    size: A4; margin: 12mm 13mm 16mm;
    @bottom-left { content: ${cssStr(kaki)}; font: italic 7.5px Calibri, Carlito, Arial, sans-serif; color: #444; vertical-align: top; padding-top: 2mm; }
    @bottom-right { content: counter(page) " of " counter(pages); font: 8px Calibri, Carlito, Arial, sans-serif; color: #444; vertical-align: top; padding-top: 2mm; }
  }
  * { box-sizing: border-box; }
  html { background: #fff; color-scheme: light; }
  body { margin: 0; font: 9.5px/1.3 Calibri, Carlito, "Segoe UI", Arial, sans-serif; color: #000; }
  .watermark { position: fixed; inset: 0; z-index: -1; display: flex; align-items: center; justify-content: center; pointer-events: none; }
  .watermark img { width: 150mm; opacity: .16; }
  table { width: 100%; border-collapse: collapse; }
  /* thead tabel luar diulang di setiap halaman: kepala identitas muncul di semua halaman seperti contoh rapor. */
  table.halaman > thead { display: table-header-group; }
  table.halaman > tbody > tr > td, table.halaman > thead > tr > td { padding: 0; border: 0; vertical-align: top; }
  .id { margin-bottom: 7px; border-bottom: 2.5px solid #000; padding-bottom: 3px; }
  .id td { padding: 1.5px 2px; vertical-align: top; }
  .id .l { width: 21%; } .id .v { width: 44%; } .id .l2 { width: 14%; }
  h1 { font-size: 12.5px; text-align: center; margin: 12px 0 14px; text-transform: uppercase; letter-spacing: .02em; }
  h2 { font-size: 10px; margin: 13px 0 4px; text-transform: uppercase; }
  .nilai th, .nilai td { border: 1px solid #555; padding: 3px 5px; vertical-align: middle; }
  .nilai th { background: rgba(244, 185, 122, .85); font-weight: 700; text-align: center; }
  .nilai tr { break-inside: avoid; }
  .nilai .pita td { background: rgba(230, 149, 63, .9); color: #000; font-weight: 700; }
  .nilai .induk { font-weight: 400; }
  .nilai .sub { display: inline-block; min-width: 20px; margin-left: 4px; }
  .nilai .mid { vertical-align: middle; }
  .c { text-align: center; }
  .nilai td.c { white-space: nowrap; }
  .kotak { border: 1px solid #555; padding: 5px 7px; min-height: 26px; }
  .blok { break-inside: avoid; }
  .absen { width: 42%; }
  .absen td { padding: 3px 8px; }
  .absen td:first-child { width: 65%; }
  .absen td:last-child { width: 35%; text-align: right; white-space: nowrap; }
  .ttd { margin-top: 22px; break-inside: avoid; font-size: 9.5px; }
  .ttd .baris { display: flex; justify-content: space-between; }
  .ttd .kol { width: 40%; text-align: center; }
  .ttd .garis { display: block; height: 52px; }
  .ttd .nama { display: inline-block; text-decoration: underline; }
  .ttd .kepsek { width: 55%; margin: 16px auto 0; text-align: center; }
  .ttd .qr { margin: 4px 0; }
  .ttd .qr img { width: 80px; height: 80px; }
  .ttd .qr div { font-size: 7.5px; word-break: break-all; }
</style></head>
<body>
${watermark}
<table class="halaman">
<thead><tr><td>${kepala}</td></tr></thead>
<tbody><tr><td>
<h1>Laporan Hasil Belajar</h1>
${bagianUtama}
<div class="ttd">
  <div class="baris">
    <div class="kol">Mengetahui:<br>Orang Tua/Wali,<br><span class="garis"></span>(................................)</div>
    <div class="kol">Medan, ${esc(d.ttd.tanggal)}<br>Wali Kelas,<br><span class="garis"></span><b class="nama">${esc(d.catatan.wali_kelas) || '(................)'}</b></div>
  </div>
  <div class="kepsek">Mengetahui:<br>Kepala Sekolah,
    <div class="qr"><img alt="QR verifikasi" src="${esc(d.ttd.qr_data_url)}"><div>Ditandatangani digital. Pindai untuk memeriksa keaslian rapor ini.<br>${esc(d.ttd.tautan)}</div></div>
    <b class="nama">${esc(d.ttd.penyetuju) || '(................)'}</b>
  </div>
</div>
</td></tr></tbody></table>
</body></html>`;
}
