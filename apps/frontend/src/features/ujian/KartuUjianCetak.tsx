import type { KartuUjian } from '@siakad/shared-types';
import { host } from '../../app/host';
import { NAMA_UNIT } from '../../lib/enums';
import { bagiLembarKartu, CSS_KARTU_UJIAN, infoTemplateKartu } from './ujian';

const LOGO = `${import.meta.env.BASE_URL}logo-bintar.png`;

function IsiKartuUjian({ data, jamak = false }: { data: KartuUjian; jamak?: boolean }) {
  const unit = host.jenjang ? NAMA_UNIT[host.jenjang] : 'Yayasan';
  const sementara = data.kartu.jenis_desain_kartu === 'KARTU_SEMENTARA';
  // BUG-064: tahun pelajaran dari relasi semester (kode tahun ajaran), bukan tebakan dari tanggal; tanggal hanya cadangan.
  const dasar = infoTemplateKartu(data.periode.jenis_ujian, data.periode.tgl_mulai);
  const info = { ...dasar, tahunPelajaran: data.periode.tahun_ajaran ?? dasar.tahunPelajaran };
  const ruang = data.peserta.ruang ? data.peserta.ruang.nama_ruangan : null;
  const kelasRuang = [data.siswa.nama_rombel, ruang].filter(Boolean).join(' / ') || '-';
  const tanggal = new Date().toLocaleDateString('id-ID', { day: '2-digit', month: 'long', year: 'numeric' });
  const kelasKartu = ['kartu-ujian', jamak ? 'kartu-ujian-jamak' : '', info.adalahPas ? 'kartu-ujian-pas' : ''].filter(Boolean).join(' ');
  const barisPeriodePas = [info.labelSemester, info.tahunPelajaran ? `T.P. ${info.tahunPelajaran}` : null].filter(Boolean).join(' · ');
  return (
    <div className={kelasKartu}>
      <div className="kop">
        <div className="judul">
          <div className="utama">{info.judulUtama}</div>
          <div className="sub">{info.subJudul}</div>
          {info.adalahPas && barisPeriodePas && <div className="periode-pas">{barisPeriodePas}</div>}
          <div className="sekolah">
            {unit} Swasta Bina Taruna Medan{!info.adalahPas && info.tahunPelajaran ? ` T.P. ${info.tahunPelajaran}` : ''}
          </div>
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

/**
 * Isi kartu ujian tunggal siap cetak (ADM-38, SO-04), 10 cm × 8 cm (BUG-071).
 */
export function KartuUjianCetak({ data }: { data: KartuUjian }) {
  return (
    <>
      <style>{CSS_KARTU_UJIAN}</style>
      <IsiKartuUjian data={data} />
    </>
  );
}

/**
 * Cetak jamak kartu ujian 6 kartu (90 × 80 mm, 2 kolom × 3 baris) per halaman A4 (PRM-05).
 */
export function KartuUjianLembarJamak({ daftar }: { daftar: KartuUjian[] }) {
  const lembar = bagiLembarKartu(daftar);
  return (
    <div>
      <style>{CSS_KARTU_UJIAN}</style>
      {lembar.map((halaman, idx) => (
        <div key={halaman.map((k) => k.siswa.id).join(',') || idx} className="lembar-kartu-jamak">
          {halaman.map((k) => <IsiKartuUjian key={k.siswa.id} data={k} jamak />)}
        </div>
      ))}
    </div>
  );
}
