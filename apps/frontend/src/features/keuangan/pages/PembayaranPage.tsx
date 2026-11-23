import {
  CAlert, CBadge, CButton, CCard, CCardBody, CCardHeader, CFormCheck, CFormInput, CFormLabel, CFormSelect, CListGroup, CListGroupItem, CModal,
  CModalBody, CModalFooter, CModalHeader, CModalTitle, CSpinner, CTable,
} from '@coreui/react';
import { METODE_PEMBAYARAN_LIST, type BayarHasil, type KwitansiPembayaran, type MetodePembayaran, type SiswaKasir } from '@siakad/shared-types';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { host } from '../../../app/host';
import { tanggalIndonesia } from '../../../lib/format';
import { ApiError } from '../../../lib/api-client';
import { buatPenyimpanKey } from '../../../lib/idempotency';
import { ambilKwitansi, bayarTagihan, cariSiswaKasir, daftarTagihan, shiftAktif } from '../api';
import { ModalKwitansiCetak } from '../KwitansiCetak';
import { namaBulan, rupiah, tagihanBisaDibayar, totalBayar, validasiBayar, type PilihanBayar } from '../keuangan';


/**
 * KSR-02 Pembayaran (F4-05 MVP, sprint Putaran 5). Cari siswa -> centang tagihan -> konfirmasi -> `POST /kasir/pembayaran` dengan
 * Idempotency-Key: satu key per percobaan; "Coba lagi" setelah jaringan putus mengirim ulang dengan key yang sama, jadi tidak ada
 * pembayaran ganda. Frontend tidak menghitung sisa tagihan baru: setelah sukses tagihan dimuat ulang dari server.
 */
