import { CButton, CModal, CModalBody, CModalFooter, CModalHeader, CModalTitle } from '@coreui/react';
import type { KwitansiPembayaran } from '@siakad/shared-types';
import { CSS_KWITANSI, namaBulan, rupiah, terbilangRupiah } from './keuangan';

const LOGO = `${import.meta.env.BASE_URL}logo-bintar.png`;

function tanggalJamWib(iso: string): string {
  return new Date(iso).toLocaleString('id-ID', { dateStyle: 'long', timeStyle: 'short', timeZone: 'Asia/Jakarta' });
}

function tanggalWib(iso: string): string {
  return new Date(iso).toLocaleDateString('id-ID', { day: '2-digit', month: 'long', year: 'numeric', timeZone: 'Asia/Jakarta' });
}

/**
 * Template cetak kwitansi pembayaran 1 halaman (BUG-073). Menerima satu atau beberapa baris `KwitansiPembayaran` dari
 * transaksi yang sama (mis. bayar beberapa bulan sekaligus), menampilkan kop sekolah, identitas siswa, rincian item yang
 * dibayar, total angka + terbilang, dan kolom tanda tangan kasir.
 */
export function KwitansiCetak({ items }: { items: KwitansiPembayaran[] }) {
  const pertama = items[0];
  if (!pertama) return null;
  const total = items.reduce((a, x) => a + x.nominal_bayar, 0);
  const daftarNo = items.map((x) => x.no_kwitansi).join(', ');
  const noRef = items.find((x) => x.no_referensi)?.no_referensi ?? null;
  const catatan = items.find((x) => x.catatan)?.catatan ?? null;

  return (
    <div className="kwitansi-cetak">
      <div className="kop">
        <img src={LOGO} alt="Logo Yaspend Bina Taruna Jaya" />
        <div>
          <div className="nama-yayasan">{pertama.sekolah.nama_yayasan}</div>
          <div className="nama-unit">{pertama.sekolah.nama_unit}</div>
          {pertama.sekolah.alamat && <div className="alamat">{pertama.sekolah.alamat}</div>}
        </div>
      </div>

      <div className="judul-bar">
        <div className="judul">Kwitansi Pembayaran</div>
        <div style={{ fontSize: '9pt' }}>No: <strong>{daftarNo}</strong></div>
      </div>

      <div className="meta">
        <div><strong>Nama Siswa:</strong> {pertama.siswa.nama_lengkap}</div>
        <div><strong>Tanggal Bayar:</strong> {tanggalJamWib(pertama.created_at)} WIB</div>
        <div><strong>NIS / NISN:</strong> {pertama.siswa.nis ?? '-'} / {pertama.siswa.nisn ?? '-'}</div>
        <div><strong>Metode:</strong> {pertama.metode_pembayaran}{noRef ? ` (Ref: ${noRef})` : ''}</div>
        <div><strong>Rombel:</strong> {pertama.siswa.nama_rombel ?? '-'}</div>
        <div><strong>Semester:</strong> {pertama.tagihan.nama_semester}</div>
      </div>

      <table className="rincian">
        <thead>
          <tr>
            <th style={{ width: '8%' }}>No</th>
            <th>No. Kwitansi</th>
            <th>Uraian Tagihan</th>
            <th>Bulan</th>
            <th className="angka">Dibayar</th>
            <th className="angka">Sisa Tagihan</th>
          </tr>
        </thead>
        <tbody>
          {items.map((item, idx) => (
            <tr key={item.id}>
              <td>{idx + 1}</td>
              <td>{item.no_kwitansi}</td>
              <td>{item.tagihan.jenis_tagihan}</td>
              <td>{namaBulan(item.tagihan.bulan)}</td>
              <td className="angka">{rupiah(item.nominal_bayar)}</td>
              <td className="angka">{item.tagihan.sisa_tagihan === 0 ? 'Lunas' : rupiah(item.tagihan.sisa_tagihan)}</td>
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr>
            <th colSpan={4} className="angka">Total Diterima</th>
            <th className="angka">{rupiah(total)}</th>
            <th />
          </tr>
        </tfoot>
      </table>

      <div className="terbilang">
        <strong>Terbilang:</strong> {terbilangRupiah(total)}
      </div>

      {catatan && <div style={{ fontSize: '9pt', marginBottom: '4mm' }}><strong>Catatan:</strong> {catatan}</div>}

      <div className="tanda-tangan">
        <div className="kolom">
          <div>Penyetor / Orang Tua,</div>
          <div className="ruang-ttd" />
          <div className="garis">( ................................ )</div>
        </div>
        {pertama.verifikasi?.qr_data_url && (
          <div className="qr-verifikasi">
            <img src={pertama.verifikasi.qr_data_url} alt="QR Verifikasi Kwitansi" />
            <div>Pindai untuk verifikasi</div>
          </div>
        )}
        <div className="kolom">
          <div>Medan, {tanggalWib(pertama.created_at)}</div>
          <div>Petugas Kasir,</div>
          <div className="ruang-ttd" />
          <div className="garis">{pertama.petugas.nama_lengkap}</div>
        </div>
      </div>
    </div>
  );
}

/**
 * Pratinjau modal + area cetak terisolasi untuk kwitansi (BUG-073). Di layar tampil dalam modal; saat `window.print()`,
 * modal dan seluruh halaman disembunyikan dan hanya blok `.d-print-block` teratas yang dicetak dalam 1 halaman.
 */
export function ModalKwitansiCetak({ items, onClose }: { items: KwitansiPembayaran[] | null; onClose: () => void }) {
  if (!items || items.length === 0) return null;
  return (
    <>
      <style>{CSS_KWITANSI}</style>
      <div className="d-none d-print-block">
        <KwitansiCetak items={items} />
      </div>
      <CModal visible onClose={onClose} size="lg" scrollable className="d-print-none">
        <CModalHeader><CModalTitle>Pratinjau Kwitansi Pembayaran</CModalTitle></CModalHeader>
        <CModalBody>
          <KwitansiCetak items={items} />
        </CModalBody>
        <CModalFooter>
          <CButton color="secondary" variant="outline" onClick={onClose}>Tutup</CButton>
          <CButton color="primary" onClick={() => window.print()}>Cetak Kwitansi</CButton>
        </CModalFooter>
      </CModal>
    </>
  );
}
