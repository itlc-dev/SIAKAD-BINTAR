/**
 * HTML rapor yang dirender pdf-worker menjadi PDF (API_AND_DB_LOGIC.md §4.3 langkah 2). Fungsi murni: tidak membaca database dan tidak
 * membuat QR; pemanggil (RaporService) menyiapkan data dan QR (data URL). Semua teks dari database di-escape supaya isi rapor tidak
 * bisa menyisipkan markup ke halaman yang dirender Chromium.
 */
export interface MapelRaporPdf {
  nama: string;
  nilai: number | null;
  predikat: string | null;
  deskripsi: string | null;
}

export interface DataRaporPdf {
  sekolah: string;
  jenjang: string;
  siswa: { nama_lengkap: string; nisn: string | null; nis: string; kelas: string; semester: string; tahun_ajaran: string };
  mapel: MapelRaporPdf[];
  catatan: { catatan_wali_kelas: string | null; sakit: number; izin: number; alpha: number; keputusan: string | null; wali_kelas: string | null };
  ttd: { penyetuju: string | null; tanggal: string; qr_data_url: string; tautan: string };
}

const PETA_ESCAPE: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
export const esc = (v: string | number | null | undefined): string => String(v ?? '').replace(/[&<>"']/g, (c) => PETA_ESCAPE[c]!);

/** Deskripsi dua kalimat dipisah baris baru di database (fn_kalimat); di HTML menjadi `<br>`. */
const paragraf = (t: string | null) => (t ? esc(t).replace(/\r?\n/g, '<br>') : '-');
const angka = (n: number | null) => (n === null ? '-' : n.toFixed(2).replace('.', ','));

export function bangunHtmlRapor(d: DataRaporPdf): string {
  const baris = d.mapel
    .map(
      (m, i) =>
        `<tr><td class="c">${i + 1}</td><td>${esc(m.nama)}</td><td class="c">${angka(m.nilai)}</td><td class="c">${esc(m.predikat) || '-'}</td><td>${paragraf(m.deskripsi)}</td></tr>`,
    )
    .join('');
  return `<!doctype html>
<html lang="id"><head><meta charset="utf-8"><title>Rapor ${esc(d.siswa.nama_lengkap)}</title>
<style>
  @page { size: A4; margin: 16mm 14mm; }
  * { box-sizing: border-box; }
  body { font: 11px/1.45 "Times New Roman", serif; color: #111; }
  h1 { font-size: 15px; text-align: center; margin: 0 0 2px; text-transform: uppercase; }
  .sub { text-align: center; margin-bottom: 10px; }
  table { width: 100%; border-collapse: collapse; }
  .id td { padding: 1px 4px; border: 0; }
  .nilai th, .nilai td { border: 1px solid #333; padding: 3px 5px; vertical-align: top; }
  .nilai th { background: #eee; }
  .c { text-align: center; white-space: nowrap; }
  h2 { font-size: 12px; margin: 12px 0 3px; }
  .kotak { border: 1px solid #333; padding: 5px 7px; min-height: 28px; }
  .ttd { margin-top: 18px; display: flex; justify-content: space-between; align-items: flex-end; }
  .ttd .qr img { width: 92px; height: 92px; }
  .ttd .qr div { font-size: 8px; word-break: break-all; max-width: 210px; }
</style></head>
<body>
<h1>Laporan Hasil Belajar</h1>
<div class="sub">${esc(d.sekolah)} · ${esc(d.jenjang)} · ${esc(d.siswa.semester)} ${esc(d.siswa.tahun_ajaran)}</div>
<table class="id">
  <tr><td>Nama</td><td>: ${esc(d.siswa.nama_lengkap)}</td><td>Kelas</td><td>: ${esc(d.siswa.kelas)}</td></tr>
  <tr><td>NISN / NIS</td><td>: ${esc(d.siswa.nisn) || '-'} / ${esc(d.siswa.nis)}</td><td>Semester</td><td>: ${esc(d.siswa.semester)}</td></tr>
</table>
<h2>A. Nilai Akademik</h2>
<table class="nilai"><thead><tr><th>No</th><th>Mata Pelajaran</th><th>Nilai Akhir</th><th>Predikat</th><th>Capaian Kompetensi</th></tr></thead>
<tbody>${baris || '<tr><td colspan="5" class="c">Belum ada nilai</td></tr>'}</tbody></table>
<h2>B. Ketidakhadiran</h2>
<table class="nilai"><tr><td>Sakit</td><td class="c">${d.catatan.sakit} hari</td><td>Izin</td><td class="c">${d.catatan.izin} hari</td><td>Tanpa keterangan</td><td class="c">${d.catatan.alpha} hari</td></tr></table>
<h2>C. Catatan Wali Kelas</h2>
<div class="kotak">${paragraf(d.catatan.catatan_wali_kelas)}</div>
${d.catatan.keputusan ? `<h2>D. Keputusan</h2><div class="kotak">${esc(d.catatan.keputusan)}</div>` : ''}
<div class="ttd">
  <div>Wali Kelas,<br><br><br><br>${esc(d.catatan.wali_kelas) || '(................)'}</div>
  <div class="qr"><img alt="QR verifikasi" src="${esc(d.ttd.qr_data_url)}"><div>Pindai untuk memeriksa keaslian rapor ini.<br>${esc(d.ttd.tautan)}</div></div>
  <div>Kepala Sekolah,<br>(ditandatangani digital ${esc(d.ttd.tanggal)})<br><br><br>${esc(d.ttd.penyetuju) || '(................)'}</div>
</div>
</body></html>`;
}