export function PembayaranPage() {
  const jenjang = host.jenjang ?? 'YAYASAN';
  const qc = useQueryClient();
  const shift = useQuery({ queryKey: [jenjang, 'kasir', 'shift-aktif'], queryFn: shiftAktif });
  const [kata, setKata] = useState('');
  const [tunda, setTunda] = useState('');
  const [siswa, setSiswa] = useState<SiswaKasir | null>(null);
  const [pilih, setPilih] = useState<Record<string, string>>({});
  const [metode, setMetode] = useState<MetodePembayaran>('TUNAI');
  const [noRef, setNoRef] = useState('');
  const [konfirmasi, setKonfirmasi] = useState(false);
  // Salinan pilihan saat dialog dibuka (BUG-045): setPilih({}) di akhir pembayaran tidak mengosongkan isi dialog yang masih animasi tutup.
  const [dialog, setDialog] = useState<PilihanBayar[]>([]);
  const [kirim, setKirim] = useState<'diam' | 'proses' | 'belum-pasti'>('diam');
  const [galat, setGalat] = useState<string | null>(null);
  const [hasil, setHasil] = useState<BayarHasil | null>(null);
  const [kwitansi, setKwitansi] = useState<KwitansiPembayaran[] | null>(null);
  const [muatKwitansi, setMuatKwitansi] = useState(false);
  const penyimpan = useRef(buatPenyimpanKey());

  const bukaKwitansi = async (ids: string[]) => {
    setMuatKwitansi(true);
    setGalat(null);
    try {
      const daftar = await Promise.all(ids.map((id) => ambilKwitansi(id).then((r) => r.data)));
      setKwitansi(daftar);
    } catch (e) {
      setGalat(e instanceof ApiError ? e.message : 'Gagal memuat data kwitansi');
    } finally {
      setMuatKwitansi(false);
    }
  };

  useEffect(() => {
    const t = setTimeout(() => setTunda(kata.trim()), 300);
    return () => clearTimeout(t);
  }, [kata]);

  const cari = useQuery({ queryKey: [jenjang, 'kasir', 'siswa', tunda], queryFn: () => cariSiswaKasir(tunda), enabled: tunda.length >= 2 && !siswa });
  const tagihan = useQuery({
    queryKey: [jenjang, 'kasir', 'tagihan', siswa?.id],
    queryFn: () => daftarTagihan({ id_siswa: siswa!.id, limit: 100 }),
    enabled: !!siswa,
  });
  const bisaDibayar = useMemo(() => tagihanBisaDibayar(tagihan.data?.data ?? []), [tagihan.data]);

  const pilihan: PilihanBayar[] = bisaDibayar
    .filter((t) => pilih[t.id] !== undefined)
    .map((t) => ({ id_tagihan: t.id, sisa: t.sisa_tagihan, nominal: Number(pilih[t.id]) }));
  const salahKlien = validasiBayar(pilihan) ?? (metode !== 'TUNAI' && !noRef.trim() ? 'No. referensi wajib untuk metode non-tunai' : null);

  const kirimBayar = async () => {
    if (!shift.data?.data) return;
    setKirim('proses');
    setGalat(null);
    try {
      const r = await bayarTagihan({
        id_shift_kasir: shift.data.data.id,
        items: pilihan.map((p) => ({ id_tagihan: p.id_tagihan, nominal: p.nominal })),
        metode_pembayaran: metode,
        no_referensi: noRef.trim() || undefined,
      }, penyimpan.current.ambil());
      penyimpan.current.ganti();
      setHasil(r.data);
      setKonfirmasi(false);
      setKirim('diam');
      setPilih({});
      await qc.invalidateQueries({ queryKey: [jenjang, 'kasir'] });
    } catch (e) {
      if (e instanceof ApiError) {
        // Galat bisnis: key diganti supaya percobaan berikutnya (setelah data dimuat ulang) tidak memutar ulang galat yang sama.
        penyimpan.current.ganti();
        setGalat(e.message);
        setKirim('diam');
        setKonfirmasi(false);
        await qc.invalidateQueries({ queryKey: [jenjang, 'kasir'] });
      } else {
        setKirim('belum-pasti'); // jaringan putus/timeout: key dipertahankan untuk "Coba lagi"
      }
    }
  };

  if (shift.isLoading) return <CSpinner size="sm" />;
  if (shift.isSuccess && !shift.data.data) {
    return <CAlert color="warning">Belum ada shift yang dibuka. <Link to="/kasir">Buka shift dulu</Link> sebelum menerima pembayaran.</CAlert>;
  }

  return (
    <>
      <div className="d-print-none">
      <h4 className="mb-3">Pembayaran</h4>
      {galat && <CAlert color="danger" dismissible onClose={() => setGalat(null)}>{galat}</CAlert>}

      {hasil && (
        <CCard className="mb-3 border-success">
          <CCardHeader className="d-flex justify-content-between align-items-center">
            <span>Pembayaran diterima: {rupiah(hasil.total)}</span>
            <CButton size="sm" color="primary" disabled={muatKwitansi} onClick={() => void bukaKwitansi(hasil.pembayaran.map((p) => p.id))}>
              {muatKwitansi ? 'Memuat kwitansi…' : 'Cetak Kwitansi'}
            </CButton>
          </CCardHeader>
          <CCardBody>
            <CTable small className="mb-0">
              <thead><tr><th>No. kwitansi</th><th>Siswa</th><th>Bulan</th><th className="text-end">Nominal</th><th /></tr></thead>
              <tbody>{hasil.pembayaran.map((p) => (
                <tr key={p.id}>
                  <td>{p.no_kwitansi}</td><td>{p.nama_siswa}</td><td>{namaBulan(p.bulan)}</td><td className="text-end">{rupiah(p.nominal_bayar)}</td>
                  <td className="text-end"><CButton size="sm" color="secondary" variant="ghost" disabled={muatKwitansi} onClick={() => void bukaKwitansi([p.id])}>Cetak</CButton></td>
                </tr>
              ))}</tbody>
            </CTable>
          </CCardBody>
        </CCard>
      )}

      <CCard className="mb-3">
        <CCardHeader>1. Siswa</CCardHeader>
        <CCardBody>
          {siswa ? (
            <div className="d-flex justify-content-between align-items-center flex-wrap gap-2">
              <div>
                <div className="fw-semibold">{siswa.nama_lengkap}</div>
                <div className="small text-body-secondary">NIS {siswa.nis ?? '-'} · NISN {siswa.nisn ?? '-'} · {siswa.nama_rombel ?? 'tanpa rombel'}</div>
              </div>
              <div className="d-flex gap-2">
                {siswa.total_tunggakan > 0 && (
                  <Link className="btn btn-sm btn-outline-warning" to={`/kasir/dispensasi?id_siswa=${siswa.id}`}>Beri dispensasi kartu</Link>
                )}
                <CButton size="sm" color="secondary" variant="outline" onClick={() => { setSiswa(null); setPilih({}); setHasil(null); }}>Ganti siswa</CButton>
              </div>
            </div>
          ) : (
            <>
              <CFormInput placeholder="Cari nama, NIS, atau NISN (minimal 2 huruf)" value={kata} onChange={(e) => setKata(e.target.value)} />
              {cari.isFetching && <CSpinner size="sm" className="mt-2" />}
              {cari.data && (
                <CListGroup className="mt-2">
                  {cari.data.data.length === 0 && <CListGroupItem className="text-body-secondary">Tidak ditemukan</CListGroupItem>}
                  {cari.data.data.map((s) => (
                    <CListGroupItem key={s.id} as="button" className="d-flex justify-content-between" onClick={() => { setSiswa(s); setHasil(null); }}>
                      <span>{s.nama_lengkap} <span className="small text-body-secondary">({s.nis ?? '-'} · {s.nama_rombel ?? '-'})</span></span>
                      {s.total_tunggakan > 0 && <CBadge color="danger">Tunggakan {rupiah(s.total_tunggakan)}</CBadge>}
                    </CListGroupItem>
                  ))}
                </CListGroup>
              )}
            </>
          )}
        </CCardBody>
      </CCard>

      {siswa && (
        <CCard className="mb-3">
          <CCardHeader>2. Tagihan</CCardHeader>
          <CCardBody>
            {tagihan.isLoading && <CSpinner size="sm" />}
            {tagihan.isSuccess && bisaDibayar.length === 0 && <CAlert color="success" className="mb-0">Tidak ada tagihan yang perlu dibayar.</CAlert>}
            {bisaDibayar.length > 0 && (
              <CTable small responsive>
                <thead><tr><th /><th>Jenis</th><th>Bulan</th><th>Jatuh tempo</th><th className="text-end">Total</th><th className="text-end">Dibayar</th><th className="text-end">Sisa</th><th style={{ width: 160 }}>Bayar</th></tr></thead>
                <tbody>
                  {bisaDibayar.map((t) => (
                    <tr key={t.id}>
                      <td><CFormCheck checked={pilih[t.id] !== undefined} aria-label={`Pilih ${namaBulan(t.bulan)}`}
                        onChange={(e) => setPilih((p) => { const b = { ...p }; if (e.target.checked) b[t.id] = String(t.sisa_tagihan); else delete b[t.id]; return b; })} /></td>
                      <td>{t.jenis_tagihan}</td>
                      <td>{namaBulan(t.bulan)}</td>
                      <td>{tanggalIndonesia(t.tgl_jatuh_tempo)} {t.terlambat && <CBadge color="danger">Lewat</CBadge>}</td>
                      <td className="text-end">{rupiah(t.total_tagihan)}</td>
                      <td className="text-end">{rupiah(t.total_dibayar)}</td>
                      <td className="text-end">{rupiah(t.sisa_tagihan)}</td>
                      <td><CFormInput size="sm" type="number" min={1} max={t.sisa_tagihan} disabled={pilih[t.id] === undefined} value={pilih[t.id] ?? ''}
                        onChange={(e) => setPilih((p) => ({ ...p, [t.id]: e.target.value }))} /></td>
                    </tr>
                  ))}
                </tbody>
              </CTable>
            )}
            {bisaDibayar.length > 0 && (
              <div className="d-flex flex-wrap gap-3 align-items-end">
                <div>
                  <CFormLabel htmlFor="metode">3. Metode</CFormLabel>
                  <CFormSelect id="metode" value={metode} onChange={(e) => setMetode(e.target.value as MetodePembayaran)}>
                    {METODE_PEMBAYARAN_LIST.map((m) => <option key={m} value={m}>{m}</option>)}
                  </CFormSelect>
                </div>
                {metode !== 'TUNAI' && (
                  <div><CFormLabel htmlFor="noref">No. referensi</CFormLabel><CFormInput id="noref" value={noRef} onChange={(e) => setNoRef(e.target.value)} /></div>
                )}
                <div className="ms-auto text-end">
                  <div className="small text-body-secondary">Total dibayar</div>
                  <div className="fs-5 fw-semibold">{rupiah(totalBayar(pilihan))}</div>
                </div>
                <CButton color="primary" disabled={!!salahKlien} onClick={() => { setDialog(pilihan); setKonfirmasi(true); }}>Bayar</CButton>
              </div>
            )}
            {pilihan.length > 0 && salahKlien && <div className="small text-danger mt-2">{salahKlien}</div>}
          </CCardBody>
        </CCard>
      )}

      <CModal visible={konfirmasi} onClose={() => kirim !== 'proses' && setKonfirmasi(false)} alignment="center" backdrop="static">
        <CModalHeader closeButton={kirim !== 'proses'}><CModalTitle>Konfirmasi Pembayaran</CModalTitle></CModalHeader>
        <CModalBody>
          <p className="mb-2">{siswa?.nama_lengkap} · {metode}</p>
          <ul className="mb-2">{dialog.map((p) => {
            const t = bisaDibayar.find((x) => x.id === p.id_tagihan);
            return <li key={p.id_tagihan}>{namaBulan(t?.bulan ?? null)}: {rupiah(p.nominal)}</li>;
          })}</ul>
          <p className="fw-semibold">Total {rupiah(totalBayar(dialog))}</p>
          <p className="small text-body-secondary mb-0">Pembayaran yang sudah diterima tidak bisa dibatalkan.</p>
          {kirim === 'belum-pasti' && <CAlert color="warning" className="mt-2 mb-0">Status pembayaran belum pasti (jaringan terputus). Tekan "Coba lagi": permintaan dikirim ulang dengan kunci yang sama sehingga tidak tercatat dua kali.</CAlert>}
        </CModalBody>
        <CModalFooter>
          {kirim !== 'belum-pasti' && <CButton color="secondary" variant="outline" disabled={kirim === 'proses'} onClick={() => setKonfirmasi(false)}>Batal</CButton>}
          <CButton color="primary" disabled={kirim === 'proses'} onClick={() => void kirimBayar()}>
            {kirim === 'proses' ? <CSpinner size="sm" /> : kirim === 'belum-pasti' ? 'Coba lagi' : 'Terima Pembayaran'}
          </CButton>
        </CModalFooter>
      </CModal>
      </div>
      <ModalKwitansiCetak items={kwitansi} onClose={() => setKwitansi(null)} />
    </>
  );
}
