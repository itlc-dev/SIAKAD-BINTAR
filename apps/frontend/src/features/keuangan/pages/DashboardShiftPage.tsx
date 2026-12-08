import {
  CAlert, CButton, CCard, CCardBody, CCardHeader, CCol, CFormInput, CFormLabel, CFormTextarea, CModal, CModalBody, CModalFooter, CModalHeader,
  CModalTitle, CRow, CSpinner, CTable,
} from '@coreui/react';
import type { KwitansiPembayaran } from '@siakad/shared-types';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { host } from '../../../app/host';
import { useDialog } from '../../../components/ui/Dialogs';
import { ApiError } from '../../../lib/api-client';
import { ambilKwitansi, bukaShift, shiftAktif, tutupShift } from '../api';
import { ModalKwitansiCetak } from '../KwitansiCetak';
import { namaBulan, rupiah, selisihKas } from '../keuangan';

const pesanGalat = (e: unknown) => (e instanceof ApiError ? e.message : 'Terjadi kesalahan pada server');
const jam = (iso: string) => new Date(iso).toLocaleString('id-ID', { dateStyle: 'medium', timeStyle: 'short' });

/** KSR-01 Dashboard kasir & shift (F4-05 MVP, sprint Putaran 5). Satu shift BUKA per petugas; tutup shift merekonsiliasi uang fisik. */
export function DashboardShiftPage() {
  const kunci = [host.jenjang ?? 'YAYASAN', 'kasir', 'shift-aktif'];
  const qc = useQueryClient();
  const dialog = useDialog();
  const q = useQuery({ queryKey: kunci, queryFn: shiftAktif });
  const shift = q.data?.data ?? null;
  const [saldoAwal, setSaldoAwal] = useState('0');
  const [tutup, setTutup] = useState(false);
  const [saldoAkhir, setSaldoAkhir] = useState('');
  const [catatan, setCatatan] = useState('');
  const [kwitansi, setKwitansi] = useState<KwitansiPembayaran[] | null>(null);
  const [muatKwitansi, setMuatKwitansi] = useState(false);

  const bukaKwitansi = async (id: string) => {
    setMuatKwitansi(true);
    try {
      setKwitansi([(await ambilKwitansi(id)).data]);
    } catch (e) {
      dialog.gagal(pesanGalat(e));
    } finally {
      setMuatKwitansi(false);
    }
  };

  const buka = useMutation({
    mutationFn: () => bukaShift({ saldo_awal: Number(saldoAwal) || 0 }),
    onSuccess: async () => { dialog.sukses('Shift dibuka'); await qc.invalidateQueries({ queryKey: kunci }); },
    onError: (e) => dialog.gagal(pesanGalat(e)),
  });
  const selesai = useMutation({
    mutationFn: () => tutupShift(shift!.id, { saldo_akhir: Number(saldoAkhir), catatan_penutupan: catatan.trim() || undefined }),
    onSuccess: async () => { setTutup(false); dialog.sukses('Shift ditutup'); await qc.invalidateQueries({ queryKey: kunci }); },
    onError: (e) => dialog.gagal(pesanGalat(e)),
  });

  const selisih = shift && saldoAkhir !== '' ? selisihKas(shift.saldo_awal, shift.total_penerimaan, Number(saldoAkhir)) : 0;
  const ringkasMetode = shift
    ? shift.pembayaran_terbaru.reduce(
        (acc, p) => {
          if (p.metode_pembayaran === 'TUNAI') acc.tunai += p.nominal_bayar;
          else acc.nonTunai += p.nominal_bayar;
          return acc;
        },
        { tunai: 0, nonTunai: 0 },
      )
    : { tunai: 0, nonTunai: 0 };

  return (
    <>
      <div className="d-print-none">
      <h4 className="mb-3">Dashboard Kasir</h4>
      {q.isLoading && <CSpinner size="sm" />}
      {q.isError && <CAlert color="danger">{pesanGalat(q.error)}</CAlert>}

      {q.isSuccess && !shift && (
        <CCard className="mb-3" style={{ maxWidth: 480 }}>
          <CCardHeader>Belum ada shift yang dibuka</CCardHeader>
          <CCardBody>
            <p className="text-body-secondary">Buka shift sebelum menerima pembayaran.</p>
            <CFormLabel htmlFor="saldo-awal">Saldo awal kas (Rp)</CFormLabel>
            <CFormInput id="saldo-awal" type="number" min={0} value={saldoAwal} onChange={(e) => setSaldoAwal(e.target.value)} className="mb-1" />
            <div className="small text-body-secondary mb-3">Pratinjau: {rupiah(Number(saldoAwal) || 0)}</div>
            <CButton color="primary" disabled={buka.isPending} onClick={() => buka.mutate()}>Buka Shift</CButton>
          </CCardBody>
        </CCard>
      )}

      {shift && (
        <>
          <CRow className="g-3 mb-3">
            <CCol sm={6} lg={3}><CCard><CCardBody><div className="small text-body-secondary">Dibuka</div><div className="fw-semibold">{jam(shift.waktu_buka)}</div></CCardBody></CCard></CCol>
            <CCol sm={6} lg={3}><CCard><CCardBody><div className="small text-body-secondary">Saldo awal</div><div className="fw-semibold">{rupiah(shift.saldo_awal)}</div></CCardBody></CCard></CCol>
            <CCol sm={6} lg={3}><CCard><CCardBody><div className="small text-body-secondary">Total penerimaan</div><div className="fw-semibold">{rupiah(shift.total_penerimaan)}</div></CCardBody></CCard></CCol>
            <CCol sm={6} lg={3}><CCard><CCardBody><div className="small text-body-secondary">Transaksi</div><div className="fw-semibold">{shift.jumlah_transaksi}</div></CCardBody></CCard></CCol>
          </CRow>
          <div className="d-flex gap-2 mb-3">
            <Link to="/kasir/pembayaran" className="btn btn-primary">Terima Pembayaran</Link>
            <CButton color="secondary" variant="outline" onClick={() => { setSaldoAkhir(String(shift.saldo_awal + shift.total_penerimaan)); setCatatan(''); setTutup(true); }}>Tutup Shift</CButton>
          </div>
          <CCard>
            <CCardHeader>Transaksi shift ini</CCardHeader>
            <CCardBody>
              {shift.pembayaran_terbaru.length === 0 ? <p className="text-body-secondary mb-0">Belum ada pembayaran.</p> : (
                <CTable small responsive className="mb-0">
                  <thead><tr><th>Waktu</th><th>No. kwitansi</th><th>Siswa</th><th>Bulan</th><th className="text-end">Nominal</th><th>Metode</th><th /></tr></thead>
                  <tbody>
                    {shift.pembayaran_terbaru.map((p) => (
                      <tr key={p.id}>
                        <td>{jam(p.created_at)}</td><td>{p.no_kwitansi}</td><td>{p.nama_siswa}</td><td>{namaBulan(p.bulan)}</td>
                        <td className="text-end">{rupiah(p.nominal_bayar)}</td><td>{p.metode_pembayaran}</td>
                        <td className="text-end"><CButton size="sm" color="secondary" variant="ghost" disabled={muatKwitansi} onClick={() => void bukaKwitansi(p.id)}>Cetak</CButton></td>
                      </tr>
                    ))}
                  </tbody>
                </CTable>
              )}
            </CCardBody>
          </CCard>

          <CModal visible={tutup} onClose={() => setTutup(false)} alignment="center">
            <CModalHeader><CModalTitle>Tutup Shift</CModalTitle></CModalHeader>
            <CModalBody>
              <p className="mb-2">Saldo awal {rupiah(shift.saldo_awal)} + penerimaan {rupiah(shift.total_penerimaan)} = <strong>{rupiah(shift.saldo_awal + shift.total_penerimaan)}</strong></p>
              <div className="small text-body-secondary border rounded p-2 mb-3 bg-body-tertiary">
                Rincian transaksi tercatat ({shift.pembayaran_terbaru.length}{shift.jumlah_transaksi > shift.pembayaran_terbaru.length ? ` terbaru dari ${shift.jumlah_transaksi}` : ''}):
                {' '}<strong>Tunai {rupiah(ringkasMetode.tunai)}</strong> · <strong>Non-Tunai {rupiah(ringkasMetode.nonTunai)}</strong>
              </div>
              <CFormLabel htmlFor="saldo-akhir">Uang fisik dihitung (Rp)</CFormLabel>
              <CFormInput id="saldo-akhir" type="number" min={0} value={saldoAkhir} onChange={(e) => setSaldoAkhir(e.target.value)} className="mb-1" />
              <div className="small text-body-secondary mb-2">
                Terbaca: <strong>{saldoAkhir !== '' && Number.isFinite(Number(saldoAkhir)) ? rupiah(Number(saldoAkhir)) : '-'}</strong>
              </div>
              {selisih !== 0 && <CAlert color="warning" className="py-2">Selisih kas {rupiah(Math.abs(selisih))} ({selisih > 0 ? 'kurang' : 'lebih'}). Catatan wajib diisi.</CAlert>}
              <CFormLabel htmlFor="catatan">Catatan penutupan</CFormLabel>
              <CFormTextarea id="catatan" rows={2} value={catatan} onChange={(e) => setCatatan(e.target.value)} />
            </CModalBody>
            <CModalFooter>
              <CButton color="secondary" variant="outline" onClick={() => setTutup(false)}>Batal</CButton>
              <CButton color="primary" disabled={selesai.isPending || saldoAkhir === '' || (selisih !== 0 && !catatan.trim())} onClick={() => selesai.mutate()}>Tutup Shift</CButton>
            </CModalFooter>
          </CModal>
        </>
      )}
      </div>
      <ModalKwitansiCetak items={kwitansi} onClose={() => setKwitansi(null)} />
    </>
  );
}
