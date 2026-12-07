import { host } from '../../app/host';
import { NAMA_UNIT } from '../../lib/enums';
import { useSesi } from '../../features/auth/sesi';

const LOGO = `${import.meta.env.BASE_URL}logo-bintar.png`;

function waktuCetakWib(): string {
  return new Date().toLocaleString('id-ID', {
    day: '2-digit',
    month: 'long',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    timeZone: 'Asia/Jakarta',
  });
}

/**
 * Kop cetak formal khusus mode print (`d-none d-print-block`) untuk laporan keuangan unit & yayasan.
 * Memakai gaya hitam-putih klasik selaras dengan template cetak SIAKAD (`KwitansiCetak`, `KartuUjianCetak`).
 */
export function KopLaporanCetak({
  judul,
  periode,
  yayasan = false,
}: {
  judul: string;
  periode: string;
  yayasan?: boolean;
}) {
  const me = useSesi((s) => s.me);
  const unit = host.jenjang ? NAMA_UNIT[host.jenjang] : 'Yayasan';
  const namaInstansi = yayasan || !host.jenjang
    ? 'YAYASAN PENDIDIKAN BINA TARUNA JAYA MEDAN'
    : `${unit.toUpperCase()} SWASTA BINA TARUNA MEDAN`;

  return (
    <div className="d-none d-print-block kop-laporan-cetak mb-3 pb-2 border-bottom border-2 border-dark text-dark">
      <div className="d-flex align-items-center justify-content-between gap-3">
        <div className="d-flex align-items-center gap-3">
          <img src={LOGO} alt="Logo Bina Taruna" style={{ height: 48, width: 'auto' }} />
          <div>
            <div style={{ fontSize: '8.5pt', fontWeight: 600, letterSpacing: '0.4px' }}>
              YAYASAN PENDIDIKAN BINA TARUNA JAYA
            </div>
            <div style={{ fontSize: '11.5pt', fontWeight: 700 }}>{namaInstansi}</div>
            <div style={{ fontSize: '10pt', fontWeight: 700, marginTop: 2 }}>{judul}</div>
          </div>
        </div>
        <div className="text-end" style={{ fontSize: '8pt', lineHeight: 1.45 }}>
          <div><strong>Periode:</strong> {periode}</div>
          <div><strong>Dicetak:</strong> {waktuCetakWib()} WIB</div>
          {me?.nama_lengkap && <div><strong>Petugas:</strong> {me.nama_lengkap}</div>}
        </div>
      </div>
    </div>
  );
}

/** Blok tanda tangan cetak khusus laporan keuangan (`d-none d-print-block`). */
export function TandaTanganLaporanCetak({ jabatan = 'Bendahara / Kepala Sekolah' }: { jabatan?: string }) {
  const me = useSesi((s) => s.me);
  return (
    <div className="d-none d-print-block tanda-tangan-cetak mt-4 text-dark" style={{ fontSize: '8.5pt' }}>
      <div className="d-flex justify-content-end">
        <div className="text-center" style={{ minWidth: 210 }}>
          <div>Medan, {new Date().toLocaleDateString('id-ID', { day: '2-digit', month: 'long', year: 'numeric', timeZone: 'Asia/Jakarta' })}</div>
          <div>{jabatan}</div>
          <div style={{ height: 52 }} />
          <div className="border-top border-dark pt-1 fw-semibold">{me?.nama_lengkap ?? '( ........................................ )'}</div>
        </div>
      </div>
    </div>
  );
}
