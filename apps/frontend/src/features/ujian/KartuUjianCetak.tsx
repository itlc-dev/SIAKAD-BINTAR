import type { KartuUjian } from '@siakad/shared-types';
import { host } from '../../app/host';
import { NAMA_UNIT } from '../../lib/enums';
import { namaJenisUjian } from './ujian';

const LOGO = `${import.meta.env.BASE_URL}logo-bintar.png`;

/** Tahun pelajaran dari tanggal mulai ujian: Juli s.d. Desember = tahun ini/tahun depan, Januari s.d. Juni = tahun lalu/tahun ini. */
function tahunPelajaran(iso: string): string | null {
  const m = /^(\d{4})-(\d{2})/.exec(iso);
  if (!m) return null;
  const tahun = Number(m[1]);
  return Number(m[2]) >= 7 ? `${tahun}/${tahun + 1}` : `${tahun - 1}/${tahun}`;
}

/** Kartu 10 cm × 8 cm (rasio 5:4), ukuran sama di layar dan kertas. `@page` memaksa kertas cetak seukuran kartu. */
const CSS = `
.kartu-ujian { width: 100mm; height: 80mm; box-sizing: border-box; background: #fff; color: #000; border: 1px solid #000;
  font-family: Calibri, Carlito, Arial, sans-serif; display: flex; flex-direction: column; overflow: hidden; }
.kartu-ujian .kop { display: flex; border-bottom: 0.4mm solid #000; height: 19mm; flex: none; }
.kartu-ujian .judul { flex: 1; text-align: center; display: flex; flex-direction: column; justify-content: center; padding: 0 2mm; line-height: 1.25; }
.kartu-ujian .judul .utama { font-size: 14pt; font-weight: 700; }
.kartu-ujian .judul .sub { font-size: 6.5pt; font-weight: 700; text-transform: uppercase; }
.kartu-ujian .judul .sekolah { font-size: 6pt; font-weight: 700; text-transform: uppercase; }
.kartu-ujian .logo { width: 22mm; border-left: 0.4mm solid #000; display: flex; align-items: center; justify-content: center; flex: none; }
.kartu-ujian .logo img { height: 16mm; width: auto; }
.kartu-ujian .isi { flex: 1; padding: 3mm 3mm 2mm; display: flex; flex-direction: column; }
.kartu-ujian table.data { width: 100%; border-collapse: collapse; }
.kartu-ujian table.data td { padding: 0.9mm 0; font-size: 11pt; font-weight: 700; vertical-align: top; }
.kartu-ujian table.data td.k { width: 42%; }
.kartu-ujian table.data td.t { width: 4mm; }
.kartu-ujian .bawah { display: flex; flex: 1; margin-top: 1mm; }
.kartu-ujian .bawah .kiri { width: 42%; font-size: 6pt; font-weight: 700; padding-right: 2mm; }
.kartu-ujian .bawah .ttd { flex: 1; font-size: 7pt; font-weight: 700; line-height: 1.3; padding-left: 4mm; }
.kartu-ujian .bawah .ttd .tgl { font-size: 9pt; }
.kartu-ujian .bawah .ttd .nama { display: block; margin-top: 7mm; border-top: 0.2mm solid #000; width: 48mm; }
@page { size: 100mm 80mm; margin: 0; }
@media print {
  body * { visibility: hidden; }
  .kartu-ujian, .kartu-ujian * { visibility: visible; }
  .kartu-ujian { position: fixed; left: 0; top: 0; border: 0; }
}
`;

/**
 * Isi kartu ujian siap cetak (ADM-38, SO-04), 10 cm × 8 cm mengikuti contoh kartu sekolah: judul dan logo di kop, lalu nomor peserta,
 * nama, kelas/ruang, tanda tangan kepala sekolah. Dicetak lewat `window.print()`. Kartu sementara (dispensasi) diberi tanda dan batas waktunya.
 */
export function KartuUjianCetak({ data }: { data: KartuUjian }) {
  const unit = host.jenjang ? NAMA_UNIT[host.jenjang] : 'Yayasan';
  const sementara = data.kartu.jenis_desain_kartu === 'KARTU_SEMENTARA';
  const tp = tahunPelajaran(data.periode.tgl_mulai);
  const ruang = data.peserta.ruang ? data.peserta.ruang.nama_ruangan : null;
  const kelasRuang = [data.siswa.nama_rombel, ruang].filter(Boolean).join(' / ') || '-';
  const tanggal = new Date().toLocaleDateString('id-ID', { day: '2-digit', month: 'long', year: 'numeric' });
  return (
    <div className="kartu-ujian">
      <style>{CSS}</style>
      <div className="kop">
        <div className="judul">
          <div className="utama">KARTU PESERTA</div>
          <div className="sub">{namaJenisUjian(data.periode.jenis_ujian)}</div>
          <div className="sekolah">{unit} Swasta Bina Taruna Medan{tp ? ` T.P. ${tp}` : ''}</div>
        </div>
        <div className="logo"><img src={LOGO} alt="Logo Yaspend Bina Taruna Jaya" /></div>
      </div>
      <div className="isi">
        <table className="data">
          <tbody>
            <tr><td className="k">No. Peserta</td><td className="t">:</td><td>{data.peserta.no_peserta}</td></tr>
            <tr><td className="k">Nama</td><td className="t">:</td><td>{data.siswa.nama_lengkap.toUpperCase()}</td></tr>
            <tr><td className="k">Kelas / Ruang</td><td className="t">:</td><td>{kelasRuang}</td></tr>
            <tr><td className="k">No. Kursi</td><td className="t">:</td><td>{data.peserta.no_kursi ?? '-'}</td></tr>
          </tbody>
        </table>
        <div className="bawah">
          <div className="kiri">
            {sementara && (
              <>
                KARTU SEMENTARA
                {data.kartu.batas_waktu_sementara && <><br />Berlaku sampai {new Date(data.kartu.batas_waktu_sementara).toLocaleString('id-ID')}</>}
              </>
            )}
          </div>
          <div className="ttd">
            <div className="tgl">Medan, {tanggal}</div>
            <div>Kepala Sekolah</div>
            <div>{unit} Swasta Bina Taruna Medan</div>
            <span className="nama" />
          </div>
        </div>
      </div>
    </div>
  );
}
