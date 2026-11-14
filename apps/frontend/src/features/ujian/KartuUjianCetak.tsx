import { CBadge, CTable } from '@coreui/react';
import type { KartuUjian } from '@siakad/shared-types';
import { host } from '../../app/host';
import { NAMA_UNIT } from '../../lib/enums';
import { tanggalIndonesia } from '../../lib/format';
import { namaJenisUjian } from './ujian';

/**
 * Isi kartu ujian siap cetak (ADM-38, SO-04): unit, jenis ujian, identitas siswa, nomor peserta, ruang, kursi, dan jadwal. Dicetak lewat
 * `window.print()` browser. Kartu sementara (dispensasi) diberi tanda dan batas waktunya.
 */
export function KartuUjianCetak({ data }: { data: KartuUjian }) {
  const unit = host.jenjang ? NAMA_UNIT[host.jenjang] : 'Yayasan';
  const sementara = data.kartu.jenis_desain_kartu === 'KARTU_SEMENTARA';
  return (
    <div className="border rounded p-3 bg-body" style={{ maxWidth: 720 }}>
      <div className="d-flex justify-content-between align-items-start mb-2">
        <div>
          <div className="fw-bold">{unit}</div>
          <div>Kartu Peserta {namaJenisUjian(data.periode.jenis_ujian)}</div>
          <div className="small text-body-secondary">{tanggalIndonesia(data.periode.tgl_mulai)} s.d. {tanggalIndonesia(data.periode.tgl_selesai)}</div>
        </div>
        {sementara && <CBadge color="warning">KARTU SEMENTARA</CBadge>}
      </div>
      <CTable small borderless className="mb-2">
        <tbody>
          <tr><td style={{ width: 160 }}>Nama</td><td className="fw-semibold">{data.siswa.nama_lengkap}</td></tr>
          <tr><td>NIS / NISN</td><td>{data.siswa.nis ?? '-'} / {data.siswa.nisn ?? '-'}</td></tr>
          <tr><td>Rombel</td><td>{data.siswa.nama_rombel ?? '-'}</td></tr>
          <tr><td>Nomor peserta</td><td className="fw-bold fs-5">{data.peserta.no_peserta}</td></tr>
          <tr><td>Ruang ujian</td><td>{data.peserta.ruang ? `${data.peserta.ruang.nama_ruangan} (${data.peserta.ruang.kode_ruangan})${data.peserta.ruang.lantai ? `, lantai ${data.peserta.ruang.lantai}` : ''}` : '-'}</td></tr>
          <tr><td>Nomor kursi</td><td>{data.peserta.no_kursi ?? '-'}</td></tr>
        </tbody>
      </CTable>
      {sementara && data.kartu.batas_waktu_sementara && (
        <p className="small text-warning">Kartu sementara berlaku sampai {new Date(data.kartu.batas_waktu_sementara).toLocaleString('id-ID')}.</p>
      )}
      <div className="fw-semibold mb-1">Jadwal ujian</div>
      {data.jadwal.length === 0 ? <p className="small text-body-secondary mb-0">Jadwal belum tersedia.</p> : (
        <CTable small bordered className="mb-0">
          <thead><tr><th>Tanggal</th><th>Sesi</th><th>Jam</th><th>Mata pelajaran</th></tr></thead>
          <tbody>
            {data.jadwal.map((j) => (
              <tr key={`${j.tanggal}-${j.no_sesi}`}><td>{tanggalIndonesia(j.tanggal)}</td><td>{j.no_sesi}</td><td>{j.jam_mulai}-{j.jam_selesai}</td><td>{j.mata_pelajaran}</td></tr>
            ))}
          </tbody>
        </CTable>
      )}
    </div>
  );
}
